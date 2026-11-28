"""
TrainingHub Pro - Videos de Partidos
Endpoints para gestionar videos (Veo, enlaces externos, uploads cortos).
"""

import logging
from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile

from app.database import get_supabase
from app.models.video import VideoPartidoCreate, VideoPartidoResponse, VideoPartidoUpdate
from app.services.revision_service import make_fingerprint
from app.services.video_trabajo import MODOS_TRABAJO, trabajo_descripcion, video_trabajo_marks
from app.security.dependencies import AuthContext, require_permission
from app.security.permissions import Permission
from app.services.acceso_jugador import exigir_equipo_en_org
from app.services.acceso_recurso import exigir_recurso

logger = logging.getLogger(__name__)

router = APIRouter()

VIDEO_BUCKET = "partido-videos"
MAX_UPLOAD_SIZE = 50 * 1024 * 1024  # 50 MB
VALID_CONTEXTOS = ("pre_partido", "post_partido")
VALID_TIPOS_ENLACE = ("veo", "enlace_externo")


def _ensure_video_bucket(supabase) -> None:
    """Create the partido-videos bucket if it doesn't exist."""
    try:
        supabase.storage.get_bucket(VIDEO_BUCKET)
    except Exception:
        try:
            supabase.storage.create_bucket(VIDEO_BUCKET, options={"public": True})
        except Exception:
            pass  # May already exist from concurrent request


def _verify_partido(supabase, partido_id: str, equipo_id: str):
    """Verify partido exists and belongs to team."""
    result = (
        supabase.table("partidos")
        .select("id")
        .eq("id", partido_id)
        .eq("equipo_id", equipo_id)
        .limit(1)
        .execute()
    )
    return bool(result.data)


# ============ LIST ============

@router.get("/partido/{partido_id}")
def list_videos(
    partido_id: UUID,
    equipo_id: UUID = Query(...),
    contexto: str | None = None,
    auth: AuthContext = Depends(require_permission(Permission.PARTIDO_READ)),
):
    """Lista videos de un partido, opcionalmente filtrado por contexto."""
    exigir_recurso(get_supabase(), auth, "partido", partido_id)
    supabase = get_supabase()

    query = (
        supabase.table("videos_partido")
        .select("*")
        .eq("partido_id", str(partido_id))
        .eq("equipo_id", str(equipo_id))
        .order("created_at", desc=False)
    )

    if contexto:
        if contexto not in VALID_CONTEXTOS:
            raise HTTPException(status_code=400, detail=f"Contexto inválido. Use: {VALID_CONTEXTOS}")
        query = query.eq("contexto", contexto)

    result = query.execute()
    rows = [
        row for row in (result.data or [])
        if row.get("tipo") not in ("local_session", "trabajo_marca")
    ]
    return {"data": rows}


# ============ LOCAL SESSION (for tagging local files) ============

@router.post("/local-session", status_code=201)
def create_local_session(
    data: dict,
    auth: AuthContext = Depends(require_permission(Permission.PARTIDO_READ)),
):
    """Registers a local video analysis session to enable the tagging system.

    Creates a minimal videos_partido record so the frontend can use videoId
    for tag persistence when analyzing a local file (not uploaded to storage).
    """
    partido_id = data.get("partido_id") or None
    equipo_id = data.get("equipo_id")
    filename = data.get("filename", "local_video")
    fingerprint = data.get("fingerprint") or make_fingerprint(
        filename,
        data.get("size_bytes"),
        data.get("duration_ms"),
    )

    if not equipo_id:
        raise HTTPException(status_code=400, detail="equipo_id es requerido.")

    supabase = get_supabase()

    if partido_id and not _verify_partido(supabase, partido_id, equipo_id):
        raise HTTPException(status_code=404, detail="Partido no encontrado.")

    try:
        existing = (
            supabase.table("videos_partido")
            .select("id, titulo, local_file_fingerprint")
            .eq("equipo_id", equipo_id)
            .eq("tipo", "local_session")
            .eq("local_file_fingerprint", fingerprint)
        )
        if partido_id:
            existing = existing.eq("partido_id", partido_id)
        else:
            existing = existing.is_("partido_id", "null")
        existing = existing.limit(1).execute()
        if existing.data:
            return existing.data[0]
    except Exception:
        logger.warning("local_file_fingerprint lookup failed; creating a new session")

    row = {
        "partido_id": partido_id,
        "equipo_id": equipo_id,
        "tipo": "local_session",
        "contexto": "post_partido",
        "titulo": f"Sesión local: {filename}",
        "url": "",  # local sessions have no remote URL
        "local_file_fingerprint": fingerprint,
        "size_bytes": data.get("size_bytes"),
    }
    try:
        result = supabase.table("videos_partido").insert(row).execute()
        return result.data[0]
    except Exception:
        row.pop("local_file_fingerprint", None)
        result = supabase.table("videos_partido").insert(row).execute()
        return result.data[0]


# ============ WORK MARK (resume a match that already had a video) ============

@router.get("/trabajo")
def list_video_trabajo(
    equipo_id: UUID = Query(...),
    auth: AuthContext = Depends(require_permission(Permission.PARTIDO_READ)),
):
    """Partidos en los que ya se cargó un vídeo, con la tarea para retomarla."""
    supabase = get_supabase()
    try:
        result = (
            supabase.table("videos_partido")
            .select("partido_id, tipo, descripcion")
            .eq("equipo_id", str(equipo_id))
            .in_("tipo", ["trabajo_marca", "local_session"])
            .execute()
        )
    except Exception:
        logger.warning("video trabajo list failed", exc_info=True)
        return {"data": []}
    return {"data": video_trabajo_marks(result.data or [])}


@router.put("/trabajo")
def save_video_trabajo(
    data: dict,
    auth: AuthContext = Depends(require_permission(Permission.PARTIDO_READ)),
):
    """Guarda la tarea del partido. El archivo local se puede volver a elegir."""
    equipo_id = data.get("equipo_id")
    partido_id = data.get("partido_id")
    modo = data.get("modo")
    rival_visto = str(data.get("rival_visto") or "").strip() or None
    if not equipo_id or not partido_id:
        raise HTTPException(status_code=400, detail="equipo_id y partido_id son requeridos.")
    if modo not in MODOS_TRABAJO:
        raise HTTPException(status_code=400, detail=f"modo inválido. Use: {MODOS_TRABAJO}")
    if modo == "informe_rival" and not rival_visto:
        raise HTTPException(status_code=400, detail="rival_visto es requerido para el informe del rival.")

    supabase = get_supabase()
    if not _verify_partido(supabase, str(partido_id), str(equipo_id)):
        raise HTTPException(status_code=404, detail="Partido no encontrado.")

    descripcion = trabajo_descripcion(modo, rival_visto)
    payload = {
        "partido_id": str(partido_id),
        "modo": modo,
        "rival_visto": rival_visto if modo == "informe_rival" else None,
    }
    try:
        existing = (
            supabase.table("videos_partido")
            .select("id")
            .eq("equipo_id", str(equipo_id))
            .eq("partido_id", str(partido_id))
            .eq("tipo", "trabajo_marca")
            .limit(1)
            .execute()
        )
        if existing.data:
            supabase.table("videos_partido").update({
                "descripcion": descripcion,
                "titulo": "Trabajo de vídeo",
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }).eq("id", existing.data[0]["id"]).execute()
            return payload
        supabase.table("videos_partido").insert({
            "partido_id": str(partido_id),
            "equipo_id": str(equipo_id),
            "tipo": "trabajo_marca",
            "contexto": "post_partido",
            "titulo": "Trabajo de vídeo",
            "descripcion": descripcion,
            "url": "",
        }).execute()
    except Exception as exc:
        logger.warning("video trabajo save failed: %s", exc)
        raise HTTPException(status_code=500, detail="No se pudo guardar la marca del partido.") from exc
    return payload


# ============ ADD LINK (Veo / External) ============

@router.post("/link", status_code=201)
def add_video_link(
    data: VideoPartidoCreate,
    auth: AuthContext = Depends(require_permission(Permission.PARTIDO_UPDATE)),
):
    """Añade un enlace de video (Veo o externo) a un partido."""
    if data.tipo not in VALID_TIPOS_ENLACE:
        raise HTTPException(status_code=400, detail=f"Use tipo: {VALID_TIPOS_ENLACE}")

    if data.contexto not in VALID_CONTEXTOS:
        raise HTTPException(status_code=400, detail=f"Contexto inválido. Use: {VALID_CONTEXTOS}")

    if not data.url:
        raise HTTPException(status_code=400, detail="URL es requerida para enlaces.")

    equipo_id = str(data.equipo_id)
    supabase = get_supabase()

    if not _verify_partido(supabase, str(data.partido_id), equipo_id):
        raise HTTPException(status_code=404, detail="Partido no encontrado.")

    row = {
        "partido_id": str(data.partido_id),
        "equipo_id": equipo_id,
        "tipo": data.tipo,
        "contexto": data.contexto,
        "titulo": data.titulo,
        "descripcion": data.descripcion,
        "url": data.url,
    }

    result = supabase.table("videos_partido").insert(row).execute()
    return result.data[0]


# ============ UPLOAD CLIP ============

@router.post("/upload", status_code=201)
async def upload_video_clip(
    partido_id: str = Form(...),
    equipo_id: str = Form(...),
    contexto: str = Form(...),
    titulo: str = Form(...),
    descripcion: str = Form(None),
    file: UploadFile = File(...),
    auth: AuthContext = Depends(require_permission(Permission.PARTIDO_UPDATE)),
):
    """Sube un clip de video corto (máx 50MB) a Supabase Storage."""
    if contexto not in VALID_CONTEXTOS:
        raise HTTPException(status_code=400, detail=f"Contexto inválido. Use: {VALID_CONTEXTOS}")

    if not file.content_type or not file.content_type.startswith("video/"):
        raise HTTPException(status_code=400, detail="Solo se permiten archivos de video.")

    content = await file.read()
    if len(content) > MAX_UPLOAD_SIZE:
        raise HTTPException(status_code=400, detail="El archivo no puede superar 50MB.")

    supabase = get_supabase()
    # equipo_id llega por formulario: require_permission no lo ve, se comprueba aquí.
    exigir_equipo_en_org(supabase, auth, equipo_id)

    if not _verify_partido(supabase, partido_id, equipo_id):
        raise HTTPException(status_code=404, detail="Partido no encontrado.")

    _ensure_video_bucket(supabase)

    timestamp = int(datetime.now(timezone.utc).timestamp() * 1000)
    safe_name = "".join(c if c.isalnum() or c in "._-" else "_" for c in (file.filename or "video"))
    storage_path = f"{partido_id}/{timestamp}_{safe_name}"

    try:
        supabase.storage.from_(VIDEO_BUCKET).upload(
            storage_path,
            content,
            file_options={"content-type": file.content_type, "upsert": "true"},
        )
        public_url = supabase.storage.from_(VIDEO_BUCKET).get_public_url(storage_path)
    except Exception as e:
        logger.error(f"Error uploading video clip: {e}")
        raise HTTPException(status_code=500, detail="Error al subir el video.")

    row = {
        "partido_id": partido_id,
        "equipo_id": equipo_id,
        "tipo": "upload",
        "contexto": contexto,
        "titulo": titulo,
        "descripcion": descripcion,
        "url": public_url,
        "storage_path": storage_path,
        "mime_type": file.content_type,
        "size_bytes": len(content),
    }

    result = supabase.table("videos_partido").insert(row).execute()
    return result.data[0]


# ============ UPDATE ============

@router.put("/{video_id}")
def update_video(
    video_id: UUID,
    data: VideoPartidoUpdate,
    equipo_id: UUID = Query(...),
    auth: AuthContext = Depends(require_permission(Permission.PARTIDO_UPDATE)),
):
    """Actualiza título/descripción de un video."""
    exigir_recurso(get_supabase(), auth, "video", video_id)
    supabase = get_supabase()

    existing = (
        supabase.table("videos_partido")
        .select("id, equipo_id")
        .eq("id", str(video_id))
        .eq("equipo_id", str(equipo_id))
        .limit(1)
        .execute()
    )
    if not existing.data:
        raise HTTPException(status_code=404, detail="Video no encontrado.")

    updates = data.model_dump(exclude_none=True)
    if not updates:
        raise HTTPException(status_code=400, detail="No hay campos para actualizar.")

    updates["updated_at"] = datetime.now(timezone.utc).isoformat()

    result = (
        supabase.table("videos_partido")
        .update(updates)
        .eq("id", str(video_id))
        .execute()
    )
    return result.data[0]


# ============ DELETE ============

@router.delete("/{video_id}")
def delete_video(
    video_id: UUID,
    equipo_id: UUID = Query(...),
    auth: AuthContext = Depends(require_permission(Permission.PARTIDO_UPDATE)),
):
    """Elimina un video. Si es upload, también elimina del storage."""
    exigir_recurso(get_supabase(), auth, "video", video_id)
    supabase = get_supabase()

    existing = (
        supabase.table("videos_partido")
        .select("id, tipo, storage_path, equipo_id")
        .eq("id", str(video_id))
        .eq("equipo_id", str(equipo_id))
        .limit(1)
        .execute()
    )
    if not existing.data:
        raise HTTPException(status_code=404, detail="Video no encontrado.")

    video = existing.data[0]

    if video.get("tipo") == "upload" and video.get("storage_path"):
        try:
            supabase.storage.from_(VIDEO_BUCKET).remove([video["storage_path"]])
        except Exception as e:
            logger.warning(f"Could not delete video from storage: {e}")

    supabase.table("videos_partido").delete().eq("id", str(video_id)).execute()
    return {"status": "deleted"}

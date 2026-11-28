"""
TrainingHub Pro - Router de Rivales
CRUD para equipos rivales + inteligencia (once probable, tarjetas, scouting hub).
"""

import asyncio
import io
import json
import logging

from fastapi import APIRouter, HTTPException, Depends, Query, UploadFile, File, Form, Body, status
from fastapi.responses import StreamingResponse
from typing import Optional
from uuid import UUID
from math import ceil

from app.models import (
    RivalCreate,
    RivalUpdate,
    RivalResponse,
    RivalListResponse,
    RivalInformeResponse,
    EquipacionResponse,
    EquipacionUpsert,
)
from app.database import get_supabase
from app.dependencies import require_permission, AuthContext
from app.security.permissions import Permission
from app.services.pre_match_service import (
    populate_rival_intel,
    gather_rival_intel_standalone,
    refresh_rival_intel_contexto,
    _match_rival_name,
    _query_actas,
    _get_rival_data,
    _get_once_probable,
    _get_clasificacion,
    _get_ultimos_resultados,
)
from app.services.ai_factory import call_ai_with_fallback
from app.services.ai_errors import AIError
from app.services.acceso_recurso import exigir_recurso

logger = logging.getLogger(__name__)
router = APIRouter()

RIVAL_CLIPS_BUCKET = "rival-clips"
MAX_CLIP_SIZE = 50 * 1024 * 1024
MAX_TOTAL_CLIPS_PER_RIVAL = 500 * 1024 * 1024
ALLOWED_VIDEO_TYPES = ("video/",)


def _clips_size_from_phases(phases: list | None) -> int:
    total = 0
    for fase in phases or []:
        for clip in fase.get("clips") or []:
            total += clip.get("size") or 0
    return total


def _clips_size_from_scout(scout: dict | None) -> int:
    if not scout:
        return 0
    return _clips_size_from_phases(scout.get("fases"))


def _clips_size_from_plan(plan: dict | None) -> int:
    if not plan:
        return 0
    tramos = plan.get("tramos")
    if isinstance(tramos, dict):
        total = 0
        for t in tramos.values():
            if isinstance(t, dict):
                total += _clips_size_from_phases(t.get("fases"))
        return total
    return _clips_size_from_phases(plan.get("fases"))


def _clips_size_from_rival(rival: dict) -> int:
    total = _clips_size_from_scout(rival.get("scout_manual"))
    total += _clips_size_from_plan(rival.get("plan_partido_manual") or {})
    return total


def _verify_rival_access(supabase, rival_id: UUID, org_id: UUID) -> dict:
    res = supabase.table("rivales").select(
        "id, scout_manual, plan_partido_manual"
    ).eq(
        "id", str(rival_id)
    ).eq("organizacion_id", str(org_id)).single().execute()
    if not res.data:
        raise HTTPException(status_code=404, detail="Rival no encontrado")
    return res.data


@router.get("/{rival_id}/scout-manual")
def get_scout_manual(
    rival_id: UUID,
    auth: AuthContext = Depends(require_permission(Permission.RIVAL_READ)),
):
    """Perfil manual persistente del rival (fases, clips, análisis). Compartido con microciclos."""
    exigir_recurso(get_supabase(), auth, "rival", rival_id)
    supabase = get_supabase()
    rival = _verify_rival_access(supabase, rival_id, auth.organizacion_id)
    return rival.get("scout_manual") or {}


@router.put("/{rival_id}/scout-manual")
def put_scout_manual(
    rival_id: UUID,
    body: dict = Body(...),
    auth: AuthContext = Depends(require_permission(Permission.RIVAL_UPDATE)),
):
    """Guarda el perfil manual del rival. Se sincroniza desde Informe Rival y Sala del Lunes."""
    exigir_recurso(get_supabase(), auth, "rival", rival_id)
    supabase = get_supabase()
    _verify_rival_access(supabase, rival_id, auth.organizacion_id)
    supabase.table("rivales").update({
        "scout_manual": body,
    }).eq("id", str(rival_id)).eq("organizacion_id", str(auth.organizacion_id)).execute()
    return body


@router.get("/{rival_id}/plan-partido-manual")
def get_plan_partido_manual(
    rival_id: UUID,
    auth: AuthContext = Depends(require_permission(Permission.RIVAL_READ)),
):
    """Plan de partido persistente del rival. Compartido con microciclos."""
    exigir_recurso(get_supabase(), auth, "rival", rival_id)
    supabase = get_supabase()
    rival = _verify_rival_access(supabase, rival_id, auth.organizacion_id)
    return rival.get("plan_partido_manual") or {}


@router.put("/{rival_id}/plan-partido-manual")
def put_plan_partido_manual(
    rival_id: UUID,
    body: dict = Body(...),
    auth: AuthContext = Depends(require_permission(Permission.RIVAL_UPDATE)),
):
    """Guarda el plan de partido del rival. Sync desde ficha rival y Sala del Lunes."""
    exigir_recurso(get_supabase(), auth, "rival", rival_id)
    supabase = get_supabase()
    _verify_rival_access(supabase, rival_id, auth.organizacion_id)
    supabase.table("rivales").update({
        "plan_partido_manual": body,
    }).eq("id", str(rival_id)).eq("organizacion_id", str(auth.organizacion_id)).execute()
    return body


@router.post("/{rival_id}/clips")
async def upload_rival_clip_for_rival(
    rival_id: UUID,
    fase: str = Form(...),
    file: UploadFile = File(...),
    auth: AuthContext = Depends(require_permission(Permission.RIVAL_UPDATE)),
):
    """Sube clip de vídeo a la biblioteca del rival (compartida entre microciclos)."""
    exigir_recurso(get_supabase(), auth, "rival", rival_id)
    if not file.content_type or not file.content_type.startswith(ALLOWED_VIDEO_TYPES):
        raise HTTPException(status_code=400, detail="El archivo debe ser un vídeo (mp4, mov, etc.)")

    content = await file.read()
    size = len(content)
    if size > MAX_CLIP_SIZE:
        raise HTTPException(status_code=400, detail=f"El vídeo supera 50MB ({size / (1024 * 1024):.1f}MB)")

    supabase = get_supabase()
    rival = _verify_rival_access(supabase, rival_id, auth.organizacion_id)
    existing_size = _clips_size_from_rival(rival)
    if existing_size + size > MAX_TOTAL_CLIPS_PER_RIVAL:
        remaining = max(0, MAX_TOTAL_CLIPS_PER_RIVAL - existing_size)
        raise HTTPException(
            status_code=400,
            detail=f"Límite de 500MB por rival. Disponible: {remaining / (1024 * 1024):.1f}MB",
        )

    safe_name = "".join(c if c.isalnum() or c in "._-" else "_" for c in (file.filename or "clip"))
    storage_path = f"{rival_id}/{fase}/{auth.organizacion_id}_{safe_name}"

    try:
        supabase.storage.from_(RIVAL_CLIPS_BUCKET).upload(
            storage_path,
            content,
            file_options={"content-type": file.content_type, "upsert": "true"},
        )
        url = supabase.storage.from_(RIVAL_CLIPS_BUCKET).get_public_url(storage_path)
    except Exception as e:
        logger.error("Error uploading rival clip for rival %s: %s", rival_id, e)
        raise HTTPException(status_code=500, detail="Error al subir el clip de vídeo")

    return {
        "url": url,
        "size": size,
        "mimeType": file.content_type,
        "titulo": safe_name.rsplit(".", 1)[0] if "." in safe_name else safe_name,
    }


def _tiene_contenido(valor) -> bool:
    """True si hay algo escrito (texto, lista o dict con algún valor útil)."""
    if valor is None or isinstance(valor, bool):
        return False
    if isinstance(valor, str):
        return bool(valor.strip())
    if isinstance(valor, (int, float)):
        return valor != 0
    if isinstance(valor, dict):
        return any(_tiene_contenido(v) for v in valor.values())
    if isinstance(valor, (list, tuple)):
        return any(_tiene_contenido(v) for v in valor)
    return False


def _marcar_tiene_informe(supabase, rows: list[dict]) -> list[dict]:
    """
    Añade `tiene_informe` a cada fila: scout_manual o plan_partido_manual con
    contenido, o al menos una fila en rival_informes (una sola consulta, sin N+1).
    """
    ids = [r["id"] for r in rows if r.get("id")]
    con_informes: set[str] = set()
    if ids:
        try:
            res = (
                supabase.table("rival_informes")
                .select("rival_id")
                .in_("rival_id", ids)
                .execute()
            )
            con_informes = {x["rival_id"] for x in (res.data or []) if x.get("rival_id")}
        except Exception:  # pragma: no cover - degradación suave
            logger.warning("No se pudo consultar rival_informes para el listado", exc_info=True)
    out = []
    for r in rows:
        r = dict(r)
        r["tiene_informe"] = bool(
            _tiene_contenido(r.get("scout_manual"))
            or _tiene_contenido(r.get("plan_partido_manual"))
            or r.get("id") in con_informes
        )
        out.append(r)
    return out


@router.get("", response_model=RivalListResponse)
def list_rivales(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    busqueda: Optional[str] = None,
    equipo_id: Optional[UUID] = Query(
        None,
        description="Solo rivales de la temporada/competición del equipo activo",
    ),
    orden: str = Query("nombre", pattern="^(nombre|created_at)$"),
    direccion: str = Query("asc", pattern="^(asc|desc)$"),
    auth: AuthContext = Depends(require_permission(Permission.RIVAL_READ)),
):
    """
    Lista rivales de la organización.
    Con `equipo_id`, solo rivales de la temporada actual (competición RFAF / partidos del equipo).
    """
    supabase = get_supabase()

    query = supabase.table("rivales").select("*", count="exact")
    query = query.eq("organizacion_id", auth.organizacion_id)

    if busqueda:
        query = query.or_(f"nombre.ilike.%{busqueda}%,ciudad.ilike.%{busqueda}%")

    query = query.order(orden, desc=(direccion == "desc"))

    # Temporada actual: filtrar en memoria (nombres desde clasificación + rival_id en partidos)
    if equipo_id:
        eq = (
            supabase.table("equipos")
            .select("id, organizacion_id")
            .eq("id", str(equipo_id))
            .eq("organizacion_id", auth.organizacion_id)
            .single()
            .execute()
        )
        if not eq.data:
            raise HTTPException(status_code=404, detail="Equipo no encontrado")

        from app.services.competition_linker_service import (
            cleanup_outdated_rivals,
            _is_same_team,
        )

        allowed_ids: set[str] = set()
        allowed_names: set[str] = set()
        opponent_names_for_cleanup: set[str] = set()

        partidos_res = (
            supabase.table("partidos")
            .select("rival_id")
            .eq("equipo_id", str(equipo_id))
            .execute()
        )
        for p in partidos_res.data or []:
            if p.get("rival_id"):
                allowed_ids.add(p["rival_id"])

        comps_res = (
            supabase.table("rfef_competiciones")
            .select("clasificacion, mi_equipo_nombre, ultima_sincronizacion")
            .eq("equipo_id", str(equipo_id))
            .order("ultima_sincronizacion", desc=True)
            .execute()
        )
        for comp in comps_res.data or []:
            mi = (comp.get("mi_equipo_nombre") or "").strip()
            for row in comp.get("clasificacion") or []:
                name = (row.get("equipo") or "").strip()
                if not name:
                    continue
                if mi and _is_same_team(mi, name):
                    continue
                allowed_names.add(name.lower())
                opponent_names_for_cleanup.add(name)

        if opponent_names_for_cleanup:
            cleanup_outdated_rivals(
                supabase,
                auth.organizacion_id,
                str(equipo_id),
                opponent_names_for_cleanup,
            )

        all_res = query.execute()
        filtered = []
        for r in all_res.data or []:
            rid = r.get("id")
            names = {(r.get("nombre") or "").lower()}
            if r.get("rfef_nombre"):
                names.add(r["rfef_nombre"].lower())
            if rid in allowed_ids or names & allowed_names:
                filtered.append(r)

        if busqueda:
            q = busqueda.lower()
            filtered = [
                r for r in filtered
                if q in (r.get("nombre") or "").lower()
                or q in (r.get("ciudad") or "").lower()
            ]

        filtered.sort(
            key=lambda r: r.get(orden) or r.get("nombre") or "",
            reverse=(direccion == "desc"),
        )
        total = len(filtered)
        offset = (page - 1) * limit
        page_data = filtered[offset : offset + limit]
        pages = ceil(total / limit) if total > 0 else 1

        return RivalListResponse(
            data=[RivalResponse(**r) for r in _marcar_tiene_informe(supabase, page_data)],
            total=total,
            page=page,
            limit=limit,
            pages=pages,
        )

    offset = (page - 1) * limit
    query = query.range(offset, offset + limit - 1)
    response = query.execute()

    total = response.count or 0
    pages = ceil(total / limit) if total > 0 else 1

    return RivalListResponse(
        data=[RivalResponse(**r) for r in _marcar_tiene_informe(supabase, response.data)],
        total=total,
        page=page,
        limit=limit,
        pages=pages,
    )


@router.post("/backfill-escudos")
def backfill_escudos(
    equipo_id: UUID = Query(..., description="Equipo activo con competición RFAF"),
    force: bool = Query(
        True,
        description="Re-descargar y normalizar escudos aunque ya existan",
    ),
    auth: AuthContext = Depends(require_permission(Permission.RIVAL_UPDATE)),
):
    """
    Importa escudos de la clasificación RFAF para todos los equipos de la liga.
    Descarga, recorta fondo blanco y normaliza a 256×256 PNG en bloque.
    """
    from app.services.rival_escudo_service import backfill_escudos_for_equipo

    supabase = get_supabase()

    eq = (
        supabase.table("equipos")
        .select("id, organizacion_id")
        .eq("id", str(equipo_id))
        .eq("organizacion_id", auth.organizacion_id)
        .single()
        .execute()
    )
    if not eq.data:
        raise HTTPException(status_code=404, detail="Equipo no encontrado")

    try:
        stats = backfill_escudos_for_equipo(
            supabase,
            str(auth.organizacion_id),
            str(equipo_id),
            force=force,
        )
    except Exception as exc:
        logger.exception("Escudo backfill failed for equipo %s", equipo_id)
        raise HTTPException(status_code=500, detail=f"Error al importar escudos: {exc}")

    if stats.get("error"):
        raise HTTPException(status_code=400, detail=stats["error"])

    return stats


@router.post("/{rival_id}/escudo")
async def upload_escudo(
    rival_id: UUID,
    file: UploadFile = File(...),
    auth: AuthContext = Depends(require_permission(Permission.RIVAL_UPDATE)),
):
    """
    Upload or update rival escudo manually.
    Accepts PNG, JPG, WebP. Max 5MB.
    White background is removed automatically; output is normalized to 256×256 PNG.
    """
    exigir_recurso(get_supabase(), auth, "rival", rival_id)
    from app.services.rival_escudo_service import upload_rival_escudo

    content = await file.read()
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="El archivo no puede superar 5MB")

    supabase = get_supabase()

    existing = supabase.table("rivales").select("id").eq(
        "id", str(rival_id)
    ).eq("organizacion_id", auth.organizacion_id).single().execute()

    if not existing.data:
        raise HTTPException(status_code=404, detail="Rival no encontrado")

    try:
        escudo_url = upload_rival_escudo(
            supabase,
            str(auth.organizacion_id),
            str(rival_id),
            content,
            file.content_type,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error("Error uploading escudo: %s", e)
        raise HTTPException(status_code=500, detail="Error al subir el escudo")

    supabase.table("rivales").update({
        "escudo_url": escudo_url,
    }).eq("id", str(rival_id)).execute()

    return {"escudo_url": escudo_url}


@router.get("/{rival_id}/once-probable")
def get_once_probable(
    rival_id: UUID,
    competicion_id: Optional[UUID] = None,
    auth: AuthContext = Depends(require_permission(Permission.RIVAL_READ)),
):
    """
    Calculates the probable starting XI for a rival based on the last 5 match reports.
    Analyzes starters from the rival's side and returns top 11 by frequency.
    """
    exigir_recurso(get_supabase(), auth, "rival", rival_id)
    supabase = get_supabase()

    rival_res = supabase.table("rivales").select("nombre, rfef_nombre").eq(
        "id", str(rival_id)
    ).eq("organizacion_id", auth.organizacion_id).single().execute()

    if not rival_res.data:
        raise HTTPException(status_code=404, detail="Rival no encontrado")

    rival_nombre = rival_res.data.get("rfef_nombre") or rival_res.data.get("nombre", "")

    comp_filter = str(competicion_id) if competicion_id else None
    if not comp_filter:
        raise HTTPException(status_code=400, detail="competicion_id es obligatorio")

    mi_equipo = None
    comp_res = supabase.table("rfef_competiciones").select("mi_equipo_nombre").eq(
        "id", comp_filter
    ).single().execute()
    if comp_res.data:
        mi_equipo = (comp_res.data.get("mi_equipo_nombre") or "").strip() or None

    once = _get_once_probable(supabase, comp_filter, rival_nombre, mi_equipo=mi_equipo)

    logger.info(
        "Once probable rival=%s comp=%s actas=%d jugadores=%d",
        rival_id, comp_filter, once.get("actas_analizadas", 0), len(once.get("jugadores", [])),
    )

    return {
        "actas_analizadas": once.get("actas_analizadas", 0),
        "once_probable": once.get("jugadores", []),
    }


@router.get("/{rival_id}/tarjetas")
def get_tarjetas_resumen(
    rival_id: UUID,
    competicion_id: Optional[UUID] = None,
    auth: AuthContext = Depends(require_permission(Permission.RIVAL_READ)),
):
    """
    Aggregates card statistics for a rival across all match reports in a competition.
    Includes yellow/red cards, accumulated cycles (every 5 yellows = suspension).
    """
    exigir_recurso(get_supabase(), auth, "rival", rival_id)
    supabase = get_supabase()

    # Get rival name
    rival_res = supabase.table("rivales").select("nombre, rfef_nombre").eq(
        "id", str(rival_id)
    ).single().execute()

    if not rival_res.data:
        raise HTTPException(status_code=404, detail="Rival no encontrado")

    rival_nombre = rival_res.data.get("rfef_nombre") or rival_res.data.get("nombre", "")
    rival_lower = rival_nombre.lower()

    # Build query — get ALL actas for the competition where rival plays
    query = supabase.table("rfef_actas").select(
        "local_nombre, visitante_nombre, tarjetas_local, tarjetas_visitante, jornada_numero"
    )

    if competicion_id:
        query = query.eq("competicion_id", str(competicion_id))

    query = query.or_(
        f"local_nombre.ilike.%{rival_nombre}%,visitante_nombre.ilike.%{rival_nombre}%"
    ).order("jornada_numero")

    actas_res = query.execute()
    actas = actas_res.data or []

    # Aggregate cards per player
    player_cards: dict[str, dict] = {}

    for acta in actas:
        local_lower = (acta.get("local_nombre") or "").lower()
        if rival_lower in local_lower or local_lower in rival_lower:
            tarjetas = acta.get("tarjetas_local", [])
        else:
            tarjetas = acta.get("tarjetas_visitante", [])

        for tarjeta in tarjetas:
            nombre = tarjeta.get("jugador", "").strip()
            tipo = tarjeta.get("tipo", "")
            if not nombre:
                continue

            if nombre not in player_cards:
                player_cards[nombre] = {"amarillas": 0, "rojas": 0}

            if tipo == "amarilla":
                player_cards[nombre]["amarillas"] += 1
            elif tipo == "roja":
                player_cards[nombre]["rojas"] += 1

    # Build result with cycle calculation
    jugadores = []
    for nombre, cards in player_cards.items():
        amarillas = cards["amarillas"]
        rojas = cards["rojas"]
        ciclos_cumplidos = amarillas // 5

        # Estado: if just completed a cycle (amarillas is multiple of 5) and > 0
        if amarillas > 0 and amarillas % 5 == 0:
            estado = "Sancionado"
        elif amarillas % 5 == 4:
            estado = "Ciclo"  # 1 away from sanction
        else:
            estado = "OK"

        jugadores.append({
            "nombre": nombre,
            "amarillas": amarillas,
            "rojas": rojas,
            "ciclos_cumplidos": ciclos_cumplidos,
            "estado": estado,
        })

    # Sort by yellows desc
    jugadores.sort(key=lambda j: (-j["amarillas"], -j["rojas"]))

    return {
        "total_actas": len(actas),
        "jugadores": jugadores,
    }


@router.get("/{rival_id}/intel")
def get_rival_intel(
    rival_id: UUID,
    competicion_id: UUID = Query(..., description="RFEF competition ID"),
    partido_id: Optional[UUID] = Query(None, description="Partido para el que se cuentan las sanciones"),
    auth: AuthContext = Depends(require_permission(Permission.RIVAL_READ)),
):
    """Returns cached rival_intel or generates if null. Always refreshes contexto_stats and
    sancionados (para `partido_id` o el próximo partido contra el rival)."""
    exigir_recurso(get_supabase(), auth, "rival", rival_id)
    supabase = get_supabase()

    rival_res = supabase.table("rivales").select("*").eq(
        "id", str(rival_id)
    ).eq("organizacion_id", auth.organizacion_id).single().execute()

    if not rival_res.data:
        raise HTTPException(status_code=404, detail="Rival no encontrado")

    rival = rival_res.data
    intel = rival.get("rival_intel")

    if not intel:
        intel = populate_rival_intel(supabase, str(rival_id), str(competicion_id))
        if not intel:
            return {}
        return intel

    objetivo = None
    if partido_id:
        partido_res = supabase.table("partidos").select("jornada, fecha, rival_id").eq(
            "id", str(partido_id)
        ).eq("rival_id", str(rival_id)).limit(1).execute()
        if partido_res.data:
            objetivo = {
                "jornada": partido_res.data[0].get("jornada"),
                "fecha": partido_res.data[0].get("fecha"),
            }

    intel = refresh_rival_intel_contexto(
        supabase, rival, str(competicion_id), intel, objetivo=objetivo,
    )
    if objetivo is None:
        supabase.table("rivales").update({"rival_intel": intel}).eq("id", str(rival_id)).execute()
    return intel


@router.post("/{rival_id}/populate-intel")
def populate_intel(
    rival_id: UUID,
    competicion_id: UUID = Query(..., description="RFEF competition ID"),
    auth: AuthContext = Depends(require_permission(Permission.RIVAL_UPDATE)),
):
    """Force refresh RFEF data for a rival."""
    exigir_recurso(get_supabase(), auth, "rival", rival_id)
    supabase = get_supabase()

    existing = supabase.table("rivales").select("id").eq(
        "id", str(rival_id)
    ).eq("organizacion_id", auth.organizacion_id).single().execute()

    if not existing.data:
        raise HTTPException(status_code=404, detail="Rival no encontrado")

    intel = populate_rival_intel(supabase, str(rival_id), str(competicion_id))
    if not intel:
        raise HTTPException(status_code=400, detail="No se pudo generar intel (competicion no encontrada)")

    return intel


@router.post("/{rival_id}/scouting-chat")
async def scouting_chat(
    rival_id: UUID,
    body: dict,
    auth: AuthContext = Depends(require_permission(Permission.RIVAL_UPDATE)),
):
    """
    AI chat for generating rival reports or match plans from rival context.
    Body: { mensajes: [{rol, contenido}], tipo: "informe"|"plan", partido_id?: str }
    """
    exigir_recurso(get_supabase(), auth, "rival", rival_id)
    supabase = get_supabase()

    mensajes = body.get("mensajes", [])
    tipo = body.get("tipo", "informe")
    partido_id = body.get("partido_id")

    if tipo not in ("informe", "plan"):
        raise HTTPException(status_code=400, detail="tipo debe ser 'informe' o 'plan'")

    if not mensajes:
        raise HTTPException(status_code=400, detail="Se requiere al menos un mensaje")

    # Fetch rival
    rival_res = supabase.table("rivales").select("*").eq(
        "id", str(rival_id)
    ).eq("organizacion_id", auth.organizacion_id).single().execute()

    if not rival_res.data:
        raise HTTPException(status_code=404, detail="Rival no encontrado")

    rival = rival_res.data
    rival_nombre = rival.get("nombre", "Rival desconocido")
    intel_data = rival.get("rival_intel") or {}

    try:
        result = await call_ai_with_fallback(
            "pre_match_chat",
            mensajes=mensajes,
            intel_data=intel_data,
            rival_nombre=rival_nombre,
            localia="local",
            fecha="",
            tipo=tipo,
        )
    except AIError as e:
        error_msg = str(e)
        if e.status_code == 503:
            raise HTTPException(status_code=503, detail=error_msg)
        elif e.status_code == 429:
            raise HTTPException(status_code=429, detail=error_msg)
        else:
            raise HTTPException(status_code=500, detail=error_msg)

    # Save to rival_informes table
    ai_data = {}
    if result.get("informe_rival"):
        ai_data = result["informe_rival"]
    elif result.get("plan_partido"):
        ai_data = result["plan_partido"]

    if ai_data:
        informe_row = {
            "rival_id": str(rival_id),
            "organizacion_id": auth.organizacion_id,
            "tipo": tipo,
            "contenido": ai_data,
            "conversacion": mensajes,
            "intel_snapshot": intel_data if intel_data else None,
            "created_by": str(auth.user_id),
        }
        if partido_id:
            informe_row["partido_id"] = partido_id

        supabase.table("rival_informes").insert(informe_row).execute()

        # If linked to a match, copy to partidos.notas_pre
        if partido_id:
            partido_res = supabase.table("partidos").select("notas_pre").eq(
                "id", partido_id
            ).single().execute()

            if partido_res.data:
                existing_notas = {}
                if partido_res.data.get("notas_pre"):
                    try:
                        raw = partido_res.data["notas_pre"]
                        existing_notas = json.loads(raw) if isinstance(raw, str) else raw
                    except (json.JSONDecodeError, TypeError):
                        existing_notas = {}

                key = "ai_informe_rival" if tipo == "informe" else "ai_plan_partido"
                merged = {**existing_notas, key: ai_data}
                supabase.table("partidos").update(
                    {"notas_pre": json.dumps(merged, ensure_ascii=False)}
                ).eq("id", partido_id).execute()

    return {
        "respuesta": result.get("respuesta", ""),
        "informe_rival": result.get("informe_rival"),
        "plan_partido": result.get("plan_partido"),
    }


@router.get("/{rival_id}/informes")
def list_rival_informes(
    rival_id: UUID,
    auth: AuthContext = Depends(require_permission(Permission.RIVAL_READ)),
):
    """List versioned AI informes for a rival."""
    exigir_recurso(get_supabase(), auth, "rival", rival_id)
    supabase = get_supabase()

    res = supabase.table("rival_informes").select("*").eq(
        "rival_id", str(rival_id)
    ).eq("organizacion_id", auth.organizacion_id).order(
        "created_at", desc=True
    ).limit(50).execute()

    return {"data": res.data or []}


@router.get("/{rival_id}/informes/{informe_id}/pdf")
async def download_rival_informe_pdf(
    rival_id: UUID,
    informe_id: UUID,
    auth: AuthContext = Depends(require_permission(Permission.RIVAL_READ)),
):
    """Download a standalone AI rival report as professional PDF."""
    exigir_recurso(get_supabase(), auth, "rival", rival_id)
    from app.services.pdf_service import generate_informe_rival_standalone_pdf

    supabase = get_supabase()

    # Fetch informe
    informe_res = supabase.table("rival_informes").select("*").eq(
        "id", str(informe_id)
    ).eq("rival_id", str(rival_id)).eq(
        "organizacion_id", auth.organizacion_id
    ).single().execute()

    if not informe_res.data:
        raise HTTPException(status_code=404, detail="Informe no encontrado")

    informe_data = informe_res.data
    contenido = informe_data.get("contenido")
    if not contenido:
        raise HTTPException(status_code=404, detail="El informe no tiene contenido")

    # Fetch rival (full record for intel generation)
    rival_res = supabase.table("rivales").select("*").eq(
        "id", str(rival_id)
    ).single().execute()
    rival_full = rival_res.data or {}
    rival_data = {
        "nombre": rival_full.get("nombre", ""),
        "escudo_url": rival_full.get("escudo_url"),
        "sistema_juego": rival_full.get("sistema_juego"),
    }

    # Fetch org
    org_res = supabase.table("organizaciones").select(
        "nombre, color_primario, color_secundario, logo_url"
    ).eq("id", auth.organizacion_id).single().execute()
    organizacion = org_res.data or {}

    # Fetch equipo (first team of the org)
    equipo_nombre = ""
    equipo_escudo_url = ""
    eq_res = supabase.table("equipos").select(
        "id, nombre"
    ).eq("organizacion_id", auth.organizacion_id).limit(1).execute()
    if eq_res.data:
        equipo_nombre = eq_res.data[0].get("nombre", "")

    # Try to get org logo as team badge fallback
    equipo_escudo_url = organizacion.get("logo_url", "") or ""

    # --- LIVE intel: fetch fresh scouting data instead of stale snapshot ---
    intel = None
    try:
        # Find the org's active rfef_competicion via its equipos
        equipo_ids = [e["id"] for e in eq_res.data] if eq_res.data else []
        if equipo_ids:
            comp_res = supabase.table("rfef_competiciones").select("*").in_(
                "equipo_id", equipo_ids
            ).order("created_at", desc=True).limit(1).execute()

            if comp_res.data:
                comp = comp_res.data[0]
                intel = gather_rival_intel_standalone(
                    supabase, rival_full, comp, str(rival_id)
                )
                logger.info("PDF: fetched live intel for rival %s", rival_id)
    except Exception as e:
        logger.warning("PDF: failed to fetch live intel, falling back: %s", e)

    # Fallback 1: cached rival_intel on the rival record
    if not intel:
        intel = rival_full.get("rival_intel") or {}

    # Fallback 2: stale intel_snapshot from the informe
    if not intel:
        intel = informe_data.get("intel_snapshot") or {}

    # Format created_at
    created_at_raw = informe_data.get("created_at", "")
    created_at = created_at_raw[:10] if created_at_raw else ""

    pdf_bytes = await generate_informe_rival_standalone_pdf(
        informe=contenido,
        rival=rival_data,
        organizacion=organizacion,
        equipo_nombre=equipo_nombre,
        equipo_escudo_url=equipo_escudo_url,
        intel=intel,
        created_at=created_at,
    )

    rival_nombre = rival_data.get("nombre", "rival").replace(" ", "_")
    filename = f"informe_rival_{rival_nombre}_{created_at}.pdf"

    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{rival_id}/perfil-competicion")
def get_rival_perfil_competicion(
    rival_id: UUID,
    competicion_id: Optional[UUID] = None,
    auth: AuthContext = Depends(require_permission(Permission.RIVAL_READ)),
):
    """
    Perfil completo de un rival dentro de una competición.
    Incluye stats de clasificación, últimos 5 resultados, y head-to-head.
    """
    exigir_recurso(get_supabase(), auth, "rival", rival_id)
    supabase = get_supabase()

    # Get rival
    rival_res = supabase.table("rivales").select("*").eq(
        "id", str(rival_id)
    ).single().execute()

    if not rival_res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Rival no encontrado"
        )

    rival = rival_res.data
    rival_nombre = rival.get("rfef_nombre") or rival.get("nombre", "")

    competition_stats = None
    last_5_results = []

    # If competicion_id provided, get stats from clasificacion
    if competicion_id:
        comp_res = supabase.table("rfef_competiciones").select(
            "clasificacion, mi_equipo_nombre"
        ).eq("id", str(competicion_id)).single().execute()

        if comp_res.data:
            mi_equipo = (comp_res.data.get("mi_equipo_nombre") or "").strip() or None
            competition_stats = _get_clasificacion(
                comp_res.data, rival_nombre, mi_equipo=mi_equipo,
            )

        last_5_results = _get_ultimos_resultados(
            supabase, str(competicion_id), rival_nombre, rival.get("escudo_url"),
        )

    # Head-to-head: partidos from our DB against this rival
    h2h_res = supabase.table("partidos").select(
        "id, fecha, localia, goles_favor, goles_contra, resultado, jornada, competicion"
    ).eq("rival_id", str(rival_id)).order("fecha", desc=True).limit(10).execute()

    head_to_head = h2h_res.data or []

    return {
        "rival": rival,
        "competition_stats": competition_stats,
        "last_5_results": last_5_results,
        "head_to_head": head_to_head,
    }


@router.get("/{rival_id}/equipaciones", response_model=list[EquipacionResponse])
def get_equipaciones_rival(
    rival_id: UUID,
    auth: AuthContext = Depends(require_permission(Permission.RIVAL_READ)),
):
    """Lista las equipaciones (local/visitante) de un rival."""
    exigir_recurso(get_supabase(), auth, "rival", rival_id)
    supabase = get_supabase()
    rival = supabase.table("rivales").select("id").eq(
        "id", str(rival_id)
    ).eq("organizacion_id", auth.organizacion_id).execute()
    if not rival.data:
        raise HTTPException(status_code=404, detail="Rival no encontrado")

    res = supabase.table("equipaciones").select("*").eq(
        "rival_id", str(rival_id)
    ).execute()
    return res.data or []


@router.put("/{rival_id}/equipaciones/{tipo}", response_model=EquipacionResponse)
def upsert_equipacion_rival(
    rival_id: UUID,
    tipo: str,
    data: EquipacionUpsert,
    auth: AuthContext = Depends(require_permission(Permission.RIVAL_UPDATE)),
):
    """Crea o actualiza la equipacion (local/visitante) de un rival."""
    exigir_recurso(get_supabase(), auth, "rival", rival_id)
    if tipo not in ("local", "visitante"):
        raise HTTPException(status_code=400, detail="Tipo invalido")

    supabase = get_supabase()
    rival = supabase.table("rivales").select("id").eq(
        "id", str(rival_id)
    ).eq("organizacion_id", auth.organizacion_id).execute()
    if not rival.data:
        raise HTTPException(status_code=404, detail="Rival no encontrado")

    payload = data.model_dump()
    payload["tipo"] = tipo
    payload["rival_id"] = str(rival_id)

    existing = supabase.table("equipaciones").select("id").eq(
        "rival_id", str(rival_id)
    ).eq("tipo", tipo).execute()

    if existing.data:
        from datetime import datetime, timezone
        payload["updated_at"] = datetime.now(timezone.utc).isoformat()
        res = supabase.table("equipaciones").update(payload).eq(
            "id", existing.data[0]["id"]
        ).execute()
    else:
        res = supabase.table("equipaciones").insert(payload).execute()

    return res.data[0]


@router.get("/{rival_id}", response_model=RivalResponse)
def get_rival(
    rival_id: UUID,
    auth: AuthContext = Depends(require_permission(Permission.RIVAL_READ)),
):
    """
    Obtiene un rival por ID.
    """
    exigir_recurso(get_supabase(), auth, "rival", rival_id)
    supabase = get_supabase()

    response = supabase.table("rivales").select("*").eq(
        "id", str(rival_id)
    ).single().execute()

    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Rival no encontrado"
        )

    return RivalResponse(**response.data)


@router.post("", response_model=RivalResponse, status_code=status.HTTP_201_CREATED)
def create_rival(
    rival: RivalCreate,
    auth: AuthContext = Depends(require_permission(Permission.RIVAL_CREATE)),
):
    """
    Crea un nuevo rival.
    """
    supabase = get_supabase()

    rival_data = rival.model_dump(exclude_unset=True)
    rival_data["organizacion_id"] = auth.organizacion_id

    response = supabase.table("rivales").insert(rival_data).execute()

    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Error al crear rival"
        )

    return RivalResponse(**response.data[0])


@router.put("/{rival_id}", response_model=RivalResponse)
def update_rival(
    rival_id: UUID,
    rival: RivalUpdate,
    auth: AuthContext = Depends(require_permission(Permission.RIVAL_UPDATE)),
):
    """
    Actualiza un rival existente.
    """
    exigir_recurso(get_supabase(), auth, "rival", rival_id)
    supabase = get_supabase()

    # Verificar que existe
    existing = supabase.table("rivales").select("*").eq(
        "id", str(rival_id)
    ).single().execute()

    if not existing.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Rival no encontrado"
        )

    update_data = rival.model_dump(exclude_unset=True)

    if not update_data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No hay datos para actualizar"
        )

    response = supabase.table("rivales").update(update_data).eq(
        "id", str(rival_id)
    ).execute()

    return RivalResponse(**response.data[0])


@router.delete("/{rival_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_rival(
    rival_id: UUID,
    auth: AuthContext = Depends(require_permission(Permission.RIVAL_DELETE)),
):
    """
    Elimina un rival.
    No se puede eliminar si tiene partidos asociados.
    """
    exigir_recurso(get_supabase(), auth, "rival", rival_id)
    supabase = get_supabase()

    # Verificar que existe
    existing = supabase.table("rivales").select("*").eq(
        "id", str(rival_id)
    ).single().execute()

    if not existing.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Rival no encontrado"
        )

    # Verificar si tiene partidos asociados
    partidos = supabase.table("partidos").select("id").eq(
        "rival_id", str(rival_id)
    ).execute()

    if partidos.data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"No se puede eliminar: el rival tiene {len(partidos.data)} partidos asociados"
        )

    supabase.table("rivales").delete().eq("id", str(rival_id)).execute()

    return None

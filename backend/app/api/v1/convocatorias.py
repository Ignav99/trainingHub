"""
TrainingHub Pro - Router de Convocatorias
Gestión de convocatorias y estadísticas de partido.
"""

from fastapi import APIRouter, BackgroundTasks, HTTPException, Depends, Query, status
from fastapi.responses import StreamingResponse
from uuid import UUID
import asyncio
import io

import logging
from typing import Optional, Tuple
from app.models import (
    ConvocatoriaCreate,
    ConvocatoriaUpdate,
    ConvocatoriaResponse,
    ConvocatoriaListResponse,
    RendimientoNotaUpsert,
    RendimientoNotaResponse,
    JugadorResumenConvocatorias,
    ResumenEquipoConvocatoriasResponse,
)
from app.database import get_supabase
from app.services.acceso_jugador import (
    contexto_partido,
    exigir_convocable,
    exigir_lectura,
    fecha_de,
    filtrar_convocables,
)
from app.dependencies import require_permission, AuthContext
from app.services.partido_ambito import (
    AMBITO_COMPETICION,
    cuenta_titular_suplente,
    filtrar_por_ambito,
    normalize_ambito,
    rendimiento_reciente,
    tendencia_rendimiento,
)
from app.security.permissions import DIRECTIVA_LECTURA_FICHA, Permission
from app.services.load_calculation_service import recalculate_player_load

logger = logging.getLogger(__name__)

router = APIRouter()


def _recalc_jugador(supabase, jugador_id: str):
    """Background task: recalculate load for a single player."""
    try:
        jug = supabase.table("jugadores").select("equipo_id").eq(
            "id", jugador_id
        ).single().execute()
        if jug.data:
            recalculate_player_load(UUID(jugador_id), UUID(jug.data["equipo_id"]))
            logger.info("Auto-recalc load for player %s", jugador_id)
    except Exception as e:
        logger.error("Error in auto-recalc for %s: %s", jugador_id, e)


def _recompute_rendimiento_media(supabase, convocatoria_id: str) -> Tuple[Optional[float], int]:
    """Recalcula media y cuenta de notas; actualiza cache en convocatorias."""
    notes = supabase.table("rendimiento_notas").select("nota").eq(
        "convocatoria_id", convocatoria_id
    ).execute()
    vals = [float(n["nota"]) for n in (notes.data or []) if n.get("nota") is not None]
    media = round(sum(vals) / len(vals), 1) if vals else None
    count = len(vals)
    supabase.table("convocatorias").update({
        "rendimiento_media": media,
        "rendimiento_num_notas": count,
    }).eq("id", convocatoria_id).execute()
    return media, count


@router.get("/partido/{partido_id}", response_model=ConvocatoriaListResponse)
def list_convocatorias_partido(
    partido_id: UUID,
    auth: AuthContext = Depends(require_permission(Permission.CONVOCATORIA_READ)),
):
    """Lista convocatorias de un partido (incluye media y mi nota de rendimiento)."""
    exigir_recurso(get_supabase(), auth, "partido", partido_id)
    supabase = get_supabase()

    response = supabase.table("convocatorias").select(
        "*, jugadores(nombre, apellidos, dorsal, posicion_principal, posiciones_secundarias, foto_url, apodo, es_portero)",
        count="exact"
    ).eq("partido_id", str(partido_id)).order("titular", desc=True).order("dorsal").execute()

    rows = response.data or []
    total = response.count or 0
    conv_ids = [c["id"] for c in rows]

    mi_notas: dict[str, float] = {}
    if conv_ids and auth.user_id:
        mine = supabase.table("rendimiento_notas").select(
            "convocatoria_id, nota"
        ).eq("evaluador_id", str(auth.user_id)).in_("convocatoria_id", conv_ids).execute()
        for n in (mine.data or []):
            mi_notas[n["convocatoria_id"]] = float(n["nota"])

    data = []
    for c in rows:
        payload = {**c, "mi_nota_rendimiento": mi_notas.get(c["id"])}
        data.append(ConvocatoriaResponse(**payload))

    return ConvocatoriaListResponse(
        data=data,
        total=total,
        page=1,
        limit=total or 1,
        pages=1,
    )


@router.get("/jugador/{jugador_id}")
def list_convocatorias_jugador(
    jugador_id: UUID,
    limit: int = Query(20, ge=1, le=100),
    ambito: str = Query(AMBITO_COMPETICION),
    auth: AuthContext = Depends(require_permission(Permission.CONVOCATORIA_READ, directiva=DIRECTIVA_LECTURA_FICHA)),
):
    """Historial de convocatorias de un jugador con estadísticas acumuladas.

    El listado y las cifras siguen el ámbito (competición por defecto):
    en competición no entran los amistosos.
    """
    supabase = get_supabase()
    exigir_lectura(supabase, auth, str(jugador_id))
    ambito_n = normalize_ambito(ambito)

    response = supabase.table("convocatorias").select(
        "*, partidos(fecha, localia, competicion, goles_favor, goles_contra, resultado, rivales(nombre, nombre_corto, escudo_url))"
    ).eq("jugador_id", str(jugador_id)).order("created_at", desc=True).limit(limit).execute()

    # Calcular estadísticas acumuladas
    convocatorias = response.data or []
    para_stats = filtrar_por_ambito(convocatorias, ambito_n)
    medias = [
        float(c["rendimiento_media"])
        for c in para_stats
        if c.get("rendimiento_media") is not None and (c.get("minutos_jugados") or 0) > 0
    ]
    minutos_con_nota = sum(
        (c.get("minutos_jugados") or 0)
        for c in para_stats
        if c.get("rendimiento_media") is not None and (c.get("minutos_jugados") or 0) > 0
    )
    rendimiento_ponderado = None
    if minutos_con_nota > 0:
        rendimiento_ponderado = round(
            sum(
                float(c["rendimiento_media"]) * (c.get("minutos_jugados") or 0)
                for c in para_stats
                if c.get("rendimiento_media") is not None and (c.get("minutos_jugados") or 0) > 0
            ) / minutos_con_nota,
            2,
        )
    stats = {
        "total_convocatorias": len(para_stats),
        "titularidades": sum(1 for c in para_stats if c.get("titular")),
        "minutos_totales": sum(c.get("minutos_jugados", 0) for c in para_stats),
        "goles": sum(c.get("goles", 0) for c in para_stats),
        "asistencias": sum(c.get("asistencias", 0) for c in para_stats),
        "amarillas": sum(1 for c in para_stats if c.get("tarjeta_amarilla")),
        "rojas": sum(1 for c in para_stats if c.get("tarjeta_roja")),
        "rendimiento_medio": round(sum(medias) / len(medias), 2) if medias else None,
        "rendimiento_ponderado_minutos": rendimiento_ponderado,
        "partidos_con_nota": len(medias),
        "ambito": ambito_n,
    }

    return {"data": para_stats, "estadisticas": stats}


@router.get("/equipo/{equipo_id}/resumen", response_model=ResumenEquipoConvocatoriasResponse)
def resumen_convocatorias_equipo(
    equipo_id: UUID,
    limit_racha: int = Query(5, ge=1, le=10),
    ambito: str = Query(AMBITO_COMPETICION),
    auth: AuthContext = Depends(require_permission(Permission.CONVOCATORIA_READ, equipo_id_param="equipo_id")),
):
    """Resumen agregado (minutos, goles, tarjetas, racha) de todos los jugadores de un equipo en una sola query."""
    supabase = get_supabase()
    ambito_n = normalize_ambito(ambito)

    jugadores_res = supabase.table("jugadores").select("id").eq("equipo_id", str(equipo_id)).execute()
    jugador_ids = [j["id"] for j in (jugadores_res.data or [])]
    if not jugador_ids:
        return ResumenEquipoConvocatoriasResponse(data=[])

    response = supabase.table("convocatorias").select(
        "jugador_id, titular, minutos_jugados, goles, asistencias, tarjeta_amarilla, tarjeta_roja, "
        "rendimiento_media, created_at, "
        "partidos(fecha, resultado, competicion)"
    ).in_("jugador_id", jugador_ids).order("created_at", desc=True).execute()

    por_jugador: dict[str, list[dict]] = {}
    for c in response.data:
        por_jugador.setdefault(c["jugador_id"], []).append(c)

    def _fecha_sort_key(c: dict) -> tuple:
        fecha = (c.get("partidos") or {}).get("fecha")
        return (fecha is not None, fecha or "")

    resumenes = []
    for jid in jugador_ids:
        convocatorias = filtrar_por_ambito(por_jugador.get(jid, []), ambito_n)
        convocatorias_ordenadas = sorted(convocatorias, key=_fecha_sort_key, reverse=True)

        racha = []
        for c in convocatorias_ordenadas[:limit_racha]:
            resultado = (c.get("partidos") or {}).get("resultado")
            if resultado == "victoria":
                racha.append("V")
            elif resultado == "empate":
                racha.append("E")
            elif resultado == "derrota":
                racha.append("D")
        racha.reverse()  # más reciente al final
        nota, partidos_con_nota = rendimiento_reciente(convocatorias_ordenadas)
        titularidades, suplencias = cuenta_titular_suplente(convocatorias)

        resumenes.append(JugadorResumenConvocatorias(
            jugador_id=jid,
            total_convocatorias=len(convocatorias),
            titularidades=titularidades,
            suplencias=suplencias,
            partidos_jugados=sum(1 for c in convocatorias if (c.get("minutos_jugados") or 0) > 0),
            minutos_totales=sum(c.get("minutos_jugados", 0) or 0 for c in convocatorias),
            goles=sum(c.get("goles", 0) or 0 for c in convocatorias),
            asistencias=sum(c.get("asistencias", 0) or 0 for c in convocatorias),
            amarillas=sum(1 for c in convocatorias if c.get("tarjeta_amarilla")),
            rojas=sum(1 for c in convocatorias if c.get("tarjeta_roja")),
            racha=racha,
            rendimiento_reciente=nota,
            rendimiento_partidos=partidos_con_nota,
            tendencia_rendimiento=tendencia_rendimiento(convocatorias_ordenadas),
        ))

    return ResumenEquipoConvocatoriasResponse(data=resumenes)


@router.get("/{convocatoria_id}", response_model=ConvocatoriaResponse)
def get_convocatoria(
    convocatoria_id: UUID,
    auth: AuthContext = Depends(require_permission(Permission.CONVOCATORIA_READ)),
):
    """Obtiene una convocatoria por ID."""
    exigir_recurso(get_supabase(), auth, "convocatoria", convocatoria_id)
    supabase = get_supabase()

    response = supabase.table("convocatorias").select(
        "*, jugadores(nombre, apellidos, dorsal, posicion_principal, posiciones_secundarias, apodo, es_portero)"
    ).eq("id", str(convocatoria_id)).single().execute()

    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Convocatoria no encontrada"
        )

    return ConvocatoriaResponse(**response.data)


@router.put("/{convocatoria_id}/rendimiento", response_model=RendimientoNotaResponse)
def upsert_rendimiento_nota(
    convocatoria_id: UUID,
    body: RendimientoNotaUpsert,
    auth: AuthContext = Depends(require_permission(Permission.CONVOCATORIA_UPDATE)),
):
    """
    Upsert de la nota de rendimiento del CT autenticado (1-10).
    Recalcula la media colaborativa de la convocatoria.
    """
    exigir_recurso(get_supabase(), auth, "convocatoria", convocatoria_id)
    supabase = get_supabase()
    if not auth.user_id:
        raise HTTPException(status_code=401, detail="Usuario no autenticado")

    conv = supabase.table("convocatorias").select("id, minutos_jugados").eq(
        "id", str(convocatoria_id)
    ).limit(1).execute()
    if not conv.data:
        raise HTTPException(status_code=404, detail="Convocatoria no encontrada")

    from datetime import datetime, timezone
    nota = round(float(body.nota), 1)
    now_iso = datetime.now(timezone.utc).isoformat()
    # Upsert by unique (convocatoria_id, evaluador_id)
    existing = supabase.table("rendimiento_notas").select("id").eq(
        "convocatoria_id", str(convocatoria_id)
    ).eq("evaluador_id", str(auth.user_id)).limit(1).execute()

    if existing.data:
        supabase.table("rendimiento_notas").update({
            "nota": nota,
            "updated_at": now_iso,
        }).eq("id", existing.data[0]["id"]).execute()
    else:
        supabase.table("rendimiento_notas").insert({
            "convocatoria_id": str(convocatoria_id),
            "evaluador_id": str(auth.user_id),
            "nota": nota,
        }).execute()

    media, count = _recompute_rendimiento_media(supabase, str(convocatoria_id))
    return RendimientoNotaResponse(
        convocatoria_id=convocatoria_id,
        nota=nota,
        rendimiento_media=media,
        rendimiento_num_notas=count,
        mi_nota=nota,
    )


@router.delete("/{convocatoria_id}/rendimiento", response_model=RendimientoNotaResponse)
def delete_rendimiento_nota(
    convocatoria_id: UUID,
    auth: AuthContext = Depends(require_permission(Permission.CONVOCATORIA_UPDATE)),
):
    """Elimina la nota del CT autenticado y recalcula la media."""
    exigir_recurso(get_supabase(), auth, "convocatoria", convocatoria_id)
    supabase = get_supabase()
    if not auth.user_id:
        raise HTTPException(status_code=401, detail="Usuario no autenticado")

    supabase.table("rendimiento_notas").delete().eq(
        "convocatoria_id", str(convocatoria_id)
    ).eq("evaluador_id", str(auth.user_id)).execute()

    media, count = _recompute_rendimiento_media(supabase, str(convocatoria_id))
    return RendimientoNotaResponse(
        convocatoria_id=convocatoria_id,
        nota=0,
        rendimiento_media=media,
        rendimiento_num_notas=count,
        mi_nota=None,
    )


from app.services.medical_availability_service import can_convocar
from app.services.acceso_recurso import exigir_recurso, exigir_recursos


def _assert_jugador_convocable(supabase, jugador_id: str):
    jug = (
        supabase.table("jugadores")
        .select("id, nombre, apellidos, estado, disponibilidad, es_convocable")
        .eq("id", jugador_id)
        .single()
        .execute()
    )
    if not jug.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Jugador no encontrado")
    if not can_convocar(jug.data, permitir_grupo_adaptado=True):
        disp = jug.data.get("disponibilidad") or "?"
        estado = jug.data.get("estado") or "?"
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Jugador no convocable (estado={estado}, disponibilidad={disp}). "
                "Debe estar en pleno o grupo adaptado."
            ),
        )
    return jug.data


@router.post("", response_model=ConvocatoriaResponse, status_code=status.HTTP_201_CREATED)
def create_convocatoria(
    convocatoria: ConvocatoriaCreate,
    auth: AuthContext = Depends(require_permission(Permission.CONVOCATORIA_CREATE)),
):
    """Crea una convocatoria. Un jugador de otro equipo necesita llamamiento si el club lo exige."""
    supabase = get_supabase()

    data = convocatoria.model_dump(mode="json")
    data["partido_id"] = str(data["partido_id"])
    data["jugador_id"] = str(data["jugador_id"])
    partido = contexto_partido(supabase, data["partido_id"], auth.organizacion_id, auth=auth)
    exigir_convocable(
        supabase, auth, data["jugador_id"],
        equipo_destino_id=partido["equipo_id"], fecha=fecha_de(partido), partido_id=data["partido_id"],
    )
    _assert_jugador_convocable(supabase, data["jugador_id"])

    response = supabase.table("convocatorias").insert(data).execute()

    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Error al crear convocatoria"
        )

    return ConvocatoriaResponse(**response.data[0])


@router.post("/batch", status_code=status.HTTP_201_CREATED)
def create_convocatorias_batch(
    convocatorias: list[ConvocatoriaCreate],
    auth: AuthContext = Depends(require_permission(Permission.CONVOCATORIA_CREATE)),
):
    """Crea múltiples convocatorias a la vez (ej: toda la lista de un partido)."""
    supabase = get_supabase()

    if not convocatorias:
        return {"created": 0, "skipped": 0, "rejected": 0, "data": []}

    partido_id = str(convocatorias[0].partido_id)
    partido = contexto_partido(supabase, partido_id, auth.organizacion_id, auth=auth)
    permitidos, _ = filtrar_convocables(
        supabase, auth, [str(c.jugador_id) for c in convocatorias],
        equipo_destino_id=partido["equipo_id"], fecha=fecha_de(partido), partido_id=partido_id,
    )

    # Query existing convocatorias for this partido to avoid duplicate key errors
    existing = supabase.table("convocatorias").select("jugador_id").eq(
        "partido_id", partido_id
    ).execute()
    existing_ids = {row["jugador_id"] for row in (existing.data or [])}

    items = []
    skipped = 0
    rejected = 0
    for c in convocatorias:
        data = c.model_dump(mode="json")
        data["partido_id"] = str(data["partido_id"])
        data["jugador_id"] = str(data["jugador_id"])
        # Todo el lote es de un solo partido; fuera del club o sin llamamiento: rechazado.
        if data["partido_id"] != partido_id or data["jugador_id"] not in permitidos:
            rejected += 1
            continue
        if data["jugador_id"] in existing_ids:
            skipped += 1
            continue
        try:
            _assert_jugador_convocable(supabase, data["jugador_id"])
        except HTTPException:
            rejected += 1
            continue
        items.append(data)

    if not items:
        return {"created": 0, "skipped": skipped, "rejected": rejected, "data": []}

    response = supabase.table("convocatorias").insert(items).execute()

    return {
        "created": len(response.data),
        "skipped": skipped,
        "rejected": rejected,
        "data": response.data,
    }


@router.put("/batch-update")
def batch_update_convocatorias(
    updates: list[dict],
    bg: BackgroundTasks,
    auth: AuthContext = Depends(require_permission(Permission.CONVOCATORIA_UPDATE)),
):
    """Actualiza múltiples convocatorias de una vez (stats de jugadores post-partido)."""
    supabase = get_supabase()

    allowed_fields = {
        "minutos_jugados",
        "goles",
        "asistencias",
        "tarjeta_amarilla",
        "tarjeta_roja",
        "rpe",
        "titular",
        "posicion_asignada",
    }
    results = []
    load_ids: set[str] = set()

    # Las convocatorias que ya no existen (borradas desde otra pestaña o con "Vaciar") se saltan: antes
    # una sola tumbaba el guardado entero con "convocatoria no encontrada". Las de otro club siguen
    # dando 404 en exigir_recursos.
    ids_validos = []
    for item in updates:
        if isinstance(item, dict) and item.get("id"):
            try:
                ids_validos.append(str(UUID(str(item["id"]))))
            except ValueError:
                pass  # un id mal formado sigue siendo 404 más abajo
    saltadas = 0
    if ids_validos:
        existentes = {
            str(r["id"])
            for r in (supabase.table("convocatorias").select("id").in_("id", ids_validos).execute().data or [])
        }
        antes = len(updates)
        updates = [
            item for item in updates
            if not (isinstance(item, dict) and item.get("id") in ids_validos and str(item["id"]) not in existentes)
        ]
        saltadas = antes - len(updates)

    # Todo el lote debe ser del club antes de escribir nada (404 si alguna no lo es).
    exigir_recursos(supabase, auth, "convocatoria", [item.get("id") for item in updates if isinstance(item, dict)])

    for item in updates:
        conv_id = item.get("id")
        if not conv_id:
            continue

        update_data = {}
        for k, v in item.items():
            if k not in allowed_fields:
                continue
            # null borra el puesto del suplente. El resto de null se ignora
            # para no vaciar minutos o goles si el cliente no los manda.
            if k in ("rpe", "posicion_asignada") or v is not None:
                update_data[k] = v
        if not update_data:
            continue

        try:
            response = supabase.table("convocatorias").update(update_data).eq(
                "id", str(conv_id)
            ).execute()
        except Exception as e:
            logger.warning("batch-update convocatoria %s (¿falta columna rpe?): %s", conv_id, e)
            fallback = {k: v for k, v in update_data.items() if k != "rpe"}
            if not fallback:
                continue
            response = supabase.table("convocatorias").update(fallback).eq(
                "id", str(conv_id)
            ).execute()

        if response.data:
            results.append(response.data[0])
            if {"rpe", "minutos_jugados"} & set(update_data):
                load_ids.add(str(conv_id))

    from app.services.rpe_sync import sync_convocatoria_rpe

    # Recalcular carga solo si cambian minutos o RPE. El once (titular/puesto)
    # no debe lanzar un recálculo por jugador: eso satura Supabase y el
    # guardado acaba en 403.
    seen: set[str] = set()
    for item in results:
        jid = item.get("jugador_id")
        if str(item.get("id")) in load_ids and (item.get("rpe") is not None or "rpe" in (item or {})):
            try:
                sync_convocatoria_rpe(supabase, item)
            except Exception as e:
                logger.warning("sync RPE partido %s: %s", jid, e)
        if jid and jid not in seen and str(item.get("id")) in load_ids:
            seen.add(jid)
            bg.add_task(_recalc_jugador, supabase, jid)

    return {"updated": len(results), "skipped": saltadas, "data": results}


@router.put("/{convocatoria_id}", response_model=ConvocatoriaResponse)
def update_convocatoria(
    convocatoria_id: UUID,
    convocatoria: ConvocatoriaUpdate,
    bg: BackgroundTasks,
    auth: AuthContext = Depends(require_permission(Permission.CONVOCATORIA_UPDATE)),
):
    """Actualiza una convocatoria (ej: registrar estadísticas post-partido)."""
    exigir_recurso(get_supabase(), auth, "convocatoria", convocatoria_id)
    supabase = get_supabase()

    existing = supabase.table("convocatorias").select("*").eq(
        "id", str(convocatoria_id)
    ).single().execute()

    if not existing.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Convocatoria no encontrada"
        )

    update_data = convocatoria.model_dump(exclude_unset=True, mode="json")

    if not update_data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No hay datos para actualizar"
        )

    try:
        response = supabase.table("convocatorias").update(update_data).eq(
            "id", str(convocatoria_id)
        ).execute()
    except Exception:
        fallback = {k: v for k, v in update_data.items() if k != "rpe"}
        response = supabase.table("convocatorias").update(fallback).eq(
            "id", str(convocatoria_id)
        ).execute()

    row = response.data[0] if response.data else {**existing.data, **update_data}
    if "rpe" in update_data or row.get("rpe") is not None:
        try:
            from app.services.rpe_sync import sync_convocatoria_rpe
            sync_convocatoria_rpe(supabase, row)
        except Exception as e:
            logger.warning("sync RPE partido: %s", e)
    if row.get("jugador_id") and {"rpe", "minutos_jugados"} & set(update_data):
        bg.add_task(_recalc_jugador, supabase, row["jugador_id"])

    return ConvocatoriaResponse(**row)


@router.delete("/{convocatoria_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_convocatoria(
    convocatoria_id: UUID,
    auth: AuthContext = Depends(require_permission(Permission.CONVOCATORIA_CREATE)),
):
    """Elimina una convocatoria."""
    exigir_recurso(get_supabase(), auth, "convocatoria", convocatoria_id)
    supabase = get_supabase()

    supabase.table("convocatorias").delete().eq(
        "id", str(convocatoria_id)
    ).execute()

    return None


@router.delete("/partido/{partido_id}", status_code=status.HTTP_204_NO_CONTENT)
def clear_convocatoria_partido(
    partido_id: UUID,
    auth: AuthContext = Depends(require_permission(Permission.CONVOCATORIA_CREATE)),
):
    """Vacía la convocatoria de un partido (por si se convocó sobre el partido equivocado)."""
    exigir_recurso(get_supabase(), auth, "partido", partido_id)
    supabase = get_supabase()
    supabase.table("convocatorias").delete().eq("partido_id", str(partido_id)).execute()
    return None


@router.get("/partido/{partido_id}/pdf")
async def generate_convocatoria_pdf(
    partido_id: UUID,
    auth: AuthContext = Depends(require_permission(Permission.EXPORT_DATA)),
):
    """Genera un PDF de la convocatoria del partido."""
    exigir_recurso(get_supabase(), auth, "partido", partido_id)
    from app.services.pdf_service import generate_convocatoria_pdf as gen_pdf

    supabase = get_supabase()

    # Obtener partido con rival y equipo
    partido_resp = supabase.table("partidos").select(
        "*, rivales(*), equipos(*, organizaciones(*))"
    ).eq("id", str(partido_id)).single().execute()

    if not partido_resp.data:
        raise HTTPException(status_code=404, detail="Partido no encontrado")

    partido = partido_resp.data
    rival = partido.pop("rivales", {}) or {}
    equipo = partido.pop("equipos", {}) or {}
    organizacion = equipo.pop("organizaciones", {}) or {}

    # Obtener convocatoria con jugadores
    conv_resp = supabase.table("convocatorias").select(
        "*, jugadores(nombre, apellidos, dorsal, posicion_principal, posiciones_secundarias, apodo, es_portero)"
    ).eq("partido_id", str(partido_id)).order("dorsal").execute()

    pdf_bytes = await gen_pdf(
        partido=partido,
        rival=rival,
        convocatoria=conv_resp.data or [],
        organizacion=organizacion,
        equipo_nombre=equipo.get("nombre", ""),
        equipo_categoria=equipo.get("categoria", ""),
    )

    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="convocatoria_{partido_id}.pdf"'
        },
    )

"""Acceso a un registro del club direccionado por su id (sesión, partido, rival, vídeo...).

Regla única para toda la API: antes de leer o tocar un registro por id se resuelve su
organización subiendo por sus padres (registro -> equipo/jugador/otro registro ->
organización). Si no existe o es de otra organización: 404, sin revelar cuál de las dos;
el intento contra otro club queda en ``audit_log`` como ``acceso_denegado``.

Los registros ligados a un jugador (RPE, médico, nutrición...) pasan además por
``exigir_lectura`` / ``exigir_gestion`` de ``acceso_jugador`` sobre su ``jugador_id``.
"""

from __future__ import annotations

from dataclasses import dataclass
from types import SimpleNamespace
from datetime import date
from typing import Optional
from uuid import UUID

from fastapi import HTTPException, status

from app.services.acceso_jugador import (
    MOTIVO_NO_EXISTE,
    MOTIVO_OTRA_ORGANIZACION,
    _no_encontrado as _no_encontrado_jugador,
    auditar,
    auditar_acceso_plataforma,
    cargar_jugador_en_org,
    es_superadmin,
    exigir_gestion,
    exigir_lectura,
    filas,
    org_de_equipo,
)

ORGANIZACION = "organizacion"
EQUIPO = "equipo"
JUGADOR = "jugador"


@dataclass(frozen=True)
class Recurso:
    tabla: str
    detalle: str
    # (tipo del padre, columna) en orden de preferencia; se usa el primero con valor.
    padres: tuple[tuple[str, str], ...]


def _r(tabla: str, detalle: str, *padres: tuple[str, str]) -> Recurso:
    return Recurso(tabla, detalle, padres)


RECURSOS: dict[str, Recurso] = {
    # Colgados de un equipo
    "sesion": _r("sesiones", "Sesión no encontrada", (EQUIPO, "equipo_id")),
    "partido": _r("partidos", "Partido no encontrado", (EQUIPO, "equipo_id")),
    "microciclo": _r("microciclos", "Microciclo no encontrado", (EQUIPO, "equipo_id")),
    "alerta": _r("alertas", "Alerta no encontrada", (EQUIPO, "equipo_id")),
    # Canal del club (sin equipo) por organización; conversaciones de equipo por su equipo.
    "conversacion": _r("conversaciones", "Conversación no encontrada", (ORGANIZACION, "organizacion_id"), (EQUIPO, "equipo_id")),
    "competicion": _r("rfef_competiciones", "Competición no encontrada", (EQUIPO, "equipo_id")),
    "descanso": _r("descansos", "Descanso no encontrado", (EQUIPO, "equipo_id")),
    "portero_tarea": _r("portero_tareas", "Tarea de portero no encontrada", (EQUIPO, "equipo_id")),
    "revision_pack": _r("revision_packs", "Pack de revisión no encontrado", (EQUIPO, "equipo_id")),
    "revision_clip": _r("revision_clips", "Clip no encontrado", (EQUIPO, "equipo_id"), ("revision_pack", "pack_id")),
    "video_tag_category": _r("video_tag_categories", "Categoría no encontrada", (EQUIPO, "equipo_id")),
    "video": _r("videos_partido", "Video no encontrado", (EQUIPO, "equipo_id"), ("partido", "partido_id")),
    "video_playlist": _r("video_playlists", "Playlist no encontrada", (EQUIPO, "equipo_id")),
    "tactical_board": _r("tactical_boards", "Pizarra no encontrada", (EQUIPO, "equipo_id")),
    "game_model": _r("game_models", "Modelo de juego no encontrado", (EQUIPO, "equipo_id")),
    "staff_post": _r("staff_posts", "Publicación no encontrada", (EQUIPO, "equipo_id")),
    "biblioteca_corte": _r("biblioteca_cortes", "Recorte no encontrado", (EQUIPO, "equipo_id")),
    "video_anotacion": _r("video_anotaciones", "Anotación no encontrada", (EQUIPO, "equipo_id")),
    "plantilla_nutricional": _r("plantillas_nutricionales", "Plantilla no encontrada", (EQUIPO, "equipo_id")),
    "abp_jugada": _r("abp_jugadas", "Jugada no encontrada", (ORGANIZACION, "organizacion_id"), (EQUIPO, "equipo_id")),
    # Colgados de la organización
    "rival": _r("rivales", "Rival no encontrado", (ORGANIZACION, "organizacion_id")),
    "tarea": _r("tareas", "Tarea no encontrada", (ORGANIZACION, "organizacion_id"), (EQUIPO, "equipo_id")),
    "usuario": _r("usuarios", "Usuario no encontrado", (ORGANIZACION, "organizacion_id")),
    "documento_kb": _r("documentos_kb", "Documento no encontrado", (ORGANIZACION, "organizacion_id")),
    "rival_informe": _r("rival_informes", "Informe no encontrado", (ORGANIZACION, "organizacion_id"), ("rival", "rival_id")),
    # Colgados de otro registro
    "convocatoria": _r("convocatorias", "Convocatoria no encontrada", ("partido", "partido_id")),
    "plan_partido": _r("planes_partido", "Plan de partido no encontrado", ("partido", "partido_id"), ("microciclo", "microciclo_id")),
    "informe_rival": _r("informes_rival", "Informe no encontrado", ("rival", "rival_id"), ("partido", "partido_id")),
    "mensaje": _r("mensajes", "Mensaje no encontrado", ("conversacion", "conversacion_id")),
    "jornada": _r("rfef_jornadas", "Jornada no encontrada", ("competicion", "competicion_id")),
    "sesion_tarea": _r("sesion_tareas", "Tarea de sesión no encontrada", ("sesion", "sesion_id")),
    "asistencia": _r("asistencias_sesion", "Asistencia no encontrada", ("sesion", "sesion_id")),
    "abp_partido_jugada": _r("abp_partido_jugadas", "Jugada no encontrada", ("partido", "partido_id")),
    "abp_rival_jugada": _r("abp_rival_jugadas", "Jugada no encontrada", (ORGANIZACION, "organizacion_id"), ("rival", "rival_id")),
    "abp_sesion_jugada": _r("abp_sesion_jugadas", "Jugada no encontrada", ("sesion", "sesion_id")),
    "revision_folder": _r("revision_folders", "Carpeta no encontrada", ("revision_pack", "pack_id")),
    "revision_clip_link": _r("revision_clip_links", "Enlace no encontrado", ("revision_clip", "clip_id")),
    "video_tag_descriptor": _r("video_tag_descriptors", "Descriptor no encontrado", ("video_tag_category", "category_id")),
    "video_tag": _r("video_tags", "Tag no encontrado", ("video", "video_id")),
    "video_playlist_item": _r("video_playlist_items", "Elemento no encontrado", ("video_playlist", "playlist_id")),
    "tactical_board_frame": _r("tactical_board_frames", "Frame no encontrado", ("tactical_board", "board_id")),
    "plan_individual_medicion": _r("plan_individual_mediciones", "Medición no encontrada", ("plan_individual", "entrada_id")),
    "plan_individual_corte": _r("plan_individual_cortes", "Corte no encontrado", ("plan_individual", "entrada_id")),
    # Ligados a un jugador (además se aplica exigir_lectura / exigir_gestion)
    "registro_rpe": _r("registros_rpe", "Registro no encontrado", (JUGADOR, "jugador_id")),
    "registro_medico": _r("registros_medicos", "Registro médico no encontrado", (JUGADOR, "jugador_id"), (EQUIPO, "equipo_id")),
    "prueba_medica": _r("pruebas_medicas", "Prueba no encontrada", (JUGADOR, "jugador_id"), ("registro_medico", "registro_medico_id")),
    "tratamiento": _r("tratamiento_diario", "Entrada no encontrada", (JUGADOR, "jugador_id"), ("registro_medico", "registro_medico_id")),
    "evaluacion": _r("jugador_evaluaciones", "Evaluación no encontrada", (JUGADOR, "jugador_id")),
    "perfil_nutricional": _r("perfiles_nutricionales", "Perfil no encontrado", (JUGADOR, "jugador_id")),
    "plan_nutricional": _r("planes_nutricionales_dia", "Plan no encontrado", (JUGADOR, "jugador_id"), (EQUIPO, "equipo_id")),
    "suplemento": _r("suplementacion_jugador", "Suplemento no encontrado", (JUGADOR, "jugador_id")),
    "composicion": _r("composicion_corporal", "Registro no encontrado", (JUGADOR, "jugador_id")),
    "entrenamiento_margen": _r("entrenamientos_margen", "Entrenamiento no encontrado", (JUGADOR, "jugador_id"), ("sesion", "sesion_id")),
    "plan_individual": _r("plan_individual_entradas", "Entrada no encontrada", (JUGADOR, "jugador_id"), (EQUIPO, "equipo_id")),
}


def _uuid_valido(valor) -> bool:
    try:
        UUID(str(valor))
        return True
    except (TypeError, ValueError, AttributeError):
        return False


def _fila(supabase, tabla: str, recurso_id) -> Optional[dict]:
    if not recurso_id or not _uuid_valido(recurso_id):
        return None
    rows = filas(supabase.table(tabla).select("*").eq("id", str(recurso_id)).limit(1).execute())
    return rows[0] if rows else None


def _org_de_equipo(supabase, equipo_id) -> Optional[str]:
    return org_de_equipo(supabase, equipo_id)  # misma caché equipo -> organización


def _org_de_jugador(supabase, jugador_id) -> Optional[str]:
    fila = _fila(supabase, "jugadores", jugador_id)
    return _org_de_equipo(supabase, fila.get("equipo_id")) if fila else None


def organizacion_de(supabase, tipo: str, fila: dict, _profundidad: int = 0) -> Optional[str]:
    """Organización dueña de ``fila`` (o None si no se puede resolver)."""
    if _profundidad > 4:
        return None
    for padre, columna in RECURSOS[tipo].padres:
        valor = fila.get(columna)
        if not valor:
            continue
        if padre == ORGANIZACION:
            return str(valor)
        if padre == EQUIPO:
            return _org_de_equipo(supabase, valor)
        if padre == JUGADOR:
            return _org_de_jugador(supabase, valor)
        fila_padre = _fila(supabase, RECURSOS[padre].tabla, valor)
        return organizacion_de(supabase, padre, fila_padre, _profundidad + 1) if fila_padre else None
    return None


def _no_encontrado(supabase, auth, tipo: str, recurso_id, motivo: str):
    if motivo == MOTIVO_OTRA_ORGANIZACION:
        auditar(
            supabase, auth, accion="acceso_denegado", entidad_tipo=tipo, entidad_id=recurso_id,
            datos={"motivo": motivo}, severidad="warning", resultado="denegado",
        )
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=RECURSOS[tipo].detalle)


def _contexto(auth):
    """Acepta AuthContext o UsuarioResponse (rutas con ``get_current_user``)."""
    if hasattr(auth, "user_id"):
        return auth
    return SimpleNamespace(
        user=auth, user_id=str(auth.id),
        organizacion_id=str(auth.organizacion_id) if auth.organizacion_id else None,
    )


def exigir_recurso(supabase, auth, tipo: str, recurso_id) -> dict:
    """Fila del registro si es de la organización del usuario; si no, 404 (auditado si es de otro club)."""
    auth = _contexto(auth)
    fila = _fila(supabase, RECURSOS[tipo].tabla, recurso_id)
    if fila is None:
        _no_encontrado(supabase, auth, tipo, recurso_id, MOTIVO_NO_EXISTE)
    org = organizacion_de(supabase, tipo, fila)
    if es_superadmin(auth):
        # Dueño de la plataforma: acceso entre clubes como antes, pero auditado.
        auditar_acceso_plataforma(supabase, auth, entidad_tipo=tipo, entidad_id=str(recurso_id), org_recurso=org)
        return fila
    if not org or not auth.organizacion_id or org != str(auth.organizacion_id):
        _no_encontrado(supabase, auth, tipo, str(recurso_id), MOTIVO_OTRA_ORGANIZACION)
    return fila


def _orgs_de_equipos(supabase, equipo_ids) -> dict[str, str]:
    ids = sorted({str(e) for e in equipo_ids if e and _uuid_valido(e)})
    if not ids:
        return {}
    return {
        str(e["id"]): str(e["organizacion_id"])
        for e in filas(supabase.table("equipos").select("id, organizacion_id").in_("id", ids).execute())
        if e.get("organizacion_id")
    }


def organizaciones_de_lote(supabase, tipo: str, filas_tipo: list[dict], _profundidad: int = 0) -> dict[str, Optional[str]]:
    """Como ``organizacion_de`` para muchas filas del mismo tipo: unas pocas consultas por nivel."""
    resultado: dict[str, Optional[str]] = {}
    if _profundidad > 4:
        return {str(f.get("id")): None for f in filas_tipo}
    grupos: dict[str, dict[str, list[str]]] = {}  # padre -> valor -> ids de fila
    for fila in filas_tipo:
        fid = str(fila.get("id"))
        resultado[fid] = None
        for padre, columna in RECURSOS[tipo].padres:
            valor = fila.get(columna)
            if valor:
                grupos.setdefault(padre, {}).setdefault(str(valor), []).append(fid)
                break
    for padre, por_valor in grupos.items():
        if padre == ORGANIZACION:
            org_de = {v: v for v in por_valor}
        elif padre == EQUIPO:
            org_de = _orgs_de_equipos(supabase, por_valor)
        elif padre == JUGADOR:
            ids = [v for v in por_valor if _uuid_valido(v)]
            jugadores = filas(supabase.table("jugadores").select("id, equipo_id").in_("id", ids).execute()) if ids else []
            orgs = _orgs_de_equipos(supabase, [j.get("equipo_id") for j in jugadores])
            org_de = {str(j["id"]): orgs.get(str(j.get("equipo_id"))) for j in jugadores}
        else:
            ids = [v for v in por_valor if _uuid_valido(v)]
            padres = filas(supabase.table(RECURSOS[padre].tabla).select("*").in_("id", ids).execute()) if ids else []
            org_de = organizaciones_de_lote(supabase, padre, padres, _profundidad + 1)
        for valor, fids in por_valor.items():
            for fid in fids:
                resultado[fid] = org_de.get(valor)
    return resultado


def exigir_recursos(supabase, auth, tipo: str, recurso_ids) -> dict[str, dict]:
    """Versión por lotes de ``exigir_recurso``: si uno falta o es de otro club, 404 para todo el lote."""
    auth = _contexto(auth)
    ids = list(dict.fromkeys(str(r) for r in recurso_ids if r))
    if not ids:
        return {}
    for rid in ids:
        if not _uuid_valido(rid):
            _no_encontrado(supabase, auth, tipo, rid, MOTIVO_NO_EXISTE)
    por_id = {
        str(f["id"]): f
        for f in filas(supabase.table(RECURSOS[tipo].tabla).select("*").in_("id", ids).execute())
    }
    for rid in ids:
        if rid not in por_id:
            _no_encontrado(supabase, auth, tipo, rid, MOTIVO_NO_EXISTE)
    orgs = organizaciones_de_lote(supabase, tipo, list(por_id.values()))
    superadmin = es_superadmin(auth)
    for rid in ids:
        org = orgs.get(rid)
        if superadmin:
            auditar_acceso_plataforma(supabase, auth, entidad_tipo=tipo, entidad_id=rid, org_recurso=org)
        elif not org or not auth.organizacion_id or org != str(auth.organizacion_id):
            _no_encontrado(supabase, auth, tipo, rid, MOTIVO_OTRA_ORGANIZACION)
    return por_id


def exigir_recurso_jugador(supabase, auth, tipo: str, recurso_id, *, gestion: bool = False,
                           fecha: Optional[date] = None) -> dict:
    """Como ``exigir_recurso`` y, si el registro es de un jugador, ``exigir_gestion``/``exigir_lectura``."""
    auth = _contexto(auth)
    fila = exigir_recurso(supabase, auth, tipo, recurso_id)
    jugador_id = fila.get("jugador_id")
    if jugador_id:
        if gestion:
            exigir_gestion(supabase, auth, str(jugador_id))
        else:
            exigir_lectura(supabase, auth, str(jugador_id), fecha=fecha)
    return fila


def exigir_referencias(supabase, auth, **refs) -> None:
    """Ids de otros registros que llegan en el cuerpo (``partido=..., sesion=...``): mismos 404."""
    for tipo, recurso_id in refs.items():
        if not recurso_id:
            continue
        if tipo == JUGADOR:
            auth = _contexto(auth)
            jugador, fallo = cargar_jugador_en_org(supabase, str(recurso_id), auth.organizacion_id, auth=auth)
            if jugador is None:
                _no_encontrado_jugador(supabase, auth, str(recurso_id), fallo)
            continue
        exigir_recurso(supabase, auth, tipo, recurso_id)


def _exigir_jugadores_en_org(supabase, auth, jugador_ids) -> None:
    ids = list(dict.fromkeys(str(j) for j in jugador_ids if j))
    if not ids:
        return
    for jid in ids:
        if not _uuid_valido(jid):
            _no_encontrado_jugador(supabase, auth, jid, MOTIVO_NO_EXISTE)
    jugadores = {
        str(j["id"]): j
        for j in filas(supabase.table("jugadores").select("id, equipo_id").in_("id", ids).execute())
    }
    orgs = _orgs_de_equipos(supabase, [j.get("equipo_id") for j in jugadores.values()])
    superadmin = es_superadmin(auth)
    for jid in ids:
        jugador = jugadores.get(jid)
        if jugador is None:
            _no_encontrado_jugador(supabase, auth, jid, MOTIVO_NO_EXISTE)
        org = orgs.get(str(jugador.get("equipo_id")))
        if superadmin:
            auditar_acceso_plataforma(supabase, auth, entidad_tipo=JUGADOR, entidad_id=jid, org_recurso=org)
        elif not org or not auth.organizacion_id or org != str(auth.organizacion_id):
            _no_encontrado_jugador(supabase, auth, jid, MOTIVO_OTRA_ORGANIZACION)


def exigir_referencias_lote(supabase, auth, **refs) -> None:
    """``exigir_referencias`` para listas de ids (``jugador=[...], video_tag_category=[...]``).

    Mismos 404 que la versión individual, con un número constante de consultas por tipo.
    """
    auth = _contexto(auth)
    for tipo, recurso_ids in refs.items():
        ids = [r for r in (recurso_ids or []) if r]
        if not ids:
            continue
        if tipo == JUGADOR:
            _exigir_jugadores_en_org(supabase, auth, ids)
        else:
            exigir_recursos(supabase, auth, tipo, ids)


def exigir_nuevo_jugador(supabase, auth, fila: dict, cambios: dict) -> None:
    """Un PUT que mueve el registro a otro jugador también necesita gestionar al jugador destino."""
    auth = _contexto(auth)
    nuevo = cambios.get("jugador_id")
    if nuevo and str(nuevo) != str(fila.get("jugador_id")):
        exigir_gestion(supabase, auth, str(nuevo))

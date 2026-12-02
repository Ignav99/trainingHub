"""Quién puede leer, gestionar o convocar a un jugador del club.

Orden fijo (el primero que decide, gana):
1. El jugador existe y su equipo es de la organización del usuario. Si no: 404.
   Nunca se revela si un jugador de otro club existe.
2. Directiva del club (roles de club): acceso completo.
3. Organización sin ``config.llamamientos_obligatorios``: modo heredado, cualquier
   staff del club lee y convoca (comportamiento anterior a la Fase 1).
4. Staff del equipo principal actual (lee y gestiona) o de un equipo en el que
   estuvo otra temporada (solo lee).
5. Llamamiento aceptado hacia un equipo del usuario que cubre la fecha (solo lee y convoca).
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import date
from typing import Iterable, Optional
from uuid import UUID

from fastapi import HTTPException, status

from app.services import reglas_convocatoria

logger = logging.getLogger(__name__)

ROLES_CLUB = frozenset({
    "administrador_club", "coordinador_club", "presidente",
    "director_deportivo", "secretario", "admin", "superadmin_plataforma",
})
ROLES_NO_STAFF = frozenset({"jugador", "tutor"})
# Dueño de la plataforma: conserva el acceso entre clubes por id (auditado). El rol heredado
# ``admin`` NO lo es: es directiva de su propio club.
ROL_SUPERADMIN = "superadmin_plataforma"
# Sin valor propio en el CHECK de audit_log.accion: se reutiliza uno permitido y el motivo
# ("superadmin_plataforma") va en datos_nuevos.
ACCION_ACCESO_PLATAFORMA = "ver_ficha_llamamiento"
MOTIVO_SUPERADMIN = "superadmin_plataforma"

MOTIVO_NO_EXISTE = "no_existe"
MOTIVO_OTRA_ORGANIZACION = "otra_organizacion"
MOTIVO_CLUB = "club"
MOTIVO_HEREDADO = "modo_heredado"
MOTIVO_EQUIPO = "equipo_principal"
MOTIVO_HISTORICO = "equipo_otra_temporada"
MOTIVO_LLAMAMIENTO = "llamamiento"
MOTIVO_SIN_ACCESO = "sin_acceso"
MOTIVO_SIN_REGLA = "sin_regla"

_MOTIVOS_404 = (MOTIVO_NO_EXISTE, MOTIVO_OTRA_ORGANIZACION)
_MOTIVOS_GESTION = (MOTIVO_CLUB, MOTIVO_HEREDADO, MOTIVO_EQUIPO)

DETALLE_NO_ENCONTRADO = "Jugador no encontrado"
DETALLE_SIN_LECTURA = (
    "Este jugador es de otro equipo del club. Pide un llamamiento a su equipo para ver su ficha."
)
DETALLE_SIN_GESTION = "Solo el cuerpo técnico de su equipo o la directiva pueden modificar este jugador."
DETALLE_SIN_CONVOCATORIA = (
    "Para convocar a un jugador de otro equipo necesitas un llamamiento aceptado que cubra esa fecha."
)


@dataclass(frozen=True)
class Acceso:
    permitido: bool
    motivo: str
    jugador: Optional[dict] = None
    llamamiento_id: Optional[str] = None

    @property
    def es_llamamiento(self) -> bool:
        return self.motivo == MOTIVO_LLAMAMIENTO


def filas(resp) -> list[dict]:
    """Normaliza la respuesta de supabase-py (None, dict o lista) a lista."""
    if resp is None:
        return []
    data = getattr(resp, "data", None)
    if data is None:
        return []
    return data if isinstance(data, list) else [data]


def rol_de(auth) -> str:
    rol = getattr(getattr(auth, "user", None), "rol", None)
    return str(getattr(rol, "value", rol) or "")


def es_directiva(auth) -> bool:
    return rol_de(auth) in ROLES_CLUB


def es_superadmin(auth) -> bool:
    return auth is not None and rol_de(auth) == ROL_SUPERADMIN


def _uuid_valido(valor) -> bool:
    try:
        UUID(str(valor))
        return True
    except (TypeError, ValueError, AttributeError):
        return False


def _caches():
    """Cachés en proceso (equipo -> organización y config por organización); off bajo pytest."""
    from app.security.auth_cache import cache_enabled
    from app.security.dependencies import _equipo_org_cache, _llamamientos_cache

    if not cache_enabled():
        return None, None
    return _equipo_org_cache, _llamamientos_cache


def org_de_equipo(supabase, equipo_id) -> Optional[str]:
    """Organización de un equipo (cacheada: un equipo nunca cambia de club)."""
    if not equipo_id or not _uuid_valido(equipo_id):
        return None  # en Postgres un id mal formado rompería la consulta (500)
    cache, _ = _caches()
    if cache is not None:
        org = cache.get(str(equipo_id))
        if org:
            return org
    rows = filas(
        supabase.table("equipos").select("id, organizacion_id").eq("id", str(equipo_id)).limit(1).execute()
    )
    org = str(rows[0]["organizacion_id"]) if rows and rows[0].get("organizacion_id") else None
    if org and cache is not None:
        cache.set(str(equipo_id), org)
    return org


def auditar_acceso_plataforma(supabase, auth, *, entidad_tipo: str, entidad_id, org_recurso) -> None:
    """El superadmin entra en un registro de un club que no es el suyo: queda en audit_log."""
    if org_recurso and auth.organizacion_id and str(org_recurso) == str(auth.organizacion_id):
        return
    auditar(
        supabase, auth, accion=ACCION_ACCESO_PLATAFORMA, entidad_tipo=entidad_tipo, entidad_id=entidad_id,
        datos={"motivo": MOTIVO_SUPERADMIN, "organizacion_recurso": org_recurso}, severidad="warning",
    )


def fecha_de(fila: dict) -> date:
    valor = fila.get("fecha")
    return date.fromisoformat(str(valor)[:10]) if valor else date.today()


def _equipo(supabase, equipo_id) -> Optional[dict]:
    if not equipo_id or not _uuid_valido(equipo_id):
        return None  # en Postgres un id mal formado rompería la consulta (500)
    rows = filas(supabase.table("equipos").select("*").eq("id", str(equipo_id)).limit(1).execute())
    if rows and rows[0].get("organizacion_id"):
        cache, _ = _caches()
        if cache is not None:
            cache.set(str(equipo_id), str(rows[0]["organizacion_id"]))
    return rows[0] if rows else None


def equipo_en_org(supabase, equipo_id, organizacion_id) -> Optional[dict]:
    if not equipo_id or not organizacion_id or not _uuid_valido(equipo_id):
        return None
    cache, _ = _caches()
    conocida = cache.get(str(equipo_id)) if cache is not None else None
    if conocida and conocida != str(organizacion_id):
        return None  # de otro club según la caché: ni se consulta
    equipo = _equipo(supabase, equipo_id)
    if not equipo or str(equipo.get("organizacion_id")) != str(organizacion_id):
        return None
    return equipo


def cargar_jugador_en_org(supabase, jugador_id, organizacion_id, *, auth=None) -> tuple[Optional[dict], str]:
    """Jugador si es de la organización; ``auth`` superadmin de plataforma: de cualquier club (auditado)."""
    if not _uuid_valido(jugador_id):
        return None, MOTIVO_NO_EXISTE
    rows = filas(supabase.table("jugadores").select("*").eq("id", str(jugador_id)).limit(1).execute())
    if not rows:
        return None, MOTIVO_NO_EXISTE
    jugador = rows[0]
    org = org_de_equipo(supabase, jugador.get("equipo_id"))
    if es_superadmin(auth):
        auditar_acceso_plataforma(supabase, auth, entidad_tipo="jugador", entidad_id=jugador_id, org_recurso=org)
        return jugador, ""
    if not org or not organizacion_id or org != str(organizacion_id):
        return None, MOTIVO_OTRA_ORGANIZACION
    return jugador, ""


def equipos_staff(supabase, user_id) -> set[str]:
    rows = filas(
        supabase.table("usuarios_equipos").select("equipo_id, rol_en_equipo")
        .eq("usuario_id", str(user_id)).execute()
    )
    return {
        str(r["equipo_id"]) for r in rows
        if r.get("equipo_id") and r.get("rol_en_equipo") not in ROLES_NO_STAFF
    }


def llamamientos_obligatorios(supabase, organizacion_id) -> bool:
    """Flag ``config.llamamientos_obligatorios`` (cacheado por organización, TTL corto)."""
    if not organizacion_id:
        return False
    _, cache = _caches()
    if cache is not None:
        valor = cache.get(str(organizacion_id))
        if valor is not None:
            return valor
    try:
        rows = filas(
            supabase.table("organizaciones").select("config")
            .eq("id", str(organizacion_id)).limit(1).execute()
        )
    except Exception:
        logger.warning("No se pudo leer la config de la organización %s", organizacion_id, exc_info=True)
        return False  # sin cachear: el siguiente request lo reintenta
    config = (rows[0].get("config") if rows else None) or {}
    valor = bool(config.get("llamamientos_obligatorios"))
    if cache is not None:
        cache.set(str(organizacion_id), valor)
    return valor


def equipos_historicos(supabase, jugador_id) -> set[str]:
    try:
        rows = filas(
            supabase.table("jugador_equipo_temporada").select("equipo_id")
            .eq("jugador_id", str(jugador_id)).execute()
        )
    except Exception:
        logger.warning("jugador_equipo_temporada no disponible (¿migración 094?)", exc_info=True)
        return set()
    return {str(r["equipo_id"]) for r in rows if r.get("equipo_id")}


def llamamientos_aceptados(supabase, *, equipos_destino: Iterable, fecha: date, jugador_ids=None) -> list[dict]:
    destinos = sorted({str(e) for e in equipos_destino if e})
    if not destinos:
        return []
    dia = fecha.isoformat()
    try:
        query = (
            supabase.table("llamamientos_jugador").select("*")
            .eq("estado", "aceptado").in_("equipo_destino_id", destinos)
            .lte("fecha_desde", dia).gte("fecha_hasta", dia)
        )
        if jugador_ids is not None:
            query = query.in_("jugador_id", [str(j) for j in jugador_ids])
        return filas(query.execute())
    except Exception:
        logger.warning("llamamientos_jugador no disponible (¿migración 094?)", exc_info=True)
        return []


def cubre(fila: dict, sesion_id=None, partido_id=None) -> bool:
    """Un llamamiento por periodo cubre todo; uno de sesión/partido solo cubre ese evento."""
    tipo = fila.get("tipo")
    if tipo == "periodo":
        return True
    if sesion_id is None and partido_id is None:
        return True
    if tipo == "sesion":
        return sesion_id is not None and str(fila.get("sesion_id")) == str(sesion_id)
    if tipo == "partido":
        return partido_id is not None and str(fila.get("partido_id")) == str(partido_id)
    return False


def llamamiento_vigente(supabase, *, jugador_id, equipos_destino, fecha: date, sesion_id=None, partido_id=None) -> Optional[dict]:
    for fila in llamamientos_aceptados(supabase, equipos_destino=equipos_destino, fecha=fecha, jugador_ids=[jugador_id]):
        if cubre(fila, sesion_id, partido_id):
            return fila
    return None


def resolver_acceso(supabase, auth, jugador_id, *, fecha: Optional[date] = None) -> Acceso:
    jugador, fallo = cargar_jugador_en_org(supabase, jugador_id, auth.organizacion_id, auth=auth)
    if jugador is None:
        return Acceso(False, fallo)
    if es_directiva(auth):
        return Acceso(True, MOTIVO_CLUB, jugador)
    if not llamamientos_obligatorios(supabase, auth.organizacion_id):
        return Acceso(True, MOTIVO_HEREDADO, jugador)
    mis_equipos = equipos_staff(supabase, auth.user_id)
    if str(jugador.get("equipo_id")) in mis_equipos:
        return Acceso(True, MOTIVO_EQUIPO, jugador)
    if mis_equipos & equipos_historicos(supabase, jugador_id):
        return Acceso(True, MOTIVO_HISTORICO, jugador)
    vigente = llamamiento_vigente(
        supabase, jugador_id=jugador_id, equipos_destino=mis_equipos, fecha=fecha or date.today(),
    )
    if vigente:
        return Acceso(True, MOTIVO_LLAMAMIENTO, jugador, str(vigente["id"]))
    return Acceso(False, MOTIVO_SIN_ACCESO, jugador)


def auditar(supabase, auth, *, accion: str, entidad_tipo: str, entidad_id=None, datos: Optional[dict] = None,
            severidad: str = "info", resultado: str = "exito", equipo_id=None) -> None:
    registro = {
        "usuario_id": auth.user_id,
        "accion": accion,
        "entidad_tipo": entidad_tipo,
        "severidad": severidad,
        "resultado": resultado,
    }
    if auth.organizacion_id:
        registro["organizacion_id"] = str(auth.organizacion_id)
    if entidad_id:
        registro["entidad_id"] = str(entidad_id)
    if datos:
        registro["datos_nuevos"] = datos
    if equipo_id:
        registro["equipo_id"] = str(equipo_id)
    try:
        supabase.table("audit_log").insert(registro).execute()
    except Exception:
        logger.error("No se pudo escribir audit_log (%s %s)", accion, entidad_id, exc_info=True)


def _denegar(supabase, auth, jugador_id, motivo: str, detalle: str):
    auditar(
        supabase, auth, accion="acceso_denegado", entidad_tipo="jugador", entidad_id=jugador_id,
        datos={"motivo": motivo}, severidad="warning", resultado="denegado",
    )
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=detalle)


def _no_encontrado(supabase, auth, jugador_id, motivo: str):
    """404 sin revelar si existe; el intento contra otro club queda auditado."""
    if motivo == MOTIVO_OTRA_ORGANIZACION:
        auditar(
            supabase, auth, accion="acceso_denegado", entidad_tipo="jugador", entidad_id=jugador_id,
            datos={"motivo": motivo}, severidad="warning", resultado="denegado",
        )
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=DETALLE_NO_ENCONTRADO)


def exigir_equipo_en_org(supabase, auth, equipo_id) -> dict:
    """El equipo es de la organización del usuario o 404 (auditado). Superadmin: cualquier club."""
    if es_superadmin(auth):
        equipo = _equipo(supabase, equipo_id)
        if equipo is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Equipo no encontrado")
        auditar_acceso_plataforma(
            supabase, auth, entidad_tipo="equipo", entidad_id=equipo_id, org_recurso=equipo.get("organizacion_id"),
        )
        return equipo
    equipo = equipo_en_org(supabase, equipo_id, auth.organizacion_id)
    if equipo is None:
        auditar(
            supabase, auth, accion="acceso_denegado", entidad_tipo="equipo", entidad_id=equipo_id,
            datos={"motivo": MOTIVO_OTRA_ORGANIZACION}, severidad="warning", resultado="denegado",
        )
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Equipo no encontrado")
    return equipo


def equipos_de_org(supabase, organizacion_id) -> list[str]:
    if not organizacion_id:
        return []
    rows = filas(supabase.table("equipos").select("id").eq("organizacion_id", str(organizacion_id)).execute())
    return [str(r["id"]) for r in rows if r.get("id")]


def exigir_lectura(supabase, auth, jugador_id, *, fecha: Optional[date] = None) -> dict:
    """Devuelve la fila del jugador o lanza 404 (otro club) / 403 (otro equipo sin llamamiento)."""
    acceso = resolver_acceso(supabase, auth, str(jugador_id), fecha=fecha)
    if acceso.motivo in _MOTIVOS_404:
        _no_encontrado(supabase, auth, str(jugador_id), acceso.motivo)
    if not acceso.permitido:
        _denegar(supabase, auth, str(jugador_id), acceso.motivo, DETALLE_SIN_LECTURA)
    if acceso.es_llamamiento:
        auditar(
            supabase, auth, accion="ver_ficha_llamamiento", entidad_tipo="jugador",
            entidad_id=str(jugador_id), datos={"llamamiento_id": acceso.llamamiento_id},
        )
    return acceso.jugador


def exigir_gestion(supabase, auth, jugador_id) -> dict:
    """Modificar o borrar: equipo principal actual, directiva o modo heredado. Un llamamiento no basta."""
    acceso = resolver_acceso(supabase, auth, str(jugador_id))
    if acceso.motivo in _MOTIVOS_404:
        _no_encontrado(supabase, auth, str(jugador_id), acceso.motivo)
    if acceso.motivo not in _MOTIVOS_GESTION:
        _denegar(supabase, auth, str(jugador_id), acceso.motivo, DETALLE_SIN_GESTION)
    return acceso.jugador


def exigir_lectura_lote(supabase, auth, jugador_ids: Iterable, *, fecha: Optional[date] = None) -> dict[str, dict]:
    """Versión por lotes de ``exigir_lectura`` (pocas consultas para toda una plantilla).

    Si alguno es de otro club o no existe: 404. Si alguno es de otro equipo sin acceso: 403.
    """
    ids = list(dict.fromkeys(str(j) for j in jugador_ids if j))
    if not ids:
        return {}
    jugadores = {str(j["id"]): j for j in filas(supabase.table("jugadores").select("*").in_("id", ids).execute())}
    equipos_ids = sorted({str(j["equipo_id"]) for j in jugadores.values() if j.get("equipo_id")})
    org_de = {}
    if equipos_ids:
        org_de = {
            str(e["id"]): str(e.get("organizacion_id"))
            for e in filas(supabase.table("equipos").select("id, organizacion_id").in_("id", equipos_ids).execute())
        }
    superadmin = es_superadmin(auth)
    for jid in ids:
        jugador = jugadores.get(jid)
        if jugador is None:
            _no_encontrado(supabase, auth, jid, MOTIVO_NO_EXISTE)
        org = org_de.get(str(jugador.get("equipo_id")))
        if superadmin:
            auditar_acceso_plataforma(supabase, auth, entidad_tipo="jugador", entidad_id=jid, org_recurso=org)
        elif org != str(auth.organizacion_id):
            _no_encontrado(supabase, auth, jid, MOTIVO_OTRA_ORGANIZACION)
    if es_directiva(auth) or not llamamientos_obligatorios(supabase, auth.organizacion_id):
        return jugadores
    mis_equipos = equipos_staff(supabase, auth.user_id)
    pendientes = [jid for jid in ids if str(jugadores[jid].get("equipo_id")) not in mis_equipos]
    if not pendientes:
        return jugadores
    historicos: dict[str, set[str]] = {}
    try:
        for fila in filas(
            supabase.table("jugador_equipo_temporada").select("jugador_id, equipo_id")
            .in_("jugador_id", pendientes).execute()
        ):
            historicos.setdefault(str(fila["jugador_id"]), set()).add(str(fila.get("equipo_id")))
    except Exception:
        logger.warning("jugador_equipo_temporada no disponible (¿migración 094?)", exc_info=True)
    cedidos = {
        str(f["jugador_id"])
        for f in llamamientos_aceptados(
            supabase, equipos_destino=mis_equipos, fecha=fecha or date.today(), jugador_ids=pendientes,
        )
    }
    for jid in pendientes:
        if not (historicos.get(jid, set()) & mis_equipos) and jid not in cedidos:
            _denegar(supabase, auth, jid, MOTIVO_SIN_ACCESO, DETALLE_SIN_LECTURA)
    return jugadores


def filtrar_legibles(supabase, auth, jugadores: list[dict], *, hoy: Optional[date] = None) -> list[dict]:
    """En modo estricto, un listado solo muestra el equipo propio y los llamados vigentes."""
    if es_directiva(auth) or not llamamientos_obligatorios(supabase, auth.organizacion_id):
        return jugadores
    mis_equipos = equipos_staff(supabase, auth.user_id)
    cedidos = {
        str(f["jugador_id"])
        for f in llamamientos_aceptados(supabase, equipos_destino=mis_equipos, fecha=hoy or date.today())
    }
    return [j for j in jugadores if str(j.get("equipo_id")) in mis_equipos or str(j.get("id")) in cedidos]


def _contexto_evento(supabase, tabla, entidad, evento_id, organizacion_id, auth, detalle) -> dict:
    rows = filas(supabase.table(tabla).select("id, equipo_id, fecha").eq("id", str(evento_id)).limit(1).execute())
    org = org_de_equipo(supabase, rows[0].get("equipo_id")) if rows else None
    if rows and org and es_superadmin(auth):
        auditar_acceso_plataforma(supabase, auth, entidad_tipo=entidad, entidad_id=evento_id, org_recurso=org)
        return rows[0]
    if not rows or not org or not organizacion_id or org != str(organizacion_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=detalle)
    return rows[0]


def contexto_sesion(supabase, sesion_id, organizacion_id, *, auth=None) -> dict:
    return _contexto_evento(supabase, "sesiones", "sesion", sesion_id, organizacion_id, auth, "Sesion no encontrada")


def contexto_partido(supabase, partido_id, organizacion_id, *, auth=None) -> dict:
    return _contexto_evento(supabase, "partidos", "partido", partido_id, organizacion_id, auth, "Partido no encontrado")


def filtrar_convocables(supabase, auth, jugador_ids: Iterable, *, equipo_destino_id, fecha: date,
                        sesion_id=None, partido_id=None) -> tuple[set[str], dict[str, str]]:
    """Separa quién puede entrar en la sesión/partido del equipo destino en esa fecha."""
    ids = list(dict.fromkeys(str(j) for j in jugador_ids))
    if not ids:
        return set(), {}
    jugadores = {
        str(j["id"]): j
        for j in filas(supabase.table("jugadores").select("id, equipo_id, convocable_superior").in_("id", ids).execute())
    }
    equipos_ids = sorted({str(j["equipo_id"]) for j in jugadores.values() if j.get("equipo_id")})
    org_de = {}
    if equipos_ids:
        org_de = {
            str(e["id"]): str(e.get("organizacion_id"))
            for e in filas(supabase.table("equipos").select("id, organizacion_id").in_("id", equipos_ids).execute())
        }
    destino = str(equipo_destino_id)
    directiva = es_directiva(auth)
    superadmin = es_superadmin(auth)
    # Normas del club (Gestión → Reglas): solo si están activas; también atan a la directiva.
    normas = None if superadmin else reglas_convocatoria.hay_que_exigir(supabase, auth.organizacion_id)
    permitidos: set[str] = set()
    rechazados: dict[str, str] = {}
    pendientes: list[str] = []
    otra_org: list[str] = []
    for jid in ids:
        jugador = jugadores.get(jid)
        if not jugador or (not superadmin and org_de.get(str(jugador.get("equipo_id"))) != str(auth.organizacion_id)):
            rechazados[jid] = MOTIVO_NO_EXISTE
            if jugador:
                otra_org.append(jid)
        elif str(jugador.get("equipo_id")) == destino:
            permitidos.add(jid)
        elif normas is not None and not reglas_convocatoria.puede_subir(jugador, destino, *normas):
            rechazados[jid] = MOTIVO_SIN_REGLA
        elif directiva:
            permitidos.add(jid)
        else:
            pendientes.append(jid)
    if pendientes:
        if not llamamientos_obligatorios(supabase, auth.organizacion_id):
            permitidos.update(pendientes)
        else:
            cubiertos = {
                str(f["jugador_id"])
                for f in llamamientos_aceptados(supabase, equipos_destino=[destino], fecha=fecha, jugador_ids=pendientes)
                if cubre(f, sesion_id, partido_id)
            }
            for jid in pendientes:
                if jid in cubiertos:
                    permitidos.add(jid)
                else:
                    rechazados[jid] = MOTIVO_SIN_ACCESO
    if rechazados:
        # Siempre auditado, con el flag encendido o apagado (el aislamiento entre clubes no depende de él).
        auditar(
            supabase, auth, accion="acceso_denegado", entidad_tipo="convocatoria",
            entidad_id=partido_id or sesion_id,
            datos={
                "equipo_destino_id": destino,
                "sesion_id": str(sesion_id) if sesion_id else None,
                "partido_id": str(partido_id) if partido_id else None,
                "rechazados": {
                    jid: (MOTIVO_OTRA_ORGANIZACION if jid in otra_org else motivo)
                    for jid, motivo in rechazados.items()
                },
            },
            severidad="warning", resultado="denegado", equipo_id=destino,
        )
    return permitidos, rechazados


def exigir_convocable(supabase, auth, jugador_id, *, equipo_destino_id, fecha: date,
                      sesion_id=None, partido_id=None) -> None:
    _, rechazados = filtrar_convocables(
        supabase, auth, [jugador_id], equipo_destino_id=equipo_destino_id, fecha=fecha,
        sesion_id=sesion_id, partido_id=partido_id,
    )
    motivo = rechazados.get(str(jugador_id))
    if motivo == MOTIVO_NO_EXISTE:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=DETALLE_NO_ENCONTRADO)
    if motivo == MOTIVO_SIN_REGLA:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=reglas_convocatoria.DETALLE_SIN_REGLA)
    if motivo:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=DETALLE_SIN_CONVOCATORIA)

"""Canal interno del club: #general y #avisos de cada club y la conversación de cada llamamiento.

Reglas (en este orden):
1. Organización primero: una conversación por id pasa por ``exigir_recurso`` (404 si es de
   otro club, auditado como ``acceso_denegado``).
2. Ámbito: ``general`` lo leen y escriben el staff del club y la directiva; ``avisos`` lo
   leen todos y solo escribe la directiva; ``llamamiento`` solo las partes del llamamiento
   y la directiva. Las conversaciones heredadas (sin ámbito) no se sirven aquí (404).
3. Constancia: nada se borra de verdad. Editar guarda la versión anterior en
   ``mensajes_ediciones``; borrar marca ``borrado_en``/``borrado_por`` y oculta el texto.
   Las dos cosas quedan en ``audit_log`` (acciones ya permitidas: actualizar, eliminar).
4. Sin la migración 095 las rutas del canal responden 503 y el resto de la API no cambia.
"""

from __future__ import annotations

import logging
import re
from datetime import datetime, timezone
from typing import Iterable, Optional

from fastapi import HTTPException

from app.services import llamamientos as llamamientos_srv
from app.services.acceso_jugador import (
    ROLES_CLUB,
    ROLES_NO_STAFF,
    auditar,
    cargar_jugador_en_org,
    es_directiva,
    filas,
)
from app.services.acceso_recurso import exigir_recurso
from app.services.sesion_create import is_unique_violation
from app.services.supabase_retry import ejecutar
from app.services.supabase_schema import is_missing_column_error

logger = logging.getLogger(__name__)

MSG_SIN_MIGRACION = "Falta aplicar la migración 095 (canal del club)"
MSG_SIN_094 = "Falta aplicar la migración 094 (llamamientos de jugadores)"
AMBITOS_CLUB = ("general", "avisos")
NOMBRES = {"general": "General", "avisos": "Avisos de la directiva"}
ENTIDADES = ("jugador", "sesion", "partido")
MAX_PAGINA = 100
MAX_HILOS = 20
MAX_FIJADOS = 10
MENCION_RE = re.compile(r"@\[([^\]\n]{1,80})\]\(([0-9a-fA-F-]{36})\)")
ROLES_DIRECTIVA = frozenset(ROLES_CLUB - {"superadmin_plataforma"})
SELECT_USUARIO = "id, nombre, apellidos, avatar_url, rol"

_migracion_vista = False


class CanalError(HTTPException):
    """Error de negocio del canal: FastAPI lo convierte en respuesta con su estado."""

    def __init__(self, status: int, detalle: str):
        super().__init__(status_code=status, detail=detalle)
        self.status = status
        self.detalle = detalle


def _ahora() -> str:
    return datetime.now(timezone.utc).isoformat()


def _ts(valor) -> Optional[datetime]:
    if not valor:
        return None
    try:
        d = datetime.fromisoformat(str(valor).strip().replace(" ", "+").replace("Z", "+00:00"))
    except ValueError:
        return None
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def _org(auth) -> str:
    return str(getattr(auth, "organizacion_id", None) or "")


# ---------------------------------------------------------------- migración --

def exigir_migracion(supabase) -> None:
    """503 si la 095 no está aplicada. Fuera de pytest se recuerda en el proceso al verla."""
    global _migracion_vista
    if _migracion_vista:
        return
    try:
        ejecutar(supabase.table("conversaciones").select("id, organizacion_id, ambito, referencia_id").limit(1))
        ejecutar(supabase.table("mensajes").select("id, borrado_en, editado_en, entidad_tipo, entidad_id").limit(1))
        ejecutar(supabase.table("mensajes_ediciones").select("id").limit(1))
    except Exception as exc:
        if is_missing_column_error(exc):
            raise CanalError(503, MSG_SIN_MIGRACION) from exc
        raise
    from app.security.auth_cache import cache_enabled

    if cache_enabled():
        _migracion_vista = True


# ----------------------------------------------------------------- miembros --

def equipos_staff_en_org(supabase, user_id, organizacion_id) -> set[str]:
    rows = filas(ejecutar(
        supabase.table("usuarios_equipos").select("equipo_id, rol_en_equipo")
        .eq("usuario_id", str(user_id))
    ))
    ids = sorted({
        str(r["equipo_id"]) for r in rows
        if r.get("equipo_id") and r.get("rol_en_equipo") not in ROLES_NO_STAFF
    })
    if not ids:
        return set()
    equipos = filas(ejecutar(supabase.table("equipos").select("id, organizacion_id").in_("id", ids)))
    return {str(e["id"]) for e in equipos if str(e.get("organizacion_id")) == str(organizacion_id)}


def es_miembro_club(supabase, auth) -> bool:
    """Directiva o cuerpo técnico de algún equipo de SU club (jugadores y tutores no)."""
    if es_directiva(auth):
        return True
    return bool(equipos_staff_en_org(supabase, auth.user_id, _org(auth)))


def miembros_club(supabase, organizacion_id) -> list[str]:
    """Usuarios activos del club que leen #general: staff de sus equipos y directiva."""
    org = str(organizacion_id)
    equipos = [str(e["id"]) for e in filas(supabase.table("equipos").select("id").eq("organizacion_id", org).execute())]
    staff: set[str] = set()
    if equipos:
        for r in filas(
            supabase.table("usuarios_equipos").select("usuario_id, rol_en_equipo").in_("equipo_id", equipos).execute()
        ):
            if r.get("usuario_id") and r.get("rol_en_equipo") not in ROLES_NO_STAFF:
                staff.add(str(r["usuario_id"]))
    usuarios = filas(
        supabase.table("usuarios").select("id, rol, activo").eq("organizacion_id", org).execute()
    )
    return sorted(
        str(u["id"]) for u in usuarios
        if u.get("activo") is not False and (str(u["id"]) in staff or u.get("rol") in ROLES_DIRECTIVA)
    )


def _usuarios(supabase, ids: Iterable) -> dict[str, dict]:
    unicos = sorted({str(i) for i in ids if i})
    if not unicos:
        return {}
    return {
        str(u["id"]): {
            "id": str(u["id"]),
            "nombre": u.get("nombre"),
            "apellidos": u.get("apellidos"),
            "avatar_url": u.get("avatar_url"),
            "rol": u.get("rol"),
        }
        for u in filas(supabase.table("usuarios").select(SELECT_USUARIO).in_("id", unicos).execute())
    }


def _participantes(supabase, conversacion_id) -> list[dict]:
    return filas(
        supabase.table("conversacion_participantes").select("usuario_id, rol, ultimo_leido")
        .eq("conversacion_id", str(conversacion_id)).execute()
    )


def _asegurar_participantes(supabase, conversacion_id, usuario_ids: Iterable, *,
                            ultimo_leido: Optional[str] = None) -> None:
    ids = list(dict.fromkeys(str(u) for u in usuario_ids if u))
    if not ids:
        return
    existentes = {
        str(p["usuario_id"]) for p in filas(ejecutar(
            supabase.table("conversacion_participantes").select("usuario_id")
            .eq("conversacion_id", str(conversacion_id)).in_("usuario_id", ids)
        ))
    }
    nuevos = [
        {"conversacion_id": str(conversacion_id), "usuario_id": u, "rol": "miembro", "ultimo_leido": ultimo_leido}
        for u in ids if u not in existentes
    ]
    if nuevos:
        # El upsert con ignore_duplicates es idempotente: reintentarlo no duplica filas.
        ejecutar(supabase.table("conversacion_participantes").upsert(
            nuevos, on_conflict="conversacion_id,usuario_id", ignore_duplicates=True,
        ))


# ------------------------------------------------------------------ canales --

def _leer_canales(supabase, org: str) -> list[dict]:
    return filas(ejecutar(
        supabase.table("conversaciones").select("*").eq("organizacion_id", org).eq("tipo", "club")
    ))


def canales_del_club(supabase, auth) -> list[dict]:
    """#general y #avisos del club del usuario (se crean la primera vez si faltan)."""
    org = _org(auth)
    if not org:
        return []
    rows = _leer_canales(supabase, org)
    faltan = [a for a in AMBITOS_CLUB if a not in {r.get("ambito") for r in rows}]
    for ambito in faltan:
        try:
            supabase.table("conversaciones").insert({
                "organizacion_id": org,
                "tipo": "club",
                "ambito": ambito,
                "nombre": NOMBRES[ambito],
                "creado_por": str(auth.user_id),
                "activa": True,
            }).execute()
        except Exception as exc:
            if is_unique_violation(exc):
                # Otra petición lo creó a la vez (índice único por club y ámbito): se relee.
                logger.info("Canal %s del club %s creado por otra petición", ambito, org)
                continue
            if is_missing_column_error(exc):
                raise CanalError(503, MSG_SIN_MIGRACION) from exc
            logger.error("No se pudo crear el canal %s del club %s", ambito, org, exc_info=True)
            raise
    if faltan:
        rows = _leer_canales(supabase, org)
    orden = {a: i for i, a in enumerate(AMBITOS_CLUB)}
    return sorted([r for r in rows if r.get("ambito") in orden], key=lambda r: orden[r["ambito"]])


# ------------------------------------------------------------------ acceso --

def _llamamiento_de(supabase, auth, conversacion: dict) -> dict:
    try:
        rows = filas(
            supabase.table("llamamientos_jugador").select("*")
            .eq("id", str(conversacion.get("referencia_id"))).eq("organizacion_id", _org(auth)).limit(1).execute()
        )
    except Exception as exc:
        if is_missing_column_error(exc):
            raise CanalError(503, MSG_SIN_094) from exc
        raise
    if not rows:
        raise CanalError(404, "Conversación no encontrada")
    return rows[0]


def _roles_por_equipo(supabase, user_id) -> dict[str, set[str]]:
    """Roles del usuario en cada equipo (una consulta, para juzgar varios llamamientos)."""
    roles: dict[str, set[str]] = {}
    for r in filas(ejecutar(
        supabase.table("usuarios_equipos").select("equipo_id, rol_en_equipo").eq("usuario_id", str(user_id))
    )):
        if r.get("equipo_id") and r.get("rol_en_equipo"):
            roles.setdefault(str(r["equipo_id"]), set()).add(r["rol_en_equipo"])
    return roles


def _es_parte(auth, llamamiento: dict, roles: dict[str, set[str]]) -> bool:
    if es_directiva(auth) or llamamientos_srv.directiva_resolutora(auth):
        return True
    if str(llamamiento.get("solicitado_por")) == str(auth.user_id):
        return True
    if roles.get(str(llamamiento.get("equipo_destino_id")), set()) - ROLES_NO_STAFF:
        return True
    return bool(roles.get(str(llamamiento.get("equipo_origen_id")), set()) & llamamientos_srv.roles_resolutores())


def es_parte_llamamiento(supabase, auth, llamamiento: dict) -> bool:
    """Directiva, quien lo pidió, staff del equipo que llama o resolutores del equipo de origen.

    Se juzga con los roles de HOY: quien dejó el equipo deja de ser parte aunque siga en
    ``conversacion_participantes``."""
    return _es_parte(auth, llamamiento, _roles_por_equipo(supabase, auth.user_id))


def partes_llamamiento(supabase, llamamiento: dict, organizacion_id) -> set[str]:
    """Quien lo pidió, resolutores del origen, staff del destino y directiva del club."""
    staff_destino = {
        str(r["usuario_id"]) for r in filas(
            supabase.table("usuarios_equipos").select("usuario_id, rol_en_equipo")
            .eq("equipo_id", str(llamamiento["equipo_destino_id"])).execute()
        )
        if r.get("usuario_id") and r.get("rol_en_equipo") not in ROLES_NO_STAFF
    }
    return (
        {str(llamamiento.get("solicitado_por"))}
        | set(llamamientos_srv.resolutores_de(supabase, llamamiento["equipo_origen_id"]))
        | staff_destino
        | set(llamamientos_srv._directiva_de(supabase, organizacion_id))
    )


def exigir_conversacion(supabase, auth, conversacion_id) -> dict:
    """Conversación del canal si el usuario puede leerla. Otro club: 404 auditado."""
    exigir_migracion(supabase)
    conversacion = exigir_recurso(supabase, auth, "conversacion", conversacion_id)
    ambito = conversacion.get("ambito")
    if conversacion.get("tipo") == "club" and ambito in AMBITOS_CLUB:
        if not es_miembro_club(supabase, auth):
            raise CanalError(403, "El canal del club es para el cuerpo técnico y la directiva")
        return conversacion
    if ambito == "llamamiento":
        llamamiento = _llamamiento_de(supabase, auth, conversacion)
        if not es_parte_llamamiento(supabase, auth, llamamiento):
            raise CanalError(403, "No participas en este llamamiento")
        return conversacion
    raise CanalError(404, "Conversación no encontrada")


def puede_escribir(auth, conversacion: dict) -> bool:
    if conversacion.get("ambito") == "avisos":
        return es_directiva(auth)
    return True


def puede_fijar(auth, conversacion: dict) -> bool:
    if conversacion.get("ambito") == "llamamiento":
        return True
    return es_directiva(auth)


# --------------------------------------------------------------- lecturas --

def menciones(contenido: str) -> list[str]:
    """Ids mencionados (``@[Nombre](uuid)``) en orden, sin repetir, en minúsculas."""
    return list(dict.fromkeys(uid.lower() for _, uid in MENCION_RE.findall(contenido or "")))


def _entidades(supabase, mensajes: list[dict]) -> dict[tuple[str, str], dict]:
    por_tipo: dict[str, set[str]] = {}
    for m in mensajes:
        if m.get("entidad_tipo") in ENTIDADES and m.get("entidad_id") and not m.get("borrado_en"):
            por_tipo.setdefault(m["entidad_tipo"], set()).add(str(m["entidad_id"]))
    out: dict[tuple[str, str], dict] = {}
    if por_tipo.get("jugador"):
        for j in filas(
            supabase.table("jugadores").select("id, nombre, apellidos, foto_url")
            .in_("id", sorted(por_tipo["jugador"])).execute()
        ):
            nombre = f"{j.get('nombre') or ''} {j.get('apellidos') or ''}".strip() or "Jugador"
            out[("jugador", str(j["id"]))] = {
                "tipo": "jugador", "id": str(j["id"]), "titulo": nombre, "foto_url": j.get("foto_url"),
            }
    if por_tipo.get("sesion"):
        for s in filas(
            supabase.table("sesiones").select("id, titulo, fecha").in_("id", sorted(por_tipo["sesion"])).execute()
        ):
            out[("sesion", str(s["id"]))] = {
                "tipo": "sesion", "id": str(s["id"]), "titulo": s.get("titulo") or "Sesión", "fecha": s.get("fecha"),
            }
    if por_tipo.get("partido"):
        for p in filas(
            supabase.table("partidos").select("id, fecha, rivales(nombre)").in_("id", sorted(por_tipo["partido"])).execute()
        ):
            rival = p.get("rivales") if isinstance(p.get("rivales"), dict) else {}
            nombre_rival = (rival or {}).get("nombre")
            out[("partido", str(p["id"]))] = {
                "tipo": "partido", "id": str(p["id"]),
                "titulo": f"Partido vs {nombre_rival}" if nombre_rival else "Partido",
                "fecha": p.get("fecha"),
            }
    return out


def _publico(m: dict, autores: dict, entidades: dict) -> dict:
    borrado = bool(m.get("borrado_en"))
    entidad = None
    if not borrado and m.get("entidad_tipo") and m.get("entidad_id"):
        clave = (m["entidad_tipo"], str(m["entidad_id"]))
        entidad = entidades.get(clave) or {"tipo": clave[0], "id": clave[1], "titulo": "Ya no existe"}
    return {
        "id": str(m["id"]),
        "conversacion_id": str(m["conversacion_id"]),
        "autor_id": str(m["autor_id"]),
        "autor": autores.get(str(m["autor_id"])),
        "contenido": None if borrado else m.get("contenido"),
        "tipo": m.get("tipo") or "texto",
        "fijado": bool(m.get("fijado")) and not borrado,
        "editado": bool(m.get("editado")),
        "editado_en": m.get("editado_en"),
        "borrado": borrado,
        "borrado_en": m.get("borrado_en"),
        "borrado_por": str(m["borrado_por"]) if m.get("borrado_por") else None,
        "entidad": entidad,
        "created_at": m.get("created_at"),
    }


def _serializar(supabase, mensajes: list[dict]) -> list[dict]:
    autores = _usuarios(supabase, [m.get("autor_id") for m in mensajes])
    entidades = _entidades(supabase, mensajes)
    return [_publico(m, autores, entidades) for m in mensajes]


def _no_leidos(supabase, conversacion_id, user_id, ultimo_leido) -> int:
    q = (
        supabase.table("mensajes").select("id", count="exact")
        .eq("conversacion_id", str(conversacion_id)).neq("autor_id", str(user_id)).is_("borrado_en", "null")
    )
    if ultimo_leido:
        q = q.gt("created_at", str(ultimo_leido))
    resp = ejecutar(q.limit(1))
    return int(getattr(resp, "count", None) or 0)


def _puede_tener_nuevos(conversacion: dict, ultimo_leido) -> bool:
    """Sin actividad desde la última lectura no hace falta contar (ahorra una consulta)."""
    leido = _ts(ultimo_leido)
    actividad = _ts(conversacion.get("updated_at"))
    return leido is None or actividad is None or actividad > leido


def _resumen(conversacion: dict, auth, no_leidos: int) -> dict:
    ambito = conversacion.get("ambito")
    return {
        "id": str(conversacion["id"]),
        "ambito": ambito,
        "tipo": conversacion.get("tipo"),
        "nombre": conversacion.get("nombre") or NOMBRES.get(ambito, "Conversación"),
        "referencia_id": str(conversacion["referencia_id"]) if conversacion.get("referencia_id") else None,
        "puede_escribir": puede_escribir(auth, conversacion),
        "puede_fijar": puede_fijar(auth, conversacion),
        "no_leidos": int(no_leidos),
        "updated_at": conversacion.get("updated_at"),
    }


def _hilos_vigentes(supabase, auth, hilos: list[dict]) -> list[dict]:
    """Solo los hilos de llamamientos de los que el usuario sigue siendo parte (máx. 20).

    Los llamamientos se cargan de una vez y los roles del usuario también: sin N+1."""
    refs = sorted({str(h["referencia_id"]) for h in hilos if h.get("referencia_id")})
    if not refs:
        return []
    try:
        llamamientos = {
            str(ll["id"]): ll for ll in filas(ejecutar(
                supabase.table("llamamientos_jugador").select("*")
                .in_("id", refs).eq("organizacion_id", _org(auth))
            ))
        }
    except Exception as exc:
        if is_missing_column_error(exc):
            return []  # sin la 094 no hay llamamientos de los que ser parte
        raise
    roles = _roles_por_equipo(supabase, auth.user_id)
    vigentes = [
        h for h in hilos
        if str(h.get("referencia_id")) in llamamientos
        and _es_parte(auth, llamamientos[str(h["referencia_id"])], roles)
    ]
    return vigentes[:MAX_HILOS]


def listar(supabase, auth) -> dict:
    """#general, #avisos y mis hilos de llamamiento (los 20 más recientes) con no leídos."""
    org = _org(auth)
    canales = canales_del_club(supabase, auth) if org and es_miembro_club(supabase, auth) else []
    mias = filas(ejecutar(
        supabase.table("conversacion_participantes").select("conversacion_id, ultimo_leido")
        .eq("usuario_id", str(auth.user_id))
    ))
    leido = {str(p["conversacion_id"]): p.get("ultimo_leido") for p in mias}
    for c in canales:
        cid = str(c["id"])
        if cid not in leido:
            # Quien llega nuevo empieza al día: el histórico se lee, pero no cuenta como pendiente.
            ahora = _ahora()
            _asegurar_participantes(supabase, cid, [auth.user_id], ultimo_leido=ahora)
            leido[cid] = ahora
    ids_canales = {str(c["id"]) for c in canales}
    otros = [cid for cid in leido if cid not in ids_canales]
    hilos = _hilos_vigentes(supabase, auth, filas(ejecutar(
        supabase.table("conversaciones").select("*").in_("id", otros).eq("organizacion_id", org)
        .eq("ambito", "llamamiento").order("updated_at", desc=True).limit(MAX_PAGINA)
    ))) if otros and org else []

    def resumen(c: dict) -> dict:
        ultimo = leido.get(str(c["id"]))
        n = _no_leidos(supabase, c["id"], auth.user_id, ultimo) if _puede_tener_nuevos(c, ultimo) else 0
        return _resumen(c, auth, n)

    canales_out = [resumen(c) for c in canales]
    hilos_out = [resumen(c) for c in hilos]
    return {
        "canales": canales_out,
        "hilos": hilos_out,
        "total_no_leidos": sum(c["no_leidos"] for c in canales_out + hilos_out),
    }


def resumen_no_leidos(supabase, auth) -> dict:
    """Contador del menú: nunca 503 (sin la 095 dice ``disponible=false``)."""
    try:
        exigir_migracion(supabase)
    except CanalError:
        return {"total": 0, "disponible": False}
    return {"total": listar(supabase, auth)["total_no_leidos"], "disponible": True}


def detalle(supabase, auth, conversacion: dict) -> dict:
    """Cabecera de la conversación y participantes con su última lectura (para 'Visto por')."""
    _asegurar_participantes(supabase, conversacion["id"], [auth.user_id], ultimo_leido=_ahora())
    partes = _participantes(supabase, conversacion["id"])
    usuarios = _usuarios(supabase, [p.get("usuario_id") for p in partes])
    return {
        **_resumen(conversacion, auth, 0),
        "participantes": [
            {**usuarios[str(p["usuario_id"])], "ultimo_leido": p.get("ultimo_leido")}
            for p in partes if str(p.get("usuario_id")) in usuarios
        ],
    }


def listar_mensajes(supabase, auth, conversacion: dict, *, antes: Optional[str], limite: int) -> dict:
    limite = max(1, min(int(limite), MAX_PAGINA))
    q = supabase.table("mensajes").select("*").eq("conversacion_id", str(conversacion["id"]))
    if antes:
        instante = _ts(antes)
        if instante is None:
            raise CanalError(400, "Fecha 'antes' no válida")
        q = q.lt("created_at", instante.isoformat())
    rows = filas(q.order("created_at", desc=True).limit(limite + 1).execute())
    hay_mas = len(rows) > limite
    rows = list(reversed(rows[:limite]))
    fijados = [] if antes else filas(
        supabase.table("mensajes").select("*").eq("conversacion_id", str(conversacion["id"]))
        .eq("fijado", True).is_("borrado_en", "null").order("created_at", desc=True).limit(MAX_FIJADOS).execute()
    )
    vistos = {r["id"] for r in rows}
    serializados = _serializar(supabase, rows + [f for f in fijados if f["id"] not in vistos])
    por_id = {m["id"]: m for m in serializados}
    return {
        "data": [por_id[str(r["id"])] for r in rows],
        "fijados": [por_id[str(f["id"])] for f in fijados],
        "hay_mas": hay_mas,
        "siguiente_antes": rows[0].get("created_at") if hay_mas and rows else None,
    }


# --------------------------------------------------------------- escrituras --

def _validar_entidad(supabase, auth, tipo, entidad_id) -> tuple[Optional[str], Optional[str]]:
    if not tipo and not entidad_id:
        return None, None
    if tipo not in ENTIDADES or not entidad_id:
        raise CanalError(400, "Enlace no válido")
    if tipo == "jugador":
        jugador, _ = cargar_jugador_en_org(supabase, str(entidad_id), _org(auth), auth=auth)
        if jugador is None:
            raise CanalError(404, "Jugador no encontrado")
    else:
        exigir_recurso(supabase, auth, tipo, entidad_id)
    return tipo, str(entidad_id)


def _notificar(supabase, usuario_ids: Iterable, *, actor_id, tipo: str, titulo: str, contenido: Optional[str],
               conversacion_id, url: str, prioridad: str = "normal") -> None:
    destinatarios = [u for u in dict.fromkeys(str(x) for x in usuario_ids if x) if u != str(actor_id)]
    if not destinatarios:
        return
    base = [{
        "usuario_id": u,
        "tipo": tipo,
        "titulo": titulo[:255],
        "contenido": (contenido or "")[:500] or None,
        "entidad_tipo": "conversacion",
        "entidad_id": str(conversacion_id),
        "prioridad": prioridad,
    } for u in destinatarios]
    completas = [{**b, "actor_id": str(actor_id), "url": url} for b in base]
    try:
        supabase.table("notificaciones").insert(completas).execute()
    except Exception:
        try:
            supabase.table("notificaciones").insert(base).execute()
        except Exception:
            logger.error("No se pudieron crear avisos de la conversación %s", conversacion_id, exc_info=True)


def _avisar(supabase, auth, conversacion: dict, contenido: str) -> None:
    """Notificaciones SIN el texto del mensaje: borrar o editar no puede dejar copias fuera.

    Solo el aviso de que hay algo nuevo y el enlace a la conversación."""
    autor = getattr(auth.user, "nombre", None) or "Alguien"
    ambito = conversacion.get("ambito")
    if ambito == "llamamiento":
        llamamiento = _llamamiento_de(supabase, auth, conversacion)
        partes = partes_llamamiento(supabase, llamamiento, _org(auth))
        _notificar(
            supabase,
            [p.get("usuario_id") for p in _participantes(supabase, conversacion["id"])
             if str(p.get("usuario_id")) in partes],
            actor_id=auth.user_id, tipo="mensaje_llamamiento", titulo=f"{autor} escribió en el llamamiento",
            contenido=None, conversacion_id=conversacion["id"],
            url=f"/llamamientos?id={conversacion.get('referencia_id')}&hilo=1",
        )
        return
    url = f"/comunicacion?c={conversacion['id']}"
    if ambito == "avisos":
        _notificar(
            supabase, miembros_club(supabase, _org(auth)), actor_id=auth.user_id, tipo="aviso_club",
            titulo="Aviso del club", contenido=None,
            conversacion_id=conversacion["id"], url=url, prioridad="alta",
        )
        return
    ids = menciones(contenido)
    if not ids:
        return
    miembros = set(miembros_club(supabase, _org(auth)))
    _notificar(
        supabase, [u for u in ids if u in miembros], actor_id=auth.user_id, tipo="mencion_canal",
        titulo=f"{autor} te mencionó en #{conversacion.get('ambito') or 'general'}",
        contenido=None, conversacion_id=conversacion["id"], url=url,
    )


def crear_mensaje(supabase, auth, conversacion: dict, datos: dict) -> dict:
    if not puede_escribir(auth, conversacion):
        raise CanalError(403, "En avisos solo escribe la directiva")
    contenido = (datos.get("contenido") or "").strip()
    if not contenido:
        raise CanalError(400, "Escribe el mensaje")
    entidad_tipo, entidad_id = _validar_entidad(supabase, auth, datos.get("entidad_tipo"), datos.get("entidad_id"))
    creadas = filas(supabase.table("mensajes").insert({
        "conversacion_id": str(conversacion["id"]),
        "autor_id": str(auth.user_id),
        "contenido": contenido,
        "tipo": "texto",
        "fijado": False,
        "editado": False,
        "entidad_tipo": entidad_tipo,
        "entidad_id": entidad_id,
    }).execute())
    if not creadas:
        raise CanalError(500, "No se pudo enviar el mensaje")
    supabase.table("conversaciones").update({"updated_at": _ahora()}).eq("id", str(conversacion["id"])).execute()
    ahora = _ahora()
    _asegurar_participantes(supabase, conversacion["id"], [auth.user_id], ultimo_leido=ahora)
    supabase.table("conversacion_participantes").update({"ultimo_leido": ahora}).eq(
        "conversacion_id", str(conversacion["id"])
    ).eq("usuario_id", str(auth.user_id)).execute()
    _avisar(supabase, auth, conversacion, contenido)
    return _serializar(supabase, creadas)[0]


def _mensaje(supabase, conversacion: dict, mensaje_id) -> dict:
    rows = filas(
        supabase.table("mensajes").select("*").eq("id", str(mensaje_id))
        .eq("conversacion_id", str(conversacion["id"])).limit(1).execute()
    )
    if not rows:
        raise CanalError(404, "Mensaje no encontrado")
    return rows[0]


def editar_mensaje(supabase, auth, conversacion: dict, mensaje_id, contenido: str) -> dict:
    m = _mensaje(supabase, conversacion, mensaje_id)
    if m.get("borrado_en"):
        raise CanalError(409, "Ese mensaje está eliminado")
    if str(m["autor_id"]) != str(auth.user_id):
        raise CanalError(403, "Solo quien lo escribió puede editarlo")
    nuevo = (contenido or "").strip()
    if not nuevo:
        raise CanalError(400, "Escribe el mensaje")
    if nuevo == (m.get("contenido") or ""):
        return _serializar(supabase, [m])[0]
    ahora = _ahora()
    # La versión anterior se guarda ANTES de cambiar el texto (constancia aunque falle el
    # update); si el update condicional no encuentra el mensaje, se retira esa versión.
    version = filas(supabase.table("mensajes_ediciones").insert({
        "mensaje_id": str(m["id"]),
        "contenido_anterior": m.get("contenido") or "",
        "editado_por": str(auth.user_id),
        "editado_en": ahora,
    }).execute())
    hechas = filas(
        supabase.table("mensajes").update({"contenido": nuevo, "editado": True, "editado_en": ahora})
        .eq("id", str(m["id"])).eq("autor_id", str(auth.user_id)).is_("borrado_en", "null").execute()
    )
    if not hechas:
        if version and version[0].get("id"):
            try:
                supabase.table("mensajes_ediciones").delete().eq("id", str(version[0]["id"])).execute()
            except Exception:
                logger.warning("No se pudo retirar la versión huérfana del mensaje %s", m["id"], exc_info=True)
        raise CanalError(409, "El mensaje cambió mientras lo editabas")
    auditar(
        supabase, auth, accion="actualizar", entidad_tipo="mensaje", entidad_id=m["id"],
        datos={"conversacion_id": str(conversacion["id"]), "ambito": conversacion.get("ambito"), "edicion": True},
    )
    return _serializar(supabase, hechas)[0]


def borrar_mensaje(supabase, auth, conversacion: dict, mensaje_id) -> dict:
    m = _mensaje(supabase, conversacion, mensaje_id)
    if m.get("borrado_en"):
        return _serializar(supabase, [m])[0]
    propio = str(m["autor_id"]) == str(auth.user_id)
    if not (propio or es_directiva(auth)):
        raise CanalError(403, "Solo quien lo escribió o la directiva pueden eliminarlo")
    hechas = filas(
        supabase.table("mensajes").update({"borrado_en": _ahora(), "borrado_por": str(auth.user_id), "fijado": False})
        .eq("id", str(m["id"])).is_("borrado_en", "null").execute()
    )
    if not hechas:
        raise CanalError(409, "El mensaje cambió mientras lo eliminabas")
    auditar(
        supabase, auth, accion="eliminar", entidad_tipo="mensaje", entidad_id=m["id"],
        datos={"conversacion_id": str(conversacion["id"]), "ambito": conversacion.get("ambito"),
               "autor_id": str(m["autor_id"]), "moderado": not propio},
        severidad="info" if propio else "warning",
    )
    return _serializar(supabase, hechas)[0]


def fijar_mensaje(supabase, auth, conversacion: dict, mensaje_id, fijado: bool) -> dict:
    if not puede_fijar(auth, conversacion):
        raise CanalError(403, "En el canal del club solo fija la directiva")
    m = _mensaje(supabase, conversacion, mensaje_id)
    if m.get("borrado_en"):
        raise CanalError(409, "Ese mensaje está eliminado")
    hechas = filas(supabase.table("mensajes").update({"fijado": bool(fijado)}).eq("id", str(m["id"])).execute())
    auditar(
        supabase, auth, accion="actualizar", entidad_tipo="mensaje", entidad_id=m["id"],
        datos={"conversacion_id": str(conversacion["id"]), "fijado": bool(fijado)},
    )
    return _serializar(supabase, hechas or [m])[0]


def historial(supabase, auth, conversacion: dict, mensaje_id) -> dict:
    """Versiones anteriores. El texto de un mensaje eliminado solo lo ve la directiva."""
    m = _mensaje(supabase, conversacion, mensaje_id)
    oculto = bool(m.get("borrado_en")) and not es_directiva(auth)
    versiones = [] if oculto else filas(
        supabase.table("mensajes_ediciones").select("*").eq("mensaje_id", str(m["id"])).order("editado_en").execute()
    )
    editores = _usuarios(supabase, [v.get("editado_por") for v in versiones])
    return {
        "mensaje_id": str(m["id"]),
        "contenido_actual": None if oculto else m.get("contenido"),
        "borrado": bool(m.get("borrado_en")),
        "versiones": [
            {"contenido": v.get("contenido_anterior"), "editado_por": editores.get(str(v.get("editado_por"))),
             "editado_en": v.get("editado_en")}
            for v in versiones
        ],
    }


def marcar_leido(supabase, auth, conversacion: dict) -> dict:
    ahora = _ahora()
    _asegurar_participantes(supabase, conversacion["id"], [auth.user_id], ultimo_leido=ahora)
    supabase.table("conversacion_participantes").update({"ultimo_leido": ahora}).eq(
        "conversacion_id", str(conversacion["id"])
    ).eq("usuario_id", str(auth.user_id)).execute()
    return {"ok": True, "ultimo_leido": ahora}


# ------------------------------------------------------------- llamamientos --

def abrir_hilo_llamamiento(supabase, auth, llamamiento_id) -> dict:
    """Conversación previa de un llamamiento entre sus partes (se crea la primera vez)."""
    exigir_migracion(supabase)
    org = _org(auth)
    try:
        rows = filas(
            supabase.table("llamamientos_jugador").select("*")
            .eq("id", str(llamamiento_id)).eq("organizacion_id", org).limit(1).execute()
        )
    except Exception as exc:
        if is_missing_column_error(exc):
            raise CanalError(503, MSG_SIN_094) from exc
        raise
    if not rows:
        raise CanalError(404, "Llamamiento no encontrado")
    llamamiento = rows[0]
    if not es_parte_llamamiento(supabase, auth, llamamiento):
        raise CanalError(403, "No participas en este llamamiento")

    def buscar() -> list[dict]:
        return filas(
            supabase.table("conversaciones").select("*").eq("ambito", "llamamiento")
            .eq("referencia_id", str(llamamiento["id"])).limit(1).execute()
        )

    existentes = buscar()
    if existentes:
        conversacion = existentes[0]
    else:
        jugador = filas(
            supabase.table("jugadores").select("id, nombre, apellidos")
            .eq("id", str(llamamiento["jugador_id"])).limit(1).execute()
        )
        nombre = (
            f"{jugador[0].get('nombre') or ''} {jugador[0].get('apellidos') or ''}".strip() if jugador else ""
        ) or "un jugador"
        try:
            creadas = filas(supabase.table("conversaciones").insert({
                "organizacion_id": org,
                "tipo": "grupo",
                "ambito": "llamamiento",
                "referencia_id": str(llamamiento["id"]),
                "nombre": f"Llamamiento de {nombre}"[:255],
                "creado_por": str(auth.user_id),
                "activa": True,
            }).execute())
        except Exception:
            creadas = buscar()  # otra parte lo abrió a la vez (índice único por llamamiento)
        if not creadas:
            raise CanalError(500, "No se pudo abrir la conversación")
        conversacion = creadas[0]
        partes = [llamamiento.get("solicitado_por"),
                  *llamamientos_srv.resolutores_de(supabase, llamamiento["equipo_origen_id"]),
                  auth.user_id]
        _asegurar_participantes(supabase, conversacion["id"], partes)
        try:
            supabase.table("llamamientos_jugador").update({"conversacion_id": str(conversacion["id"])}).eq(
                "id", str(llamamiento["id"])
            ).execute()
        except Exception:
            logger.warning("No se pudo enlazar la conversación al llamamiento %s", llamamiento["id"], exc_info=True)
    if str(conversacion.get("organizacion_id")) != org:
        raise CanalError(404, "Llamamiento no encontrado")
    return detalle(supabase, auth, conversacion)

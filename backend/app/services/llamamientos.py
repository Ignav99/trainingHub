"""Llamamientos: un equipo del club pide contar con un jugador de otro equipo.

Flujo: el staff del equipo destino solicita -> el equipo de origen (roles con
llamamiento.resolver) o la directiva acepta o rechaza -> con 'aceptado', el equipo
destino lee la ficha completa y puede convocarlo entre fecha_desde y fecha_hasta.
Cualquiera de las dos partes cancela. Pasada fecha_hasta, el llamamiento abierto
queda 'expirado' (se marca al consultar la bandeja o al intentar aceptarlo).
"""

from __future__ import annotations

import logging
from datetime import date, datetime, timezone
from typing import Iterable, Optional

from app.security.permissions import CLUB_ROLE_PERMISSIONS, DEFAULT_PERMISSIONS, Permission
from app.services import reglas_convocatoria
from app.services.acceso_jugador import (
    ROLES_CLUB,
    ROLES_NO_STAFF,
    auditar,
    cargar_jugador_en_org,
    rol_de,
    equipo_en_org,
    equipos_staff,
    es_directiva,
    filas,
)

logger = logging.getLogger(__name__)

TABLA = "llamamientos_jugador"
TIPOS = ("sesion", "partido", "periodo")
ABIERTOS = ("pendiente", "aceptado")
MAX_DIAS_PERIODO = 366
MSG_SIN_MIGRACION = "Falta aplicar la migración 094 (llamamientos de jugadores)"


class LlamamientoError(Exception):
    def __init__(self, status: int, detalle: str):
        super().__init__(detalle)
        self.status = status
        self.detalle = detalle


def roles_resolutores() -> frozenset[str]:
    return frozenset(rol for rol, perms in DEFAULT_PERMISSIONS.items() if Permission.LLAMAMIENTO_RESOLVER in perms)


def _ahora() -> str:
    return datetime.now(timezone.utc).isoformat()


def _dia(valor) -> date:
    return valor if isinstance(valor, date) else date.fromisoformat(str(valor)[:10])


def _roles_en_equipo(supabase, user_id, equipo_id) -> set[str]:
    rows = filas(
        supabase.table("usuarios_equipos").select("rol_en_equipo")
        .eq("usuario_id", str(user_id)).eq("equipo_id", str(equipo_id)).execute()
    )
    return {r["rol_en_equipo"] for r in rows if r.get("rol_en_equipo")}


def directiva_resolutora(auth) -> bool:
    """Rol de club con llamamiento.resolver (no basta con ser directiva: secretaría solo ve)."""
    rol = rol_de(auth)
    if rol in ("admin", "superadmin_plataforma"):
        return True
    return Permission.LLAMAMIENTO_RESOLVER in CLUB_ROLE_PERMISSIONS.get(rol, frozenset())


def es_staff_de(supabase, user_id, equipo_id) -> bool:
    return bool(_roles_en_equipo(supabase, user_id, equipo_id) - ROLES_NO_STAFF)


def puede_resolver(supabase, auth, equipo_origen_id) -> bool:
    """Directiva con permiso de resolver o entrenador resolutor DEL EQUIPO DE ORIGEN.

    No se fía del AuthContext de require_permission: ese permiso puede venir de
    cualquier equipo del usuario. Aquí cuenta solo su rol en equipo_origen_id.
    """
    if directiva_resolutora(auth):
        return True
    return bool(_roles_en_equipo(supabase, auth.user_id, equipo_origen_id) & roles_resolutores())


def _equipos_donde_resuelve(supabase, user_id) -> set[str]:
    rows = filas(
        supabase.table("usuarios_equipos").select("equipo_id, rol_en_equipo")
        .eq("usuario_id", str(user_id)).execute()
    )
    return {str(r["equipo_id"]) for r in rows if r.get("rol_en_equipo") in roles_resolutores()}


def resolutores_de(supabase, equipo_id) -> list[str]:
    rows = filas(
        supabase.table("usuarios_equipos").select("usuario_id, rol_en_equipo")
        .eq("equipo_id", str(equipo_id)).execute()
    )
    return list(dict.fromkeys(
        str(r["usuario_id"]) for r in rows if r.get("rol_en_equipo") in roles_resolutores()
    ))


def _directiva_de(supabase, organizacion_id) -> list[str]:
    rows = filas(
        supabase.table("usuarios").select("id, rol, activo")
        .eq("organizacion_id", str(organizacion_id))
        .in_("rol", sorted(ROLES_CLUB - {"superadmin_plataforma"})).execute()
    )
    return [str(r["id"]) for r in rows if r.get("activo") is not False]


ROLES_AVISO_DIRECTIVA = ("presidente", "coordinador_club", "administrador_club", "director_deportivo")


def _directiva_a_avisar(supabase, organizacion_id) -> list[str]:
    """Directiva que recibe el aviso de una solicitud: sin secretaría (solo consulta)."""
    rows = filas(
        supabase.table("usuarios").select("id, rol, activo")
        .eq("organizacion_id", str(organizacion_id))
        .in_("rol", list(ROLES_AVISO_DIRECTIVA)).execute()
    )
    return [str(r["id"]) for r in rows if r.get("activo") is not False]


def _notificar(supabase, usuario_ids: Iterable, *, actor_id, tipo: str, titulo: str, contenido: Optional[str],
               llamamiento_id, equipo_id) -> None:
    destinatarios = [u for u in dict.fromkeys(str(x) for x in usuario_ids if x) if u != str(actor_id)]
    if not destinatarios:
        return
    base = [{
        "usuario_id": u,
        "tipo": tipo,
        "titulo": titulo[:255],
        "contenido": contenido,
        "entidad_tipo": "llamamiento_jugador",
        "entidad_id": str(llamamiento_id),
        "prioridad": "alta" if tipo == "llamamiento_solicitado" else "normal",
    } for u in destinatarios]
    completas = [
        {**b, "actor_id": str(actor_id), "equipo_id": str(equipo_id), "url": f"/llamamientos?id={llamamiento_id}"}
        for b in base
    ]
    try:
        supabase.table("notificaciones").insert(completas).execute()
    except Exception:
        try:
            supabase.table("notificaciones").insert(base).execute()
        except Exception:
            logger.error("No se pudieron crear avisos de llamamiento %s", llamamiento_id, exc_info=True)


def _nombre(jugador: dict) -> str:
    return f"{jugador.get('nombre') or ''} {jugador.get('apellidos') or ''}".strip() or "un jugador"


def _evento(supabase, tabla: str, ident, equipo_id) -> dict:
    rows = filas(supabase.table(tabla).select("id, equipo_id, fecha").eq("id", str(ident)).limit(1).execute())
    if not rows or str(rows[0].get("equipo_id")) != str(equipo_id):
        etiqueta = "Sesión" if tabla == "sesiones" else "Partido"
        raise LlamamientoError(404, f"{etiqueta} no encontrado en el equipo que llama")
    return rows[0]


def crear(supabase, auth, datos: dict, *, hoy: date) -> dict:
    jugador, _ = cargar_jugador_en_org(supabase, datos["jugador_id"], auth.organizacion_id)
    if jugador is None:
        raise LlamamientoError(404, "Jugador no encontrado")
    destino = equipo_en_org(supabase, datos["equipo_destino_id"], auth.organizacion_id)
    if destino is None:
        raise LlamamientoError(404, "Equipo no encontrado")
    if not (es_directiva(auth) or es_staff_de(supabase, auth.user_id, destino["id"])):
        raise LlamamientoError(403, "Solo el cuerpo técnico del equipo que llama puede pedir el llamamiento")
    origen_id = str(jugador["equipo_id"])
    if origen_id == str(destino["id"]):
        raise LlamamientoError(400, "El jugador ya es de este equipo")
    normas = reglas_convocatoria.hay_que_exigir(supabase, auth.organizacion_id)
    if normas is not None and not reglas_convocatoria.puede_subir(jugador, destino["id"], *normas):
        raise LlamamientoError(403, reglas_convocatoria.DETALLE_SIN_REGLA)

    tipo = datos.get("tipo")
    if tipo not in TIPOS:
        raise LlamamientoError(400, "Tipo de llamamiento no válido")
    sesion_id = partido_id = None
    if tipo == "sesion":
        if not datos.get("sesion_id"):
            raise LlamamientoError(400, "Indica la sesión")
        evento = _evento(supabase, "sesiones", datos["sesion_id"], destino["id"])
        desde = hasta = _dia(evento["fecha"])
        sesion_id = str(evento["id"])
    elif tipo == "partido":
        if not datos.get("partido_id"):
            raise LlamamientoError(400, "Indica el partido")
        evento = _evento(supabase, "partidos", datos["partido_id"], destino["id"])
        desde = hasta = _dia(evento["fecha"])
        partido_id = str(evento["id"])
    else:
        if not datos.get("fecha_desde") or not datos.get("fecha_hasta"):
            raise LlamamientoError(400, "Indica desde y hasta")
        desde, hasta = _dia(datos["fecha_desde"]), _dia(datos["fecha_hasta"])
        if hasta < desde:
            raise LlamamientoError(400, "La fecha final no puede ser anterior a la inicial")
        if (hasta - desde).days > MAX_DIAS_PERIODO:
            raise LlamamientoError(400, "Un llamamiento por periodo no puede pasar de un año")
    if hasta < hoy:
        raise LlamamientoError(400, "Esa fecha ya ha pasado")

    try:
        solapes = filas(
            supabase.table(TABLA).select("id, estado")
            .eq("jugador_id", str(jugador["id"])).eq("equipo_destino_id", str(destino["id"]))
            .in_("estado", list(ABIERTOS))
            .lte("fecha_desde", hasta.isoformat()).gte("fecha_hasta", desde.isoformat()).execute()
        )
    except Exception as exc:
        raise LlamamientoError(503, MSG_SIN_MIGRACION) from exc
    if solapes:
        raise LlamamientoError(409, "Ya hay un llamamiento abierto para este jugador en esas fechas")

    creada = filas(supabase.table(TABLA).insert({
        "organizacion_id": str(auth.organizacion_id),
        "jugador_id": str(jugador["id"]),
        "equipo_origen_id": origen_id,
        "equipo_destino_id": str(destino["id"]),
        "tipo": tipo,
        "sesion_id": sesion_id,
        "partido_id": partido_id,
        "fecha_desde": desde.isoformat(),
        "fecha_hasta": hasta.isoformat(),
        "motivo": datos.get("motivo"),
        "estado": "pendiente",
        "solicitado_por": str(auth.user_id),
        "resuelto_por": None,
        "resuelto_en": None,
        "respuesta_motivo": None,
    }).execute())
    if not creada:
        raise LlamamientoError(500, "No se pudo crear el llamamiento")
    fila = creada[0]

    auditar(
        supabase, auth, accion="crear", entidad_tipo="llamamiento_jugador", entidad_id=fila["id"],
        datos={"jugador_id": fila["jugador_id"], "equipo_origen_id": origen_id,
               "equipo_destino_id": fila["equipo_destino_id"], "tipo": tipo,
               "fecha_desde": fila["fecha_desde"], "fecha_hasta": fila["fecha_hasta"]},
        equipo_id=destino["id"],
    )
    # Siempre a los dos grupos (origen y directiva); _notificar quita duplicados y al actor.
    avisar = [*resolutores_de(supabase, origen_id), *_directiva_a_avisar(supabase, auth.organizacion_id)]
    _notificar(
        supabase, avisar, actor_id=auth.user_id, tipo="llamamiento_solicitado",
        titulo=f"{destino.get('nombre') or 'Otro equipo'} pide contar con {_nombre(jugador)}",
        contenido=datos.get("motivo"), llamamiento_id=fila["id"], equipo_id=origen_id,
    )
    return fila


def _cargar(supabase, auth, llamamiento_id) -> dict:
    try:
        rows = filas(
            supabase.table(TABLA).select("*").eq("id", str(llamamiento_id))
            .eq("organizacion_id", str(auth.organizacion_id)).limit(1).execute()
        )
    except Exception as exc:
        raise LlamamientoError(503, MSG_SIN_MIGRACION) from exc
    if not rows:
        raise LlamamientoError(404, "Llamamiento no encontrado")
    return rows[0]


def _actualizar(supabase, llamamiento_id, cambios: dict, estado_previo: Optional[str] = None) -> Optional[dict]:
    query = supabase.table(TABLA).update(cambios).eq("id", str(llamamiento_id))
    if estado_previo:
        query = query.eq("estado", estado_previo)
    rows = filas(query.execute())
    return rows[0] if rows else None


def resolver(supabase, auth, llamamiento_id, *, aceptar: bool, motivo: Optional[str], hoy: date) -> dict:
    fila = _cargar(supabase, auth, llamamiento_id)
    if not puede_resolver(supabase, auth, fila["equipo_origen_id"]):
        raise LlamamientoError(403, "Solo los entrenadores del equipo de origen o la directiva pueden responder")
    if fila["estado"] != "pendiente":
        raise LlamamientoError(409, f"El llamamiento ya está {fila['estado']}")
    if aceptar and _dia(fila["fecha_hasta"]) < hoy:
        _actualizar(supabase, fila["id"], {"estado": "expirado", "updated_at": _ahora()}, "pendiente")
        raise LlamamientoError(409, "El llamamiento ha caducado")
    estado = "aceptado" if aceptar else "rechazado"
    hecho = _actualizar(supabase, fila["id"], {
        "estado": estado,
        "resuelto_por": str(auth.user_id),
        "resuelto_en": _ahora(),
        "respuesta_motivo": motivo,
        "updated_at": _ahora(),
    }, "pendiente")
    if hecho is None:
        raise LlamamientoError(409, "Otra persona ya respondió a este llamamiento")
    auditar(
        supabase, auth, accion="actualizar", entidad_tipo="llamamiento_jugador", entidad_id=fila["id"],
        datos={"estado": estado, "motivo": motivo}, equipo_id=fila["equipo_origen_id"],
    )
    _notificar(
        supabase, [fila.get("solicitado_por")], actor_id=auth.user_id, tipo=f"llamamiento_{estado}",
        titulo="Llamamiento aceptado" if aceptar else "Llamamiento rechazado",
        contenido=motivo, llamamiento_id=fila["id"], equipo_id=fila["equipo_destino_id"],
    )
    return hecho


def cancelar(supabase, auth, llamamiento_id, *, motivo: Optional[str], hoy: date) -> dict:
    fila = _cargar(supabase, auth, llamamiento_id)
    lado_destino = str(fila.get("solicitado_por")) == str(auth.user_id) or es_staff_de(
        supabase, auth.user_id, fila["equipo_destino_id"]
    )
    lado_origen = puede_resolver(supabase, auth, fila["equipo_origen_id"])
    if not (lado_destino or lado_origen):
        raise LlamamientoError(403, "No participas en este llamamiento")
    if fila["estado"] not in ABIERTOS:
        raise LlamamientoError(409, f"El llamamiento ya está {fila['estado']}")
    hecho = _actualizar(supabase, fila["id"], {
        "estado": "cancelado",
        "resuelto_por": str(auth.user_id),
        "resuelto_en": _ahora(),
        "respuesta_motivo": motivo,
        "updated_at": _ahora(),
    }, fila["estado"])
    if hecho is None:
        raise LlamamientoError(409, "El llamamiento cambió mientras lo cancelabas")
    auditar(
        supabase, auth, accion="actualizar", entidad_tipo="llamamiento_jugador", entidad_id=fila["id"],
        datos={"estado": "cancelado", "motivo": motivo, "estado_previo": fila["estado"]},
    )
    _notificar(
        supabase, [fila.get("solicitado_por"), *resolutores_de(supabase, fila["equipo_origen_id"])],
        actor_id=auth.user_id, tipo="llamamiento_cancelado", titulo="Llamamiento cancelado",
        contenido=motivo, llamamiento_id=fila["id"], equipo_id=fila["equipo_origen_id"],
    )
    return hecho


def expirar_vencidos(supabase, organizacion_id, hoy: date) -> int:
    try:
        rows = filas(
            supabase.table(TABLA).update({"estado": "expirado", "updated_at": _ahora()})
            .eq("organizacion_id", str(organizacion_id)).in_("estado", list(ABIERTOS))
            .lt("fecha_hasta", hoy.isoformat()).execute()
        )
    except Exception:
        logger.warning("No se pudieron caducar llamamientos de %s", organizacion_id, exc_info=True)
        return 0
    return len(rows)


def _enriquecer(supabase, rows: list[dict], resuelve_en: set[str], directiva: bool) -> list[dict]:
    jugador_ids = sorted({str(r["jugador_id"]) for r in rows})
    equipo_ids = sorted({str(r[c]) for r in rows for c in ("equipo_origen_id", "equipo_destino_id")})
    jugadores = {
        str(j["id"]): j for j in filas(
            supabase.table("jugadores").select("id, nombre, apellidos, foto_url").in_("id", jugador_ids).execute()
        )
    } if jugador_ids else {}
    equipos = {
        str(e["id"]): e for e in filas(
            supabase.table("equipos").select("id, nombre, categoria").in_("id", equipo_ids).execute()
        )
    } if equipo_ids else {}

    def resumen_equipo(eid):
        e = equipos.get(str(eid))
        return {"id": e["id"], "nombre": e.get("nombre"), "categoria": e.get("categoria")} if e else None

    salida = []
    for r in rows:
        j = jugadores.get(str(r["jugador_id"]))
        salida.append({
            **r,
            "jugador": {"id": j["id"], "nombre": j.get("nombre"), "apellidos": j.get("apellidos"),
                        "foto_url": j.get("foto_url")} if j else None,
            "equipo_origen": resumen_equipo(r["equipo_origen_id"]),
            "equipo_destino": resumen_equipo(r["equipo_destino_id"]),
            "puedo_resolver": r.get("estado") == "pendiente"
            and (directiva or str(r["equipo_origen_id"]) in resuelve_en),
        })
    return salida


def bandeja(supabase, auth, *, hoy: date, estado: Optional[str] = None) -> dict:
    expirar_vencidos(supabase, auth.organizacion_id, hoy)
    try:
        rows = filas(
            supabase.table(TABLA).select("*").eq("organizacion_id", str(auth.organizacion_id))
            .order("created_at", desc=True).limit(500).execute()
        )
    except Exception as exc:
        raise LlamamientoError(503, MSG_SIN_MIGRACION) from exc
    if estado:
        rows = [r for r in rows if r.get("estado") == estado]
    directiva = es_directiva(auth)
    enriquecidas = _enriquecer(
        supabase, rows, _equipos_donde_resuelve(supabase, auth.user_id), directiva_resolutora(auth),
    )
    mis_equipos = equipos_staff(supabase, auth.user_id)
    return {
        "enviados": [r for r in enriquecidas if str(r["equipo_destino_id"]) in mis_equipos],
        "recibidos": [r for r in enriquecidas if str(r["equipo_origen_id"]) in mis_equipos],
        "club": enriquecidas if directiva else [],
    }

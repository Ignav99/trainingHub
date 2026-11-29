"""Inventario: toda ruta que recibe en el path el id de un registro del club pasa por un guard
de organización antes de tocarlo. Una ruta nueva sin guard rompe este test."""

import inspect
import re

from fastapi.routing import APIRoute

from app.main import app

# Guards reconocidos (todos comprueban la organización primero y dan 404 si es otro club).
GUARDS = (
    "exigir_recurso(", "exigir_recurso_jugador(", "exigir_lectura(", "exigir_gestion(",
    "exigir_equipo_en_org(", "contexto_sesion(", "contexto_partido(", "_verify_rival_access(",
    "_entrada(", "_medicion(", "_verify_equipo(",
    # Canal del club: exigir_recurso("conversacion") + reglas del ámbito (services/canal_club.py).
    "exigir_conversacion(",
)

# Parámetros que no son ids de registros de un club.
NO_REGISTRO = {"token", "code", "tipo", "fase", "paso", "plan_codigo", "cod_acta", "filename"}

# equipo_id en el path: require_permission lo comprueba contra la organización (404).
POR_REQUIRE_PERMISSION = {"equipo_id"}

# Rutas con su propio filtro por usuario u organización (verificado a mano) o públicas por diseño.
EXCEPCIONES = {
    # Plataforma (superadmin) y directiva: filtran por organización del usuario o son globales.
    "admin_update_organizacion", "admin_org_detail", "admin_update_club_admin", "admin_update_suscripcion",
    "admin_delete_user", "admin_change_user_role", "admin_revoke_invite", "admin_resend_invite", "admin_org_stats",
    "club_update_equipo", "club_get_equipo_detalle", "club_get_equipo_staff", "club_unlink_staff_from_equipo",
    "club_change_member_role", "club_deactivate_member", "club_revoke_invite",
    # Filtrados por usuario_id / autor_id / tutor del propio usuario.
    "get_ai_conversacion", "feedback_ai_mensaje", "delete_ai_conversacion",
    "marcar_hilo_leido", "marcar_leida", "delete_notificacion",
    "update_mensaje", "delete_mensaje",
    "get_task", "cancel_task",
    "revoke_consentimiento_menor", "revoke_consentimiento", "accept_transferencia",
    "get_menor_sesiones", "get_menor_convocatorias",
    # Filtrados por organizacion_id del usuario en la propia consulta.
    "resend_invitacion", "revoke_invitacion", "update_solicitud",
    "aceptar_llamamiento", "rechazar_llamamiento", "cancelar_llamamiento",
    "abrir_conversacion_llamamiento",
    # Variantes de una tarea: la consulta filtra por organización (o es_publica sin sesión).
    "list_variantes",
}


def _rutas_con_id():
    for route in app.routes:
        if not isinstance(route, APIRoute):
            continue
        params = set(re.findall(r"\{(\w+)", route.path_format)) - NO_REGISTRO
        if not params:
            continue
        yield route, params


def test_cada_ruta_con_id_de_registro_tiene_guard_de_organizacion():
    sin_guard = []
    for route, params in _rutas_con_id():
        nombre = route.endpoint.__name__
        if nombre in EXCEPCIONES or params <= POR_REQUIRE_PERMISSION:
            continue
        fuente = inspect.getsource(route.endpoint)
        if not any(g in fuente for g in GUARDS):
            sin_guard.append(f"{sorted(route.methods)} {route.path_format} ({nombre})")
    assert not sin_guard, "Rutas por id sin guard de organización:\n" + "\n".join(sin_guard)


def test_las_excepciones_siguen_existiendo():
    nombres = {route.endpoint.__name__ for route, _ in _rutas_con_id()}
    assert EXCEPCIONES <= nombres, EXCEPCIONES - nombres

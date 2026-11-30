"""Flujo de llamamientos: pedir, responder, cancelar, caducar y bandeja."""

from datetime import timedelta

import pytest

from app.services import llamamientos as ll
from tests.api_harness import (
    ANA_A, DIR, EQ_A, EQ_B, ENT_A, ENT_B, ENT_X, HOY, JUG_A, JUG_A2, JUG_B, JUG_X, ORG, OTRA_ORG, PAR_B, SES_B,
    auth_de, club, llamamiento,
)


def pedir(fake, uid=ENT_B, **extra):
    datos = {
        "jugador_id": JUG_A, "equipo_destino_id": EQ_B, "tipo": "periodo",
        "fecha_desde": HOY, "fecha_hasta": HOY + timedelta(days=5), "motivo": "Faltan centrales",
        "sesion_id": None, "partido_id": None,
    }
    datos.update(extra)
    return ll.crear(fake, auth_de(uid), datos, hoy=HOY)


def error(fn, *args, **kwargs) -> int:
    with pytest.raises(ll.LlamamientoError) as exc:
        fn(*args, **kwargs)
    return exc.value.status


def test_resolutores_salen_de_la_matriz_de_permisos():
    assert ll.roles_resolutores() == {"entrenador_principal", "segundo_entrenador"}


def test_pedir_crea_pendiente_avisa_al_origen_y_audita():
    fake = club()
    fila = pedir(fake)
    assert fila["estado"] == "pendiente"
    assert fila["equipo_origen_id"] == EQ_A and fila["solicitado_por"] == ENT_B
    avisos = fake.tables["notificaciones"]
    assert sorted((n["usuario_id"], n["tipo"]) for n in avisos) == sorted(
        [(ENT_A, "llamamiento_solicitado"), (DIR, "llamamiento_solicitado")]
    )
    assert avisos[0]["url"] == f"/llamamientos?id={fila['id']}"
    assert fake.tables["audit_log"][-1]["accion"] == "crear"
    assert fake.tables["audit_log"][-1]["entidad_tipo"] == "llamamiento_jugador"


def test_pedir_por_sesion_y_partido_toma_la_fecha_del_evento():
    fake = club()
    s = pedir(fake, tipo="sesion", sesion_id=SES_B, fecha_desde=None, fecha_hasta=None)
    assert s["fecha_desde"] == s["fecha_hasta"] == HOY.isoformat()
    # Otro jugador: el de la sesión ya tiene un llamamiento abierto ese día (sería 409).
    p = ll.crear(fake, auth_de(ENT_B), {
        "jugador_id": JUG_A2, "equipo_destino_id": EQ_B, "tipo": "partido", "partido_id": PAR_B,
        "sesion_id": None, "fecha_desde": None, "fecha_hasta": None, "motivo": None,
    }, hoy=HOY)
    assert p["partido_id"] == PAR_B and p["fecha_desde"] == HOY.isoformat()


def test_validaciones_al_pedir():
    fake = club()
    assert error(pedir, fake, uid=ENT_X) == 404
    assert error(pedir, fake, jugador_id=JUG_X) == 404
    assert error(pedir, fake, uid=ENT_A) == 403
    assert error(pedir, fake, jugador_id=JUG_B) == 400
    assert error(pedir, fake, fecha_hasta=HOY - timedelta(days=1), fecha_desde=HOY - timedelta(days=3)) == 400
    assert error(pedir, fake, fecha_hasta=HOY + timedelta(days=400)) == 400
    assert error(pedir, fake, tipo="sesion", sesion_id=None) == 400
    pedir(fake)
    assert error(pedir, fake, fecha_desde=HOY + timedelta(days=2), fecha_hasta=HOY + timedelta(days=9)) == 409


def test_directiva_puede_pedir_para_cualquier_equipo():
    assert pedir(club(), uid=DIR)["estado"] == "pendiente"


def test_aceptar_solo_el_origen_con_rol_resolutor():
    fake = club()
    fila = pedir(fake)
    assert error(ll.resolver, fake, auth_de(ENT_B), fila["id"], aceptar=True, motivo=None, hoy=HOY) == 403
    assert error(ll.resolver, fake, auth_de(ANA_A), fila["id"], aceptar=True, motivo=None, hoy=HOY) == 403
    assert error(ll.resolver, fake, auth_de(ENT_X), fila["id"], aceptar=True, motivo=None, hoy=HOY) == 404
    hecho = ll.resolver(fake, auth_de(ENT_A), fila["id"], aceptar=True, motivo="Adelante", hoy=HOY)
    assert hecho["estado"] == "aceptado" and hecho["resuelto_por"] == ENT_A
    assert fake.tables["notificaciones"][-1]["usuario_id"] == ENT_B
    assert fake.tables["notificaciones"][-1]["tipo"] == "llamamiento_aceptado"
    assert error(ll.resolver, fake, auth_de(ENT_A), fila["id"], aceptar=False, motivo=None, hoy=HOY) == 409


def test_directiva_puede_rechazar():
    fake = club()
    fila = pedir(fake)
    hecho = ll.resolver(fake, auth_de(DIR), fila["id"], aceptar=False, motivo="Tiene partido", hoy=HOY)
    assert hecho["estado"] == "rechazado" and hecho["respuesta_motivo"] == "Tiene partido"


def test_aceptar_caducado_lo_marca_expirado():
    fake = club()
    fila = llamamiento(fake, estado="pendiente", desde=HOY - timedelta(days=5), hasta=HOY - timedelta(days=1))
    assert error(ll.resolver, fake, auth_de(ENT_A), fila["id"], aceptar=True, motivo=None, hoy=HOY) == 409
    assert next(f for f in fake.tables["llamamientos_jugador"] if f["id"] == fila["id"])["estado"] == "expirado"


def test_cancelar_por_cualquiera_de_las_dos_partes():
    fake = club()
    fila = pedir(fake)
    assert error(ll.cancelar, fake, auth_de(ENT_X), fila["id"], motivo=None, hoy=HOY) == 404
    assert ll.cancelar(fake, auth_de(ENT_B), fila["id"], motivo="Ya no hace falta", hoy=HOY)["estado"] == "cancelado"
    otra = pedir(fake, fecha_desde=HOY + timedelta(days=10), fecha_hasta=HOY + timedelta(days=12))
    ll.resolver(fake, auth_de(ENT_A), otra["id"], aceptar=True, motivo=None, hoy=HOY)
    assert ll.cancelar(fake, auth_de(ENT_A), otra["id"], motivo="Lo necesito", hoy=HOY)["estado"] == "cancelado"
    assert error(ll.cancelar, fake, auth_de(ENT_A), otra["id"], motivo=None, hoy=HOY) == 409


def test_cancelar_exige_participar():
    fake = club()
    fila = pedir(fake)
    assert error(ll.cancelar, fake, auth_de(ANA_A), fila["id"], motivo=None, hoy=HOY) == 403


def test_bandeja_separa_enviados_recibidos_y_club_y_caduca():
    fake = club()
    fila = pedir(fake)
    vencido = llamamiento(fake, estado="aceptado", desde=HOY - timedelta(days=9), hasta=HOY - timedelta(days=2))
    b = ll.bandeja(fake, auth_de(ENT_B), hoy=HOY)
    assert [r["id"] for r in b["enviados"] if r["estado"] == "pendiente"] == [fila["id"]]
    assert b["recibidos"] == [] and b["club"] == []
    assert next(r for r in b["enviados"] if r["id"] == vencido["id"])["estado"] == "expirado"
    a = ll.bandeja(fake, auth_de(ENT_A), hoy=HOY)
    pendiente = next(r for r in a["recibidos"] if r["id"] == fila["id"])
    assert pendiente["puedo_resolver"] is True
    assert pendiente["jugador"]["nombre"] == "Ana"
    assert pendiente["equipo_destino"]["nombre"] == "Senior"
    assert next(r for r in ll.bandeja(fake, auth_de(ANA_A), hoy=HOY)["recibidos"] if r["id"] == fila["id"])["puedo_resolver"] is False
    assert len(ll.bandeja(fake, auth_de(DIR), hoy=HOY)["club"]) == 2
    assert ll.bandeja(fake, auth_de(ENT_X), hoy=HOY) == {"enviados": [], "recibidos": [], "club": []}


def test_sin_resolutores_avisa_a_la_directiva():
    fake = club()
    fake.tables["usuarios_equipos"] = [r for r in fake.tables["usuarios_equipos"] if r["equipo_id"] != EQ_A]
    pedir(fake)
    assert [n["usuario_id"] for n in fake.tables["notificaciones"]] == [DIR]


def _usuario(fake, uid, rol, **extra):
    fake.tables["usuarios"].append(
        {"id": uid, "nombre": "U", "apellidos": uid[-2:], "rol": rol, "organizacion_id": ORG, "activo": True, **extra}
    )


def test_pedir_avisa_siempre_al_origen_y_a_la_directiva_con_prioridad_alta():
    fake = club()
    pedir(fake)
    avisos = fake.tables["notificaciones"]
    assert {n["usuario_id"] for n in avisos} == {ENT_A, DIR}
    assert all(n["prioridad"] == "alta" for n in avisos)


def test_pedir_no_avisa_a_secretaria_ni_a_otros_clubes_ni_inactivos():
    fake = club()
    sec, coord, inactivo = (f"0c000000-0000-4000-8000-0000000000{x}" for x in ("e1", "e2", "e3"))
    _usuario(fake, sec, "secretario")
    _usuario(fake, coord, "coordinador_club")
    _usuario(fake, inactivo, "director_deportivo", activo=False)
    _usuario(fake, "0c000000-0000-4000-8000-0000000000e4", "presidente", organizacion_id=OTRA_ORG)
    pedir(fake)
    destinatarios = {n["usuario_id"] for n in fake.tables["notificaciones"]}
    assert destinatarios == {ENT_A, DIR, coord}


def test_pedir_no_duplica_si_el_resolutor_es_tambien_directiva():
    fake = club()
    # Un presidente que además entrena el equipo de origen recibe un solo aviso.
    fake.tables["usuarios_equipos"].append({"usuario_id": DIR, "equipo_id": EQ_A, "rol_en_equipo": "entrenador_principal"})
    pedir(fake)
    destinatarios = [n["usuario_id"] for n in fake.tables["notificaciones"]]
    assert sorted(destinatarios) == sorted([ENT_A, DIR])


def test_pedir_excluye_al_actor_aunque_sea_directiva():
    fake = club()
    ll.crear(fake, auth_de(DIR), {
        "jugador_id": JUG_A, "equipo_destino_id": EQ_B, "tipo": "periodo",
        "fecha_desde": HOY, "fecha_hasta": HOY + timedelta(days=2), "motivo": None,
        "sesion_id": None, "partido_id": None,
    }, hoy=HOY)
    assert {n["usuario_id"] for n in fake.tables["notificaciones"]} == {ENT_A}

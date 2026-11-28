"""Quién lee, gestiona o convoca a un jugador del club."""

from datetime import timedelta

import pytest
from fastapi import HTTPException

from app.services import acceso_jugador as acc
from tests.api_harness import (
    ANA_A, DIR, EQ_A, EQ_B, ENT_A, ENT_B, ENT_X, HOY, JUG_A, JUG_B, JUG_USER, JUG_X,
    ORG, PAR_B, SES_B, auth_de, club, llamamiento,
)


def acceso(fake, uid, jugador, **kw):
    return acc.resolver_acceso(fake, auth_de(uid), jugador, **kw)


def test_roles_de_club_coinciden_con_el_panel_de_club():
    from app.api.v1.club_admin import CLUB_ADMIN_ROLES

    assert acc.ROLES_CLUB == frozenset(CLUB_ADMIN_ROLES)


def test_otra_organizacion_nunca_ve_al_jugador_aunque_sea_directiva():
    fake = club()
    assert acceso(fake, ENT_X, JUG_A).motivo == acc.MOTIVO_OTRA_ORGANIZACION
    directiva_ajena = acc.resolver_acceso(fake, auth_de(DIR, rol="presidente", org="0a000000-0000-4000-8000-000000000002"), JUG_A)
    assert not directiva_ajena.permitido
    assert acceso(fake, ENT_A, "0d000000-0000-4000-8000-00000000dead").motivo == acc.MOTIVO_NO_EXISTE
    with pytest.raises(HTTPException) as exc:
        acc.exigir_lectura(fake, auth_de(ENT_X), JUG_A)
    assert exc.value.status_code == 404


def test_directiva_del_club_lo_ve_todo():
    assert acceso(club(), DIR, JUG_A).motivo == acc.MOTIVO_CLUB


def test_modo_heredado_deja_leer_dentro_del_club():
    a = acceso(club(estricto=False), ENT_B, JUG_A)
    assert a.permitido and a.motivo == acc.MOTIVO_HEREDADO


def test_estricto_equipo_propio_si_otro_equipo_no():
    fake = club()
    assert acceso(fake, ENT_A, JUG_A).motivo == acc.MOTIVO_EQUIPO
    assert acceso(fake, ANA_A, JUG_A).motivo == acc.MOTIVO_EQUIPO
    denegado = acceso(fake, ENT_B, JUG_A)
    assert not denegado.permitido and denegado.motivo == acc.MOTIVO_SIN_ACCESO


def test_un_jugador_con_cuenta_no_es_staff():
    assert acceso(club(), JUG_USER, JUG_B).motivo == acc.MOTIVO_SIN_ACCESO


def test_staff_de_otra_temporada_conserva_lectura():
    fake = club()
    fake.tables["jugador_equipo_temporada"].append({
        "id": "h1", "jugador_id": JUG_A, "equipo_id": EQ_B, "temporada_id": "t0",
        "rol": "principal", "fecha_alta": "2025-07-01", "fecha_baja": "2026-06-30",
    })
    assert acceso(fake, ENT_B, JUG_A).motivo == acc.MOTIVO_HISTORICO


def test_llamamiento_aceptado_vigente_da_lectura():
    fake = club()
    ll = llamamiento(fake)
    a = acceso(fake, ENT_B, JUG_A)
    assert a.es_llamamiento and a.llamamiento_id == ll["id"]


def test_llamamiento_pendiente_o_vencido_no_da_lectura():
    fake = club()
    llamamiento(fake, estado="pendiente")
    llamamiento(fake, desde=HOY - timedelta(days=10), hasta=HOY - timedelta(days=1))
    assert not acceso(fake, ENT_B, JUG_A).permitido


def test_exigir_lectura_audita_denegacion_y_lectura_por_llamamiento():
    fake = club()
    with pytest.raises(HTTPException) as exc:
        acc.exigir_lectura(fake, auth_de(ENT_B), JUG_A)
    assert exc.value.status_code == 403
    assert fake.tables["audit_log"][-1]["accion"] == "acceso_denegado"

    ll = llamamiento(fake)
    fila = acc.exigir_lectura(fake, auth_de(ENT_B), JUG_A)
    assert fila["id"] == JUG_A
    ultimo = fake.tables["audit_log"][-1]
    assert ultimo["accion"] == "ver_ficha_llamamiento"
    assert ultimo["datos_nuevos"] == {"llamamiento_id": ll["id"]}
    assert ultimo["organizacion_id"] == ORG


def test_lectura_propia_no_genera_auditoria():
    fake = club()
    acc.exigir_lectura(fake, auth_de(ENT_A), JUG_A)
    assert fake.tables["audit_log"] == []


def test_gestion_exige_equipo_propio_aunque_haya_llamamiento():
    fake = club()
    llamamiento(fake)
    with pytest.raises(HTTPException) as exc:
        acc.exigir_gestion(fake, auth_de(ENT_B), JUG_A)
    assert exc.value.status_code == 403
    assert acc.exigir_gestion(fake, auth_de(ENT_A), JUG_A)["id"] == JUG_A
    assert acc.exigir_gestion(fake, auth_de(DIR), JUG_A)["id"] == JUG_A
    with pytest.raises(HTTPException) as exc:
        acc.exigir_gestion(fake, auth_de(ENT_X), JUG_A)
    assert exc.value.status_code == 404


def test_convocar_estricto():
    fake = club()
    permitidos, rechazados = acc.filtrar_convocables(
        fake, auth_de(ENT_B), [JUG_B, JUG_A, JUG_X], equipo_destino_id=EQ_B, fecha=HOY, sesion_id=SES_B,
    )
    assert permitidos == {JUG_B}
    assert rechazados == {JUG_A: acc.MOTIVO_SIN_ACCESO, JUG_X: acc.MOTIVO_NO_EXISTE}


def test_convocar_con_llamamiento_de_sesion_solo_vale_para_esa_sesion():
    fake = club()
    llamamiento(fake, tipo="sesion", sesion_id=SES_B, desde=HOY, hasta=HOY)
    ok, _ = acc.filtrar_convocables(fake, auth_de(ENT_B), [JUG_A], equipo_destino_id=EQ_B, fecha=HOY, sesion_id=SES_B)
    assert ok == {JUG_A}
    no, _ = acc.filtrar_convocables(fake, auth_de(ENT_B), [JUG_A], equipo_destino_id=EQ_B, fecha=HOY, partido_id=PAR_B)
    assert no == set()


def test_convocar_modo_heredado_y_directiva():
    ok, _ = acc.filtrar_convocables(club(estricto=False), auth_de(ENT_B), [JUG_A], equipo_destino_id=EQ_B, fecha=HOY)
    assert ok == {JUG_A}
    ok, _ = acc.filtrar_convocables(club(), auth_de(DIR), [JUG_A], equipo_destino_id=EQ_B, fecha=HOY)
    assert ok == {JUG_A}


def test_exigir_convocable_traduce_a_http():
    fake = club()
    with pytest.raises(HTTPException) as exc:
        acc.exigir_convocable(fake, auth_de(ENT_B), JUG_A, equipo_destino_id=EQ_B, fecha=HOY)
    assert exc.value.status_code == 403
    with pytest.raises(HTTPException) as exc:
        acc.exigir_convocable(fake, auth_de(ENT_B), JUG_X, equipo_destino_id=EQ_B, fecha=HOY)
    assert exc.value.status_code == 404


def test_contexto_de_sesion_y_partido_aislado_por_organizacion():
    fake = club()
    assert acc.contexto_sesion(fake, SES_B, ORG)["equipo_id"] == EQ_B
    assert acc.contexto_partido(fake, PAR_B, ORG)["equipo_id"] == EQ_B
    for fn, ident in ((acc.contexto_sesion, SES_B), (acc.contexto_partido, PAR_B)):
        with pytest.raises(HTTPException) as exc:
            fn(fake, ident, "0a000000-0000-4000-8000-000000000002")
        assert exc.value.status_code == 404


def test_filtrar_legibles_en_listados():
    fake = club()
    filas = [dict(j) for j in fake.tables["jugadores"] if j["equipo_id"] in (EQ_A, EQ_B)]
    assert {f["id"] for f in acc.filtrar_legibles(fake, auth_de(ENT_B), filas)} == {JUG_B}
    llamamiento(fake)
    assert {f["id"] for f in acc.filtrar_legibles(fake, auth_de(ENT_B), filas)} == {JUG_B, JUG_A}
    assert len(acc.filtrar_legibles(club(estricto=False), auth_de(ENT_B), filas)) == len(filas)


def test_sin_migracion_no_rompe(monkeypatch):
    fake = club()
    original = fake.table

    def tabla(nombre):
        if nombre in ("llamamientos_jugador", "jugador_equipo_temporada"):
            raise RuntimeError("relation does not exist")
        return original(nombre)

    monkeypatch.setattr(fake, "table", tabla)
    assert acceso(fake, ENT_B, JUG_A).motivo == acc.MOTIVO_SIN_ACCESO
    assert acceso(fake, ENT_A, JUG_A).motivo == acc.MOTIVO_EQUIPO

"""Normas para convocar: nivel por equipo, reglas origen -> destino y jugador convocable."""

import uuid

import pytest
from fastapi import HTTPException

from app.services import acceso_jugador as acc
from app.services import reglas_convocatoria as reglas
from tests.api_harness import (
    DIR, ENT_A, ENT_B, EQ_A, EQ_B, EQ_X, HOY, JUG_A, JUG_B, ORG, auth_de, club, cliente, usuario,
)

ADMIN = DIR  # usuario de directiva del harness; con rol "admin" gestiona el club


def _norma(fake, *, activas=True, nivel_a=2, nivel_b=1, pares=(), convocable=True):
    """EQ_A (juvenil) sube a EQ_B (primer equipo) si hay regla y el jugador es convocable."""
    org = next(o for o in fake.tables["organizaciones"] if o["id"] == ORG)
    org["config"] = {**(org.get("config") or {}), "reglas_convocatoria": activas}
    for e in fake.tables["equipos"]:
        if e["id"] == EQ_A:
            e["nivel"] = nivel_a
        if e["id"] == EQ_B:
            e["nivel"] = nivel_b
    fake.tables["reglas_convocatoria"] = [
        {"id": str(uuid.uuid4()), "organizacion_id": ORG, "equipo_origen_id": o, "equipo_destino_id": d}
        for o, d in pares
    ]
    next(j for j in fake.tables["jugadores"] if j["id"] == JUG_A)["convocable_superior"] = convocable
    return fake


def _permitidos(fake, quien=ENT_B, jugador=JUG_A, destino=EQ_B):
    ok, rechazados = acc.filtrar_convocables(fake, auth_de(quien), [jugador], equipo_destino_id=destino, fecha=HOY)
    return ok, rechazados


# ---- lógica pura ------------------------------------------------------------------------------

def test_nunca_se_baja():
    assert reglas.nivel_valido_para_subir(3, 1) is True
    assert reglas.nivel_valido_para_subir(2, 2) is True
    assert reglas.nivel_valido_para_subir(1, 3) is False
    assert reglas.nivel_valido_para_subir(None, 1) is False
    assert reglas.nivel_valido_para_subir(1, None) is False


@pytest.mark.parametrize("convocable,pares,niveles,esperado", [
    (True, {("A", "B")}, {"A": 2, "B": 1}, True),
    (False, {("A", "B")}, {"A": 2, "B": 1}, False),   # sin la casilla del jugador
    (True, set(), {"A": 2, "B": 1}, False),            # sin regla
    (True, {("A", "B")}, {"A": 1, "B": 2}, False),     # bajaría de nivel
    (True, {("A", "B")}, {"A": None, "B": 1}, False),  # falta el nivel
])
def test_puede_subir(convocable, pares, niveles, esperado):
    assert reglas.puede_subir({"equipo_id": "A", "convocable_superior": convocable}, "B", niveles, pares) is esperado


def test_su_propio_equipo_siempre_puede():
    assert reglas.puede_subir({"equipo_id": "A", "convocable_superior": False}, "A", {}, set()) is True


# ---- exigencia al convocar ----------------------------------------------------------------------

def test_con_las_normas_apagadas_todo_sigue_como_antes():
    fake = _norma(club(estricto=False), activas=False, convocable=False)
    ok, rechazados = _permitidos(fake)
    assert JUG_A in ok and not rechazados


def test_activas_sin_regla_se_rechaza():
    ok, rechazados = _permitidos(_norma(club(estricto=False)))
    assert JUG_A not in ok and rechazados[JUG_A] == acc.MOTIVO_SIN_REGLA


def test_activas_con_regla_y_casilla_se_permite():
    ok, _ = _permitidos(_norma(club(estricto=False), pares=[(EQ_A, EQ_B)]))
    assert JUG_A in ok


def test_activas_sin_casilla_del_jugador_se_rechaza():
    ok, rechazados = _permitidos(_norma(club(estricto=False), pares=[(EQ_A, EQ_B)], convocable=False))
    assert JUG_A not in ok and rechazados[JUG_A] == acc.MOTIVO_SIN_REGLA


def test_no_se_puede_bajar_aunque_haya_regla_y_casilla():
    fake = _norma(club(estricto=False), nivel_a=1, nivel_b=2, pares=[(EQ_A, EQ_B)])
    ok, _ = _permitidos(fake)
    assert JUG_A not in ok


def test_las_normas_atan_tambien_a_la_directiva():
    fake = _norma(club(estricto=False))
    ok, _ = acc.filtrar_convocables(fake, auth_de(DIR, rol="presidente"), [JUG_A], equipo_destino_id=EQ_B, fecha=HOY)
    assert JUG_A not in ok


def test_exigir_convocable_da_un_mensaje_claro():
    fake = _norma(club(estricto=False))
    with pytest.raises(HTTPException) as e:
        acc.exigir_convocable(fake, auth_de(ENT_B), JUG_A, equipo_destino_id=EQ_B, fecha=HOY)
    assert e.value.status_code == 403 and "normas del club" in e.value.detail


def test_el_propio_equipo_no_depende_de_las_normas():
    fake = _norma(club(estricto=False), convocable=False)
    ok, _ = acc.filtrar_convocables(fake, auth_de(ENT_A), [JUG_A], equipo_destino_id=EQ_A, fecha=HOY)
    assert JUG_A in ok


# ---- base del club -----------------------------------------------------------------------------

def test_la_base_solo_ofrece_a_quien_las_normas_dejan_subir():
    fake = _norma(club(estricto=False), pares=[(EQ_A, EQ_B)])
    with cliente(fake, usuario(ENT_B)) as http:
        data = http.get("/v1/club/base-jugadores").json()["data"]
    por_id = {j["id"]: j for j in data}
    assert JUG_A in por_id and por_id[JUG_A]["convocable_para"] == [EQ_B]
    assert por_id[JUG_B]["convocable_para"] == [EQ_B]  # los de su equipo siempre


def test_la_base_oculta_a_quien_no_puede_subir():
    fake = _norma(club(estricto=False), pares=[])
    with cliente(fake, usuario(ENT_B)) as http:
        ids = {j["id"] for j in http.get("/v1/club/base-jugadores").json()["data"]}
    assert JUG_A not in ids and JUG_B in ids


def test_la_base_sin_normas_no_restringe():
    with cliente(club(estricto=False), usuario(ENT_B)) as http:
        data = http.get("/v1/club/base-jugadores").json()["data"]
    assert JUG_A in {j["id"] for j in data} and all(j["convocable_para"] is None for j in data)


# ---- Gestión: niveles y reglas --------------------------------------------------------------------

def _admin():
    return usuario(DIR, rol="administrador_club")


def test_gestion_lista_equipos_reglas_y_estado():
    fake = _norma(club(), activas=False, pares=[(EQ_A, EQ_B)])
    with cliente(fake, _admin()) as http:
        r = http.get("/v1/club/reglas-convocatoria").json()
    assert r["activas"] is False
    assert {e["id"] for e in r["equipos"]} == {EQ_A, EQ_B}
    assert r["reglas"] == [{"origen_id": EQ_A, "destino_id": EQ_B}]


def test_gestion_fija_nivel_y_borra_reglas_que_pasan_a_bajar():
    fake = _norma(club(), pares=[(EQ_A, EQ_B)])
    with cliente(fake, _admin()) as http:
        resp = http.put(f"/v1/club/equipos/{EQ_B}/nivel", json={"nivel": 5})  # B pasa a nivel más bajo que A
    assert resp.status_code == 200, resp.text
    assert resp.json()["reglas_eliminadas"] == 1
    assert fake.tables["reglas_convocatoria"] == []


def test_gestion_crea_y_quita_una_regla():
    fake = _norma(club(), pares=[])
    with cliente(fake, _admin()) as http:
        ok = http.put("/v1/club/reglas-convocatoria/regla", json={"origen_id": EQ_A, "destino_id": EQ_B, "permitida": True})
        assert ok.status_code == 200, ok.text
        assert len(fake.tables["reglas_convocatoria"]) == 1
        http.put("/v1/club/reglas-convocatoria/regla", json={"origen_id": EQ_A, "destino_id": EQ_B, "permitida": True})
        assert len(fake.tables["reglas_convocatoria"]) == 1  # sin duplicar
        http.put("/v1/club/reglas-convocatoria/regla", json={"origen_id": EQ_A, "destino_id": EQ_B, "permitida": False})
    assert fake.tables["reglas_convocatoria"] == []


def test_gestion_no_deja_crear_reglas_que_bajan_ni_sin_nivel():
    fake = _norma(club(), nivel_a=1, nivel_b=2, pares=[])
    with cliente(fake, _admin()) as http:
        bajar = http.put("/v1/club/reglas-convocatoria/regla", json={"origen_id": EQ_A, "destino_id": EQ_B, "permitida": True})
        assert bajar.status_code == 400
    fake = _norma(club(), nivel_a=None, pares=[])
    with cliente(fake, _admin()) as http:
        sin = http.put("/v1/club/reglas-convocatoria/regla", json={"origen_id": EQ_A, "destino_id": EQ_B, "permitida": True})
        assert sin.status_code == 400 and "nivel" in sin.json()["detail"].lower()


def test_gestion_no_toca_equipos_de_otro_club():
    fake = _norma(club())
    with cliente(fake, _admin()) as http:
        assert http.put(f"/v1/club/equipos/{EQ_X}/nivel", json={"nivel": 1}).status_code == 404
        assert http.put(
            "/v1/club/reglas-convocatoria/regla", json={"origen_id": EQ_A, "destino_id": EQ_X, "permitida": True}
        ).status_code == 404


def test_gestion_enciende_y_apaga_las_normas():
    fake = _norma(club(), activas=False)
    with cliente(fake, _admin()) as http:
        assert http.put("/v1/club/reglas-convocatoria/activas", json={"activas": True}).json() == {"activas": True}
    org = next(o for o in fake.tables["organizaciones"] if o["id"] == ORG)
    assert org["config"]["reglas_convocatoria"] is True
    assert "llamamientos_obligatorios" in org["config"]  # no pisa el resto de la config


def test_un_entrenador_no_gestiona_las_normas():
    with cliente(_norma(club()), usuario(ENT_A)) as http:
        assert http.get("/v1/club/reglas-convocatoria").status_code == 403
        assert http.put("/v1/club/reglas-convocatoria/activas", json={"activas": True}).status_code == 403

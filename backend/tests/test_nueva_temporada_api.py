"""El cambio de temporada no deja huérfana la plantilla antigua."""

from unittest.mock import patch

from tests.api_harness import (
    EQ_A, EQ_B, ENT_A, ENT_B, ENT_X, JUG_A, JUG_A2, JUG_A3, ORG, club, cliente, con_marcas, usuario,
)


def _fake():
    return con_marcas(club(), "equipos", "temporadas", activo=True)


def test_nueva_temporada_conserva_la_plantilla_y_promociona():
    fake = _fake()
    with patch("app.api.v1.equipos.LicenseChecker.check_team_limit", return_value=(True, None)):
        with cliente(fake, usuario(ENT_A)) as http:
            resp = http.post(f"/v1/equipos/{EQ_A}/nueva-temporada", json={
                "temporada": "2027/28",
                "jugadores_continuan": [JUG_A],
                "promociones": [{"jugador_id": JUG_A2, "equipo_id": EQ_B}],
            })
            assert resp.status_code == 201, resp.text
            body = resp.json()
            assert body["jugadores_movidos"] == 1
            assert body["jugadores_promocionados"] == 1
            nuevo_id = body["equipo_nuevo"]["id"]
            assert body["equipo_nuevo"]["temporada_id"] == body["temporada_id"]

            antigua = http.get(f"/v1/equipos/{EQ_A}/plantilla-temporada")
            assert antigua.status_code == 200, antigua.text
            filas = antigua.json()["data"]
            assert {f["jugador_id"] for f in filas} == {JUG_A, JUG_A2, JUG_A3}
            assert all(f["fecha_baja"] for f in filas)

    jugadores = {j["id"]: j["equipo_id"] for j in fake.tables["jugadores"]}
    assert jugadores[JUG_A] == nuevo_id and jugadores[JUG_A2] == EQ_B and jugadores[JUG_A3] == EQ_A
    assert next(e for e in fake.tables["equipos"] if e["id"] == EQ_A)["activo"] is False
    activas = [t["nombre"] for t in fake.tables["temporadas"] if t["organizacion_id"] == ORG and t["activa"]]
    assert activas == ["2027/28"]


def test_misma_temporada_se_rechaza():
    with patch("app.api.v1.equipos.LicenseChecker.check_team_limit", return_value=(True, None)):
        with cliente(_fake(), usuario(ENT_A)) as http:
            resp = http.post(f"/v1/equipos/{EQ_A}/nueva-temporada", json={"temporada": "2026/27"})
    assert resp.status_code == 400


def test_otro_equipo_u_otra_organizacion_no_pueden():
    with patch("app.api.v1.equipos.LicenseChecker.check_team_limit", return_value=(True, None)):
        for uid in (ENT_B, ENT_X):
            with cliente(_fake(), usuario(uid)) as http:
                resp = http.post(f"/v1/equipos/{EQ_A}/nueva-temporada", json={"temporada": "2027/28"})
            assert resp.status_code in (403, 404), (uid, resp.status_code)
        with cliente(_fake(), usuario(ENT_X)) as http:
            assert http.get(f"/v1/equipos/{EQ_A}/plantilla-temporada").status_code in (403, 404)


def test_alta_de_jugador_abre_su_pertenencia():
    fake = con_marcas(club(), "jugadores")
    with cliente(fake, usuario(ENT_A)) as http:
        resp = http.post("/v1/jugadores", json={
            "nombre": "Nuevo", "apellidos": "Fichaje", "posicion_principal": "MC", "equipo_id": EQ_A,
        })
    assert resp.status_code == 201, resp.text
    nuevo = resp.json()["id"]
    [fila] = [f for f in fake.tables["jugador_equipo_temporada"] if f["jugador_id"] == nuevo]
    assert fila["equipo_id"] == EQ_A and fila["fecha_baja"] is None

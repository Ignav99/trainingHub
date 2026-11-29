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


def _fake_insert_falla(mensaje):
    """El primer insert de equipos falla con ``mensaje``; los siguientes, no."""
    fake = _fake()
    hook_marcas = fake.insert_hooks["equipos"]
    intentos = []

    def hook(body):
        intentos.append(dict(body))
        if len(intentos) == 1:
            raise RuntimeError(mensaje)
        hook_marcas(body)

    fake.insert_hooks["equipos"] = hook
    return fake, intentos


def test_sin_columna_temporada_id_reintenta_sin_ella():
    fake, intentos = _fake_insert_falla("column equipos.temporada_id does not exist (PGRST204)")
    with patch("app.api.v1.equipos.LicenseChecker.check_team_limit", return_value=(True, None)):
        with cliente(fake, usuario(ENT_A)) as http:
            resp = http.post(f"/v1/equipos/{EQ_A}/nueva-temporada", json={"temporada": "2027/28"})
    assert resp.status_code == 201, resp.text
    assert len(intentos) == 2
    assert "temporada_id" in intentos[0] and "temporada_id" not in intentos[1]


def test_otro_error_no_reintenta_ni_duplica_el_equipo():
    import pytest

    fake, intentos = _fake_insert_falla("canceling statement due to statement timeout")
    equipos_antes = len(fake.tables["equipos"])
    with patch("app.api.v1.equipos.LicenseChecker.check_team_limit", return_value=(True, None)):
        with cliente(fake, usuario(ENT_A)) as http:
            with pytest.raises(RuntimeError, match="statement timeout"):
                http.post(f"/v1/equipos/{EQ_A}/nueva-temporada", json={"temporada": "2027/28"})
    assert len(intentos) == 1
    assert len(fake.tables["equipos"]) == equipos_antes
    assert next(e for e in fake.tables["equipos"] if e["id"] == EQ_A)["activo"] is True


def _cerrar(fake, uid=ENT_A):
    with patch("app.api.v1.equipos.LicenseChecker.check_team_limit", return_value=(True, None)):
        with cliente(fake, usuario(uid)) as http:
            return http.post(f"/v1/equipos/{EQ_A}/nueva-temporada", json={"temporada": "2027/28"})


def test_equipo_ya_cerrado_da_409():
    fake = _fake()
    next(e for e in fake.tables["equipos"] if e["id"] == EQ_A)["activo"] = False
    antes = len(fake.tables["equipos"])
    resp = _cerrar(fake)
    assert resp.status_code == 409, resp.text
    assert len(fake.tables["equipos"]) == antes


def test_cierre_a_medias_con_sucesor_da_409():
    # Quedó a medias: el equipo nuevo existe pero el anterior sigue activo.
    fake = _fake()
    fake.tables["equipos"].append({"id": "sucesor", "organizacion_id": ORG, "nombre": "Juvenil A",
                                   "temporada": "2027/28", "temporada_anterior_id": EQ_A, "activo": True})
    antes = len(fake.tables["equipos"])
    resp = _cerrar(fake)
    assert resp.status_code == 409, resp.text
    assert len(fake.tables["equipos"]) == antes


def test_doble_envio_solo_crea_un_equipo():
    fake = _fake()
    assert _cerrar(fake).status_code == 201
    assert _cerrar(fake).status_code == 409
    assert len([e for e in fake.tables["equipos"] if e.get("temporada_anterior_id") == EQ_A]) == 1


def test_cierre_concurrente_pierde_la_carrera_con_409():
    # Otro cierre desactivó el equipo entre la lectura y la reserva: la reserva condicional no
    # encuentra fila activa y no se crea nada.
    fake = _fake()
    real = fake.table

    def tabla(nombre):
        q = real(nombre)
        if nombre == "equipos":
            original = q.execute

            def execute():
                if q.op == "update":  # el otro cierre llega justo antes de la reserva
                    next(e for e in fake.tables["equipos"] if e["id"] == EQ_A)["activo"] = False
                return original()
            q.execute = execute
        return q

    fake.table = tabla
    antes = len(fake.tables["equipos"])
    resp = _cerrar(fake)
    assert resp.status_code == 409, resp.text
    assert len(fake.tables["equipos"]) == antes

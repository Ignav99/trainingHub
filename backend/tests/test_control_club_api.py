"""Control del club para la directiva: temporadas, KPIs, filtros de jugadores y cierre de temporada."""

from unittest.mock import patch

import pytest

from tests.api_harness import (
    DIR, EQ_A, EQ_B, EQ_X, ENT_A, JUG_A, JUG_A2, JUG_B, ORG, OTRA_ORG, TEMP_1, club, cliente, con_marcas,
    llamamiento, usuario,
)

EQ_VIEJO = "0e000000-0000-4000-8000-0000000000c1"
JUG_VIEJO = "0d000000-0000-4000-8000-0000000000c1"
ROLES = ["presidente", "coordinador_club", "administrador_club", "director_deportivo"]


def test_temporadas_del_club():
    with cliente(club(), usuario(DIR)) as http:
        resp = http.get("/v1/club/temporadas")
    assert resp.status_code == 200, resp.text
    assert resp.json() == [{"id": TEMP_1, "nombre": "2026/27", "fecha_inicio": "2026-07-01", "fecha_fin": "2027-06-30", "activa": True}]


def test_temporadas_sin_tabla_se_deducen_de_los_equipos():
    fake = club()
    fake.tables["equipos"].append({
        "id": EQ_VIEJO, "organizacion_id": ORG, "nombre": "Juvenil A", "categoria": "Juvenil",
        "temporada": "2025-2026", "activo": False,
    })
    real = fake.table

    def tabla(nombre):
        if nombre == "temporadas":
            raise RuntimeError("relation temporadas does not exist")
        return real(nombre)

    fake.table = tabla
    with cliente(fake, usuario(DIR)) as http:
        resp = http.get("/v1/club/temporadas")
    assert resp.status_code == 200, resp.text
    assert [(t["nombre"], t["activa"], t["id"]) for t in resp.json()] == [("2026/27", True, None), ("2025/26", False, None)]


def _con_equipo_viejo(fake):
    fake.tables["equipos"].append({
        "id": EQ_VIEJO, "organizacion_id": ORG, "nombre": "Juvenil A", "categoria": "Juvenil",
        "temporada": "2025/26", "activo": False,
    })
    fake.tables["jugadores"].append({
        "id": JUG_VIEJO, "equipo_id": EQ_VIEJO, "nombre": "Zoe", "apellidos": "Zamora",
        "estado": "activo", "es_invitado": False,
    })
    return fake


def test_control_cuenta_pendientes_sin_equipo_y_lesionados():
    fake = _con_equipo_viejo(club())
    llamamiento(fake, estado="pendiente")
    for j in fake.tables["jugadores"]:
        if j["id"] == JUG_B:
            j["estado"] = "lesionado"
    with cliente(fake, usuario(DIR)) as http:
        resp = http.get("/v1/club/control")
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["llamamientos_pendientes"] == 1
    assert body["jugadores_sin_equipo_activo"] == 1
    assert body["lesionados_por_equipo"] == [{"equipo_id": EQ_B, "nombre": "Senior", "categoria": "Senior", "lesionados": 1}]
    assert body["temporada_activa"] == "2026/27"


def test_control_no_mezcla_otra_organizacion():
    fake = _con_equipo_viejo(club())
    llamamiento(fake, estado="pendiente")
    for j in fake.tables["jugadores"]:
        j["estado"] = "lesionado"
    with cliente(fake, usuario(DIR, org=OTRA_ORG)) as http:
        body = http.get("/v1/club/control").json()
        temporadas = http.get("/v1/club/temporadas").json()
    assert body["llamamientos_pendientes"] == 0
    assert body["jugadores_sin_equipo_activo"] == 0
    assert [x["equipo_id"] for x in body["lesionados_por_equipo"]] == [EQ_X]
    assert [t["id"] for t in temporadas] != [TEMP_1]


def test_control_y_temporadas_solo_directiva():
    with cliente(club(), usuario(ENT_A)) as http:
        assert http.get("/v1/club/control").status_code == 403
        assert http.get("/v1/club/temporadas").status_code == 403


def test_control_y_temporadas_declaran_response_model():
    from app.main import app

    paths = app.openapi()["paths"]
    for ruta in ("/v1/club/control", "/v1/club/temporadas"):
        esquema = paths[ruta]["get"]["responses"]["200"]["content"]["application/json"]["schema"]
        assert esquema, ruta
        assert "$ref" in esquema or "$ref" in esquema.get("items", {}), (ruta, esquema)


def test_jugadores_filtra_por_categoria_temporada_y_estado():
    fake = club()
    for j in fake.tables["jugadores"]:
        if j["id"] == JUG_B:
            j["estado"] = "lesionado"
    with cliente(fake, usuario(DIR)) as http:
        assert http.get("/v1/club/jugadores", params={"categoria": "Juvenil"}).json()["total"] == 3
        assert http.get("/v1/club/jugadores", params={"temporada": "2025/26"}).json()["total"] == 0
        assert http.get("/v1/club/jugadores", params={"temporada": "2026-2027"}).json()["total"] == 4
        lesionados = http.get("/v1/club/jugadores", params={"estado": "lesionado"}).json()
        assert lesionados["total"] == 1 and lesionados["data"][0]["id"] == JUG_B
        assert http.get("/v1/club/jugadores", params={"equipo_id": EQ_A, "categoria": "Senior"}).json()["total"] == 0


def test_jugadores_filtros_no_cruzan_de_club_y_validan_longitud():
    with cliente(club(), usuario(DIR)) as http:
        assert http.get("/v1/club/jugadores", params={"equipo_id": EQ_X}).status_code == 403
        assert http.get("/v1/club/jugadores", params={"estado": "x" * 31}).status_code == 422
        assert http.get("/v1/club/jugadores", params={"temporada": "x" * 21}).status_code == 422
        assert http.get("/v1/club/jugadores", params={"categoria": "x" * 51}).status_code == 422
        ids = {j["id"] for j in http.get("/v1/club/jugadores", params={"categoria": "Senior"}).json()["data"]}
    assert ids == {JUG_B}


@pytest.mark.parametrize("rol", ROLES)
def test_directiva_cierra_temporada_sin_ser_del_equipo(rol):
    fake = con_marcas(club(), "equipos", "temporadas", activo=True)
    with patch("app.api.v1.equipos.LicenseChecker.check_team_limit", return_value=(True, None)):
        with cliente(fake, usuario(DIR, rol=rol)) as http:
            resp = http.post(f"/v1/equipos/{EQ_A}/nueva-temporada", json={
                "temporada": "2027/28",
                "jugadores_continuan": [JUG_A],
                "promociones": [{"jugador_id": JUG_A2, "equipo_id": EQ_B}],
            })
            assert resp.status_code == 201, resp.text
            assert resp.json()["jugadores_movidos"] == 1 and resp.json()["jugadores_promocionados"] == 1
            assert http.get(f"/v1/equipos/{EQ_A}/plantilla-temporada").status_code == 200


def test_secretaria_no_cierra_temporada():
    fake = con_marcas(club(), "equipos", "temporadas", activo=True)
    with patch("app.api.v1.equipos.LicenseChecker.check_team_limit", return_value=(True, None)):
        with cliente(fake, usuario(DIR, rol="secretario")) as http:
            resp = http.post(f"/v1/equipos/{EQ_A}/nueva-temporada", json={"temporada": "2027/28"})
            assert resp.status_code == 403
            assert http.get(f"/v1/equipos/{EQ_A}/plantilla-temporada").status_code == 403


def test_directiva_no_cierra_temporada_de_otro_club():
    fake = con_marcas(club(), "equipos", "temporadas", activo=True)
    with patch("app.api.v1.equipos.LicenseChecker.check_team_limit", return_value=(True, None)):
        with cliente(fake, usuario(DIR)) as http:
            assert http.post(f"/v1/equipos/{EQ_X}/nueva-temporada", json={"temporada": "2027/28"}).status_code == 404
            assert http.get(f"/v1/equipos/{EQ_X}/plantilla-temporada").status_code == 404


def test_directiva_uuid_mal_formado_en_cierre_422():
    with cliente(club(), usuario(DIR)) as http:
        assert http.post("/v1/equipos/no-es-uuid/nueva-temporada", json={"temporada": "2027/28"}).status_code == 422
        assert http.get("/v1/equipos/no-es-uuid/plantilla-temporada").status_code == 422


TEMP_VIEJA = "07000000-0000-4000-8000-0000000000c1"


def test_jugadores_filtra_por_temporada_id_y_no_por_texto():
    fake = club()
    fake.tables["temporadas"].append({"id": TEMP_VIEJA, "organizacion_id": ORG, "nombre": "2025/26",
                                      "fecha_inicio": "2025-07-01", "fecha_fin": "2026-06-30", "activa": False})
    # Texto de equipos.temporada desalineado con su temporada_id: manda el id.
    for e in fake.tables["equipos"]:
        if e["id"] == EQ_B:
            e["temporada"] = "Temporada 26-27"
    with cliente(fake, usuario(DIR)) as http:
        actual = http.get("/v1/club/jugadores", params={"temporada_id": TEMP_1}).json()
        vieja = http.get("/v1/club/jugadores", params={"temporada_id": TEMP_VIEJA}).json()
        todas = http.get("/v1/club/jugadores").json()
    assert actual["total"] == 4
    assert vieja["total"] == 0
    assert todas["total"] == 4


def test_jugadores_temporada_id_ajena_404_y_mal_formada_422():
    from tests.api_harness import TEMP_X

    with cliente(club(), usuario(DIR)) as http:
        assert http.get("/v1/club/jugadores", params={"temporada_id": TEMP_X}).status_code == 404
        assert http.get("/v1/club/jugadores", params={"temporada_id": "no-es-uuid"}).status_code == 422


def test_control_no_se_queda_corto_con_mas_de_1000_filas(monkeypatch):
    """PostgREST corta cada respuesta en 1000 filas (max-rows): los KPIs paginan."""
    from tests.fake_supabase import _Query

    original = _Query.execute

    def execute_con_tope(self):
        r = original(self)
        if self.op == "select" and r is not None and isinstance(getattr(r, "data", None), list):
            r.data = r.data[:1000]
        return r

    monkeypatch.setattr(_Query, "execute", execute_con_tope)
    fake = _con_equipo_viejo(club())
    fake.tables["jugadores"].extend(
        {"id": f"viejo-{i:05d}", "equipo_id": EQ_VIEJO, "nombre": "J", "apellidos": str(i),
         "estado": "activo", "es_invitado": False}
        for i in range(1204)
    )
    fake.tables["llamamientos_jugador"].extend(
        {"id": f"ll-{i:05d}", "organizacion_id": ORG, "estado": "pendiente"} for i in range(1100)
    )
    with cliente(fake, usuario(DIR)) as http:
        body = http.get("/v1/club/control").json()
    assert body["jugadores_sin_equipo_activo"] == 1205
    assert body["llamamientos_pendientes"] == 1100


def test_paginar_filas_recorre_paginas_hasta_una_incompleta():
    from app.api.v1.club_admin import _todas_las_filas

    datos = list(range(2345))
    rangos = []

    class Q:
        def range(self, desde, hasta):
            rangos.append((desde, hasta))
            self.r = (desde, hasta)
            return self

        def execute(self):
            from types import SimpleNamespace
            return SimpleNamespace(data=datos[self.r[0]: self.r[1] + 1])

    assert _todas_las_filas(lambda: Q(), pagina=1000) == datos
    assert rangos == [(0, 999), (1000, 1999), (2000, 2999)]

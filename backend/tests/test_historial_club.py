"""Trayectoria del jugador en el club: equipos por temporada, llamamientos, lesiones
(sin datos clínicos), valoraciones y números por temporada."""

import pytest

from tests.api_harness import DIR, EQ_A, EQ_B, ENT_A, ENT_B, ENT_X, JUG_A, JUG_X, club, cliente, llamamiento, usuario

RUTA = f"/v1/jugadores/{JUG_A}/historial-club"


def _sembrar(fake):
    fake.tables["registros_medicos"] = [{
        "id": "rm-1", "jugador_id": JUG_A, "equipo_id": EQ_A, "tipo": "lesion", "estado": "activo",
        "fecha_inicio": "2026-10-01", "fecha_alta": None,
        "diagnostico": "rotura fibrilar", "tratamiento": "x", "medicacion": "y",
    }]
    fake.tables["jugador_evaluaciones"] = [{"id": "ev-1", "jugador_id": JUG_A, "bloque": "valoracion", "fecha": "2026-09-15"}]
    fake.tables["partidos"].append({"id": "p-1", "equipo_id": EQ_A, "fecha": "2026-10-05"})
    fake.tables["partidos"].append({"id": "p-2", "equipo_id": EQ_A, "fecha": "2026-03-10"})
    fake.tables["convocatorias"] = [
        {"partido_id": "p-1", "jugador_id": JUG_A, "titular": True, "minutos_jugados": 90, "goles": 1, "asistencias": 0},
        {"partido_id": "p-2", "jugador_id": JUG_A, "titular": False, "minutos_jugados": 20, "goles": 0, "asistencias": 1},
    ]
    return fake


def test_equipo_propio_ve_toda_la_trayectoria():
    with cliente(_sembrar(club()), usuario(ENT_A)) as http:
        resp = http.get(RUTA)
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["equipo_principal"]["id"] == EQ_A
    [pert] = body["pertenencias"]
    assert pert["equipo"]["nombre"] == "Juvenil A" and pert["temporada"] == "2026/27"
    assert [t["temporada"] for t in body["temporadas"]] == ["2026/27", "2025/26"]
    assert body["temporadas"][0] == {
        "temporada": "2026/27", "convocatorias": 1, "titularidades": 1, "minutos": 90, "goles": 1, "asistencias": 0,
    }
    [lesion] = body["lesiones"]
    assert lesion["tipo"] == "lesion" and lesion["equipo"]["id"] == EQ_A
    assert not {"diagnostico", "tratamiento", "medicacion"} & set(lesion)
    assert body["evaluaciones"][0]["bloque"] == "valoracion"


@pytest.mark.parametrize("rol", ["presidente", "coordinador_club", "administrador_club", "director_deportivo"])
def test_directiva_ve_la_trayectoria_sin_ser_del_equipo(rol):
    with cliente(_sembrar(club()), usuario(DIR, rol=rol)) as http:
        assert http.get(RUTA).status_code == 200


def test_secretaria_no_ve_la_trayectoria():
    with cliente(_sembrar(club()), usuario(DIR, rol="secretario")) as http:
        assert http.get(RUTA).status_code == 403


def test_otro_equipo_sin_llamamiento_403_y_con_llamamiento_200():
    fake = _sembrar(club())
    with cliente(fake, usuario(ENT_B)) as http:
        assert http.get(RUTA).status_code == 403
    llamamiento(fake)
    with cliente(fake, usuario(ENT_B)) as http:
        resp = http.get(RUTA)
    assert resp.status_code == 200, resp.text
    [ll] = resp.json()["llamamientos"]
    assert ll["estado"] == "aceptado" and ll["equipo_destino"]["id"] == EQ_B and ll["equipo_origen"]["id"] == EQ_A


def test_otra_organizacion_404():
    with cliente(club(), usuario(ENT_X)) as http:
        assert http.get(RUTA).status_code == 404
    with cliente(club(), usuario(DIR)) as http:
        assert http.get(f"/v1/jugadores/{JUG_X}/historial-club").status_code == 404


def test_uuid_mal_formado_422():
    with cliente(club(), usuario(DIR)) as http:
        assert http.get("/v1/jugadores/no-es-uuid/historial-club").status_code == 422


def test_sin_pertenencias_usa_el_equipo_actual():
    fake = club()
    fake.tables["jugador_equipo_temporada"] = []
    with cliente(fake, usuario(ENT_A)) as http:
        body = http.get(RUTA).json()
    assert body["pertenencias"][0]["equipo"]["id"] == EQ_A
    assert body["pertenencias"][0]["temporada"] == "2026/27"


def test_sin_tablas_de_la_094_responde_vacio_y_no_500():
    fake = club()
    del fake.tables["jugador_equipo_temporada"]
    del fake.tables["temporadas"]
    del fake.tables["llamamientos_jugador"]

    real = fake.table

    def tabla(nombre):
        if nombre in ("jugador_equipo_temporada", "temporadas", "llamamientos_jugador"):
            raise RuntimeError(f"relation {nombre} does not exist")
        return real(nombre)

    fake.table = tabla
    with cliente(fake, usuario(ENT_A)) as http:
        resp = http.get(RUTA)
    assert resp.status_code == 200, resp.text
    assert resp.json()["llamamientos"] == []

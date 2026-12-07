"""Varios partidos en un microciclo: el principal más los que se vinculan en plan_ct.partidos_extra."""

import uuid

import pytest
from fastapi import HTTPException

from app.services.microciclo_partido import cargar_partidos_extra, ids_partidos_extra, sanear_partidos_extra
from tests.api_harness import ENT_B, EQ_A, EQ_B, ORG, PAR_B, club, cliente, usuario

PAR_B2 = "0b000000-0000-4000-8000-0000000000b2"
PAR_A = "0b000000-0000-4000-8000-0000000000a1"
MICRO = "0c100000-0000-4000-8000-000000000001"
MARCA = "2026-12-01T10:00:00"


def _fake():
    fake = club()
    fake.tables["partidos"] = [
        {"id": PAR_B, "equipo_id": EQ_B, "fecha": "2026-12-09", "competicion": "amistoso"},
        {"id": PAR_B2, "equipo_id": EQ_B, "fecha": "2026-12-13", "competicion": "liga"},
        {"id": PAR_A, "equipo_id": EQ_A, "fecha": "2026-12-12", "competicion": "liga"},
    ]
    fake.tables["microciclos"] = [{
        "id": MICRO, "equipo_id": EQ_B, "fecha_inicio": "2026-12-07", "fecha_fin": "2026-12-13",
        "estado": "planificado", "partido_id": PAR_B, "plan_ct": {"olfato_ct": "Semana de dos partidos"},
        "created_at": MARCA, "updated_at": MARCA,
    }]
    return fake


def test_ids_sin_repetidos_sin_principal_y_sin_basura():
    plan = {"partidos_extra": [PAR_B2, PAR_B2, PAR_B, "no-uuid", None]}
    assert ids_partidos_extra(plan, PAR_B) == [PAR_B2]
    assert ids_partidos_extra({}, PAR_B) == []
    assert ids_partidos_extra({"partidos_extra": "x"}, PAR_B) == []


def test_sanear_acepta_partidos_del_equipo_y_quita_el_principal():
    fake = _fake()
    assert sanear_partidos_extra(fake, EQ_B, PAR_B, [PAR_B2, PAR_B]) == [PAR_B2]


def test_sanear_rechaza_partidos_de_otro_equipo_e_ids_rotos():
    fake = _fake()
    with pytest.raises(HTTPException) as e:
        sanear_partidos_extra(fake, EQ_B, PAR_B, [PAR_B2, PAR_A])
    assert e.value.status_code == 404
    with pytest.raises(HTTPException):
        sanear_partidos_extra(fake, EQ_B, PAR_B, ["no-es-uuid"])
    with pytest.raises(HTTPException):
        sanear_partidos_extra(fake, EQ_B, PAR_B, [str(uuid.uuid4())])


def test_cargar_devuelve_solo_los_extra_del_equipo():
    fake = _fake()
    micro = {"equipo_id": EQ_B, "partido_id": PAR_B, "plan_ct": {"partidos_extra": [PAR_B2, PAR_A]}}
    assert [p["id"] for p in cargar_partidos_extra(fake, micro)] == [PAR_B2]


def test_put_guarda_los_partidos_extra_y_conserva_el_olfato():
    fake = _fake()
    with cliente(fake, usuario(ENT_B)) as http:
        resp = http.put(f"/v1/microciclos/{MICRO}", json={"plan_ct": {"partidos_extra": [PAR_B2, PAR_B2]}})
    assert resp.status_code == 200, resp.text
    plan = fake.tables["microciclos"][0]["plan_ct"]
    assert plan["partidos_extra"] == [PAR_B2]
    assert plan["olfato_ct"] == "Semana de dos partidos"


def test_put_con_un_partido_ajeno_da_404_y_no_escribe():
    fake = _fake()
    with cliente(fake, usuario(ENT_B)) as http:
        resp = http.put(f"/v1/microciclos/{MICRO}", json={"plan_ct": {"partidos_extra": [PAR_A]}})
    assert resp.status_code == 404, resp.text
    assert "partidos_extra" not in fake.tables["microciclos"][0]["plan_ct"]

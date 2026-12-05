"""Vaciar la convocatoria de un partido: solo ese partido, solo su equipo."""

import uuid

from tests.api_harness import ENT_B, ENT_X, EQ_A, EQ_B, JUG_A, JUG_B, PAR_B, club, cliente, usuario

PAR_A = "0b000000-0000-4000-8000-0000000000a1"


def _con_convocatorias():
    fake = club()
    fake.tables["partidos"].append({"id": PAR_A, "equipo_id": EQ_A, "fecha": "2026-12-05"})
    fake.tables["convocatorias"] = [
        {"id": str(uuid.uuid4()), "partido_id": PAR_B, "jugador_id": JUG_B, "titular": True},
        {"id": str(uuid.uuid4()), "partido_id": PAR_B, "jugador_id": JUG_A, "titular": False},
        {"id": str(uuid.uuid4()), "partido_id": PAR_A, "jugador_id": JUG_A, "titular": True},
    ]
    return fake


def _de(fake, partido):
    return [c for c in fake.tables["convocatorias"] if c["partido_id"] == partido]


def test_vaciar_borra_solo_ese_partido():
    fake = _con_convocatorias()
    with cliente(fake, usuario(ENT_B)) as http:
        resp = http.delete(f"/v1/convocatorias/partido/{PAR_B}")
    assert resp.status_code == 204, resp.text
    assert _de(fake, PAR_B) == []
    assert len(_de(fake, PAR_A)) == 1


def test_otro_club_no_puede_vaciar_ni_ver_que_existe():
    fake = _con_convocatorias()
    with cliente(fake, usuario(ENT_X)) as http:
        resp = http.delete(f"/v1/convocatorias/partido/{PAR_B}")
    assert resp.status_code == 404, resp.text
    assert len(_de(fake, PAR_B)) == 2


def test_quitar_un_convocado_sigue_funcionando():
    fake = _con_convocatorias()
    cid = _de(fake, PAR_B)[0]["id"]
    with cliente(fake, usuario(ENT_B)) as http:
        assert http.delete(f"/v1/convocatorias/{cid}").status_code == 204
    assert len(_de(fake, PAR_B)) == 1

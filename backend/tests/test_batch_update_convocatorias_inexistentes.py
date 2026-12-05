"""Guardar la alineación no debe fallar porque una convocatoria ya no exista."""

import uuid

from tests.api_harness import ENT_B, ENT_X, EQ_B, JUG_A, JUG_B, PAR_B, club, cliente, usuario

FANTASMA = "14fdeaa2-ac9b-45e6-9b94-a1a2ba01e472"


def _fake():
    fake = club()
    fake.tables["convocatorias"] = [
        {"id": str(uuid.uuid4()), "partido_id": PAR_B, "jugador_id": JUG_B, "titular": False},
        {"id": str(uuid.uuid4()), "partido_id": PAR_B, "jugador_id": JUG_A, "titular": False},
    ]
    return fake


def test_una_convocatoria_borrada_no_tumba_el_guardado():
    fake = _fake()
    ids = [c["id"] for c in fake.tables["convocatorias"]]
    lote = [{"id": ids[0], "titular": True}, {"id": FANTASMA, "titular": True}, {"id": ids[1], "titular": True}]
    with cliente(fake, usuario(ENT_B)) as http:
        resp = http.put("/v1/convocatorias/batch-update", json=lote)
    assert resp.status_code == 200, resp.text
    assert resp.json()["updated"] == 2 and resp.json()["skipped"] == 1
    assert all(c["titular"] for c in fake.tables["convocatorias"])


def test_si_todas_han_desaparecido_no_falla_y_no_actualiza_nada():
    fake = _fake()
    with cliente(fake, usuario(ENT_B)) as http:
        resp = http.put("/v1/convocatorias/batch-update", json=[{"id": FANTASMA, "titular": True}])
    assert resp.status_code == 200, resp.text
    assert resp.json()["updated"] == 0


def test_las_de_otro_club_siguen_dando_404_y_no_se_escribe_nada():
    fake = _fake()
    ids = [c["id"] for c in fake.tables["convocatorias"]]
    with cliente(fake, usuario(ENT_X)) as http:
        resp = http.put("/v1/convocatorias/batch-update", json=[{"id": ids[0], "titular": True}])
    assert resp.status_code == 404, resp.text
    assert not any(c["titular"] for c in fake.tables["convocatorias"])


def test_un_id_mal_formado_sigue_siendo_404():
    fake = _fake()
    with cliente(fake, usuario(ENT_B)) as http:
        resp = http.put("/v1/convocatorias/batch-update", json=[{"id": "no-es-un-uuid", "titular": True}])
    assert resp.status_code == 404, resp.text

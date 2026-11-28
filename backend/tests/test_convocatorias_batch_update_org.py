"""PUT /convocatorias/batch-update: cada convocatoria del lote tiene que ser del club del usuario."""

from tests.api_harness import ENT_B, ENT_X, EQ_X, HOY, JUG_B, JUG_X, PAR_B, club, cliente, usuario

CONV_B = "0f000000-0000-4000-8000-0000000c0b01"
CONV_X = "0f000000-0000-4000-8000-0000000c0f01"
PAR_X = "0b000000-0000-4000-8000-0000000000f1"


def _club():
    fake = club(estricto=False)
    fake.tables["partidos"].append({"id": PAR_X, "equipo_id": EQ_X, "fecha": HOY.isoformat()})
    fake.tables["convocatorias"] += [
        {"id": CONV_B, "partido_id": PAR_B, "jugador_id": JUG_B, "minutos_jugados": 0, "goles": 0},
        {"id": CONV_X, "partido_id": PAR_X, "jugador_id": JUG_X, "minutos_jugados": 0, "goles": 0},
    ]
    return fake


def _conv(fake, cid):
    return next(c for c in fake.tables["convocatorias"] if c["id"] == cid)


def test_convocatoria_de_otro_club_404_y_no_cambia_nada():
    fake = _club()
    with cliente(fake, usuario(ENT_X)) as http:
        resp = http.put("/v1/convocatorias/batch-update", json=[
            {"id": CONV_X, "goles": 2},
            {"id": CONV_B, "goles": 5, "minutos_jugados": 90},
        ])
    assert resp.status_code == 404, resp.text
    assert _conv(fake, CONV_B)["goles"] == 0
    assert _conv(fake, CONV_B)["minutos_jugados"] == 0
    assert _conv(fake, CONV_X)["goles"] == 0, "el lote se rechaza entero, antes de escribir"
    assert any(a["accion"] == "acceso_denegado" for a in fake.tables["audit_log"])


def test_convocatoria_inexistente_404():
    fake = _club()
    with cliente(fake, usuario(ENT_B)) as http:
        resp = http.put("/v1/convocatorias/batch-update", json=[
            {"id": CONV_B, "goles": 1},
            {"id": "0f000000-0000-4000-8000-00000000dead", "goles": 1},
        ])
    assert resp.status_code == 404, resp.text
    assert _conv(fake, CONV_B)["goles"] == 0


def test_mismo_club_actualiza():
    fake = _club()
    with cliente(fake, usuario(ENT_B)) as http:
        resp = http.put("/v1/convocatorias/batch-update", json=[{"id": CONV_B, "goles": 3}])
    assert resp.status_code == 200, resp.text
    assert _conv(fake, CONV_B)["goles"] == 3


def test_lote_comprueba_el_club_con_consultas_constantes():
    fake = _club()
    ids = []
    for i in range(30):
        cid = f"0f000000-0000-4000-8000-0000001{i:05d}"
        fake.tables["convocatorias"].append({"id": cid, "partido_id": PAR_B, "jugador_id": JUG_B, "goles": 0})
        ids.append(cid)
    from app.services.acceso_recurso import exigir_recursos
    from tests.api_harness import auth_de

    contador = {"n": 0}
    original = fake.table

    def contar(nombre):
        contador["n"] += 1
        return original(nombre)

    fake.table = contar
    filas = exigir_recursos(fake, auth_de(ENT_B), "convocatoria", ids)
    assert set(filas) == set(ids)
    assert contador["n"] <= 4

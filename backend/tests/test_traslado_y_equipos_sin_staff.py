"""La directiva ve todos los equipos del club (también sin entrenador) y puede mover jugadores entre ellos."""

from tests.api_harness import DIR, ENT_A, EQ_A, EQ_B, EQ_X, JUG_A, club, cliente, usuario


def _jugador(fake, jid=JUG_A):
    return next(j for j in fake.tables["jugadores"] if j["id"] == jid)


def test_directiva_ve_todos_los_equipos_activos_de_su_club():
    fake = club()
    with cliente(fake, usuario(DIR)) as http:
        resp = http.get("/v1/equipos")
    assert resp.status_code == 200, resp.text
    ids = {e["id"] for e in resp.json()["data"]}
    assert {EQ_A, EQ_B} <= ids
    assert EQ_X not in ids  # otro club


def test_el_staff_solo_ve_sus_equipos():
    fake = club()
    with cliente(fake, usuario(ENT_A)) as http:
        ids = {e["id"] for e in http.get("/v1/equipos").json()["data"]}
    assert ids == {EQ_A}


def test_directiva_mueve_un_jugador_a_otro_equipo():
    fake = club()
    with cliente(fake, usuario(DIR)) as http:
        resp = http.put(f"/v1/jugadores/{JUG_A}/equipo", json={"equipo_id": EQ_B})
    assert resp.status_code == 200, resp.text
    assert _jugador(fake)["equipo_id"] == EQ_B


def test_mover_al_mismo_equipo_no_cambia_nada():
    fake = club()
    with cliente(fake, usuario(DIR)) as http:
        resp = http.put(f"/v1/jugadores/{JUG_A}/equipo", json={"equipo_id": EQ_A})
    assert resp.status_code == 200, resp.text
    assert _jugador(fake)["equipo_id"] == EQ_A


def test_entrenador_no_puede_mandar_un_jugador_a_un_equipo_ajeno():
    fake = club()
    with cliente(fake, usuario(ENT_A)) as http:
        assert http.put(f"/v1/jugadores/{JUG_A}/equipo", json={"equipo_id": EQ_B}).status_code == 403
    assert _jugador(fake)["equipo_id"] == EQ_A


def test_no_se_puede_mover_a_un_equipo_de_otro_club():
    fake = club()
    with cliente(fake, usuario(DIR)) as http:
        assert http.put(f"/v1/jugadores/{JUG_A}/equipo", json={"equipo_id": EQ_X}).status_code == 404
    assert _jugador(fake)["equipo_id"] == EQ_A


def test_mover_deja_trayectoria_y_la_directiva_sigue_sin_editar_la_ficha():
    fake = club()
    with cliente(fake, usuario(DIR)) as http:
        assert http.put(f"/v1/jugadores/{JUG_A}", json={"apodo": "x"}).status_code == 403
        assert http.put(f"/v1/jugadores/{JUG_A}/equipo", json={"equipo_id": EQ_B}).status_code == 200
    assert _jugador(fake).get("apodo") is None
    assert _jugador(fake)["equipo_id"] == EQ_B


def test_la_ficha_devuelve_el_equipo_del_jugador():
    fake = club()
    with cliente(fake, usuario(ENT_A)) as http:
        resp = http.get(f"/v1/jugadores/{JUG_A}")
    assert resp.status_code == 200, resp.text
    equipo = resp.json().get("equipos")
    assert equipo and equipo.get("nombre"), resp.json()


def test_el_administrador_del_club_ve_todos_los_equipos_y_mueve_jugadores():
    fake = club()
    with cliente(fake, usuario(DIR, rol="admin")) as http:
        ids = {e["id"] for e in http.get("/v1/equipos").json()["data"]}
        assert {EQ_A, EQ_B} <= ids and EQ_X not in ids
        assert http.put(f"/v1/jugadores/{JUG_A}/equipo", json={"equipo_id": EQ_B}).status_code == 200
    assert _jugador(fake)["equipo_id"] == EQ_B

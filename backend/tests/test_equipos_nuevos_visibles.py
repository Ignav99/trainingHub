"""Un equipo creado en Gestión sale en los listados por temporada y cuenta a sus jugadores."""

from tests.api_harness import DIR, EQ_A, JUG_A, ORG, TEMP_1, club, cliente, usuario

EQ_SIN_TEMPORADA = "0e000000-0000-4000-8000-0000000000e1"


def _equipo_sin_temporada_id(fake):
    fake.tables["equipos"].append({
        "id": EQ_SIN_TEMPORADA, "organizacion_id": ORG, "nombre": "Juvenil CAC", "categoria": "Juvenil",
        "temporada": "2026/27", "activo": True,
        "created_at": "2026-12-02T10:00:00", "updated_at": "2026-12-02T10:00:00",
    })


def _mover_jugador(fake, destino, **extra):
    jugador = next(j for j in fake.tables["jugadores"] if j["id"] == JUG_A)
    jugador["equipo_id"] = destino
    jugador.update(extra)


def test_crear_equipo_le_asigna_la_temporada_del_club():
    fake = club()
    with cliente(fake, usuario(DIR, rol="administrador_club")) as http:
        resp = http.post("/v1/club/equipos", json={"nombre": "SamCam", "categoria": "Juvenil", "temporada": "2026/27"})
    assert resp.status_code in (200, 201), resp.text
    assert resp.json()["temporada_id"] == TEMP_1


def test_crear_equipo_sin_temporada_usa_la_activa():
    fake = club()
    with cliente(fake, usuario(DIR, rol="administrador_club")) as http:
        resp = http.post("/v1/club/equipos", json={"nombre": "SamCam"})
    assert resp.status_code in (200, 201), resp.text
    assert resp.json()["temporada_id"] == TEMP_1


def test_base_filtrada_por_temporada_incluye_equipos_antiguos_sin_temporada_id():
    fake = club()
    _equipo_sin_temporada_id(fake)
    _mover_jugador(fake, EQ_SIN_TEMPORADA)
    with cliente(fake, usuario(DIR, rol="administrador_club")) as http:
        resp = http.get("/v1/club/jugadores", params={"temporada_id": TEMP_1, "limit": 200})
    assert resp.status_code == 200, resp.text
    assert JUG_A in {j["id"] for j in resp.json()["data"]}


def test_el_contador_de_equipos_cuenta_juveniles_y_no_invitados():
    fake = club()
    _equipo_sin_temporada_id(fake)
    _mover_jugador(fake, EQ_SIN_TEMPORADA, es_invitado=True, tipo_jugador="juvenil")
    with cliente(fake, usuario(DIR, rol="administrador_club")) as http:
        equipos = {e["id"]: e for e in http.get("/v1/club/equipos").json()}
        detalle = http.get(f"/v1/club/equipos/{EQ_SIN_TEMPORADA}").json()
    assert equipos[EQ_SIN_TEMPORADA]["num_jugadores"] == 1
    assert detalle["num_jugadores"] == 1


def test_un_invitado_puntual_no_cuenta():
    fake = club()
    _equipo_sin_temporada_id(fake)
    _mover_jugador(fake, EQ_SIN_TEMPORADA, es_invitado=True, tipo_jugador="invitado")
    with cliente(fake, usuario(DIR, rol="administrador_club")) as http:
        equipos = {e["id"]: e for e in http.get("/v1/club/equipos").json()}
    assert equipos[EQ_SIN_TEMPORADA]["num_jugadores"] == 0

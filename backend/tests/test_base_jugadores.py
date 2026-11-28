"""Base de jugadores del club: cualquier staff busca, nadie ve datos clínicos."""

from tests.api_harness import (
    DIR, EQ_A, EQ_B, EQ_X, ENT_A, ENT_B, ENT_X, JUG_A, JUG_A2, JUG_B, JUG_USER, JUG_X, club, cliente, llamamiento, usuario,
)

PROHIBIDOS = {"notas", "motivo_baja", "estado", "disponibilidad", "fecha_nacimiento", "fecha_lesion"}


def test_staff_de_otro_equipo_busca_en_todo_el_club_sin_datos_sensibles():
    fake = club()
    llamamiento(fake, estado="pendiente")
    with cliente(fake, usuario(ENT_B)) as http:
        resp = http.get("/v1/club/base-jugadores")
    assert resp.status_code == 200, resp.text
    datos = {d["id"]: d for d in resp.json()["data"]}
    assert JUG_X not in datos
    assert {JUG_A, JUG_B} <= set(datos)
    ana = datos[JUG_A]
    assert ana["equipo"]["id"] == EQ_A and ana["equipo"]["nombre"] == "Juvenil A"
    assert ana["es_de_mi_equipo"] is False and datos[JUG_B]["es_de_mi_equipo"] is True
    assert ana["llamamiento"]["estado"] == "pendiente"
    assert ana["anio_nacimiento"] == 2008 and ana["disponible"] is True
    assert not PROHIBIDOS & set(ana)


def test_busqueda_sin_acentos_filtros_y_paginacion():
    with cliente(club(), usuario(ENT_B)) as http:
        assert [d["id"] for d in http.get("/v1/club/base-jugadores", params={"busqueda": "diaz"}).json()["data"]] == [JUG_B]
        por_equipo = http.get("/v1/club/base-jugadores", params={"equipo_id": EQ_A}).json()
        assert por_equipo["total"] == 3 and all(d["equipo"]["id"] == EQ_A for d in por_equipo["data"])
        pagina = http.get("/v1/club/base-jugadores", params={"limit": 2, "page": 2}).json()
        assert pagina["total"] == 4 and len(pagina["data"]) == 2 and pagina["page"] == 2
        assert http.get("/v1/club/base-jugadores", params={"equipo_id": EQ_X}).status_code == 404


def test_directiva_y_otra_organizacion():
    with cliente(club(), usuario(DIR)) as http:
        assert http.get("/v1/club/base-jugadores").json()["total"] == 4
    with cliente(club(), usuario(ENT_X)) as http:
        assert [d["id"] for d in http.get("/v1/club/base-jugadores").json()["data"]] == [JUG_X]


def test_entradas_invalidas_nunca_dan_500_y_el_jugador_no_entra():
    with cliente(club(), usuario(ENT_B)) as http:
        assert http.get("/v1/club/base-jugadores", params={"equipo_id": "no-uuid"}).status_code == 422
        assert http.get("/v1/club/base-jugadores", params={"page": 0}).status_code == 422
        assert http.get("/v1/club/base-jugadores", params={"limit": 0}).status_code == 422
        assert http.get("/v1/club/base-jugadores", params={"limit": 1000}).status_code == 422
        assert http.get("/v1/club/base-jugadores", params={"page": 99}).json()["data"] == []
    with cliente(club(), usuario(JUG_USER)) as http:
        assert http.get("/v1/club/base-jugadores").status_code == 403


def test_llamamiento_ajeno_o_caducado_no_aparece_en_la_base():
    from datetime import timedelta
    from tests.api_harness import HOY
    fake = club()
    llamamiento(fake, estado="aceptado", desde=HOY - timedelta(days=9), hasta=HOY - timedelta(days=2))
    llamamiento(fake, estado="aceptado", jugador=JUG_A2, destino=EQ_A, origen=EQ_B, solicitado_por=ENT_A)
    with cliente(fake, usuario(ENT_B)) as http:
        datos = {d["id"]: d for d in http.get("/v1/club/base-jugadores").json()["data"]}
    assert datos[JUG_A]["llamamiento"] is None
    assert datos[JUG_A2]["llamamiento"] is None

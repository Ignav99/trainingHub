"""Convocar a un jugador de otro equipo exige un llamamiento aceptado que cubra la fecha.

Con ``llamamientos_obligatorios`` apagado (modo heredado) se sigue convocando a cualquiera
del club, pero nunca a un jugador de otro club, y cada rechazo queda auditado.
"""

import inspect

import pytest

from tests.api_harness import (
    ENT_B, ENT_X, HOY, JUG_A, JUG_B, JUG_X, PAR_B, SES_B, club, cliente, con_marcas, llamamiento, usuario,
)


def _batch(http, jugadores):
    return http.post("/v1/convocatorias/batch", json=[{"partido_id": PAR_B, "jugador_id": j} for j in jugadores])


def _asistencias(http, jugadores):
    return http.post(
        f"/v1/sesiones/{SES_B}/asistencias/batch",
        json={"asistencias": [{"jugador_id": j, "presente": True} for j in jugadores]},
    )


def _rechazos(fake):
    return [a for a in fake.tables["audit_log"] if a["accion"] == "acceso_denegado"]


# ---------- Partido ----------

def test_partido_estricto_rechaza_al_de_otro_equipo_sin_llamamiento():
    fake = club()
    with cliente(fake, usuario(ENT_B)) as http:
        resp = _batch(http, [JUG_B, JUG_A, JUG_X])
    assert resp.status_code == 201, resp.text
    assert resp.json()["created"] == 1 and resp.json()["rejected"] == 2
    assert [c["jugador_id"] for c in fake.tables["convocatorias"]] == [JUG_B]
    assert _rechazos(fake), "los rechazos deben auditarse"


def test_partido_con_llamamiento_de_ese_partido():
    fake = club()
    llamamiento(fake, tipo="partido", partido_id=PAR_B, desde=HOY, hasta=HOY)
    with cliente(fake, usuario(ENT_B)) as http:
        assert _batch(http, [JUG_A]).json()["created"] == 1


def test_partido_llamamiento_de_otro_partido_no_cubre():
    fake = club()
    llamamiento(fake, tipo="partido", partido_id="0b000000-0000-4000-8000-0000000000ee", desde=HOY, hasta=HOY)
    with cliente(fake, usuario(ENT_B)) as http:
        assert _batch(http, [JUG_A]).json()["rejected"] == 1


def test_partido_modo_heredado_permite_club_pero_no_otro_club():
    fake = club(estricto=False)
    with cliente(fake, usuario(ENT_B)) as http:
        resp = _batch(http, [JUG_A, JUG_X])
    assert resp.json()["created"] == 1 and resp.json()["rejected"] == 1
    assert [c["jugador_id"] for c in fake.tables["convocatorias"]] == [JUG_A]
    assert _rechazos(fake)


def test_partido_de_otra_organizacion_404():
    with cliente(club(), usuario(ENT_X)) as http:
        assert _batch(http, [JUG_X]).status_code == 404


def test_convocatoria_individual_en_los_dos_modos():
    for estricto, esperado in ((True, 403), (False, 201)):
        fake = con_marcas(club(estricto=estricto), "convocatorias")
        with cliente(fake, usuario(ENT_B)) as http:
            resp = http.post("/v1/convocatorias", json={"partido_id": PAR_B, "jugador_id": JUG_A})
        assert resp.status_code == esperado, (estricto, resp.text)
        with cliente(fake, usuario(ENT_B)) as http:
            assert http.post("/v1/convocatorias", json={"partido_id": PAR_B, "jugador_id": JUG_X}).status_code == 404
    with cliente(con_marcas(club(), "convocatorias"), usuario(ENT_X)) as http:
        assert http.post("/v1/convocatorias", json={"partido_id": PAR_B, "jugador_id": JUG_X}).status_code == 404


# ---------- Sesión ----------

def test_sesion_invitado_del_club_exige_llamamiento():
    fake = con_marcas(club(), "asistencias_sesion")
    with cliente(fake, usuario(ENT_B)) as http:
        assert http.post(f"/v1/sesiones/{SES_B}/invitados/from-org", json={"jugador_id": JUG_A}).status_code == 403
        assert http.post(f"/v1/sesiones/{SES_B}/asistencias/jugador", json={"jugador_id": JUG_A}).status_code == 403
    llamamiento(fake, tipo="sesion", sesion_id=SES_B, desde=HOY, hasta=HOY)
    with cliente(fake, usuario(ENT_B)) as http:
        resp = http.post(f"/v1/sesiones/{SES_B}/invitados/from-org", json={"jugador_id": JUG_A})
    assert resp.status_code == 200, resp.text
    assert [a["jugador_id"] for a in fake.tables["asistencias_sesion"]] == [JUG_A]


def test_sesion_modo_heredado_permite_club_y_aisla_otro_club():
    fake = con_marcas(club(estricto=False), "asistencias_sesion")
    with cliente(fake, usuario(ENT_B)) as http:
        assert http.post(f"/v1/sesiones/{SES_B}/invitados/from-org", json={"jugador_id": JUG_A}).status_code == 200
        assert http.post(f"/v1/sesiones/{SES_B}/invitados/from-org", json={"jugador_id": JUG_X}).status_code == 404
        assert http.post(f"/v1/sesiones/{SES_B}/asistencias/jugador", json={"jugador_id": JUG_X}).status_code == 404
    assert [a["jugador_id"] for a in fake.tables["asistencias_sesion"]] == [JUG_A]
    assert _rechazos(fake)


def test_sesion_de_otra_organizacion_404():
    with cliente(con_marcas(club(), "asistencias_sesion"), usuario(ENT_X)) as http:
        assert http.post(f"/v1/sesiones/{SES_B}/invitados/from-org", json={"jugador_id": JUG_X}).status_code == 404
        assert http.post(f"/v1/sesiones/{SES_B}/asistencias/jugador", json={"jugador_id": JUG_X}).status_code == 404
        assert _asistencias(http, [JUG_X]).status_code == 404


def test_alta_rapida_de_invitado_en_sesion_de_otro_club_404():
    fake = club()
    with cliente(fake, usuario(ENT_X)) as http:
        resp = http.post(f"/v1/sesiones/{SES_B}/invitados/quick-add", json={"nombre": "Colado"})
    assert resp.status_code == 404, resp.text
    assert not [j for j in fake.tables["jugadores"] if j.get("nombre") == "Colado"]


def test_lote_de_asistencias_no_borra_nada_si_hay_rechazos():
    fake = con_marcas(club(), "asistencias_sesion")
    fake.tables["asistencias_sesion"] = [{"id": "previa", "sesion_id": SES_B, "jugador_id": JUG_B, "presente": True}]
    with cliente(fake, usuario(ENT_B)) as http:
        assert _asistencias(http, [JUG_B, JUG_A]).status_code == 403
    assert [a["id"] for a in fake.tables["asistencias_sesion"]] == ["previa"]
    with cliente(fake, usuario(ENT_B)) as http:
        assert _asistencias(http, [JUG_B, JUG_X]).status_code == 404
    assert [a["id"] for a in fake.tables["asistencias_sesion"]] == ["previa"]


def test_lote_de_asistencias_modo_heredado_acepta_club():
    fake = con_marcas(club(estricto=False), "asistencias_sesion")
    with cliente(fake, usuario(ENT_B)) as http:
        resp = _asistencias(http, [JUG_B, JUG_A])
    assert resp.status_code == 200, resp.text
    assert sorted(a["jugador_id"] for a in fake.tables["asistencias_sesion"]) == sorted([JUG_B, JUG_A])


@pytest.mark.parametrize("metodo,ruta,cuerpo", [
    ("post", "/v1/convocatorias", {"partido_id": "x", "jugador_id": JUG_A}),
    ("post", "/v1/convocatorias/batch", [{"partido_id": PAR_B, "jugador_id": "x"}]),
    ("post", "/v1/sesiones/x/asistencias/jugador", {"jugador_id": JUG_A}),
    ("post", f"/v1/sesiones/{SES_B}/asistencias/jugador", {"jugador_id": "x"}),
    ("post", "/v1/sesiones/x/asistencias/batch", {"asistencias": []}),
    ("post", "/v1/sesiones/x/invitados/from-org", {"jugador_id": JUG_A}),
    ("post", f"/v1/sesiones/{SES_B}/invitados/from-org", {"jugador_id": "x"}),
    ("delete", f"/v1/sesiones/{SES_B}/asistencias/jugador/x", None),
])
def test_uuid_mal_formado_da_422(metodo, ruta, cuerpo):
    with cliente(club(), usuario(ENT_B)) as http:
        assert http.request(metodo.upper(), ruta, json=cuerpo).status_code == 422


def test_rutas_de_convocar_pasan_por_el_filtro():
    from app.api.v1 import convocatorias, sesiones

    for fn in (convocatorias.create_convocatoria, sesiones.add_invitado_from_org, sesiones.upsert_asistencia_jugador):
        assert "exigir_convocable(" in inspect.getsource(fn), fn.__name__
    for fn in (convocatorias.create_convocatorias_batch, sesiones.batch_save_asistencias):
        assert "filtrar_convocables(" in inspect.getsource(fn), fn.__name__
    fuente = inspect.getsource(sesiones.batch_save_asistencias)
    assert fuente.index("filtrar_convocables(") < fuente.index(".upsert(")
    assert ".delete(" not in fuente

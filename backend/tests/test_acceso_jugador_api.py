"""Rutas de un jugador: otro club = 404; otro equipo sin llamamiento = 403; con llamamiento = 200."""

import inspect

import pytest

from tests.api_harness import (
    ENT_A, ENT_B, ENT_X, EQ_A, EQ_B, EQ_X, JUG_A, JUG_B, JUG_X, SES_B, club, cliente, con_marcas, llamamiento, usuario,
)

EQUIPO_DE = {ENT_A: EQ_A, ENT_B: EQ_B, ENT_X: EQ_X}

# {j} = jugador objetivo, {e} = equipo propio del que llama (rutas que exigen equipo_id).
LECTURAS = [
    "/v1/jugadores/{j}",
    "/v1/jugadores/{j}/entrenamientos-margen",
    "/v1/convocatorias/jugador/{j}",
    "/v1/ficha-clinica?jugador_id={j}",
    "/v1/ficha-clinica/habitos/{j}",
    "/v1/medico?jugador_id={j}",
    "/v1/rpe/jugador/{j}",
    "/v1/rpe?jugador_id={j}",
    "/v1/carga/jugador/{j}/historial",
    "/v1/wellness/jugador/{j}/historial",
    "/v1/nutricion/overview/{j}?equipo_id={e}",
    "/v1/nutricion/perfil?equipo_id={e}&jugador_id={j}",
    "/v1/nutricion/planes?equipo_id={e}&jugador_id={j}",
    "/v1/nutricion/planes/semana?equipo_id={e}&jugador_id={j}&fecha_inicio=2026-11-23",
    "/v1/nutricion/suplementos?equipo_id={e}&jugador_id={j}",
    "/v1/nutricion/composicion?equipo_id={e}&jugador_id={j}",
    "/v1/plan-individual?jugador_id={j}&equipo_id={e}",
]

# (método, ruta, cuerpo) que escriben datos de un jugador concreto.
ESCRITURAS = [
    ("put", "/v1/ficha-clinica/habitos/{j}", {"notas": "x"}),
    ("post", "/v1/ficha-clinica", {"jugador_id": "{j}", "equipo_id": "{e}", "bloque": "valoracion",
                                   "fecha": "2026-11-28", "datos": {}}),
    ("put", "/v1/carga/wellness/{j}", {"wellness_valor": 5}),
    ("post", "/v1/rpe", {"jugador_id": "{j}", "fecha": "2026-11-28", "tipo": "manual", "titulo": "x", "rpe": 5,
                         "duracion_percibida": 30}),
    ("post", "/v1/rpe/batch", [{"jugador_id": "{j}", "fecha": "2026-11-28", "tipo": "manual", "titulo": "x",
                                "rpe": 5, "duracion_percibida": 30}]),
    ("post", "/v1/wellness", {"jugador_id": "{j}", "fecha": "2026-11-28", "sueno": 3, "fatiga": 3, "dolor": 3,
                              "estres": 3, "humor": 3}),
    ("post", "/v1/plan-individual", {"jugador_id": "{j}", "equipo_id": "{e}", "area": "fisico", "titulo": "x",
                                    "fecha": "2026-11-28"}),
]


def _url(ruta, uid, j=JUG_A):
    return ruta.format(j=j, e=EQUIPO_DE[uid])


def _cuerpo(cuerpo, uid, j=JUG_A):
    if cuerpo is None:
        return None
    if isinstance(cuerpo, list):
        return [_cuerpo(c, uid, j) for c in cuerpo]
    return {k: (v.format(j=j, e=EQUIPO_DE[uid]) if isinstance(v, str) else v) for k, v in cuerpo.items()}


@pytest.mark.parametrize("ruta", LECTURAS)
def test_otra_organizacion_recibe_404(ruta):
    fake = club()
    with cliente(fake, usuario(ENT_X)) as http:
        resp = http.get(_url(ruta, ENT_X))
    assert resp.status_code == 404, resp.text
    assert any(a["accion"] == "acceso_denegado" for a in fake.tables["audit_log"])


@pytest.mark.parametrize("ruta", LECTURAS)
def test_otro_equipo_sin_llamamiento_recibe_403(ruta):
    with cliente(club(), usuario(ENT_B)) as http:
        resp = http.get(_url(ruta, ENT_B))
    assert resp.status_code == 403, resp.text


@pytest.mark.parametrize("ruta", LECTURAS)
def test_equipo_propio_no_choca_con_el_guard(ruta):
    with cliente(club(), usuario(ENT_A)) as http:
        resp = http.get(_url(ruta, ENT_A))
    assert resp.status_code not in (403, 500), resp.text
    assert resp.status_code != 404 or resp.json()["detail"] != "Jugador no encontrado", resp.text


@pytest.mark.parametrize("metodo,ruta,cuerpo", ESCRITURAS)
def test_escribir_datos_de_jugador_de_otro_club_404(metodo, ruta, cuerpo):
    fake = club()
    with cliente(fake, usuario(ENT_X)) as http:
        resp = http.request(metodo.upper(), _url(ruta, ENT_X), json=_cuerpo(cuerpo, ENT_X))
    assert resp.status_code == 404, resp.text


@pytest.mark.parametrize("metodo,ruta,cuerpo", ESCRITURAS)
def test_escribir_datos_de_otro_equipo_sin_llamamiento_403(metodo, ruta, cuerpo):
    with cliente(club(), usuario(ENT_B)) as http:
        resp = http.request(metodo.upper(), _url(ruta, ENT_B), json=_cuerpo(cuerpo, ENT_B))
    assert resp.status_code == 403, resp.text


def test_quitar_asistencia_en_sesion_de_otro_club_404_y_propia_204():
    fake = club()
    fake.tables["asistencias_sesion"] = [{"id": "as-1", "sesion_id": SES_B, "jugador_id": JUG_B}]
    with cliente(fake, usuario(ENT_X)) as http:
        assert http.delete(f"/v1/sesiones/{SES_B}/asistencias/jugador/{JUG_B}").status_code == 404
    assert len(fake.tables["asistencias_sesion"]) == 1
    with cliente(fake, usuario(ENT_B)) as http:
        assert http.delete(f"/v1/sesiones/{SES_B}/asistencias/jugador/{JUG_B}").status_code == 204
    assert fake.tables["asistencias_sesion"] == []


def test_lote_rpe_con_un_jugador_de_otro_club_no_escribe_nada():
    fake = club()
    fila = {"fecha": "2026-11-28", "tipo": "manual", "titulo": "x", "rpe": 5, "duracion_percibida": 30}
    with cliente(fake, usuario(ENT_B)) as http:
        resp = http.post("/v1/rpe/batch", json=[{**fila, "jugador_id": JUG_B}, {**fila, "jugador_id": JUG_X}])
    assert resp.status_code == 404, resp.text
    assert not fake.tables.get("registros_rpe")


def test_con_llamamiento_aceptado_lee_ficha_y_convocatorias():
    fake = club()
    llamamiento(fake)
    with cliente(fake, usuario(ENT_B)) as http:
        assert http.get(f"/v1/jugadores/{JUG_A}").status_code == 200
        assert http.get(f"/v1/convocatorias/jugador/{JUG_A}").status_code == 200
    assert fake.tables["audit_log"][-1]["accion"] == "ver_ficha_llamamiento"


def test_equipo_propio_y_modo_heredado_leen():
    with cliente(club(), usuario(ENT_A)) as http:
        assert http.get(f"/v1/jugadores/{JUG_A}").status_code == 200
    with cliente(club(estricto=False), usuario(ENT_B)) as http:
        assert http.get(f"/v1/jugadores/{JUG_A}").status_code == 200


def test_modo_heredado_sigue_aislando_otro_club():
    with cliente(club(estricto=False), usuario(ENT_X)) as http:
        assert http.get(f"/v1/jugadores/{JUG_A}").status_code == 404
        assert http.get(f"/v1/rpe/jugador/{JUG_A}").status_code == 404


def test_modificar_exige_su_equipo_aunque_haya_llamamiento():
    fake = club()
    llamamiento(fake)
    with cliente(fake, usuario(ENT_B)) as http:
        assert http.put(f"/v1/jugadores/{JUG_A}", json={"apodo": "Intruso"}).status_code == 403
        assert http.patch(f"/v1/jugadores/{JUG_A}/estado", params={"estado": "activo"}).status_code == 403
        assert http.post(f"/v1/jugadores/{JUG_A}/promover-plantilla", json={}).status_code == 403
        assert http.delete(f"/v1/jugadores/{JUG_A}/foto").status_code == 403
        assert http.delete(f"/v1/jugadores/{JUG_A}").status_code == 403
    with cliente(fake, usuario(ENT_X)) as http:
        assert http.put(f"/v1/jugadores/{JUG_A}", json={"apodo": "Intruso"}).status_code == 404
        assert http.patch(f"/v1/jugadores/{JUG_A}/estado", params={"estado": "activo"}).status_code == 404
        assert http.post(f"/v1/jugadores/{JUG_A}/promover-plantilla", json={}).status_code == 404
        assert http.delete(f"/v1/jugadores/{JUG_A}/foto").status_code == 404
        assert http.delete(f"/v1/jugadores/{JUG_A}").status_code == 404
    jugador = next(j for j in fake.tables["jugadores"] if j["id"] == JUG_A)
    assert jugador.get("apodo") is None
    with cliente(fake, usuario(ENT_A)) as http:
        assert http.put(f"/v1/jugadores/{JUG_A}", json={"apodo": "Ani"}).status_code == 200


def test_listado_de_club_en_modo_estricto_solo_muestra_lo_legible():
    fake = club()
    with cliente(fake, usuario(ENT_B)) as http:
        ids = {j["id"] for j in http.get("/v1/jugadores", params={"organizacion_completa": True}).json()["data"]}
    assert JUG_A not in ids and JUG_B in ids
    llamamiento(fake)
    with cliente(fake, usuario(ENT_B)) as http:
        ids = {j["id"] for j in http.get("/v1/jugadores", params={"organizacion_completa": True}).json()["data"]}
    assert JUG_A in ids


def test_listado_con_equipo_de_otro_club_404():
    with cliente(club(), usuario(ENT_X, rol="admin")) as http:
        assert http.get("/v1/jugadores", params={"equipo_id": EQ_A}).status_code == 404


def test_medico_por_equipo_de_otro_club_404():
    with cliente(club(), usuario(ENT_X, rol="admin")) as http:
        assert http.get("/v1/medico", params={"equipo_id": EQ_A}).status_code == 404


def test_rpe_sin_filtro_no_mezcla_clubes():
    fake = con_marcas(club(), "registros_rpe")
    fake.tables["registros_rpe"] = [
        {"id": "0f000000-0000-4000-8000-0000000000a1", "jugador_id": JUG_A, "fecha": "2026-11-27", "tipo": "manual", "rpe": 5,
         "created_at": "2026-01-01T00:00:00+00:00"},
        {"id": "0f000000-0000-4000-8000-0000000000f1", "jugador_id": JUG_X, "fecha": "2026-11-27",
         "tipo": "manual", "rpe": 5, "created_at": "2026-01-01T00:00:00+00:00"},
    ]
    with cliente(fake, usuario(ENT_X, rol="admin")) as http:
        resp = http.get("/v1/rpe")
    assert resp.status_code == 200, resp.text
    assert {r["id"] for r in resp.json()["data"]} <= {"0f000000-0000-4000-8000-0000000000f1"}


@pytest.mark.parametrize("ruta", [
    "/v1/jugadores/no-es-uuid",
    "/v1/jugadores/no-es-uuid/entrenamientos-margen",
    "/v1/convocatorias/jugador/no-es-uuid",
    "/v1/ficha-clinica/habitos/no-es-uuid",
    "/v1/rpe/jugador/no-es-uuid",
    "/v1/carga/jugador/no-es-uuid/historial",
    "/v1/wellness/jugador/no-es-uuid/historial",
    "/v1/ficha-clinica?jugador_id=no-es-uuid",
    "/v1/medico?jugador_id=no-es-uuid",
])
def test_uuid_mal_formado_da_422(ruta):
    with cliente(club(), usuario(ENT_A)) as http:
        assert http.get(ruta).status_code == 422


def test_todas_las_lecturas_de_un_jugador_pasan_por_el_guard():
    from app.api.v1 import carga, convocatorias, ficha_clinica, jugadores, medico, nutricion, rpe, sesiones, wellness

    funciones = [
        jugadores.get_jugador, jugadores.get_entrenamientos_margen_jugador,
        convocatorias.list_convocatorias_jugador, ficha_clinica.list_evaluaciones,
        ficha_clinica.get_habitos, ficha_clinica.upsert_habitos, ficha_clinica.create_evaluacion,
        medico.list_registros_medicos, medico.create_registro_medico,
        rpe.list_rpe_by_jugador, rpe.list_rpe, rpe.create_rpe,
        carga.get_historial_jugador, carga.update_wellness,
        wellness.get_player_wellness_history, wellness.create_wellness,
        nutricion.get_nutricion_overview, nutricion.get_perfil_nutricional, nutricion.upsert_perfil_nutricional,
        nutricion.list_planes, nutricion.get_planes_semana, nutricion.create_plan,
        nutricion.list_suplementos, nutricion.create_suplemento,
        nutricion.list_composicion, nutricion.create_composicion,
    ]
    for fn in funciones:
        assert "exigir_lectura(" in inspect.getsource(fn), fn.__name__
    assert "contexto_sesion(" in inspect.getsource(sesiones.delete_asistencia_jugador)
    for fn in (rpe.create_rpe_batch, wellness.bulk_import_wellness):
        assert "exigir_lectura_lote(" in inspect.getsource(fn), fn.__name__
    for fn in (jugadores.update_jugador, jugadores.update_estado_jugador, jugadores.promover_a_plantilla,
               jugadores.delete_jugador, jugadores.upload_jugador_foto, jugadores.delete_jugador_foto):
        assert "exigir_gestion(" in inspect.getsource(fn), fn.__name__

"""Inventario: cada ruta nueva o tocada existe en OpenAPI, declara seguridad, exige token
y responde 422 (nunca 500) a un UUID mal formado."""

import pytest
from fastapi.testclient import TestClient

from tests.api_harness import DIR, ENT_A, club, cliente, ip_de_prueba, usuario

ID = "00000000-0000-4000-8000-000000000000"
MAL = "no-es-uuid"

NUEVAS = [
    ("post", "/v1/llamamientos"),
    ("get", "/v1/llamamientos"),
    ("post", "/v1/llamamientos/{llamamiento_id}/aceptar"),
    ("post", "/v1/llamamientos/{llamamiento_id}/rechazar"),
    ("post", "/v1/llamamientos/{llamamiento_id}/cancelar"),
    ("get", "/v1/club/base-jugadores"),
    ("get", "/v1/equipos/{equipo_id}/plantilla-temporada"),
    ("get", "/v1/jugadores/{jugador_id}/historial-club"),
    ("get", "/v1/club/temporadas"),
    ("get", "/v1/club/control"),
    ("get", "/v1/comunicacion/canales"),
    ("get", "/v1/comunicacion/no-leidos"),
    ("get", "/v1/comunicacion/canales/{conversacion_id}"),
    ("get", "/v1/comunicacion/canales/{conversacion_id}/mensajes"),
    ("post", "/v1/comunicacion/canales/{conversacion_id}/mensajes"),
    ("patch", "/v1/comunicacion/canales/{conversacion_id}/mensajes/{mensaje_id}"),
    ("delete", "/v1/comunicacion/canales/{conversacion_id}/mensajes/{mensaje_id}"),
    ("post", "/v1/comunicacion/canales/{conversacion_id}/mensajes/{mensaje_id}/fijar"),
    ("get", "/v1/comunicacion/canales/{conversacion_id}/mensajes/{mensaje_id}/historial"),
    ("post", "/v1/comunicacion/canales/{conversacion_id}/leido"),
    ("post", "/v1/llamamientos/{llamamiento_id}/conversacion"),
]
TOCADAS = [
    ("post", "/v1/equipos/{equipo_id}/nueva-temporada"),
    ("get", "/v1/jugadores"),
    ("get", "/v1/club/jugadores"),
    ("post", "/v1/jugadores"),
    ("get", "/v1/jugadores/{jugador_id}"),
    ("put", "/v1/jugadores/{jugador_id}"),
    ("delete", "/v1/jugadores/{jugador_id}"),
    ("post", "/v1/jugadores/{jugador_id}/foto"),
    ("delete", "/v1/jugadores/{jugador_id}/foto"),
    ("patch", "/v1/jugadores/{jugador_id}/estado"),
    ("post", "/v1/jugadores/{jugador_id}/promover-plantilla"),
    ("get", "/v1/jugadores/{jugador_id}/entrenamientos-margen"),
    ("get", "/v1/convocatorias/jugador/{jugador_id}"),
    ("post", "/v1/convocatorias"),
    ("post", "/v1/convocatorias/batch"),
    ("get", "/v1/ficha-clinica"),
    ("post", "/v1/ficha-clinica"),
    ("get", "/v1/ficha-clinica/habitos/{jugador_id}"),
    ("put", "/v1/ficha-clinica/habitos/{jugador_id}"),
    ("get", "/v1/medico"),
    ("post", "/v1/medico"),
    ("get", "/v1/rpe"),
    ("post", "/v1/rpe"),
    ("post", "/v1/rpe/batch"),
    ("get", "/v1/rpe/jugador/{jugador_id}"),
    ("get", "/v1/carga/jugador/{jugador_id}/historial"),
    ("put", "/v1/carga/wellness/{jugador_id}"),
    ("post", "/v1/wellness"),
    ("post", "/v1/wellness/import"),
    ("get", "/v1/wellness/jugador/{jugador_id}/historial"),
    ("get", "/v1/nutricion/overview/{jugador_id}"),
    ("get", "/v1/nutricion/perfil"),
    ("post", "/v1/nutricion/perfil"),
    ("get", "/v1/nutricion/planes"),
    ("post", "/v1/nutricion/planes"),
    ("get", "/v1/nutricion/planes/semana"),
    ("post", "/v1/nutricion/planes/copiar-semana"),
    ("get", "/v1/nutricion/suplementos"),
    ("post", "/v1/nutricion/suplementos"),
    ("get", "/v1/nutricion/composicion"),
    ("post", "/v1/nutricion/composicion"),
    ("get", "/v1/plan-individual"),
    ("post", "/v1/plan-individual"),
    ("post", "/v1/sesiones/{sesion_id}/asistencias/batch"),
    ("post", "/v1/sesiones/{sesion_id}/asistencias/jugador"),
    ("delete", "/v1/sesiones/{sesion_id}/asistencias/jugador/{jugador_id}"),
    ("post", "/v1/sesiones/{sesion_id}/invitados/from-org"),
    ("post", "/v1/sesiones/{sesion_id}/invitados/quick-add"),
    ("delete", "/v1/sesiones/{sesion_id}/invitados-externos/{invitado_id}"),
    ("get", "/v1/comunicacion/conversaciones/{conversacion_id}"),
    ("get", "/v1/comunicacion/conversaciones/{conversacion_id}/mensajes"),
    ("post", "/v1/comunicacion/mensajes"),
    ("put", "/v1/comunicacion/mensajes/{mensaje_id}"),
    ("delete", "/v1/comunicacion/mensajes/{mensaje_id}"),
]
TODAS = NUEVAS + TOCADAS

# Rutas nuevas o tocadas con un UUID en path o query: un valor mal formado da 422.
UUID_MAL = [
    ("post", f"/v1/llamamientos/{MAL}/aceptar", None),
    ("post", f"/v1/llamamientos/{MAL}/rechazar", None),
    ("post", f"/v1/llamamientos/{MAL}/cancelar", None),
    ("get", f"/v1/club/base-jugadores?equipo_id={MAL}", None),
    ("get", f"/v1/equipos/{MAL}/plantilla-temporada", None),
    ("post", f"/v1/equipos/{MAL}/nueva-temporada", {}),
    ("get", f"/v1/jugadores?equipo_id={MAL}", None),
    ("get", f"/v1/jugadores/{MAL}", None),
    ("get", f"/v1/jugadores/{MAL}/historial-club", None),
    ("put", f"/v1/jugadores/{MAL}", {"apodo": "x"}),
    ("delete", f"/v1/jugadores/{MAL}", None),
    ("delete", f"/v1/jugadores/{MAL}/foto", None),
    ("patch", f"/v1/jugadores/{MAL}/estado?estado=activo", None),
    ("post", f"/v1/jugadores/{MAL}/promover-plantilla", {}),
    ("get", f"/v1/jugadores/{MAL}/entrenamientos-margen", None),
    ("get", f"/v1/convocatorias/jugador/{MAL}", None),
    ("get", f"/v1/ficha-clinica?jugador_id={MAL}", None),
    ("get", f"/v1/ficha-clinica/habitos/{MAL}", None),
    ("put", f"/v1/ficha-clinica/habitos/{MAL}", {}),
    ("get", f"/v1/medico?jugador_id={MAL}", None),
    ("get", f"/v1/rpe?jugador_id={MAL}", None),
    ("get", f"/v1/rpe/jugador/{MAL}", None),
    ("get", f"/v1/carga/jugador/{MAL}/historial", None),
    ("put", f"/v1/carga/wellness/{MAL}", {"wellness_valor": 5}),
    ("get", f"/v1/wellness/jugador/{MAL}/historial", None),
    ("get", f"/v1/nutricion/overview/{MAL}?equipo_id={ID}", None),
    ("get", f"/v1/nutricion/perfil?equipo_id={ID}&jugador_id={MAL}", None),
    ("get", f"/v1/plan-individual?equipo_id={ID}&jugador_id={MAL}", None),
    ("post", f"/v1/sesiones/{MAL}/asistencias/batch", {"asistencias": []}),
    ("post", f"/v1/sesiones/{MAL}/asistencias/jugador", {"jugador_id": ID}),
    ("delete", f"/v1/sesiones/{MAL}/asistencias/jugador/{ID}", None),
    ("delete", f"/v1/sesiones/{ID}/asistencias/jugador/{MAL}", None),
    ("post", f"/v1/sesiones/{MAL}/invitados/from-org", {"jugador_id": ID}),
    ("post", f"/v1/sesiones/{MAL}/invitados/quick-add", {"nombre": "x"}),
    ("delete", f"/v1/sesiones/{MAL}/invitados-externos/{ID}", None),
    ("delete", f"/v1/sesiones/{ID}/invitados-externos/{MAL}", None),
    ("post", "/v1/convocatorias", {"partido_id": MAL, "jugador_id": ID}),
    ("post", "/v1/llamamientos", {"jugador_id": MAL, "equipo_destino_id": ID, "tipo": "periodo"}),
    ("get", f"/v1/comunicacion/canales/{MAL}", None),
    ("get", f"/v1/comunicacion/canales/{MAL}/mensajes", None),
    ("post", f"/v1/comunicacion/canales/{MAL}/mensajes", {"contenido": "x"}),
    ("post", f"/v1/comunicacion/canales/{ID}/mensajes", {"contenido": "x", "entidad_tipo": "jugador", "entidad_id": MAL}),
    ("patch", f"/v1/comunicacion/canales/{ID}/mensajes/{MAL}", {"contenido": "x"}),
    ("delete", f"/v1/comunicacion/canales/{MAL}/mensajes/{ID}", None),
    ("post", f"/v1/comunicacion/canales/{ID}/mensajes/{MAL}/fijar", {"fijado": True}),
    ("get", f"/v1/comunicacion/canales/{ID}/mensajes/{MAL}/historial", None),
    ("post", f"/v1/comunicacion/canales/{MAL}/leido", None),
    ("post", f"/v1/llamamientos/{MAL}/conversacion", None),
    ("get", f"/v1/comunicacion/conversaciones/{MAL}", None),
    ("get", f"/v1/comunicacion/conversaciones/{MAL}/mensajes", None),
    ("post", "/v1/comunicacion/mensajes", {"conversacion_id": MAL, "contenido": "x"}),
    ("put", f"/v1/comunicacion/mensajes/{MAL}?contenido=x", None),
    ("delete", f"/v1/comunicacion/mensajes/{MAL}", None),
]


@pytest.fixture
def app_limpia():
    """La app real sin overrides de autenticación; restaura los que hubiera (otros tests los usan)."""
    from app.main import app

    previos = dict(app.dependency_overrides)
    app.dependency_overrides.clear()
    try:
        yield app
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(previos)


def _rellenar(ruta):
    for marcador in ("{llamamiento_id}", "{equipo_id}", "{jugador_id}", "{sesion_id}",
                     "{conversacion_id}", "{mensaje_id}", "{invitado_id}"):
        ruta = ruta.replace(marcador, ID)
    return ruta


@pytest.mark.parametrize("metodo,ruta", TODAS)
def test_ruta_en_openapi_con_seguridad(app_limpia, metodo, ruta):
    paths = app_limpia.openapi()["paths"]
    assert ruta in paths, ruta
    assert metodo in paths[ruta], (metodo, ruta)
    assert paths[ruta][metodo].get("security"), f"{metodo.upper()} {ruta} no declara seguridad"


@pytest.mark.parametrize("metodo,ruta", TODAS)
def test_ruta_sin_token_no_entra(app_limpia, metodo, ruta):
    resp = TestClient(app_limpia, raise_server_exceptions=False).request(
        metodo.upper(), _rellenar(ruta), headers=ip_de_prueba(),
        json={} if metodo in ("post", "put", "patch") else None,
    )
    assert resp.status_code in (401, 403), (metodo, ruta, resp.status_code, resp.text[:200])


@pytest.mark.parametrize("metodo,ruta", TODAS)
def test_ruta_con_token_falso_no_entra(app_limpia, metodo, ruta):
    resp = TestClient(app_limpia, raise_server_exceptions=False).request(
        metodo.upper(), _rellenar(ruta), headers={"Authorization": "Bearer no-es-un-jwt", **ip_de_prueba()},
        json={} if metodo in ("post", "put", "patch") else None,
    )
    assert resp.status_code in (401, 403), (metodo, ruta, resp.status_code, resp.text[:200])


@pytest.mark.parametrize("metodo,ruta", NUEVAS)
def test_ruta_nueva_registrada_una_sola_vez(app_limpia, metodo, ruta):
    coincidencias = [
        r for r in app_limpia.routes
        if getattr(r, "path", None) == ruta and metodo.upper() in (getattr(r, "methods", None) or set())
    ]
    assert len(coincidencias) == 1, (metodo, ruta, len(coincidencias))


@pytest.mark.parametrize("metodo,ruta,cuerpo", UUID_MAL)
def test_uuid_mal_formado_da_422_y_nunca_500(metodo, ruta, cuerpo):
    # Con un usuario que tiene todos los permisos, para que la validación llegue a ejecutarse.
    quien = usuario(DIR) if "/club/" in ruta else usuario(ENT_A, rol="admin")
    with cliente(club(), quien) as http:
        resp = http.request(metodo.upper(), ruta, json=cuerpo)
    assert resp.status_code == 422, (metodo, ruta, resp.status_code, resp.text[:200])

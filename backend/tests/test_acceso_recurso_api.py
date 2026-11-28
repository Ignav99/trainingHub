"""Rutas direccionadas por el id de un registro: otro club = 404 auditado; mismo club = sin cambios.

Cada tabla recibe una fila con el mismo id ``RID`` colgada del equipo B / jugador B de la
organización del club de prueba (y sus padres apuntan a filas RID del mismo club), de modo
que una sola URL por ruta sirve para el usuario del club (B) y para el de otro club (X).
"""

import pytest

from app.services.acceso_recurso import RECURSOS, exigir_recurso, organizacion_de
from tests.api_harness import (
    ENT_A, ENT_B, ENT_X, EQ_B, EQ_X, HOY, JUG_A, JUG_B, JUG_X, MARCA, ORG, auth_de, club, cliente, usuario,
)

RID = "0f000000-0000-4000-8000-00000000abcd"
FK = ("sesion_id", "partido_id", "tarea_id", "rival_id", "video_id", "microciclo_id", "playlist_id",
      "board_id", "pack_id", "folder_id", "clip_id", "conversacion_id", "category_id", "descriptor_id",
      "registro_medico_id", "competicion_id", "entrada_id", "convocatoria_id")
NO_SEMBRAR = {"equipos", "jugadores", "usuarios"}


def sembrado():
    fake = club()
    for rec in RECURSOS.values():
        if rec.tabla in NO_SEMBRAR:
            continue
        fila = {
            "id": RID, "equipo_id": EQ_B, "organizacion_id": ORG, "jugador_id": JUG_B,
            "usuario_id": ENT_B, "created_by": ENT_B, "creado_por": ENT_B, "autor_id": ENT_B,
            "fecha": HOY.isoformat(), "nombre": "x", "titulo": "x", "tipo": "x", "estado": "pendiente",
            "created_at": MARCA, "updated_at": MARCA, "datos": {}, "contenido": "x",
            **{c: RID for c in FK},
        }
        fake.tables.setdefault(rec.tabla, []).append(fila)
    return fake


# (método, ruta, cuerpo). Todas devolvían 2xx (o tocaban datos) a un usuario de otro club.
RUTAS = [
    ("get", "/v1/rpe/{r}", None),
    ("put", "/v1/rpe/{r}", {"notas": "x"}),
    ("delete", "/v1/rpe/{r}", None),
    ("get", "/v1/rpe/sesion/{r}/asignacion", None),
    ("put", "/v1/wellness/{r}", {"jugador_id": JUG_B, "fecha": "2026-11-28", "sueno": 3, "fatiga": 3,
                                 "dolor": 3, "estres": 3, "humor": 3}),
    ("delete", "/v1/wellness/{r}", None),
    ("get", "/v1/medico/{r}", None),
    ("put", "/v1/medico/{r}", {"notas": "x"}),
    ("delete", "/v1/medico/{r}", None),
    ("post", "/v1/medico/{r}/mark-fit", None),
    ("post", "/v1/medico/{r}/move-to-rehab", None),
    ("get", "/v1/medico/{r}/accesos", None),
    ("get", "/v1/medico/{r}/pruebas", None),
    ("delete", "/v1/medico/{r}/pruebas/{r}", None),
    ("get", "/v1/medico/{r}/tratamiento", None),
    ("delete", "/v1/medico/{r}/tratamiento/{r}", None),
    ("get", "/v1/ficha-clinica/{r}", None),
    ("put", "/v1/ficha-clinica/{r}", {"notas": "x"}),
    ("delete", "/v1/ficha-clinica/{r}", None),
    ("put", "/v1/nutricion/perfil/{r}", {"notas": "x"}),
    ("put", "/v1/nutricion/planes/{r}", {"notas": "x"}),
    ("delete", "/v1/nutricion/planes/{r}", None),
    ("put", "/v1/nutricion/suplementos/{r}", {"notas": "x"}),
    ("delete", "/v1/nutricion/suplementos/{r}", None),
    ("delete", "/v1/nutricion/composicion/{r}", None),
    ("delete", "/v1/nutricion/plantillas/{r}", None),
    ("get", "/v1/convocatorias/{r}", None),
    ("put", "/v1/convocatorias/{r}", {"notas": "x"}),
    ("delete", "/v1/convocatorias/{r}", None),
    ("get", "/v1/convocatorias/partido/{r}", None),
    ("get", "/v1/sesiones/{r}", None),
    ("put", "/v1/sesiones/{r}", {"titulo": "Intruso"}),
    ("delete", "/v1/sesiones/{r}", None),
    ("get", "/v1/sesiones/{r}/asistencias/resumen", None),
    ("delete", "/v1/sesiones/{r}/asistencias/filial", None),
    ("delete", "/v1/sesiones/{r}/tareas/{r}", None),
    ("get", "/v1/sesiones/{r}/portero-tareas", None),
    ("get", "/v1/partidos/{r}", None),
    ("get", "/v1/estadisticas-partido/{r}", None),
    ("get", "/v1/microciclos/{r}", None),
    ("delete", "/v1/microciclos/{r}", None),
    ("put", "/v1/planes-partido/{r}", {"notas_generales": "x"}),
    ("delete", "/v1/planes-partido/{r}", None),
    ("get", "/v1/rivales/{r}", None),
    ("put", "/v1/rivales/{r}", {"nombre": "Intruso"}),
    ("get", "/v1/rivales/{r}/informes-enriquecidos", None),
    ("delete", "/v1/rivales/{r}/informes-enriquecidos/{r}", None),
    ("delete", "/v1/alertas/{r}", None),
    ("get", "/v1/comunicacion/conversaciones/{r}", None),
    ("get", "/v1/comunicacion/conversaciones/{r}/mensajes", None),
    ("post", "/v1/comunicacion/mensajes", {"conversacion_id": RID, "contenido": "x"}),
    ("get", "/v1/rfef/competiciones/{r}", None),
    ("delete", "/v1/rfef/competiciones/{r}", None),
    ("get", "/v1/rfef/jornadas/{r}", None),
    ("delete", "/v1/descansos/{r}", None),
    ("get", "/v1/abp/{r}", None),
    ("delete", "/v1/abp/{r}", None),
    ("get", "/v1/abp/partido/{r}", None),
    ("get", "/v1/abp/rival/{r}", None),
    ("get", "/v1/abp/sesion/{r}", None),
    ("delete", "/v1/revision/folders/{r}", None),
    ("delete", "/v1/revision/clips/{r}", None),
    ("delete", "/v1/revision/clip-links/{r}", None),
    ("get", "/v1/video-tagging/videos/{r}/tags", None),
    ("delete", "/v1/video-tagging/video-tags/{r}", None),
    ("delete", "/v1/video-tagging/video-tag-categories/{r}", None),
    ("delete", "/v1/video-tagging/video-tag-descriptors/{r}", None),
    ("get", "/v1/video-playlists/video-playlists/{r}", None),
    ("delete", "/v1/video-playlists/video-playlist-items/{r}", None),
    ("get", "/v1/tactical-boards/{r}", None),
    ("delete", "/v1/tactical-boards/{r}/frames/{r}", None),
    ("get", "/v1/game-models/{r}", None),
    ("get", "/v1/entrenamientos-margen/{r}", None),
    ("delete", "/v1/entrenamientos-margen/{r}", None),
    ("get", "/v1/entrenamientos-margen/sesion/{r}", None),
    ("get", "/v1/informes/microciclo/{r}/pizarras", None),
    ("get", "/v1/exports/convocatoria/{r}", None),
    ("delete", "/v1/kb/documentos/{r}", None),
    ("delete", "/v1/tareas/{r}", None),
    ("post", "/v1/tareas/{r}/duplicar", None),
    ("get", "/v1/usuarios/" + ENT_B, None),
]

# La fila genérica sembrada no cumple el response_model de estas rutas: para el mismo club
# solo se comprueba que el guard deja pasar (ver test_guard_deja_pasar_al_mismo_club).
SOLO_GUARD_MISMO_CLUB = {
    "/v1/medico/{r}", "/v1/medico/{r}/pruebas", "/v1/ficha-clinica/{r}", "/v1/nutricion/suplementos/{r}",
    "/v1/sesiones/{r}", "/v1/microciclos/{r}", "/v1/tareas/{r}/duplicar", "/v1/usuarios/" + ENT_B,
}


def _url(ruta):
    return ruta.replace("{r}", RID)


def _filas_rid(fake):
    return sum(1 for filas in fake.tables.values() for f in filas if f.get("id") == RID)


@pytest.mark.parametrize("metodo,ruta,cuerpo", RUTAS)
@pytest.mark.parametrize("rol", [None, "admin"])
def test_otra_organizacion_recibe_404_y_queda_auditado(metodo, ruta, cuerpo, rol):
    fake = sembrado()
    antes = _filas_rid(fake)
    with cliente(fake, usuario(ENT_X, rol=rol)) as http:
        resp = http.request(metodo.upper(), _url(ruta), json=cuerpo)
    assert resp.status_code == 404, resp.text
    assert _filas_rid(fake) == antes
    assert any(a["accion"] == "acceso_denegado" for a in fake.tables["audit_log"])


@pytest.mark.parametrize("metodo,ruta,cuerpo", [r for r in RUTAS if r[1] not in SOLO_GUARD_MISMO_CLUB])
def test_mismo_club_sigue_pasando_el_guard(metodo, ruta, cuerpo):
    fake = sembrado()
    with cliente(fake, usuario(ENT_B)) as http:
        resp = http.request(metodo.upper(), _url(ruta), json=cuerpo)
    assert resp.status_code not in (403, 404, 500), resp.text
    assert not any(a["accion"] == "acceso_denegado" for a in fake.tables["audit_log"])


@pytest.mark.parametrize("tipo", ["registro_medico", "evaluacion", "suplemento", "sesion", "microciclo", "tarea"])
def test_guard_deja_pasar_al_mismo_club(tipo):
    fake = sembrado()
    fila = exigir_recurso(fake, auth_de(ENT_B), tipo, RID)
    assert fila["id"] == RID
    assert not fake.tables["audit_log"]


@pytest.mark.parametrize("rol", [None, "admin"])
def test_tarea_de_otro_club_404_con_sesion_iniciada(rol):
    from app.dependencies import get_optional_user
    from app.main import app

    fake = sembrado()
    fake.tables["tareas"].append({"id": "0f000000-0000-4000-8000-00000000abce", "tarea_origen_id": RID,
                                  "organizacion_id": ORG, "titulo": "variante", "created_at": MARCA})

    async def _x():
        return usuario(ENT_X, rol=rol)

    with cliente(fake, usuario(ENT_X, rol=rol)) as http:
        app.dependency_overrides[get_optional_user] = _x
        try:
            resp = http.get(f"/v1/tareas/{RID}")
            variantes = http.get(f"/v1/tareas/{RID}/variantes")
        finally:
            app.dependency_overrides.pop(get_optional_user, None)
    assert resp.status_code == 404, resp.text
    assert any(a["accion"] == "acceso_denegado" for a in fake.tables["audit_log"])
    assert variantes.status_code == 200 and variantes.json()["total"] == 0


def test_put_plan_nutricional_no_puede_moverlo_a_un_jugador_de_otro_club():
    fake = sembrado()
    with cliente(fake, usuario(ENT_B)) as http:
        resp = http.put(f"/v1/nutricion/planes/{RID}", json={"jugador_id": JUG_X})
    assert resp.status_code == 404, resp.text
    plan = next(p for p in fake.tables["planes_nutricionales_dia"] if p["id"] == RID)
    assert plan["jugador_id"] == JUG_B


def test_put_plan_nutricional_a_jugador_de_otro_equipo_sin_llamamiento_403():
    fake = sembrado()
    with cliente(fake, usuario(ENT_B)) as http:
        resp = http.put(f"/v1/nutricion/planes/{RID}", json={"jugador_id": JUG_A})
    assert resp.status_code == 403, resp.text


def test_registro_de_jugador_de_otro_equipo_sin_llamamiento_403():
    """Mismo club, otro equipo (modo estricto): la regla de jugador se aplica al registro."""
    fake = sembrado()
    with cliente(fake, usuario(ENT_A)) as http:
        assert http.get(f"/v1/rpe/{RID}").status_code == 403
        assert http.delete(f"/v1/medico/{RID}").status_code == 403
    assert any(f["id"] == RID for f in fake.tables["registros_medicos"])


@pytest.mark.parametrize("metodo,ruta,cuerpo", [
    ("post", "/v1/microciclos", {"equipo_id": EQ_B, "fecha_inicio": "2026-11-23", "fecha_fin": "2026-11-29"}),
    ("get", f"/v1/carga/equipo/{EQ_B}", None),
    ("get", f"/v1/wellness/equipo/{EQ_B}", None),
    ("get", f"/v1/tablero?equipo_id={EQ_B}", None),
    ("get", f"/v1/video-tagging/equipos/{EQ_B}/video-tag-categories", None),
])
def test_equipo_de_otro_club_404_aunque_el_rol_global_sea_admin(metodo, ruta, cuerpo):
    fake = sembrado()
    with cliente(fake, usuario(ENT_X, rol="admin")) as http:
        resp = http.request(metodo.upper(), ruta, json=cuerpo)
    assert resp.status_code == 404, resp.text


def test_equipo_propio_con_rol_admin_sigue_entrando():
    fake = sembrado()
    with cliente(fake, usuario(ENT_X, rol="admin")) as http:
        assert http.get(f"/v1/carga/equipo/{EQ_X}").status_code == 200


@pytest.mark.parametrize("ruta", ["/v1/rpe/no-es-uuid", "/v1/sesiones/no-es-uuid", "/v1/medico/no-es-uuid"])
def test_id_mal_formado_422(ruta):
    with cliente(sembrado(), usuario(ENT_B)) as http:
        assert http.get(ruta).status_code == 422


def test_servicio_resuelve_la_organizacion_subiendo_por_los_padres():
    fake = sembrado()
    frame = next(f for f in fake.tables["tactical_board_frames"] if f["id"] == RID)
    assert organizacion_de(fake, "tactical_board_frame", frame) == ORG
    with pytest.raises(Exception) as err:
        exigir_recurso(fake, auth_de(ENT_X), "tactical_board_frame", RID)
    assert err.value.status_code == 404
    assert exigir_recurso(fake, auth_de(ENT_B), "tactical_board_frame", RID)["id"] == RID
    with pytest.raises(Exception) as err:
        exigir_recurso(fake, auth_de(ENT_B), "sesion", "no-es-uuid")
    assert err.value.status_code == 404

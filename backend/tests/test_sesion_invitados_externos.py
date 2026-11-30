"""Invitados externos de sesión (migración 096): solo un nombre dentro de la sesión.

Sin ficha, sin carga, sin historial: nada se escribe en ``jugadores`` ni en ``asistencias_sesion``.
Aislamiento por organización: la sesión de otro club responde 404 auditado como acceso_denegado.
"""

import pytest

from tests.api_harness import (
    ENT_A, ENT_B, ENT_X, JUG_A, MARCA, ORG, OTRA_ORG, SES_B, club, cliente, con_marcas, usuario,
)

QUICK = f"/v1/sesiones/{SES_B}/invitados/quick-add"
OTRA_SES = "05000000-0000-4000-8000-0000000000b2"


def _fake():
    fake = con_marcas(club(), "sesion_invitados", "asistencias_sesion")
    sesion = next(s for s in fake.tables["sesiones"] if s["id"] == SES_B)
    sesion.update({"match_day": "MD-2", "estado": "planificada", "titulo": "Sesión MD-2",
                   "created_at": MARCA, "updated_at": MARCA})
    fake.tables["sesiones"].append({**sesion, "id": OTRA_SES})
    fake.tables["sesion_invitados"] = []
    return fake


def _jugadores_invitados(fake):
    return [j for j in fake.tables["jugadores"] if j.get("tipo_jugador") == "invitado"]


def test_alta_inserta_solo_en_sesion_invitados():
    fake = _fake()
    antes = len(fake.tables["jugadores"])
    with cliente(fake, usuario(ENT_B)) as http:
        resp = http.post(QUICK, json={"nombre": "  Pedro   Gómez ", "posicion": " Pivote "})
    assert resp.status_code == 201, resp.text
    cuerpo = resp.json()
    assert cuerpo["nombre"] == "Pedro Gómez" and cuerpo["posicion"] == "Pivote"
    assert cuerpo["sesion_id"] == SES_B and cuerpo["id"]
    fila = fake.tables["sesion_invitados"][0]
    assert fila["organizacion_id"] == ORG and fila["creado_por"] == ENT_B
    assert len(fake.tables["jugadores"]) == antes and not _jugadores_invitados(fake)
    assert fake.tables["asistencias_sesion"] == []


def test_posicion_opcional():
    fake = _fake()
    with cliente(fake, usuario(ENT_B)) as http:
        resp = http.post(QUICK, json={"nombre": "Luis", "posicion": "   "})
    assert resp.status_code == 201, resp.text
    assert resp.json()["posicion"] is None


@pytest.mark.parametrize("cuerpo", [
    {}, {"nombre": ""}, {"nombre": "    "}, {"nombre": "x" * 81}, {"nombre": "Ok", "posicion": "p" * 41},
])
def test_validacion_de_nombre_y_posicion(cuerpo):
    fake = _fake()
    with cliente(fake, usuario(ENT_B)) as http:
        resp = http.post(QUICK, json=cuerpo)
    assert resp.status_code in (400, 422), resp.text
    assert fake.tables["sesion_invitados"] == []


def test_nombre_de_80_caracteres_es_valido():
    fake = _fake()
    with cliente(fake, usuario(ENT_B)) as http:
        assert http.post(QUICK, json={"nombre": "x" * 80}).status_code == 201


def test_limite_por_sesion():
    from app.services.sesion_invitados import MAX_INVITADOS_POR_SESION

    fake = _fake()
    with cliente(fake, usuario(ENT_B)) as http:
        for i in range(MAX_INVITADOS_POR_SESION):
            assert http.post(QUICK, json={"nombre": f"I{i}"}).status_code == 201
        assert http.post(QUICK, json={"nombre": "uno más"}).status_code == 400


def test_get_sesion_incluye_invitados_externos():
    fake = _fake()
    with cliente(fake, usuario(ENT_B)) as http:
        http.post(QUICK, json={"nombre": "Ana Invitada", "posicion": "Portera"})
        http.post(f"/v1/sesiones/{OTRA_SES}/invitados/quick-add", json={"nombre": "De otra sesión"})
        resp = http.get(f"/v1/sesiones/{SES_B}")
    assert resp.status_code == 200, resp.text
    invitados = resp.json()["invitados_externos"]
    assert [i["nombre"] for i in invitados] == ["Ana Invitada"]
    assert invitados[0]["posicion"] == "Portera"


def test_get_sesion_sin_invitados_devuelve_lista_vacia():
    with cliente(_fake(), usuario(ENT_B)) as http:
        resp = http.get(f"/v1/sesiones/{SES_B}")
    assert resp.status_code == 200, resp.text
    assert resp.json()["invitados_externos"] == []


def test_borrado():
    fake = _fake()
    with cliente(fake, usuario(ENT_B)) as http:
        creado = http.post(QUICK, json={"nombre": "Temporal"}).json()
        resp = http.delete(f"/v1/sesiones/{SES_B}/invitados-externos/{creado['id']}")
        assert resp.status_code == 200, resp.text
        assert http.delete(f"/v1/sesiones/{SES_B}/invitados-externos/{creado['id']}").status_code == 404
    assert fake.tables["sesion_invitados"] == []


def test_borrado_no_cruza_sesiones_del_mismo_club():
    fake = _fake()
    with cliente(fake, usuario(ENT_B)) as http:
        creado = http.post(f"/v1/sesiones/{OTRA_SES}/invitados/quick-add", json={"nombre": "Otra"}).json()
        assert http.delete(f"/v1/sesiones/{SES_B}/invitados-externos/{creado['id']}").status_code == 404
    assert len(fake.tables["sesion_invitados"]) == 1


def test_no_se_crea_ficha_ni_se_toca_a_los_invitados_antiguos():
    fake = _fake()
    antiguo = {"id": "0d000000-0000-4000-8000-0000000000a9", "equipo_id": ENT_A and fake.tables["sesiones"][0]["equipo_id"],
               "nombre": "Antiguo", "tipo_jugador": "invitado", "es_invitado": True}
    fake.tables["jugadores"].append(antiguo)
    with cliente(fake, usuario(ENT_B)) as http:
        http.post(QUICK, json={"nombre": "Nuevo"})
    assert _jugadores_invitados(fake) == [antiguo]
    assert JUG_A in {j["id"] for j in fake.tables["jugadores"]}


# ---------- Aislamiento entre organizaciones ----------

def test_alta_en_sesion_de_otro_club_404_auditado():
    fake = _fake()
    with cliente(fake, usuario(ENT_X)) as http:
        resp = http.post(QUICK, json={"nombre": "Colado"})
    assert resp.status_code == 404, resp.text
    assert fake.tables["sesion_invitados"] == []
    denegados = [a for a in fake.tables["audit_log"] if a["accion"] == "acceso_denegado"]
    assert denegados and denegados[0]["entidad_tipo"] == "sesion"


def test_borrado_en_sesion_de_otro_club_404_auditado_y_no_borra():
    fake = _fake()
    with cliente(fake, usuario(ENT_B)) as http:
        creado = http.post(QUICK, json={"nombre": "Mío"}).json()
    with cliente(fake, usuario(ENT_X)) as http:
        resp = http.delete(f"/v1/sesiones/{SES_B}/invitados-externos/{creado['id']}")
    assert resp.status_code == 404, resp.text
    assert len(fake.tables["sesion_invitados"]) == 1
    assert [a for a in fake.tables["audit_log"] if a["accion"] == "acceso_denegado"]


def test_get_de_otro_club_no_revela_invitados():
    fake = _fake()
    with cliente(fake, usuario(ENT_B)) as http:
        http.post(QUICK, json={"nombre": "Secreto"})
    with cliente(fake, usuario(ENT_X)) as http:
        resp = http.get(f"/v1/sesiones/{SES_B}")
    assert resp.status_code == 404 and "Secreto" not in resp.text


def test_borrado_exige_organizacion_del_invitado():
    """Aunque la sesión sea del club, una fila con otra organizacion_id no se borra."""
    fake = _fake()
    fake.tables["sesion_invitados"] = [
        {"id": "0f000000-0000-4000-8000-0000000000e1", "sesion_id": SES_B, "organizacion_id": OTRA_ORG, "nombre": "Raro"},
    ]
    with cliente(fake, usuario(ENT_B)) as http:
        resp = http.delete(f"/v1/sesiones/{SES_B}/invitados-externos/0f000000-0000-4000-8000-0000000000e1")
    assert resp.status_code == 404
    assert len(fake.tables["sesion_invitados"]) == 1


def test_uuid_mal_formado_da_422():
    with cliente(_fake(), usuario(ENT_B)) as http:
        assert http.post("/v1/sesiones/no-es-uuid/invitados/quick-add", json={"nombre": "x"}).status_code == 422
        assert http.delete(f"/v1/sesiones/{SES_B}/invitados-externos/no-es-uuid").status_code == 422

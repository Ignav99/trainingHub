"""Llamamientos por HTTP: con la cadena real de permisos y la ficha del jugador."""

from datetime import timedelta

import pytest

from tests.api_harness import (
    ANA_A, DIR, EQ_B, ENT_A, ENT_B, ENT_X, HOY, JUG_A, JUG_B, JUG_USER, JUG_X, club, cliente, con_marcas,
    usuario,
)

NO_EXISTE = "0f000000-0000-4000-8000-000000000999"


def _pedir(http, **extra):
    body = {"jugador_id": JUG_A, "equipo_destino_id": EQ_B, "tipo": "periodo",
            "fecha_desde": HOY.isoformat(), "fecha_hasta": (HOY + timedelta(days=5)).isoformat()}
    body.update(extra)
    return http.post("/v1/llamamientos", json=body)


def test_flujo_completo_pedir_aceptar_cancelar():
    fake = con_marcas(club(), "llamamientos_jugador")
    with cliente(fake, usuario(ENT_B)) as b:
        creado = _pedir(b)
        assert creado.status_code == 201, creado.text
        ll_id = creado.json()["id"]
        assert creado.json()["estado"] == "pendiente"
        assert b.post(f"/v1/llamamientos/{ll_id}/aceptar").status_code == 403

    with cliente(fake, usuario(ENT_A)) as a:
        bandeja = a.get("/v1/llamamientos").json()
        assert [r["id"] for r in bandeja["recibidos"]] == [ll_id]
        assert bandeja["recibidos"][0]["puedo_resolver"] is True
        aceptado = a.post(f"/v1/llamamientos/{ll_id}/aceptar", json={"motivo": "Sin problema"})
        assert aceptado.status_code == 200, aceptado.text
        assert aceptado.json()["estado"] == "aceptado"
        # Doble envio y transicion invalida: ya no esta pendiente.
        assert a.post(f"/v1/llamamientos/{ll_id}/aceptar").status_code == 409
        assert a.post(f"/v1/llamamientos/{ll_id}/rechazar").status_code == 409

    with cliente(fake, usuario(ENT_B)) as b:
        assert b.post(f"/v1/llamamientos/{ll_id}/cancelar", json={"motivo": "Vuelve"}).status_code == 200
        assert b.post(f"/v1/llamamientos/{ll_id}/cancelar").status_code == 409


@pytest.mark.xfail(strict=True, reason="El guard de lectura de GET /jugadores/{id} llega en la Task 10: quitar esta marca ahi")
def test_flujo_da_y_quita_acceso_a_la_ficha():
    fake = con_marcas(club(), "llamamientos_jugador")
    with cliente(fake, usuario(ENT_B)) as b:
        assert b.get(f"/v1/jugadores/{JUG_A}").status_code == 403
        ll_id = _pedir(b).json()["id"]
    with cliente(fake, usuario(ENT_A)) as a:
        assert a.post(f"/v1/llamamientos/{ll_id}/aceptar").status_code == 200
    with cliente(fake, usuario(ENT_B)) as b:
        assert b.get(f"/v1/jugadores/{JUG_A}").status_code == 200
        assert fake.tables["audit_log"][-1]["accion"] == "ver_ficha_llamamiento"
        assert b.post(f"/v1/llamamientos/{ll_id}/cancelar").status_code == 200
        assert b.get(f"/v1/jugadores/{JUG_A}").status_code == 403


def test_rechazado_no_se_puede_aceptar_ni_cancelar():
    fake = con_marcas(club(), "llamamientos_jugador")
    with cliente(fake, usuario(ENT_B)) as b:
        ll_id = _pedir(b).json()["id"]
    with cliente(fake, usuario(ENT_A)) as a:
        assert a.post(f"/v1/llamamientos/{ll_id}/rechazar").status_code == 200
        assert a.post(f"/v1/llamamientos/{ll_id}/rechazar").status_code == 409
        assert a.post(f"/v1/llamamientos/{ll_id}/aceptar").status_code == 409
        assert a.post(f"/v1/llamamientos/{ll_id}/cancelar").status_code == 409


def test_pedir_dos_veces_el_mismo_llamamiento_da_409():
    fake = con_marcas(club(), "llamamientos_jugador")
    with cliente(fake, usuario(ENT_B)) as b:
        assert _pedir(b).status_code == 201
        assert _pedir(b).status_code == 409
        assert len(fake.tables["llamamientos_jugador"]) == 1


def test_prohibido_para_quien_no_es_staff_del_equipo_que_llama():
    fake = con_marcas(club(), "llamamientos_jugador")
    with cliente(fake, usuario(ENT_A)) as a:
        # Staff de A pidiendo en nombre de B, y jugador de A: no es de B.
        assert _pedir(a).status_code == 403
    with cliente(fake, usuario(JUG_USER)) as j:
        assert _pedir(j).status_code == 403
    assert fake.tables["llamamientos_jugador"] == []


def test_entrada_que_no_existe_da_404_y_nunca_500():
    fake = con_marcas(club(), "llamamientos_jugador")
    with cliente(fake, usuario(ENT_B)) as b:
        assert _pedir(b, jugador_id=NO_EXISTE).status_code == 404
        assert _pedir(b, jugador_id=JUG_X).status_code == 404
        assert _pedir(b, jugador_id=JUG_B).status_code == 400
        assert _pedir(b, tipo="sesion", sesion_id=NO_EXISTE).status_code == 404
        assert _pedir(b, tipo="partido").status_code == 400
        assert b.post(f"/v1/llamamientos/{NO_EXISTE}/aceptar").status_code == 404
        assert b.post(f"/v1/llamamientos/{NO_EXISTE}/cancelar").status_code == 404
        assert b.post("/v1/llamamientos", json={}).status_code == 422
        assert b.get("/v1/llamamientos", params={"estado": "inventado"}).status_code == 422


def test_rechazar_y_analista_sin_rol_resolutor():
    fake = con_marcas(club(), "llamamientos_jugador")
    with cliente(fake, usuario(ENT_B)) as b:
        ll_id = _pedir(b).json()["id"]
    with cliente(fake, usuario(ANA_A)) as ana:
        assert ana.post(f"/v1/llamamientos/{ll_id}/rechazar").status_code == 403
    with cliente(fake, usuario(DIR)) as d:
        resp = d.post(f"/v1/llamamientos/{ll_id}/rechazar", json={"motivo": "Tiene examen"})
        assert resp.status_code == 200 and resp.json()["estado"] == "rechazado"
        assert len(d.get("/v1/llamamientos").json()["club"]) == 1


def test_otra_organizacion_no_puede_pedir_ni_ver_ni_resolver():
    fake = con_marcas(club(), "llamamientos_jugador")
    with cliente(fake, usuario(ENT_B)) as b:
        ll_id = _pedir(b).json()["id"]
    with cliente(fake, usuario(ENT_X)) as x:
        assert _pedir(x).status_code in (403, 404)
        assert x.get("/v1/llamamientos").json() == {"enviados": [], "recibidos": [], "club": []}
        assert x.post(f"/v1/llamamientos/{ll_id}/aceptar").status_code in (403, 404)
        assert x.post(f"/v1/llamamientos/{ll_id}/cancelar").status_code in (403, 404)


def test_validacion_de_entrada():
    with cliente(con_marcas(club(), "llamamientos_jugador"), usuario(ENT_B)) as b:
        assert _pedir(b, tipo="temporada").status_code == 422
        assert _pedir(b, fecha_hasta=(HOY - timedelta(days=1)).isoformat(),
                      fecha_desde=(HOY - timedelta(days=2)).isoformat()).status_code == 400
        assert b.post("/v1/llamamientos/no-es-uuid/aceptar").status_code == 422


EQ_C = "0e000000-0000-4000-8000-00000000000c"
ENT_C = "0c000000-0000-4000-8000-0000000000c1"
SECRETARIO = "0c000000-0000-4000-8000-0000000000d2"


def _con_equipo_c(fake):
    fake.tables["equipos"].append({**fake.tables["equipos"][0], "id": EQ_C, "nombre": "Cadete"})
    fake.tables["usuarios_equipos"].append(
        {"id": "ue-c", "usuario_id": ENT_C, "equipo_id": EQ_C, "rol_en_equipo": "entrenador_principal"}
    )
    return fake


def test_solo_el_staff_del_equipo_de_origen_resuelve():
    fake = _con_equipo_c(con_marcas(club(), "llamamientos_jugador"))
    with cliente(fake, usuario(ENT_B)) as b:
        ll_id = _pedir(b).json()["id"]
        # El que pide no puede aceptarse a sí mismo.
        assert b.post(f"/v1/llamamientos/{ll_id}/aceptar").status_code == 403
        assert b.post(f"/v1/llamamientos/{ll_id}/rechazar").status_code == 403
    # Entrenador principal de otro equipo del mismo club: tiene el permiso en su
    # equipo, pero no es staff del equipo de origen.
    with cliente(fake, usuario(ENT_C)) as c:
        assert c.post(f"/v1/llamamientos/{ll_id}/aceptar").status_code == 403
        assert c.post(f"/v1/llamamientos/{ll_id}/rechazar").status_code == 403
        assert c.post(f"/v1/llamamientos/{ll_id}/cancelar").status_code == 403
    estado = next(f for f in fake.tables["llamamientos_jugador"] if f["id"] == ll_id)["estado"]
    assert estado == "pendiente"


def test_secretaria_del_club_no_resuelve_llamamientos():
    fake = con_marcas(club(), "llamamientos_jugador")
    with cliente(fake, usuario(ENT_B)) as b:
        ll_id = _pedir(b).json()["id"]
    with cliente(fake, usuario(SECRETARIO, rol="secretario")) as s:
        assert s.post(f"/v1/llamamientos/{ll_id}/aceptar").status_code == 403

"""La directiva deportiva (presidente, coordinador, administrador del club y director deportivo)
lee la ficha COMPLETA de cualquier jugador de SU club sin ser del cuerpo técnico, incluida la
clínica (decisión de producto: "todos los datos"), y cada lectura clínica queda auditada.
Secretaría no lee. Leer no da derecho a escribir. Otro club sigue siendo 404 (organización
antes que rol)."""

import pytest

from app.security.encryption import encrypt_field
from tests.api_harness import DIR, EQ_A, EQ_X, ENT_A, JUG_A, JUG_X, MARCA, club, cliente, usuario

ROLES = ["presidente", "coordinador_club", "administrador_club", "director_deportivo"]

RM_A = "0f000000-0000-4000-8000-0000000000a1"
RM_X = "0f000000-0000-4000-8000-0000000000f1"
EV_A = "0f100000-0000-4000-8000-0000000000a1"
EV_X = "0f100000-0000-4000-8000-0000000000f1"
MAL = "no-es-uuid"

LECTURAS = [
    "/v1/jugadores/{j}",
    "/v1/jugadores?equipo_id={e}",
    "/v1/jugadores/{j}/entrenamientos-margen",
    "/v1/convocatorias/jugador/{j}",
    "/v1/carga/jugador/{j}/historial",
    "/v1/rpe/jugador/{j}",
    "/v1/wellness/jugador/{j}/historial",
    "/v1/ficha-clinica?jugador_id={j}",
    "/v1/ficha-clinica/habitos/{j}",
    "/v1/ficha-clinica/{ev}",
    "/v1/medico?jugador_id={j}",
    "/v1/medico/{rm}",
    "/v1/medico/{rm}/pruebas",
    "/v1/medico/{rm}/tratamiento",
]


def _registro(rid, jugador, equipo):
    return {
        "id": rid, "jugador_id": jugador, "equipo_id": equipo, "tipo": "lesion",
        "titulo": "Isquiotibial", "diagnostico": encrypt_field("rotura grado II"),
        "tratamiento": encrypt_field("fisio"), "medicacion": encrypt_field("ibuprofeno"),
        "fecha_inicio": "2026-10-01", "estado": "activo", "creado_por": ENT_A,
        "solo_medico": False, "created_at": MARCA, "updated_at": MARCA,
    }


def _evaluacion(eid, jugador, equipo):
    return {
        "id": eid, "jugador_id": jugador, "equipo_id": equipo, "bloque": "valoracion",
        "fecha": "2026-09-15", "momento": "control", "titulo": "Inicial", "datos": {},
        "notas": "nota clínica", "creado_por": ENT_A, "created_at": MARCA, "updated_at": MARCA,
    }


def _club():
    fake = club()
    fake.tables["registros_medicos"] = [_registro(RM_A, JUG_A, EQ_A), _registro(RM_X, JUG_X, EQ_X)]
    fake.tables["jugador_evaluaciones"] = [_evaluacion(EV_A, JUG_A, EQ_A), _evaluacion(EV_X, JUG_X, EQ_X)]
    fake.tables["jugador_habitos"] = []
    fake.tables["pruebas_medicas"] = []
    fake.tables["tratamiento_diario"] = []
    fake.tables["entrenamientos_margen"] = []
    fake.tables["carga_diaria_jugador"] = []
    fake.tables["registros_rpe"] = []
    fake.tables["accesos_medicos_log"] = []
    return fake


def _ruta(plantilla, *, j=JUG_A, rm=RM_A, ev=EV_A):
    return plantilla.format(j=j, e=EQ_A, rm=rm, ev=ev)


@pytest.mark.parametrize("rol", ROLES)
@pytest.mark.parametrize("ruta", LECTURAS)
def test_directiva_lee_la_ficha_de_su_club(rol, ruta):
    with cliente(_club(), usuario(DIR, rol=rol)) as http:
        resp = http.get(_ruta(ruta))
    assert resp.status_code == 200, (rol, ruta, resp.status_code, resp.text[:200])


@pytest.mark.parametrize("ruta", [
    "/v1/jugadores/{j}", "/v1/convocatorias/jugador/{j}", "/v1/medico?jugador_id={j}",
    "/v1/medico/{rm}", "/v1/ficha-clinica?jugador_id={j}", "/v1/ficha-clinica/habitos/{j}",
    "/v1/rpe/jugador/{j}",
])
def test_secretaria_no_lee_fichas(ruta):
    with cliente(_club(), usuario(DIR, rol="secretario")) as http:
        assert http.get(_ruta(ruta)).status_code == 403


@pytest.mark.parametrize("rol", ROLES)
@pytest.mark.parametrize("ruta", LECTURAS)
def test_directiva_no_lee_otro_club(rol, ruta):
    if "equipo_id" in ruta:
        ruta = "/v1/jugadores?equipo_id=" + EQ_X
    with cliente(_club(), usuario(DIR, rol=rol)) as http:
        resp = http.get(_ruta(ruta, j=JUG_X, rm=RM_X, ev=EV_X))
    assert resp.status_code == 404, (rol, ruta, resp.status_code, resp.text[:200])


@pytest.mark.parametrize("ruta", [
    f"/v1/medico/{MAL}", f"/v1/medico/{MAL}/pruebas", f"/v1/medico/{MAL}/tratamiento",
    f"/v1/ficha-clinica/{MAL}", f"/v1/ficha-clinica/habitos/{MAL}", f"/v1/medico?jugador_id={MAL}",
])
def test_directiva_uuid_mal_formado_422(ruta):
    with cliente(_club(), usuario(DIR)) as http:
        assert http.get(ruta).status_code == 422


@pytest.mark.parametrize("rol", ROLES)
def test_directiva_no_edita_por_leer(rol):
    with cliente(_club(), usuario(DIR, rol=rol)) as http:
        assert http.put(f"/v1/jugadores/{JUG_A}", json={"apodo": "x"}).status_code == 403
        assert http.patch(f"/v1/jugadores/{JUG_A}/estado?estado=baja").status_code == 403
        assert http.post("/v1/medico", json={
            "jugador_id": JUG_A, "equipo_id": EQ_A, "tipo": "lesion", "titulo": "x", "fecha_inicio": "2026-10-01",
        }).status_code == 403
        assert http.put(f"/v1/medico/{RM_A}", json={"titulo": "y"}).status_code == 403
        assert http.post(f"/v1/medico/{RM_A}/mark-fit", json={}).status_code == 403
        assert http.post("/v1/ficha-clinica", json={
            "jugador_id": JUG_A, "equipo_id": EQ_A, "bloque": "valoracion", "fecha": "2026-10-01",
        }).status_code == 403
        assert http.put(f"/v1/ficha-clinica/habitos/{JUG_A}", json={"notas": "x"}).status_code == 403
        assert http.put(f"/v1/ficha-clinica/{EV_A}", json={"notas": "x"}).status_code == 403


def test_directiva_no_ve_el_log_de_accesos_medicos():
    with cliente(_club(), usuario(DIR)) as http:
        assert http.get(f"/v1/medico/{RM_A}/accesos").status_code == 403


@pytest.mark.parametrize("rol", ROLES)
def test_directiva_ve_la_clinica_completa(rol):
    with cliente(_club(), usuario(DIR, rol=rol)) as http:
        lista = http.get(f"/v1/medico?jugador_id={JUG_A}")
        uno = http.get(f"/v1/medico/{RM_A}")
    assert lista.status_code == 200, lista.text
    [fila] = lista.json()["data"]
    for registro in (fila, uno.json()):
        assert registro["titulo"] == "Isquiotibial"
        assert registro["diagnostico"] == "rotura grado II"
        assert registro["tratamiento"] == "fisio"
        assert registro["medicacion"] == "ibuprofeno"


def _auditorias(fake):
    return [a for a in fake.tables["audit_log"] if a.get("accion") == "ver_datos_medicos"]


@pytest.mark.parametrize("ruta,entidad", [
    ("/v1/medico?jugador_id={j}", "jugador"),
    ("/v1/medico/{rm}", "registro_medico"),
    ("/v1/medico/{rm}/pruebas", "registro_medico"),
    ("/v1/medico/{rm}/tratamiento", "registro_medico"),
    ("/v1/ficha-clinica?jugador_id={j}", "jugador"),
    ("/v1/ficha-clinica/habitos/{j}", "jugador"),
    ("/v1/ficha-clinica/{ev}", "evaluacion"),
])
def test_cada_lectura_clinica_de_la_directiva_queda_auditada(ruta, entidad):
    fake = _club()
    with cliente(fake, usuario(DIR, rol="director_deportivo")) as http:
        assert http.get(_ruta(ruta)).status_code == 200
    [audit] = _auditorias(fake)
    assert audit["usuario_id"] == DIR and audit["entidad_tipo"] == entidad
    assert audit["resultado"] == "exito"
    assert audit["datos_nuevos"]["motivo"] == "directiva_club"
    assert audit["datos_nuevos"]["rol"] == "director_deportivo"
    assert audit["datos_nuevos"]["jugador_id"] == JUG_A
    if "/medico" in ruta:
        assert [l["registro_medico_id"] for l in fake.tables["accesos_medicos_log"]] == [RM_A]
        assert fake.tables["accesos_medicos_log"][0]["usuario_id"] == DIR


def test_lectura_clinica_sin_registros_tambien_queda_auditada():
    fake = _club()
    fake.tables["registros_medicos"] = []
    with cliente(fake, usuario(DIR)) as http:
        resp = http.get(f"/v1/medico?jugador_id={JUG_A}")
    assert resp.status_code == 200 and resp.json()["data"] == []
    assert len(_auditorias(fake)) == 1


def test_cuerpo_tecnico_no_genera_auditoria_de_directiva():
    fake = _club()
    with cliente(fake, usuario(ENT_A)) as http:
        http.get(f"/v1/ficha-clinica?jugador_id={JUG_A}")
    assert _auditorias(fake) == []


def test_permisos_de_directiva_son_de_lectura_y_sin_secretaria():
    from app.security.permissions import DIRECTIVA_LECTURA_FICHA, ROLES_DIRECTIVA_DEPORTIVA

    assert "secretario" not in ROLES_DIRECTIVA_DEPORTIVA
    assert set(ROLES) == set(ROLES_DIRECTIVA_DEPORTIVA)
    assert all(p.value.endswith(".read") for p in DIRECTIVA_LECTURA_FICHA)


SEMICLINICAS = [
    "/v1/wellness/jugador/{j}/historial",
    "/v1/rpe/jugador/{j}",
    "/v1/carga/jugador/{j}/historial",
    "/v1/jugadores/{j}",
]


@pytest.mark.parametrize("ruta", SEMICLINICAS)
def test_lecturas_semiclinicas_de_la_directiva_dejan_una_sola_auditoria(ruta):
    fake = _club()
    with cliente(fake, usuario(DIR, rol="presidente")) as http:
        assert http.get(_ruta(ruta)).status_code == 200
    [audit] = _auditorias(fake)
    assert audit["entidad_tipo"] == "jugador" and audit["datos_nuevos"]["jugador_id"] == JUG_A


@pytest.mark.parametrize("ruta", SEMICLINICAS)
def test_lecturas_semiclinicas_del_cuerpo_tecnico_no_se_auditan(ruta):
    fake = _club()
    with cliente(fake, usuario(ENT_A)) as http:
        assert http.get(_ruta(ruta)).status_code == 200
    assert _auditorias(fake) == []

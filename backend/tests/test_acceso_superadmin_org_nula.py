"""Casos límite del aislamiento entre clubes.

- ``superadmin_plataforma`` (con o sin organización) conserva el acceso entre clubes por id,
  para leer y gestionar, y queda auditado. El rol heredado ``admin`` NO es superadmin.
- Un usuario con ``usuarios.organizacion_id`` NULL pero miembro del equipo (``usuarios_equipos``)
  no recibe 404 en las rutas de ese equipo; sin membresía, sí.
"""

from datetime import datetime
from uuid import UUID

import pytest

from tests.api_harness import (
    ENT_A, ENT_X, EQ_A, EQ_B, JUG_A, MARCA, OTRA_ORG, SES_B, club, cliente,
)

SUPER = "0c000000-0000-4000-8000-0000000000e1"
ADMIN_X = "0c000000-0000-4000-8000-0000000000e2"
SIN_ORG = "0c000000-0000-4000-8000-0000000000e3"


def _usuario(uid, rol, org):
    from app.models.usuario import UsuarioResponse

    return UsuarioResponse(
        id=UUID(uid), email="s@example.com", nombre="Staff", rol=rol, activo=True,
        organizacion_id=UUID(org) if org else None,
        created_at=datetime(2026, 1, 1), updated_at=datetime(2026, 1, 1),
    )


def _club(estricto=False):
    fake = club(estricto=estricto)
    fake.tables["sesiones"][0].update({"match_day": "MD-2", "estado": "planificada", "titulo": "MD-2 sesión", "created_at": MARCA, "updated_at": MARCA})
    return fake


LECTURAS = [
    f"/v1/jugadores/{JUG_A}",
    f"/v1/jugadores?equipo_id={EQ_A}",
    f"/v1/sesiones/{SES_B}",
]


@pytest.mark.parametrize("org", [None, OTRA_ORG], ids=["org_nula", "otro_club"])
@pytest.mark.parametrize("url", LECTURAS)
def test_superadmin_lee_registros_de_otro_club(org, url):
    fake = _club()
    with cliente(fake, _usuario(SUPER, "superadmin_plataforma", org)) as c:
        r = c.get(url)
    assert r.status_code == 200, r.text
    if url.startswith("/v1/jugadores?"):
        assert {j["id"] for j in r.json()["data"]} >= {JUG_A}


@pytest.mark.parametrize("org", [None, OTRA_ORG], ids=["org_nula", "otro_club"])
def test_superadmin_gestiona_registros_de_otro_club(org):
    fake = _club()
    with cliente(fake, _usuario(SUPER, "superadmin_plataforma", org)) as c:
        r1 = c.put(f"/v1/jugadores/{JUG_A}", json={"notas": "editado por plataforma"})
        r2 = c.put(f"/v1/sesiones/{SES_B}", json={"titulo": "Editada plataforma"})
    assert r1.status_code == 200, r1.text
    assert r2.status_code == 200, r2.text
    assert next(j for j in fake.tables["jugadores"] if j["id"] == JUG_A)["notas"] == "editado por plataforma"
    assert fake.tables["sesiones"][0]["titulo"] == "Editada plataforma"


def test_superadmin_acceso_entre_clubes_queda_auditado():
    fake = _club()
    with cliente(fake, _usuario(SUPER, "superadmin_plataforma", None)) as c:
        assert c.get(f"/v1/jugadores/{JUG_A}").status_code == 200
        assert c.get(f"/v1/sesiones/{SES_B}").status_code == 200
    filas = [f for f in fake.tables["audit_log"] if f["usuario_id"] == SUPER]
    assert filas, "el acceso entre clubes del superadmin debe auditarse"
    assert all(f["accion"] != "acceso_denegado" for f in filas)
    from app.services.audit_service import VALID_ACTIONS
    assert all(f["accion"] in VALID_ACTIONS for f in filas)
    assert {f["entidad_tipo"] for f in filas} >= {"jugador", "sesion"}


@pytest.mark.parametrize("url", LECTURAS)
def test_admin_heredado_de_otro_club_sigue_en_404(url):
    fake = _club()
    with cliente(fake, _usuario(ADMIN_X, "admin", OTRA_ORG)) as c:
        r = c.get(url)
    assert r.status_code == 404, r.text


@pytest.mark.parametrize("url", LECTURAS)
def test_entrenador_de_otro_club_sigue_en_404(url):
    fake = _club()
    with cliente(fake, _usuario(ENT_X, "entrenador_principal", OTRA_ORG)) as c:
        r = c.get(url)
    assert r.status_code == 404, r.text


def test_admin_heredado_no_gestiona_otro_club():
    fake = _club()
    with cliente(fake, _usuario(ADMIN_X, "admin", OTRA_ORG)) as c:
        r = c.put(f"/v1/jugadores/{JUG_A}", json={"notas": "intruso"})
    assert r.status_code == 404, r.text
    assert next(j for j in fake.tables["jugadores"] if j["id"] == JUG_A)["notas"] == "nota interna"


# --- usuario con organizacion_id NULL ---------------------------------------------------

@pytest.mark.parametrize("url", [f"/v1/jugadores?equipo_id={EQ_A}", f"/v1/dashboard/resumen?equipo_id={EQ_A}"])
def test_org_nula_con_membresia_accede_a_su_equipo(url):
    fake = _club()  # ENT_A es entrenador_principal de EQ_A en usuarios_equipos
    with cliente(fake, _usuario(ENT_A, "entrenador_principal", None)) as c:
        r = c.get(url)
    assert r.status_code == 200, r.text


@pytest.mark.parametrize("url", [f"/v1/jugadores?equipo_id={EQ_B}", f"/v1/dashboard/resumen?equipo_id={EQ_B}"])
def test_org_nula_sin_membresia_da_404(url):
    fake = _club()
    with cliente(fake, _usuario(SIN_ORG, "entrenador_principal", None)) as c:
        r = c.get(url)
    assert r.status_code == 404, r.text


def test_org_nula_con_membresia_no_abre_otro_equipo():
    fake = _club()
    with cliente(fake, _usuario(ENT_A, "entrenador_principal", None)) as c:
        r = c.get(f"/v1/jugadores?equipo_id={EQ_B}")
    assert r.status_code == 404, r.text

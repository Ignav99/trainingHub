"""Club de prueba sembrado en memoria y cliente HTTP con usuario inyectado.

``club()`` monta dos equipos de una organización (A juvenil, B senior) y un equipo
de otra organización (X). ``cliente(fake, usuario)`` parchea el Supabase global y
sustituye solo la validación del token: ``require_permission`` se ejecuta de verdad.
"""

import itertools
from contextlib import contextmanager
from datetime import date, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import patch
from uuid import UUID

from fastapi.testclient import TestClient

import app.main  # noqa: F401  # se importa al recolectar, antes de que ningun fixture parchee get_supabase
from tests.fake_supabase import FakeSupabase

MARCA = "2026-01-01T00:00:00+00:00"
HOY = date.today()

ORG = "0a000000-0000-4000-8000-000000000001"
OTRA_ORG = "0a000000-0000-4000-8000-000000000002"
TEMP_1 = "07000000-0000-4000-8000-000000000001"
TEMP_X = "07000000-0000-4000-8000-0000000000ff"
EQ_A = "0e000000-0000-4000-8000-00000000000a"
EQ_B = "0e000000-0000-4000-8000-00000000000b"
EQ_X = "0e000000-0000-4000-8000-0000000000ff"
ENT_A = "0c000000-0000-4000-8000-0000000000a1"
ANA_A = "0c000000-0000-4000-8000-0000000000a2"
ENT_B = "0c000000-0000-4000-8000-0000000000b1"
JUG_USER = "0c000000-0000-4000-8000-0000000000b9"
DIR = "0c000000-0000-4000-8000-0000000000d1"
ENT_X = "0c000000-0000-4000-8000-0000000000f1"
JUG_A = "0d000000-0000-4000-8000-0000000000a1"
JUG_A2 = "0d000000-0000-4000-8000-0000000000a2"
JUG_A3 = "0d000000-0000-4000-8000-0000000000a3"
JUG_B = "0d000000-0000-4000-8000-0000000000b1"
JUG_X = "0d000000-0000-4000-8000-0000000000f1"
SES_B = "05000000-0000-4000-8000-0000000000b1"
PAR_B = "0b000000-0000-4000-8000-0000000000b1"

ROL_GLOBAL = {
    ENT_A: "entrenador_principal", ANA_A: "analista", ENT_B: "entrenador_principal",
    JUG_USER: "jugador", DIR: "presidente", ENT_X: "entrenador_principal",
}
ORG_DE = {ENT_X: OTRA_ORG}

# Cada cliente simula su propia IP: el rate limit anónimo (300/min por IP) es global al
# proceso y, con toda la suite en la misma IP "testclient", acababa devolviendo 429.
_IPS = itertools.count(1)


def ip_de_prueba() -> dict:
    n = next(_IPS)
    return {"X-Forwarded-For": f"10.{(n >> 16) & 255}.{(n >> 8) & 255}.{n & 255}"}


def _equipo(eid, org, nombre, categoria, temporada_id):
    return {
        "id": eid, "organizacion_id": org, "nombre": nombre, "categoria": categoria,
        "temporada": "2026/27", "temporada_id": temporada_id, "activo": True,
        "num_jugadores_plantilla": 22, "sistema_juego": "1-4-3-3", "config": {},
        "created_at": MARCA, "updated_at": MARCA,
    }


def _jugador(jid, equipo_id, nombre, apellidos, dorsal):
    return {
        "id": jid, "equipo_id": equipo_id, "nombre": nombre, "apellidos": apellidos,
        "posicion_principal": "MC", "dorsal": dorsal, "fecha_nacimiento": "2008-03-10",
        "estado": "activo", "disponibilidad": "pleno", "es_convocable": True,
        "tipo_jugador": "plantilla", "es_invitado": False, "notas": "nota interna",
        "motivo_baja": None, "nivel_tecnico": 5, "nivel_tactico": 5, "nivel_fisico": 5,
        "nivel_mental": 5, "created_at": MARCA, "updated_at": MARCA,
    }


def club(estricto: bool = True) -> FakeSupabase:
    """Organización con llamamientos obligatorios (o no) y una organización ajena."""
    jugadores = [
        _jugador(JUG_A, EQ_A, "Ana", "Alonso", 7),
        _jugador(JUG_A2, EQ_A, "Bea", "Blanco", 8),
        _jugador(JUG_A3, EQ_A, "Carla", "Cano", 9),
        _jugador(JUG_B, EQ_B, "Diana", "Díaz", 10),
        _jugador(JUG_X, EQ_X, "Eva", "Expósito", 11),
    ]
    fake = FakeSupabase({
        "organizaciones": [
            {"id": ORG, "nombre": "Club", "config": {"llamamientos_obligatorios": estricto}},
            {"id": OTRA_ORG, "nombre": "Otro club", "config": {}},
        ],
        "temporadas": [
            {"id": TEMP_1, "organizacion_id": ORG, "nombre": "2026/27",
             "fecha_inicio": "2026-07-01", "fecha_fin": "2027-06-30", "activa": True},
            {"id": TEMP_X, "organizacion_id": OTRA_ORG, "nombre": "2026/27",
             "fecha_inicio": "2026-07-01", "fecha_fin": "2027-06-30", "activa": True},
        ],
        "equipos": [
            _equipo(EQ_A, ORG, "Juvenil A", "Juvenil", TEMP_1),
            _equipo(EQ_B, ORG, "Senior", "Senior", TEMP_1),
            _equipo(EQ_X, OTRA_ORG, "Ajeno", "Senior", TEMP_X),
        ],
        "usuarios_equipos": [
            {"usuario_id": ENT_A, "equipo_id": EQ_A, "rol_en_equipo": "entrenador_principal"},
            {"usuario_id": ANA_A, "equipo_id": EQ_A, "rol_en_equipo": "analista"},
            {"usuario_id": ENT_B, "equipo_id": EQ_B, "rol_en_equipo": "entrenador_principal"},
            {"usuario_id": JUG_USER, "equipo_id": EQ_B, "rol_en_equipo": "jugador"},
            {"usuario_id": ENT_X, "equipo_id": EQ_X, "rol_en_equipo": "entrenador_principal"},
        ],
        "usuarios": [
            {"id": uid, "nombre": "Usuario", "apellidos": uid[-2:], "rol": rol,
             "organizacion_id": ORG_DE.get(uid, ORG), "activo": True}
            for uid, rol in ROL_GLOBAL.items()
        ],
        "jugadores": jugadores,
        "jugador_equipo_temporada": [
            {"jugador_id": j["id"], "equipo_id": j["equipo_id"],
             "temporada_id": TEMP_X if j["equipo_id"] == EQ_X else TEMP_1,
             "rol": "principal", "dorsal": j["dorsal"], "categoria": None,
             "fecha_alta": "2026-07-01", "fecha_baja": None}
            for j in jugadores
        ],
        "sesiones": [{"id": SES_B, "equipo_id": EQ_B, "fecha": HOY.isoformat(), "titulo": "MD-2"}],
        "partidos": [{"id": PAR_B, "equipo_id": EQ_B, "fecha": HOY.isoformat()}],
        "llamamientos_jugador": [],
        "convocatorias": [],
        "asistencias_sesion": [],
        "notificaciones": [],
        "audit_log": [],
    })
    return fake


def con_marcas(fake: FakeSupabase, *tablas: str, **defaults) -> FakeSupabase:
    """Las filas insertadas reciben created_at/updated_at (y defaults) como haría Postgres."""
    def hook(body):
        for fila in body if isinstance(body, list) else [body]:
            fila.setdefault("created_at", MARCA)
            fila.setdefault("updated_at", MARCA)
            for clave, valor in defaults.items():
                fila.setdefault(clave, valor)
    for tabla in tablas:
        fake.insert_hooks[tabla] = hook
    return fake


def llamamiento(fake, *, estado="aceptado", tipo="periodo", jugador=JUG_A, origen=EQ_A,
                destino=EQ_B, desde=None, hasta=None, sesion_id=None, partido_id=None,
                solicitado_por=ENT_B, org=ORG) -> dict:
    fila = {
        "organizacion_id": org, "jugador_id": jugador, "equipo_origen_id": origen,
        "equipo_destino_id": destino, "tipo": tipo, "sesion_id": sesion_id,
        "partido_id": partido_id,
        "fecha_desde": (desde or HOY - timedelta(days=1)).isoformat(),
        "fecha_hasta": (hasta or HOY + timedelta(days=7)).isoformat(),
        "estado": estado, "solicitado_por": solicitado_por, "motivo": None,
        "created_at": MARCA, "updated_at": MARCA,
    }
    return fake.table("llamamientos_jugador").insert(fila).execute().data[0]


def auth_de(uid: str, rol: str | None = None, org: str | None = None, solo_lectura=False):
    """AuthContext mínimo para servicios (mismos atributos que se leen en producción)."""
    return SimpleNamespace(
        user=SimpleNamespace(rol=rol or ROL_GLOBAL.get(uid, "entrenador_principal")),
        user_id=uid,
        organizacion_id=org or ORG_DE.get(uid, ORG),
        is_read_only=solo_lectura,
    )


def usuario(uid: str, rol: str | None = None, org: str | None = None):
    from app.models.usuario import UsuarioResponse

    return UsuarioResponse(
        id=UUID(uid), email="staff@example.com", nombre="Staff Test",
        rol=rol or ROL_GLOBAL.get(uid, "entrenador_principal"), activo=True,
        organizacion_id=UUID(org or ORG_DE.get(uid, ORG)),
        created_at=datetime(2026, 1, 1), updated_at=datetime(2026, 1, 1),
    )


@contextmanager
def cliente(fake: FakeSupabase, user):
    import app.database as db_module
    from app.dependencies import get_current_user
    from app.main import app
    from app.security.dependencies import get_current_user_from_token

    async def _usuario():
        return user

    app.dependency_overrides[get_current_user_from_token] = _usuario
    app.dependency_overrides[get_current_user] = _usuario
    try:
        with patch.object(db_module, "supabase", fake):
            yield TestClient(app, raise_server_exceptions=True, headers=ip_de_prueba())
    finally:
        app.dependency_overrides.pop(get_current_user_from_token, None)
        app.dependency_overrides.pop(get_current_user, None)

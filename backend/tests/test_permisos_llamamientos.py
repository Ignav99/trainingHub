from app.security.permissions import CLUB_ROLE_PERMISSIONS, DEFAULT_PERMISSIONS, Permission

LEER = Permission.LLAMAMIENTO_READ
PEDIR = Permission.LLAMAMIENTO_SOLICITAR
RESOLVER = Permission.LLAMAMIENTO_RESOLVER


def test_todo_el_cuerpo_tecnico_ve_y_pide_llamamientos():
    for rol in ("entrenador_principal", "segundo_entrenador", "preparador_fisico", "entrenador_porteros",
                "analista", "fisio", "nutricionista", "delegado", "delegado_equipo"):
        assert {LEER, PEDIR} <= DEFAULT_PERMISSIONS[rol], rol


def test_solo_los_entrenadores_responden_por_su_equipo():
    assert RESOLVER in DEFAULT_PERMISSIONS["entrenador_principal"]
    assert RESOLVER in DEFAULT_PERMISSIONS["segundo_entrenador"]
    for rol in ("preparador_fisico", "entrenador_porteros", "analista", "fisio", "nutricionista",
                "delegado", "delegado_equipo", "jugador", "tutor"):
        assert RESOLVER not in DEFAULT_PERMISSIONS[rol], rol


def test_matriz_cubre_todos_los_roles_de_equipo():
    staff = set(DEFAULT_PERMISSIONS) - {"jugador", "tutor"}
    assert all({LEER, PEDIR} <= DEFAULT_PERMISSIONS[r] for r in staff)
    assert {r for r in DEFAULT_PERMISSIONS if RESOLVER in DEFAULT_PERMISSIONS[r]} == {
        "entrenador_principal", "segundo_entrenador",
    }


def test_jugadores_y_tutores_no_tocan_llamamientos():
    for rol in ("jugador", "tutor"):
        assert not {LEER, PEDIR, RESOLVER} & DEFAULT_PERMISSIONS[rol]


def test_directiva_deportiva_resuelve_y_secretaria_solo_ve():
    for rol in ("administrador_club", "presidente", "coordinador_club", "director_deportivo"):
        assert {LEER, PEDIR, RESOLVER} <= CLUB_ROLE_PERMISSIONS[rol], rol
    assert LEER in CLUB_ROLE_PERMISSIONS["secretario"]
    assert not {PEDIR, RESOLVER} & CLUB_ROLE_PERMISSIONS["secretario"]


def test_periodo_de_gracia_bloquea_escrituras():
    assert LEER.value.endswith(".read")
    assert not PEDIR.value.endswith(".read") and not RESOLVER.value.endswith(".read")

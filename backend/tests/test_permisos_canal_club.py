"""club.canal: todo el cuerpo técnico y toda la directiva (secretaría incluida); jugadores no."""

from app.security.permissions import CLUB_ROLE_PERMISSIONS, DEFAULT_PERMISSIONS, Permission


def test_es_un_permiso_de_club():
    assert Permission.CLUB_CANAL.value == "club.canal"


def test_todo_el_cuerpo_tecnico_y_ningun_jugador():
    for rol, permisos in DEFAULT_PERMISSIONS.items():
        if rol in ("jugador", "tutor"):
            assert Permission.CLUB_CANAL not in permisos, rol
        else:
            assert Permission.CLUB_CANAL in permisos, rol


def test_toda_la_directiva():
    for rol, permisos in CLUB_ROLE_PERMISSIONS.items():
        assert Permission.CLUB_CANAL in permisos, rol

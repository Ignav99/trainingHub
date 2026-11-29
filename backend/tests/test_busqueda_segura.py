"""La búsqueda libre no puede añadir condiciones al filtro ``or_`` de PostgREST."""

import pytest

from app.services.busqueda import limpiar_busqueda
from tests.api_harness import DIR, ENT_A, EQ_A, club, cliente, usuario
from tests.fake_supabase import _Query


def test_limpia_comas_parentesis_y_comodines():
    assert limpiar_busqueda("ana,estado.eq.lesionado") == "ana estado.eq.lesionado"
    assert limpiar_busqueda('x),and(id.eq.1*:"%\\') == "x  and id.eq.1"
    assert limpiar_busqueda("a" * 80) == "a" * 50
    assert limpiar_busqueda(None) == "" and limpiar_busqueda("  ,() ") == ""


@pytest.fixture
def expresiones(monkeypatch):
    vistas = []

    def or_(self, expresion):
        vistas.append(expresion)
        return self

    monkeypatch.setattr(_Query, "or_", or_)
    return vistas


@pytest.mark.parametrize("uid,ruta", [
    (DIR, "/v1/club/jugadores"),
    (ENT_A, f"/v1/jugadores?equipo_id={EQ_A}"),
])
def test_la_busqueda_no_anade_condiciones(uid, ruta, expresiones):
    param = "search" if "club" in ruta else "busqueda"
    with cliente(club(), usuario(uid)) as http:
        assert http.get(ruta, params={param: "ana,id.eq.x),or(estado.eq.baja"}).status_code == 200
    [expr] = expresiones
    # Solo las dos condiciones previstas: una coma separadora y ningún paréntesis.
    assert expr.count(",") == 1 and "(" not in expr and ")" not in expr
    assert expr.startswith("nombre.ilike.%ana id.eq.x  or estado.eq.baja%")


def test_busqueda_solo_con_simbolos_no_filtra(expresiones):
    with cliente(club(), usuario(DIR)) as http:
        assert http.get("/v1/club/jugadores", params={"search": ",()*"}).status_code == 200
    assert expresiones == []

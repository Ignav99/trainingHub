"""El microciclo marca apercibido con las amarillas de nuestros partidos, igual que la Plantilla."""
from app.api.v1 import microciclos as m


class _Q:
    def __init__(self, rows):
        self.rows = rows

    def select(self, *_a, **_k):
        return self

    def in_(self, *_a, **_k):
        return self

    def execute(self):
        class R:
            pass
        r = R()
        r.data = self.rows
        return r


class _Sb:
    def __init__(self, rows):
        self.rows = rows

    def table(self, _name):
        return _Q(self.rows)


def _conv(jid, amarilla, comp="liga"):
    return {"jugador_id": jid, "tarjeta_amarilla": amarilla, "partidos": {"competicion": comp}}


def test_regla_de_ciclo_de_cinco():
    assert [m.apercibido_por_amarillas(n) for n in (0, 1, 3, 4, 5, 9)] == [False, False, False, True, False, True]


def test_cuarta_amarilla_del_partido_anterior_apercibe():
    rows = [_conv("a", True)] * 4 + [_conv("b", True)] * 2
    jug = [{"id": "a", "estado": "activo"}, {"id": "b", "estado": "activo"}]
    out = m._apercibidos_por_partidos_propios(_Sb(rows), jug)
    assert [j["id"] for j in out] == ["a"]


def test_amistosos_no_cuentan_y_sancionado_no_se_repite():
    rows = [_conv("a", True, "amistoso")] * 4 + [_conv("s", True)] * 4
    jug = [{"id": "a", "estado": "activo"}, {"id": "s", "estado": "sancionado"}]
    assert m._apercibidos_por_partidos_propios(_Sb(rows), jug) == []

"""Sin la migración 094 (temporadas, jugador_equipo_temporada, llamamientos_jugador y
equipos.temporada_id) la API responde igual que con ella.

Mismos flujos contra un Supabase en memoria con y sin esas tablas/columna (errores como los de
PostgREST). Única excepción esperada: GET /llamamientos avisa con 503 de que falta la 094.
"""

import pytest

from tests import api_harness as H
from tests.fake_supabase import FakeSupabase, _Query

MISSING = {"temporadas", "jugador_equipo_temporada", "llamamientos_jugador"}


class APIError(Exception):
    pass


class _MQ(_Query):
    def __init__(self, db, name):
        super().__init__(db, name)
        self._sel = "*"

    def select(self, *a, count=None, **k):
        self._sel = a[0] if a else "*"
        return super().select(*a, count=count, **k)

    def execute(self):
        if self.name in MISSING:
            raise APIError(f'relation "public.{self.name}" does not exist (42P01)')
        if self.name == "equipos":
            if self.op == "insert":
                cuerpos = self.body if isinstance(self.body, list) else [self.body]
                if any("temporada_id" in b for b in cuerpos):
                    raise APIError("column equipos.temporada_id does not exist (PGRST204)")
            if self.op == "update" and "temporada_id" in (self.body or {}):
                raise APIError("column temporada_id does not exist")
            if "temporada_id" in (self._sel or ""):
                raise APIError("column equipos.temporada_id does not exist (42703)")
        return super().execute()


class Sin094(FakeSupabase):
    def table(self, name):
        return _MQ(self, name)


def build(sin_094: bool, estricto: bool):
    fake = H.club(estricto=estricto)
    H.con_marcas(fake, "jugadores", "convocatorias", "asistencias_sesion")
    H.con_marcas(fake, "equipos", activo=True)
    if not sin_094:
        return fake
    m = Sin094()
    m.tables = fake.tables
    m.insert_hooks = fake.insert_hooks
    for t in MISSING:
        m.tables.pop(t, None)
    for e in m.tables["equipos"]:
        e.pop("temporada_id", None)
    return m


FLOWS = [
    # (usuario, método, url, cuerpo)
    (H.ENT_A, "get", "/v1/equipos", None),
    (H.ENT_A, "get", f"/v1/equipos/{H.EQ_A}", None),
    (H.ENT_A, "get", f"/v1/jugadores?equipo_id={H.EQ_A}", None),
    (H.ENT_A, "get", f"/v1/jugadores", None),
    (H.ENT_A, "get", f"/v1/jugadores?organizacion_completa=true", None),
    (H.ENT_A, "get", f"/v1/jugadores/{H.JUG_A}", None),
    (H.ENT_A, "get", f"/v1/jugadores/{H.JUG_B}", None),
    (H.ENT_A, "get", f"/v1/equipos/{H.EQ_A}/plantilla-temporada", None),
    (H.ENT_A, "post", "/v1/jugadores", {"equipo_id": H.EQ_A, "nombre": "Nueva", "apellidos": "Jug",
                                         "posicion_principal": "MC", "dorsal": 21}),
    (H.ENT_A, "put", f"/v1/jugadores/{H.JUG_A}", {"notas": "x"}),
    (H.ENT_B, "post", "/v1/convocatorias", {"partido_id": H.PAR_B, "jugador_id": H.JUG_B}),
    (H.ENT_B, "post", "/v1/convocatorias/batch", [{"partido_id": H.PAR_B, "jugador_id": H.JUG_A},
                                                  {"partido_id": H.PAR_B, "jugador_id": H.JUG_A2}]),
    (H.ENT_B, "get", f"/v1/convocatorias/partido/{H.PAR_B}", None),
    (H.ENT_B, "post", f"/v1/sesiones/{H.SES_B}/asistencias/batch",
     {"asistencias": [{"jugador_id": H.JUG_B}, {"jugador_id": H.JUG_A}]}),
    (H.ENT_B, "post", f"/v1/sesiones/{H.SES_B}/asistencias/jugador", {"jugador_id": H.JUG_A2}),
    (H.ENT_B, "get", f"/v1/sesiones/{H.SES_B}/asistencias", None),
    (H.DIR, "get", "/v1/club/jugadores", None),
    (H.DIR, "get", "/v1/club/base-jugadores", None),
    (H.ENT_A, "get", "/v1/club/base-jugadores", None),
    (H.ENT_A, "get", f"/v1/medico?jugador_id={H.JUG_A}", None),
    (H.ENT_A, "get", f"/v1/nutricion/perfil?equipo_id={H.EQ_A}&jugador_id={H.JUG_A}", None),
    (H.ENT_A, "get", f"/v1/rpe?equipo_id={H.EQ_A}", None),
    (H.ENT_A, "get", f"/v1/dashboard/resumen?equipo_id={H.EQ_A}", None),
    (H.ENT_A, "get", f"/v1/dashboard/plantilla?equipo_id={H.EQ_A}", None),
    (H.ENT_B, "get", "/v1/llamamientos", None),
    (H.ENT_A, "post", f"/v1/equipos/{H.EQ_A}/nueva-temporada",
     {"temporada": "2027/28", "jugadores_continuan": [H.JUG_A],
      "promociones": [{"jugador_id": H.JUG_A2, "equipo_id": H.EQ_B}]}),
]


# Rutas que, sin la 094, deben avisar en lugar de comportarse igual.
SOLO_CON_094 = {"/v1/llamamientos": 503}


def _ejecutar(sin_094, estricto, uid, metodo, url, cuerpo):
    fake = build(sin_094, estricto)
    with H.cliente(fake, H.usuario(uid)) as c:
        r = getattr(c, metodo)(url, json=cuerpo) if cuerpo is not None else getattr(c, metodo)(url)
    return r.status_code, r.text[:200]


@pytest.mark.parametrize("estricto", [False, True], ids=["heredado", "estricto"])
@pytest.mark.parametrize("uid,metodo,url,cuerpo", FLOWS, ids=[f"{m} {u[:60]}" for _, m, u, _ in FLOWS])
def test_sin_094_responde_igual_que_con_094(estricto, uid, metodo, url, cuerpo):
    con, texto_con = _ejecutar(False, estricto, uid, metodo, url, cuerpo)
    sin, texto_sin = _ejecutar(True, estricto, uid, metodo, url, cuerpo)
    assert con < 500, texto_con
    if url in SOLO_CON_094:
        assert sin == SOLO_CON_094[url], texto_sin
        return
    assert sin == con, f"con 094={con} {texto_con} | sin 094={sin} {texto_sin}"

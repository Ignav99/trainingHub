"""Sin la migración 095 (columnas nuevas de conversaciones y mensajes, y mensajes_ediciones) la
API responde igual que con ella.

Mismos flujos contra un Supabase en memoria con y sin esas columnas/tabla (errores como los de
PostgREST). Excepciones esperadas: las rutas nuevas del canal avisan con 503; el contador del
menú responde 200 con disponible=false para no fallar en cada página.
"""

import pytest

from app.services import canal_club
from tests import api_harness as H
from tests.fake_supabase import FakeSupabase, _Query

NUEVAS = {
    "conversaciones": {"organizacion_id", "ambito", "referencia_id"},
    "mensajes": {"editado_en", "borrado_en", "borrado_por", "entidad_tipo", "entidad_id"},
}
SIN_TABLA = {"mensajes_ediciones"}
CONV = "0f000000-0000-4000-8000-0000000c0001"
MSG = "0f000000-0000-4000-8000-0000000c0002"
LL = "0f000000-0000-4000-8000-0000000c0003"


class APIError(Exception):
    pass


class _MQ(_Query):
    def __init__(self, db, name):
        super().__init__(db, name)
        self._cols = set()

    def _usa(self, col):
        self._cols.add(str(col).split("->")[0].strip())

    def select(self, *a, count=None, **k):
        for parte in (a[0] if a else "*").split(","):
            self._usa(parte)
        return super().select(*a, count=count, **k)

    def eq(self, col, val):
        self._usa(col)
        return super().eq(col, val)

    def neq(self, col, val):
        self._usa(col)
        return super().neq(col, val)

    def in_(self, col, vals):
        self._usa(col)
        return super().in_(col, vals)

    def is_(self, col, val):
        self._usa(col)
        return super().is_(col, val)

    def gt(self, col, val):
        self._usa(col)
        return super().gt(col, val)

    def lt(self, col, val):
        self._usa(col)
        return super().lt(col, val)

    def order(self, col, desc=False):
        self._usa(col)
        return super().order(col, desc=desc)

    def execute(self):
        if self.name in SIN_TABLA:
            raise APIError(f'relation "public.{self.name}" does not exist (42P01)')
        cuerpos = self.body if isinstance(self.body, list) else ([self.body] if self.body else [])
        usadas = self._cols | {k for b in cuerpos for k in b}
        faltan = NUEVAS.get(self.name, set()) & usadas
        if faltan:
            raise APIError(f"column {self.name}.{sorted(faltan)[0]} does not exist (42703)")
        return super().execute()


class Sin095(FakeSupabase):
    def table(self, name):
        return _MQ(self, name)


@pytest.fixture(autouse=True)
def _sin_recuerdo(monkeypatch):
    """exigir_migracion recuerda en el proceso que vio la 095 (fuera de pytest): aquí nunca."""
    monkeypatch.setattr(canal_club, "_migracion_vista", False)


def build(sin_095: bool):
    fake = H.club()
    H.con_marcas(fake, "conversaciones", "mensajes", "conversacion_participantes")
    fake.tables["conversaciones"] = [{
        "id": CONV, "equipo_id": H.EQ_A, "tipo": "grupo", "nombre": "Staff juvenil", "creado_por": H.ENT_A,
        "activa": True, "created_at": H.MARCA, "updated_at": H.MARCA,
        "organizacion_id": H.ORG, "ambito": None, "referencia_id": None,
    }]
    fake.tables["conversacion_participantes"] = [{
        "id": "0f000000-0000-4000-8000-0000000c0004", "conversacion_id": CONV, "usuario_id": H.ENT_A,
        "rol": "admin", "ultimo_leido": None,
    }]
    fake.tables["mensajes"] = [{
        "id": MSG, "conversacion_id": CONV, "autor_id": H.ENT_A, "contenido": "hola", "tipo": "texto",
        "fijado": False, "editado": False, "created_at": H.MARCA, "updated_at": H.MARCA,
        "editado_en": None, "borrado_en": None, "borrado_por": None, "entidad_tipo": None, "entidad_id": None,
    }]
    fake.tables["mensajes_ediciones"] = []
    H.llamamiento(fake, estado="pendiente")["id"] = LL
    if not sin_095:
        return fake
    m = Sin095()
    m.tables = fake.tables
    m.insert_hooks = fake.insert_hooks
    for tabla, columnas in NUEVAS.items():
        for fila in m.tables.get(tabla, []):
            for columna in columnas:
                fila.pop(columna, None)
    for tabla in SIN_TABLA:
        m.tables.pop(tabla, None)
    return m


FLOWS = [
    # (usuario, método, url, cuerpo)
    (H.ENT_A, "get", "/v1/comunicacion/conversaciones", None),
    (H.ENT_A, "get", f"/v1/comunicacion/conversaciones/{CONV}", None),
    (H.ENT_A, "get", f"/v1/comunicacion/conversaciones/{CONV}/mensajes", None),
    (H.ENT_A, "post", "/v1/comunicacion/mensajes", {"conversacion_id": CONV, "contenido": "nuevo"}),
    (H.ENT_A, "put", f"/v1/comunicacion/mensajes/{MSG}?contenido=editado", None),
    (H.ENT_A, "delete", f"/v1/comunicacion/mensajes/{MSG}", None),
    (H.ENT_A, "post", "/v1/comunicacion/conversaciones",
     {"tipo": "grupo", "nombre": "Nueva", "participantes": [H.ANA_A], "equipo_id": H.EQ_A}),
    (H.ENT_X, "get", f"/v1/comunicacion/conversaciones/{CONV}", None),
    (H.ENT_X, "get", f"/v1/comunicacion/conversaciones/{CONV}/mensajes", None),
    (H.ENT_X, "post", "/v1/comunicacion/mensajes", {"conversacion_id": CONV, "contenido": "intruso"}),
    (H.ENT_B, "put", f"/v1/comunicacion/mensajes/{MSG}?contenido=ajeno", None),
    (H.ENT_B, "get", "/v1/llamamientos", None),
    (H.ENT_A, "get", "/v1/llamamientos", None),
    (H.ENT_A, "get", "/v1/comunicacion/no-leidos", None),
    (H.JUG_USER, "get", "/v1/comunicacion/no-leidos", None),
    (H.ENT_A, "get", "/v1/comunicacion/canales", None),
    (H.DIR, "get", "/v1/comunicacion/canales", None),
    (H.ENT_A, "get", f"/v1/comunicacion/canales/{CONV}", None),
    (H.ENT_A, "get", f"/v1/comunicacion/canales/{CONV}/mensajes", None),
    (H.ENT_A, "post", f"/v1/comunicacion/canales/{CONV}/mensajes", {"contenido": "x"}),
    (H.ENT_A, "patch", f"/v1/comunicacion/canales/{CONV}/mensajes/{MSG}", {"contenido": "x"}),
    (H.ENT_A, "delete", f"/v1/comunicacion/canales/{CONV}/mensajes/{MSG}", None),
    (H.ENT_A, "post", f"/v1/comunicacion/canales/{CONV}/mensajes/{MSG}/fijar", {"fijado": True}),
    (H.ENT_A, "get", f"/v1/comunicacion/canales/{CONV}/mensajes/{MSG}/historial", None),
    (H.ENT_A, "post", f"/v1/comunicacion/canales/{CONV}/leido", None),
    (H.ENT_B, "post", f"/v1/llamamientos/{LL}/conversacion", None),
]

# Rutas que, sin la 095, deben avisar en lugar de comportarse igual (todas son nuevas).
_CANAL = f"/v1/comunicacion/canales/{CONV}"
SOLO_CON_095 = {
    "/v1/comunicacion/canales": 503,
    _CANAL: 503,
    f"{_CANAL}/mensajes": 503,
    f"{_CANAL}/mensajes/{MSG}": 503,
    f"{_CANAL}/mensajes/{MSG}/fijar": 503,
    f"{_CANAL}/mensajes/{MSG}/historial": 503,
    f"{_CANAL}/leido": 503,
    f"/v1/llamamientos/{LL}/conversacion": 503,
}


def _ejecutar(sin_095, uid, metodo, url, cuerpo):
    fake = build(sin_095)
    with H.cliente(fake, H.usuario(uid)) as c:
        r = getattr(c, metodo)(url, json=cuerpo) if cuerpo is not None else getattr(c, metodo)(url)
    return r.status_code, r.text[:200]


@pytest.mark.parametrize("uid,metodo,url,cuerpo", FLOWS,
                         ids=[f"{uid[-2:]} {m} {u[:70]}" for uid, m, u, _ in FLOWS])
def test_sin_095_responde_igual_que_con_095(uid, metodo, url, cuerpo):
    con, texto_con = _ejecutar(False, uid, metodo, url, cuerpo)
    sin, texto_sin = _ejecutar(True, uid, metodo, url, cuerpo)
    assert con < 500, texto_con
    if url in SOLO_CON_095:
        assert sin == SOLO_CON_095[url], texto_sin
        if sin == 503:
            assert "migración 095" in texto_sin
        return
    assert sin == con, f"con 095={con} {texto_con} | sin 095={sin} {texto_sin}"


def test_sin_095_el_contador_del_menu_no_falla():
    with H.cliente(build(True), H.usuario(H.ENT_A)) as c:
        r = c.get("/v1/comunicacion/no-leidos")
    assert r.status_code == 200
    assert r.json() == {"total": 0, "disponible": False}


def test_sin_095_la_lista_heredada_sigue_trayendo_sus_conversaciones():
    for sin_095 in (False, True):
        with H.cliente(build(sin_095), H.usuario(H.ENT_A)) as c:
            r = c.get("/v1/comunicacion/conversaciones")
        assert r.status_code == 200, r.text
        assert [conv["id"] for conv in r.json()["data"]] == [CONV]


def test_sin_095_el_contador_de_un_jugador_tampoco_falla():
    with H.cliente(build(True), H.usuario(H.JUG_USER)) as c:
        r = c.get("/v1/comunicacion/no-leidos")
    assert r.status_code == 200
    assert r.json() == {"total": 0, "disponible": False}


def test_sin_095_el_chat_heredado_no_pierde_datos():
    fake = build(True)
    with H.cliente(fake, H.usuario(H.ENT_A)) as c:
        assert c.put(f"/v1/comunicacion/mensajes/{MSG}?contenido=editado").status_code == 200
    assert next(m for m in fake.tables["mensajes"] if m["id"] == MSG)["contenido"] == "editado"

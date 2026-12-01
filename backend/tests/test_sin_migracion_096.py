"""Sin la migración 096 (tabla sesion_invitados) la API responde igual que con ella.

Excepciones esperadas: las rutas nuevas de invitados externos avisan con 503 (mensaje claro) y
el GET de la sesión no trae ``invitados_externos``. Errores como los de PostgREST.
"""

import pytest

from tests import api_harness as H
from tests.api_harness import ENT_B, ENT_X, JUG_B, MARCA, SES_B
from tests.fake_supabase import FakeSupabase, _Query

INV = "0f000000-0000-4000-8000-0000000000e2"


class APIError(Exception):
    pass


class _SinTabla(_Query):
    def execute(self):
        if self.name == "sesion_invitados":
            raise APIError('relation "public.sesion_invitados" does not exist (42P01)')
        return super().execute()


class Sin096(FakeSupabase):
    def table(self, name):
        return _SinTabla(self, name)


def build(sin_096: bool):
    fake = H.con_marcas(H.club(), "asistencias_sesion", "sesion_invitados")
    sesion = next(s for s in fake.tables["sesiones"] if s["id"] == SES_B)
    sesion.update({"match_day": "MD-2", "estado": "planificada", "titulo": "Sesión MD-2",
                   "created_at": MARCA, "updated_at": MARCA})
    fake.tables["sesion_invitados"] = []
    if not sin_096:
        return fake
    m = Sin096()
    m.tables = fake.tables
    m.insert_hooks = fake.insert_hooks
    m.tables.pop("sesion_invitados", None)
    return m


FLOWS = [
    # (usuario, método, url, cuerpo)
    (ENT_B, "get", f"/v1/sesiones/{SES_B}", None),
    (ENT_X, "get", f"/v1/sesiones/{SES_B}", None),
    (ENT_B, "post", f"/v1/sesiones/{SES_B}/asistencias/batch",
     {"asistencias": [{"jugador_id": JUG_B, "presente": True}]}),
    (ENT_B, "post", f"/v1/sesiones/{SES_B}/invitados/quick-add", {"nombre": "Pedro"}),
    (ENT_X, "post", f"/v1/sesiones/{SES_B}/invitados/quick-add", {"nombre": "Colado"}),
    (ENT_B, "delete", f"/v1/sesiones/{SES_B}/invitados-externos/{INV}", None),
    (ENT_X, "delete", f"/v1/sesiones/{SES_B}/invitados-externos/{INV}", None),
]

# Rutas nuevas: sin la 096 avisan con 503 (salvo que el 404 de organización llegue antes).
SOLO_CON_096 = {
    ("post", f"/v1/sesiones/{SES_B}/invitados/quick-add", ENT_B): 503,
    ("delete", f"/v1/sesiones/{SES_B}/invitados-externos/{INV}", ENT_B): 503,
}


def _ejecutar(sin_096, uid, metodo, url, cuerpo):
    fake = build(sin_096)
    with H.cliente(fake, H.usuario(uid)) as c:
        r = getattr(c, metodo)(url, json=cuerpo) if cuerpo is not None else getattr(c, metodo)(url)
    return r


@pytest.mark.parametrize("uid,metodo,url,cuerpo", FLOWS,
                         ids=[f"{uid[-2:]} {m} {u[-40:]}" for uid, m, u, _ in FLOWS])
def test_sin_096_responde_igual_que_con_096(uid, metodo, url, cuerpo):
    con = _ejecutar(False, uid, metodo, url, cuerpo)
    sin = _ejecutar(True, uid, metodo, url, cuerpo)
    assert con.status_code < 500, con.text[:200]
    esperado = SOLO_CON_096.get((metodo, url, uid))
    if esperado:
        assert sin.status_code == esperado, sin.text[:200]
        assert "migración 096" in sin.text
        return
    assert sin.status_code == con.status_code, f"con={con.status_code} {con.text[:150]} | sin={sin.status_code} {sin.text[:150]}"


def test_sin_096_la_sesion_se_sirve_sin_invitados_externos():
    sin = _ejecutar(True, ENT_B, "get", f"/v1/sesiones/{SES_B}", None)
    con = _ejecutar(False, ENT_B, "get", f"/v1/sesiones/{SES_B}", None)
    assert sin.status_code == 200 and con.status_code == 200
    assert sin.json()["invitados_externos"] is None
    assert con.json()["invitados_externos"] == []
    resto_sin = {k: v for k, v in sin.json().items() if k != "invitados_externos"}
    resto_con = {k: v for k, v in con.json().items() if k != "invitados_externos"}
    assert resto_sin == resto_con


def test_sin_096_la_asistencia_no_pierde_datos():
    fake = build(True)
    with H.cliente(fake, H.usuario(ENT_B)) as c:
        r = c.post(f"/v1/sesiones/{SES_B}/asistencias/batch",
                   json={"asistencias": [{"jugador_id": JUG_B, "presente": True}]})
    assert r.status_code == 200, r.text
    assert [a["jugador_id"] for a in fake.tables["asistencias_sesion"]] == [JUG_B]

"""Una desconexión de transporte con Supabase se reintenta UNA vez; lo demás se propaga.

Caso real: ``GET /v1/comunicacion/no-leidos`` daba 500 por ``httpx.RemoteProtocolError: Server
disconnected`` (conexión HTTP/2 reutilizada que Supabase ya había cerrado).
"""

import httpx
import pytest

from app.services import canal_club, supabase_retry
from tests import api_harness as H
from tests.fake_supabase import FakeSupabase, _Query


@pytest.fixture(autouse=True)
def _sin_pausa(monkeypatch):
    pausas = []
    monkeypatch.setattr(supabase_retry.time, "sleep", pausas.append)
    monkeypatch.setattr(canal_club, "_migracion_vista", False)
    return pausas


class Consulta:
    """Doble mínimo de una consulta postgrest: falla con ``errores`` y luego responde."""

    def __init__(self, errores, resultado="ok"):
        self.errores = list(errores)
        self.resultado = resultado
        self.llamadas = 0

    def execute(self):
        self.llamadas += 1
        if self.errores:
            raise self.errores.pop(0)
        return self.resultado


# ---------- helper ----------

@pytest.mark.parametrize("error", [
    httpx.RemoteProtocolError("Server disconnected"),
    httpx.ReadError("reset"),
    httpx.WriteError("broken pipe"),
    httpx.ConnectError("refused"),
])
def test_reintenta_una_vez_ante_error_de_transporte(error, _sin_pausa):
    q = Consulta([error])
    assert supabase_retry.ejecutar(q) == "ok"
    assert q.llamadas == 2
    assert len(_sin_pausa) == 1 and 0.1 <= _sin_pausa[0] <= 0.2


def test_sin_error_no_reintenta_ni_espera(_sin_pausa):
    q = Consulta([])
    assert supabase_retry.ejecutar(q) == "ok"
    assert q.llamadas == 1 and _sin_pausa == []


def test_si_falla_dos_veces_propaga_el_segundo_error():
    q = Consulta([httpx.RemoteProtocolError("uno"), httpx.RemoteProtocolError("dos")])
    with pytest.raises(httpx.RemoteProtocolError, match="dos"):
        supabase_retry.ejecutar(q)
    assert q.llamadas == 2


class ErrorDeNegocio(Exception):
    """Como postgrest.APIError: 4xx, columna inexistente, violación de unicidad..."""


@pytest.mark.parametrize("error", [
    ErrorDeNegocio("42703 column does not exist"),
    ValueError("dato inválido"),
    httpx.HTTPStatusError("403", request=httpx.Request("GET", "http://x"), response=httpx.Response(403)),
])
def test_error_de_negocio_o_de_datos_no_se_reintenta(error, _sin_pausa):
    q = Consulta([error])
    with pytest.raises(type(error)):
        supabase_retry.ejecutar(q)
    assert q.llamadas == 1 and _sin_pausa == []


# ---------- contador de no leídos ----------

class _Falla(_Query):
    def execute(self):
        db = self.db
        if self.name == db.tabla and db.fallos > 0:
            db.fallos -= 1
            db.intentos += 1
            raise db.error
        if self.name == db.tabla:
            db.intentos += 1
        return super().execute()


class Inestable(FakeSupabase):
    """FakeSupabase cuya tabla ``tabla`` falla ``fallos`` veces antes de responder."""

    def __init__(self, tabla, fallos, error=None):
        super().__init__()
        self.tabla, self.fallos, self.intentos = tabla, fallos, 0
        self.error = error or httpx.RemoteProtocolError("Server disconnected")

    def table(self, name):
        return _Falla(self, name)


def _inestable(tabla, fallos, error=None):
    base = H.club()
    m = Inestable(tabla, fallos, error)
    m.tables = base.tables
    m.insert_hooks = base.insert_hooks
    return m


def test_contador_sobrevive_a_una_desconexion_en_conversacion_participantes():
    fake = _inestable("conversacion_participantes", 1)
    out = canal_club.resumen_no_leidos(fake, H.auth_de(H.ENT_A))
    assert out == {"total": 0, "disponible": True}
    assert fake.intentos >= 2


@pytest.mark.parametrize("tabla", ["usuarios_equipos", "conversaciones", "equipos", "mensajes"])
def test_contador_sobrevive_a_una_desconexion_en_cualquier_consulta_de_lectura(tabla):
    fake = _inestable(tabla, 1)
    out = canal_club.resumen_no_leidos(fake, H.auth_de(H.ENT_A))
    assert out["disponible"] is True


def test_contador_propaga_si_la_desconexion_se_repite():
    fake = _inestable("conversacion_participantes", 2)
    with pytest.raises(httpx.RemoteProtocolError):
        canal_club.resumen_no_leidos(fake, H.auth_de(H.ENT_A))


def test_contador_no_reintenta_un_error_de_negocio():
    fake = _inestable("conversacion_participantes", 1, error=ErrorDeNegocio("permission denied"))
    with pytest.raises(ErrorDeNegocio):
        canal_club.resumen_no_leidos(fake, H.auth_de(H.ENT_A))
    assert fake.intentos == 1


def test_endpoint_no_leidos_devuelve_200_tras_una_desconexion():
    fake = _inestable("conversacion_participantes", 1)
    with H.cliente(fake, H.usuario(H.ENT_A)) as http:
        resp = http.get("/v1/comunicacion/no-leidos")
    assert resp.status_code == 200, resp.text
    assert resp.json() == {"total": 0, "disponible": True}

"""El transporte del cliente global reintenta una vez ante una conexión cortada."""

import httpx
import pytest

from app.services import supabase_transport as st


class Interno(httpx.BaseTransport):
    def __init__(self, errores):
        self.errores = list(errores)
        self.llamadas = 0

    def handle_request(self, request):
        self.llamadas += 1
        if self.errores:
            raise self.errores.pop(0)
        return httpx.Response(200, request=request, json={"ok": True})


@pytest.fixture(autouse=True)
def _sin_pausa(monkeypatch):
    monkeypatch.setattr(st.time, "sleep", lambda _s: None)


def _enviar(interno, metodo):
    cliente = httpx.Client(transport=st.TransporteConReintento(interno), base_url="http://x")
    return cliente.request(metodo, "/t")


@pytest.mark.parametrize("metodo", ["GET", "POST", "PATCH", "DELETE"])
def test_desconexion_de_servidor_se_reintenta_en_cualquier_metodo(metodo):
    interno = Interno([httpx.RemoteProtocolError("Server disconnected")])
    assert _enviar(interno, metodo).status_code == 200
    assert interno.llamadas == 2


def test_read_error_solo_se_reintenta_si_es_idempotente():
    assert _enviar(Interno([httpx.ReadError("x")]), "GET").status_code == 200
    interno = Interno([httpx.ReadError("x")])
    with pytest.raises(httpx.ReadError):
        _enviar(interno, "POST")
    assert interno.llamadas == 1


def test_se_recupera_si_fallan_dos_intentos_seguidos():
    interno = Interno([httpx.RemoteProtocolError("a"), httpx.RemoteProtocolError("b")])
    assert _enviar(interno, "GET").status_code == 200
    assert interno.llamadas == 3


def test_tras_dos_reintentos_se_rinde():
    interno = Interno([httpx.RemoteProtocolError(str(i)) for i in range(3)])
    with pytest.raises(httpx.RemoteProtocolError):
        _enviar(interno, "GET")
    assert interno.llamadas == 3


def test_otros_errores_no_se_reintentan():
    interno = Interno([httpx.ReadTimeout("lento")])
    with pytest.raises(httpx.ReadTimeout):
        _enviar(interno, "GET")
    assert interno.llamadas == 1


def test_con_reintento_cambia_la_sesion_del_cliente_real():
    from supabase import create_client

    cliente = create_client("https://abc.supabase.co", "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.firma")
    anterior = cliente.postgrest.session
    st.con_reintento(cliente)
    nueva = cliente.postgrest.session
    assert nueva is not anterior
    assert str(nueva.base_url) == str(anterior.base_url)
    assert nueva.headers.get("apikey") == anterior.headers.get("apikey")
    assert isinstance(nueva._transport, st.TransporteConReintento)

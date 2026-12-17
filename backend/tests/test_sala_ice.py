"""Servidores ICE de la sala: solo STUN sin clave; TURN efímero con clave; si Cloudflare falla, la sala sigue con STUN."""

from unittest.mock import MagicMock, patch

from app.services import sala_ice


def _limpiar():
    sala_ice._cache.update(hasta=0.0, servidores=None)


def test_sin_clave_solo_stun_y_no_se_llama_a_nadie():
    _limpiar()
    with patch.object(sala_ice.requests, "post") as post:
        servidores = sala_ice.ice_servers(None, None)
    assert servidores == sala_ice.STUN_PUBLICO
    post.assert_not_called()


def test_con_clave_se_piden_credenciales_efimeras_y_se_guardan():
    _limpiar()
    resp = MagicMock()
    resp.json.return_value = {"iceServers": [
        {"urls": ["stun:stun.cloudflare.com:3478", "turn:turn.cloudflare.com:3478?transport=udp"],
         "username": "u", "credential": "c"},
    ]}
    with patch.object(sala_ice.requests, "post", return_value=resp) as post:
        a = sala_ice.ice_servers("kid", "tok", ahora=1000.0)
        b = sala_ice.ice_servers("kid", "tok", ahora=1500.0)
    assert post.call_count == 1  # la segunda sale de la caché
    assert a == b
    assert a[0]["username"] == "u" and a[-1] == sala_ice.STUN_PUBLICO[0]
    llamada = post.call_args
    assert "kid" in llamada.args[0]
    assert llamada.kwargs["json"] == {"ttl": sala_ice.TTL_CREDENCIALES_S}
    assert llamada.kwargs["headers"]["Authorization"] == "Bearer tok"


def test_si_cloudflare_falla_la_sala_sigue_con_stun_y_no_se_insiste():
    _limpiar()
    with patch.object(sala_ice.requests, "post", side_effect=RuntimeError("caído")) as post:
        a = sala_ice.ice_servers("kid", "tok", ahora=1000.0)
        b = sala_ice.ice_servers("kid", "tok", ahora=1010.0)
    assert a == b == sala_ice.STUN_PUBLICO
    assert post.call_count == 1  # no se martillea a Cloudflare
    _limpiar()


def test_una_respuesta_con_urls_raras_se_descarta():
    _limpiar()
    resp = MagicMock()
    resp.json.return_value = {"iceServers": [{"urls": ["javascript:alert(1)"]}, {"urls": "http://x"}]}
    with patch.object(sala_ice.requests, "post", return_value=resp):
        assert sala_ice.ice_servers("kid", "tok", ahora=1.0) == sala_ice.STUN_PUBLICO
    _limpiar()

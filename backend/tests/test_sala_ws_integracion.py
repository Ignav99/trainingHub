"""Sala tablet-ordenador contra el endpoint real con dos WebSockets: lo que la tablet pulsa
tiene que llegar al ordenador por el servidor aunque no haya canal directo (WebRTC)."""

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1 import websocket as ws
from app.config import get_settings
from app.services.video_room_pass import sign_video_room

CODE = "SALA7K"


def _cliente():
    app = FastAPI()
    app.include_router(ws.router)
    return TestClient(app)


def _url():
    pase = sign_video_room(CODE, get_settings().SECRET_KEY)
    return f"/ws?token=sala:{CODE}.{pase}"


def _entrar(conn, rol):
    conn.send_json({"type": "sala_join", "session_code": CODE, "role": rol})
    return conn.receive_json()


def _siguiente(conn, tipo):
    """Siguiente mensaje de un tipo, saltando avisos de entrada/presencia."""
    for _ in range(10):
        msg = conn.receive_json()
        if msg.get("type") == tipo:
            return msg
    raise AssertionError(f"no llegó {tipo}")


def test_las_ordenes_de_la_tablet_llegan_al_ordenador_por_el_servidor():
    with _cliente() as client:
        with client.websocket_connect(_url()) as host, client.websocket_connect(_url()) as tablet:
            _entrar(host, "host")
            _entrar(tablet, "tablet")
            for orden in (
                {"action": "pause"},
                {"action": "play"},
                {"action": "toggle"},
                {"action": "frame", "direction": -1},
                {"action": "jog", "delta": -2.5},
                {"action": "select", "slide": 3},
            ):
                tablet.send_json({
                    "type": "sala_sync", "session_code": CODE, "role": "tablet",
                    "sid": "tab1", "seq": 1, **orden,
                })
                recibido = _siguiente(host, "sala_sync")
                for clave, valor in orden.items():
                    assert recibido[clave] == valor, (orden, recibido)
                assert recibido["sid"] == "tab1"


def test_el_ordenador_sigue_viendo_ordenes_tras_recargar_la_tablet():
    """Tras recargar, la tablet cuenta desde 1 con otro sid: el servidor lo entrega tal cual."""
    with _cliente() as client:
        with client.websocket_connect(_url()) as host:
            _entrar(host, "host")
            with client.websocket_connect(_url()) as tablet:
                _entrar(tablet, "tablet")
                tablet.send_json({"type": "sala_sync", "session_code": CODE, "role": "tablet",
                                  "sid": "viejo", "seq": 57, "action": "pause"})
                assert _siguiente(host, "sala_sync")["seq"] == 57
            with client.websocket_connect(_url()) as tablet:
                _entrar(tablet, "tablet")
                tablet.send_json({"type": "sala_sync", "session_code": CODE, "role": "tablet",
                                  "sid": "nuevo", "seq": 1, "action": "pause"})
                recibido = _siguiente(host, "sala_sync")
                assert recibido["seq"] == 1 and recibido["sid"] == "nuevo"


def test_el_ordenador_que_reconecta_no_recibe_su_propio_estado():
    with _cliente() as client:
        with client.websocket_connect(_url()) as tablet:
            _entrar(tablet, "tablet")
            with client.websocket_connect(_url()) as host:
                _entrar(host, "host")
                host.send_json({"type": "sala_sync", "session_code": CODE, "role": "host",
                                "sid": "h1", "seq": 99, "slide": 4, "t": 12.5, "paused": False})
                assert _siguiente(tablet, "sala_sync")["slide"] == 4
            with client.websocket_connect(_url()) as host:
                _entrar(host, "host")
                tablet.send_json({"type": "sala_sync", "session_code": CODE, "role": "tablet",
                                  "sid": "t1", "seq": 1, "action": "pause"})
                recibido = _siguiente(host, "sala_sync")
                # Lo primero que ve es la orden de la tablet, no su propio estado con seq 99.
                assert recibido["role"] == "tablet" and recibido["action"] == "pause"


def test_el_ping_mide_el_retraso():
    with _cliente() as client:
        with client.websocket_connect(_url()) as conn:
            _entrar(conn, "host")
            conn.send_json({"type": "ping", "t": 1700000000123})
            assert _siguiente(conn, "pong")["t"] == 1700000000123


def test_el_aviso_de_video_directo_llega_al_ordenador_como_mensaje_propio():
    with _cliente() as client:
        with client.websocket_connect(_url()) as host, client.websocket_connect(_url()) as tablet:
            _entrar(host, "host")
            _entrar(tablet, "tablet")
            tablet.send_json({"type": "sala_video", "session_code": CODE, "role": "tablet", "ok": True})
            assert _siguiente(host, "sala_video")["ok"] is True
            tablet.send_json({"type": "sala_video", "session_code": CODE, "role": "tablet", "ok": False})
            assert _siguiente(host, "sala_video")["ok"] is False


def test_la_tablet_que_entra_tarde_recibe_el_show_y_la_diapositiva():
    with _cliente() as client:
        with client.websocket_connect(_url()) as host:
            _entrar(host, "host")
            host.send_json({"type": "sala_sync", "session_code": CODE, "role": "host", "sid": "h", "seq": 5,
                            "slide": 2, "show": {"kind": "plan", "slides": [{"id": "a"}, {"id": "b"}]}})
            with client.websocket_connect(_url()) as tablet:
                conn_msg = _entrar(tablet, "tablet")
                assert conn_msg["type"] == "sala_joined"
                recibido = _siguiente(tablet, "sala_sync")
                assert recibido["slide"] == 2 and len(recibido["show"]["slides"]) == 2
                assert "seq" not in recibido and "sid" not in recibido


def test_ordenes_distintas_con_numeros_distintos_llegan_todas():
    with _cliente() as client:
        with client.websocket_connect(_url()) as host, client.websocket_connect(_url()) as tablet:
            _entrar(host, "host")
            _entrar(tablet, "tablet")
            for seq, accion in enumerate(["pause", "play", "pause"], start=1):
                tablet.send_json({"type": "sala_sync", "session_code": CODE, "role": "tablet",
                                  "sid": "t", "seq": seq, "action": accion})
            vistas = [(_siguiente(host, "sala_sync")["seq"]) for _ in range(3)]
            assert vistas == [1, 2, 3]


def test_los_dibujos_llegan_fiables_y_se_repiten_a_quien_entra_tarde():
    trazo = [{"id": "e1", "type": "arrow"}]
    with _cliente() as client:
        with client.websocket_connect(_url()) as host:
            _entrar(host, "host")
            with client.websocket_connect(_url()) as tablet:
                _entrar(tablet, "tablet")
                tablet.send_json({"type": "sala_sync", "session_code": CODE, "role": "tablet",
                                  "sid": "t", "seq": 1, "overlay": trazo, "clip_id": "c1", "slide": 0})
                recibido = _siguiente(host, "sala_sync")
                assert recibido["overlay"] == trazo and recibido["seq"] == 1
            with client.websocket_connect(_url()) as tablet2:
                _entrar(tablet2, "tablet")
                host.send_json({"type": "sala_sync", "session_code": CODE, "role": "host",
                                "sid": "h", "seq": 1, "overlay": trazo, "clip_id": "c1", "slide": 0})
                # Quien entra después recibe el último dibujo guardado del otro lado.
                assert _siguiente(tablet2, "sala_sync")["overlay"] == trazo


def test_el_cliente_recibe_servidores_ice_por_el_websocket():
    with _cliente() as client:
        with client.websocket_connect(_url()) as conn:
            _entrar(conn, "host")
            conn.send_json({"type": "sala_ice_request", "session_code": CODE, "role": "host"})
            ice = _siguiente(conn, "sala_ice")
            assert ice["iceServers"] and all("urls" in e for e in ice["iceServers"])

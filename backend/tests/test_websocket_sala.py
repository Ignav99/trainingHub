import asyncio

from app.api.v1.websocket import ConnectionManager


class FakeWS:
    def __init__(self):
        self.sent = []

    async def send_json(self, msg):
        self.sent.append(msg)


class TestSalaRooms:
    def test_join_dedupes_same_socket(self):
        m = ConnectionManager()
        ws = FakeWS()
        assert m.join_sala(ws, "abc123") == 1
        assert m.join_sala(ws, "abc123") == 1
        assert m.sala_peer_count("abc123") == 1

    def test_guest_pass_accepts_open_video_room(self):
        from app.api.v1.websocket import manager, sala_pass_is_live

        ws = FakeWS()
        manager.join_sala(ws, "vide01")
        try:
            assert sala_pass_is_live("VIDE01") is True
        finally:
            manager.leave_all_salas(ws)

    def test_second_peer_increments(self):
        m = ConnectionManager()
        a, b = FakeWS(), FakeWS()
        assert m.join_sala(a, "zz9k2m") == 1
        assert m.join_sala(b, "zz9k2m") == 2
        assert m.sala_peer_count("ZZ9K2M") == 2

    def test_replay_gives_a_late_tablet_the_deck(self):
        m = ConnectionManager()
        host, tablet = FakeWS(), FakeWS()
        m.join_sala(host, "sala01")
        m.remember_sala_sync("sala01", {
            "type": "sala_sync",
            "session_code": "SALA01",
            "slide": 2,
            "show": {"kind": "plan", "slides": [{"id": "a"}]},
        })
        m.remember_sala_sync("SALA01", {
            "type": "sala_sync",
            "session_code": "SALA01",
            "slide": 4,
        })

        async def run():
            await m.replay_sala_sync(tablet, "sala01")

        asyncio.run(run())
        assert tablet.sent[0]["slide"] == 4
        assert tablet.sent[0]["show"]["kind"] == "plan"
        assert host.sent == []

    def test_broadcast_skips_sender(self):
        m = ConnectionManager()
        a, b = FakeWS(), FakeWS()
        m.join_sala(a, "sala01")
        m.join_sala(b, "sala01")

        async def run():
            await m.broadcast_sala("sala01", {"type": "sala_peer_joined", "peers": 2}, exclude=a)

        asyncio.run(run())
        assert a.sent == []
        assert b.sent == [{"type": "sala_peer_joined", "peers": 2}]


class TestSalaSyncPayload:
    def test_forwards_slide_and_show_for_presentation(self):
        from app.api.v1.websocket import sala_sync_payload

        payload = sala_sync_payload(
            {
                "session_code": "abc123",
                "clip_id": "clip-1",
                "t": 12.5,
                "paused": True,
                "overlay": [],
                "zoom": {"scale": 1, "x": 0, "y": 0},
                "role": "host",
                "slide": 3,
                "show": {"kind": "informe", "slides": []},
                "muted": True,
                "fullscreen": True,
                "seq": 7,
            },
            "user-1",
        )
        assert payload["type"] == "sala_sync"
        assert payload["slide"] == 3
        assert payload["show"]["kind"] == "informe"
        assert payload["clip_id"] == "clip-1"
        assert payload["muted"] is True
        assert payload["fullscreen"] is True
        assert payload["seq"] == 7

    def test_clip_sala_payload_omits_missing_show(self):
        from app.api.v1.websocket import sala_sync_payload

        payload = sala_sync_payload(
            {
                "session_code": "sala01",
                "clip_id": "c1",
                "t": 0,
                "paused": True,
                "overlay": None,
                "zoom": None,
                "role": "tablet",
            },
            "user-2",
        )
        assert "slide" not in payload
        assert "show" not in payload
        assert payload["clip_id"] == "c1"


class TestSalaFramePayload:
    def test_forwards_jpeg_frame(self):
        from app.api.v1.websocket import sala_frame_payload

        payload = sala_frame_payload(
            {"session_code": "vide01", "role": "host", "jpeg": "abc", "t": 1.5, "slide": 0},
            "user-1",
        )
        assert payload is not None
        assert payload["type"] == "sala_frame"
        assert payload["jpeg"] == "abc"
        assert payload["session_code"] == "VIDE01"
        assert payload["t"] == 1.5
        assert payload["slide"] == 0

    def test_drops_empty_or_huge_frame(self):
        from app.api.v1.websocket import FRAME_MAX_CHARS, sala_frame_payload

        assert sala_frame_payload({"jpeg": ""}, "user-1") is None
        assert sala_frame_payload({"jpeg": "a" * (FRAME_MAX_CHARS + 1)}, "user-1") is None
        assert sala_frame_payload({"jpeg": True}, "user-1") is None


class TestSalaControlPorServidor:
    """La tablet sin canal directo manda sus órdenes por el servidor: no pueden perderse."""

    def test_las_ordenes_de_la_tablet_llegan_al_ordenador(self):
        from app.api.v1.websocket import sala_sync_payload

        toggle = sala_sync_payload({"session_code": "a1", "action": "toggle", "seq": 3, "sid": "x1"}, "u")
        assert toggle["action"] == "toggle" and toggle["seq"] == 3 and toggle["sid"] == "x1"
        fotograma = sala_sync_payload({"session_code": "a1", "action": "frame", "direction": -1}, "u")
        assert fotograma["direction"] == -1
        salto = sala_sync_payload({"session_code": "a1", "action": "jog", "delta": -2.5}, "u")
        assert salto["delta"] == -2.5
        for accion in ("play", "pause", "select"):
            assert sala_sync_payload({"session_code": "a1", "action": accion}, "u")["action"] == accion

    def test_una_orden_desconocida_no_pasa(self):
        from app.api.v1.websocket import sala_sync_payload

        payload = sala_sync_payload({"session_code": "a1", "action": "rm -rf", "direction": 5}, "u")
        assert "action" not in payload and "direction" not in payload

    def test_el_aviso_de_video_directo_es_un_mensaje_propio(self):
        from app.api.v1.websocket import sala_video_payload

        assert sala_video_payload({"session_code": "a1", "role": "tablet", "ok": True})["ok"] is True
        assert sala_video_payload({"session_code": "a1", "ok": "si"})["ok"] is False
        assert sala_video_payload({"session_code": "a1", "role": "intruso"})["role"] == "tablet"

    def test_un_salto_absurdo_o_no_numerico_no_pasa(self):
        from app.api.v1.websocket import sala_sync_payload

        for malo in (float("nan"), float("inf"), 99999, True):
            assert "delta" not in sala_sync_payload({"session_code": "a1", "action": "jog", "delta": malo}, "u")

    def test_el_rol_lo_decide_el_servidor_no_el_cliente(self):
        m = ConnectionManager()
        for rol in ("a", "b", "c", "host"):
            m.remember_sala_sync("s9", {"type": "sala_sync", "role": rol, "slide": 1})
        assert set(m.sala_last_sync["S9"]) == {"tablet", "host"}

    def test_la_sala_vacia_se_olvida(self):
        m = ConnectionManager()
        ws = FakeWS()
        m.join_sala(ws, "s8")
        m.remember_sala_sync("s8", {"type": "sala_sync", "role": "host", "slide": 1})
        m.leave_all_salas(ws)
        assert "S8" not in m.sala_last_sync

    def test_una_tablet_que_entra_tarde_recibe_el_show_del_ordenador(self):
        m = ConnectionManager()
        host, tablet = FakeWS(), FakeWS()
        m.join_sala(host, "s7")
        m.remember_sala_sync("s7", {
            "type": "sala_sync", "role": "host", "slide": 2, "seq": 11, "sid": "h",
            "show": {"kind": "plan", "slides": [{"id": "a"}]},
        })
        m.remember_sala_sync("s7", {"type": "sala_sync", "role": "host", "slide": 3, "seq": 12, "sid": "h"})
        asyncio.run(m.replay_sala_sync(tablet, "s7", "tablet"))
        recibido = tablet.sent[0]
        assert recibido["slide"] == 3 and recibido["show"]["slides"] == [{"id": "a"}]
        assert "seq" not in recibido and "sid" not in recibido and "action" not in recibido

    def test_una_orden_no_se_repite_al_reconectar(self):
        m = ConnectionManager()
        m.remember_sala_sync("s1", {"type": "sala_sync", "role": "tablet", "action": "toggle"})
        host = FakeWS()
        asyncio.run(m.replay_sala_sync(host, "s1", "host"))
        assert host.sent == []

    def test_al_reconectar_no_se_recibe_el_propio_estado_ni_numeros_viejos(self):
        m = ConnectionManager()
        m.remember_sala_sync("s2", {"type": "sala_sync", "role": "host", "slide": 3, "t": 12.0, "seq": 40, "sid": "h"})
        m.remember_sala_sync("s2", {"type": "sala_sync", "role": "tablet", "slide": 1, "paused": True, "seq": 9, "sid": "t"})
        host, tablet = FakeWS(), FakeWS()
        asyncio.run(m.replay_sala_sync(host, "s2", "host"))
        assert [p["role"] for p in host.sent] == ["tablet"]
        asyncio.run(m.replay_sala_sync(tablet, "s2", "tablet"))
        assert [p["role"] for p in tablet.sent] == ["host"]
        for payload in host.sent + tablet.sent:
            assert "seq" not in payload and "sid" not in payload

    def test_un_campo_vacio_no_pisa_un_valor_bueno(self):
        m = ConnectionManager()
        m.remember_sala_sync("s3", {"type": "sala_sync", "role": "host", "slide": 5, "t": 8.0, "overlay": [{"id": 1}]})
        m.remember_sala_sync("s3", {"type": "sala_sync", "role": "host", "t": 9.0, "overlay": None, "slide": None})
        tablet = FakeWS()
        asyncio.run(m.replay_sala_sync(tablet, "s3", "tablet"))
        assert tablet.sent[0]["slide"] == 5
        assert tablet.sent[0]["overlay"] == [{"id": 1}]
        assert tablet.sent[0]["t"] == 9.0

    def test_el_pong_devuelve_la_marca_de_tiempo(self):
        from app.api.v1.websocket import _pong

        assert _pong({"type": "ping", "t": 1234.5}) == {"type": "pong", "t": 1234.5}
        assert _pong({"type": "ping"}) == {"type": "pong"}
        assert _pong({"type": "ping", "t": "x"}) == {"type": "pong"}

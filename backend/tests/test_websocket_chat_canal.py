"""WebSocket: chat_send solo participantes de una conversación de SU equipo (nunca el canal del
club ni un hilo de llamamiento) y la sala de equipo solo si el equipo es de su organización."""

import asyncio
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.api.v1 import websocket as ws
from tests import api_harness as H
from tests.fake_supabase import FakeSupabase

EQ = "0e000000-0000-4000-8000-00000000000a"
OTRO_EQ = "0e000000-0000-4000-8000-00000000000b"
EQ_FUERA = "0e000000-0000-4000-8000-0000000000ff"
ORG = "0a000000-0000-4000-8000-000000000001"
OTRA_ORG = "0a000000-0000-4000-8000-000000000002"
USR = "0c000000-0000-4000-8000-0000000000a1"
INTRUSO = "0c000000-0000-4000-8000-0000000000f1"
CONV = "0f000000-0000-4000-8000-0000000c0201"
CANAL = "0f000000-0000-4000-8000-0000000c0202"
HILO = "0f000000-0000-4000-8000-0000000c0203"


def _fake():
    fake = FakeSupabase({
        "equipos": [
            {"id": EQ, "organizacion_id": ORG},
            {"id": OTRO_EQ, "organizacion_id": ORG},
            {"id": EQ_FUERA, "organizacion_id": OTRA_ORG},
        ],
        "conversaciones": [
            {"id": CONV, "equipo_id": EQ, "tipo": "grupo", "ambito": None},
            {"id": CANAL, "equipo_id": None, "tipo": "club", "ambito": "general", "organizacion_id": ORG},
            {"id": HILO, "equipo_id": EQ, "tipo": "grupo", "ambito": "llamamiento", "organizacion_id": ORG},
        ],
        "conversacion_participantes": [
            {"id": "p1", "conversacion_id": CONV, "usuario_id": USR},
            {"id": "p2", "conversacion_id": CANAL, "usuario_id": USR},
            {"id": "p3", "conversacion_id": HILO, "usuario_id": USR},
        ],
        "mensajes": [],
    })

    def marca(body):
        for fila in body if isinstance(body, list) else [body]:
            fila.setdefault("created_at", "2026-01-01T00:00:00+00:00")

    fake.insert_hooks["mensajes"] = marca
    return fake


def _enviar(usuario, equipo, conversacion, contenido="hola"):
    fake = _fake()
    with patch.object(ws, "get_supabase", return_value=fake):
        asyncio.run(ws._handle_chat_message(
            usuario, "Nombre", equipo, {"contenido": contenido, "conversacion_id": conversacion},
        ))
    return fake.tables["mensajes"]


def test_participante_de_su_equipo_escribe():
    assert len(_enviar(USR, EQ, CONV)) == 1


def test_quien_no_participa_no_escribe():
    assert _enviar(INTRUSO, EQ, CONV) == []


def test_sala_de_otro_equipo_no_escribe():
    assert _enviar(USR, OTRO_EQ, CONV) == []


def test_el_canal_del_club_no_se_escribe_por_websocket():
    assert _enviar(USR, EQ, CANAL) == []


def test_el_hilo_de_llamamiento_no_se_escribe_por_websocket():
    assert _enviar(USR, EQ, HILO) == []


def test_conversacion_inexistente_o_id_roto():
    assert _enviar(USR, EQ, "0f000000-0000-4000-8000-00000000dead") == []
    assert _enviar(USR, EQ, "no-es-uuid") == []
    assert _enviar(USR, EQ, {"id": CONV}) == []


def test_mensaje_vacio_no_se_guarda():
    assert _enviar(USR, EQ, CONV, contenido="   ") == []


# ----------------------------------------------------------- sala de equipo --

def _conectar(equipo_id, org=ORG):
    """Conecta por el endpoint real y devuelve las salas de equipo en las que quedó el usuario."""
    fake = _fake()

    async def _usuario(_token):
        return {"id": USR, "nombre": "Usuario", "organizacion_id": org}

    import app.database as db_module
    from app.main import app

    with patch.object(db_module, "supabase", fake), patch.object(ws, "_authenticate_ws", _usuario):
        # Sin "with TestClient(...)": no arranca el lifespan (que hablaría con Supabase real).
        http = TestClient(app, headers=H.ip_de_prueba())
        url = "/v1/ws?token=t" + (f"&equipo_id={equipo_id}" if equipo_id is not None else "")
        with http.websocket_connect(url) as sock:
            sock.send_json({"type": "ping"})
            assert sock.receive_json() == {"type": "pong"}
            salas = {t for t, users in ws.manager.team_connections.items() if USR in users}
            sock.send_json({"type": "chat_send", "conversacion_id": CONV, "contenido": "hola"})
            sock.send_json({"type": "ping"})
            assert sock.receive_json() == {"type": "pong"}
    return salas, fake.tables["mensajes"]


def test_sala_de_un_equipo_de_su_club():
    salas, mensajes = _conectar(EQ)
    assert salas == {EQ}
    assert len(mensajes) == 1


def test_sala_de_un_equipo_de_otro_club_no_se_une_ni_escribe():
    salas, mensajes = _conectar(EQ_FUERA)
    assert salas == set()
    assert mensajes == []


def test_sala_con_id_roto_o_inexistente_no_se_une():
    assert _conectar("no-es-uuid")[0] == set()
    assert _conectar("0e000000-0000-4000-8000-00000000dead")[0] == set()


def test_usuario_sin_organizacion_no_se_une_a_sala():
    assert _conectar(EQ, org=None)[0] == set()


def test_sin_sala_sigue_conectado():
    salas, mensajes = _conectar(None)
    assert salas == set() and mensajes == []

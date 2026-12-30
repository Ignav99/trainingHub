"""
TrainingHub Pro - WebSocket Manager
Real-time notifications and team chat via WebSocket.
"""

import json
import logging
import math
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query

from app.database import get_supabase

logger = logging.getLogger(__name__)

router = APIRouter()


# ============ Connection Manager ============

class ConnectionManager:
    """
    Manages WebSocket connections organized by user and team.

    Connections are indexed by:
    - user_id: for personal notifications
    - team_id: for team chat broadcasts
    """

    def __init__(self):
        # user_id -> list of WebSocket connections (user can have multiple tabs)
        self.user_connections: dict[str, list[WebSocket]] = {}
        # team_id -> dict of user_id -> WebSocket
        self.team_connections: dict[str, dict[str, WebSocket]] = {}
        # sala code -> list of sockets (host + tablet)
        self.sala_rooms: dict[str, list[WebSocket]] = {}
        self.ws_salas: dict[int, list[str]] = {}
        # Last presentation/clip sync, replayed when a tablet joins late.
        # código de sala -> rol -> último estado de ese rol (para el replay al reconectar)
        self.sala_last_sync: dict[str, dict[str, dict]] = {}

    async def connect_user(self, websocket: WebSocket, user_id: str, team_id: Optional[str] = None):
        """Accept and register a user's WebSocket connection."""
        await websocket.accept()

        if user_id not in self.user_connections:
            self.user_connections[user_id] = []
        self.user_connections[user_id].append(websocket)

        if team_id:
            if team_id not in self.team_connections:
                self.team_connections[team_id] = {}
            self.team_connections[team_id][user_id] = websocket

        logger.info(f"WebSocket connected: user={user_id} team={team_id}")

    def disconnect_user(self, websocket: WebSocket, user_id: str, team_id: Optional[str] = None):
        """Remove a user's WebSocket connection."""
        if user_id in self.user_connections:
            self.user_connections[user_id] = [
                ws for ws in self.user_connections[user_id] if ws != websocket
            ]
            if not self.user_connections[user_id]:
                del self.user_connections[user_id]

        if team_id and team_id in self.team_connections:
            self.team_connections[team_id].pop(user_id, None)
            if not self.team_connections[team_id]:
                del self.team_connections[team_id]

        logger.info(f"WebSocket disconnected: user={user_id}")
        self.leave_all_salas(websocket)

    def join_sala(self, websocket: WebSocket, session_code: str) -> int:
        code = session_code.upper().strip()
        room = self.sala_rooms.setdefault(code, [])
        if websocket not in room:
            room.append(websocket)
        codes = self.ws_salas.setdefault(id(websocket), [])
        if code not in codes:
            codes.append(code)
        return len(room)

    def sala_peer_count(self, session_code: str) -> int:
        return len(self.sala_rooms.get(session_code.upper().strip(), []))

    def remember_sala_sync(self, session_code: str, payload: dict) -> None:
        """Guarda el último estado de cada rol para que quien entra (o reconecta) lo reciba.

        Solo estado: nunca órdenes (`action`), que repetidas moverían el vídeo otra vez, ni
        `seq`/`sid`, que son del emisor, ni campos vacíos, que pisarían un valor bueno.
        """
        if payload.get("type") != "sala_sync" or payload.get("action"):
            return
        code = session_code.upper().strip()
        if not code:
            return
        role = payload.get("role") if payload.get("role") in SALA_ROLES else "tablet"
        por_rol = self.sala_last_sync.setdefault(code, {})
        prev = por_rol.get(role) or {}
        nuevos = {
            k: v for k, v in payload.items()
            if v is not None and k not in SALA_CAMPOS_NO_GUARDADOS
        }
        por_rol[role] = {**prev, **nuevos}

    async def replay_sala_sync(self, websocket: WebSocket, session_code: str, role: Optional[str] = None) -> None:
        """Manda a quien entra el estado de los demás roles (no el suyo propio)."""
        por_rol = self.sala_last_sync.get(session_code.upper().strip())
        if not por_rol:
            return
        for rol_guardado, payload in list(por_rol.items()):
            if role and rol_guardado == role:
                continue
            try:
                await websocket.send_json(payload)
            except Exception:
                logger.warning("sala sync replay failed for %s", session_code)

    def leave_all_salas(self, websocket: WebSocket):
        for code in self.ws_salas.pop(id(websocket), []):
            remaining = [w for w in self.sala_rooms.get(code, []) if w != websocket]
            if remaining:
                self.sala_rooms[code] = remaining
            else:
                self.sala_rooms.pop(code, None)
                self.sala_last_sync.pop(code, None)

    async def broadcast_sala(self, session_code: str, message: dict, exclude: Optional[WebSocket] = None):
        code = session_code.upper().strip()
        disconnected: list[WebSocket] = []
        for ws in list(self.sala_rooms.get(code, [])):
            if ws is exclude:
                continue
            try:
                await ws.send_json(message)
            except Exception:
                disconnected.append(ws)
        if disconnected:
            self.sala_rooms[code] = [w for w in self.sala_rooms.get(code, []) if w not in disconnected]

    async def send_to_user(self, user_id: str, message: dict):
        """Send a message to all connections of a specific user."""
        connections = self.user_connections.get(user_id, [])
        disconnected = []

        for ws in connections:
            try:
                await ws.send_json(message)
            except Exception:
                disconnected.append(ws)

        # Clean up dead connections
        for ws in disconnected:
            self.user_connections[user_id] = [
                w for w in self.user_connections.get(user_id, []) if w != ws
            ]

    async def broadcast_to_team(self, team_id: str, message: dict, exclude_user: Optional[str] = None):
        """Broadcast a message to all connected users of a team."""
        connections = self.team_connections.get(team_id, {})
        disconnected = []

        for uid, ws in connections.items():
            if uid == exclude_user:
                continue
            try:
                await ws.send_json(message)
            except Exception:
                disconnected.append(uid)

        for uid in disconnected:
            self.team_connections.get(team_id, {}).pop(uid, None)

    def get_online_users(self, team_id: str) -> list[str]:
        """Get list of online user IDs for a team."""
        return list(self.team_connections.get(team_id, {}).keys())


# Global manager instance
manager = ConnectionManager()


# ============ Auth Helper ============

async def _authenticate_ws(token: str) -> Optional[dict]:
    """
    Verify JWT token for WebSocket connection.
    Uses Supabase auth (same mechanism as REST endpoints).
    Returns user data or None if invalid.
    """
    try:
        supabase = get_supabase()

        # Verify token with Supabase
        user_response = supabase.auth.get_user(token)
        if not user_response or not user_response.user:
            return None

        user_id = str(user_response.user.id)

        # Get user data from our table
        user = supabase.table("usuarios").select(
            "id, nombre, organizacion_id"
        ).eq("id", user_id).single().execute()

        return user.data
    except Exception as e:
        logger.warning(f"WebSocket auth failed: {e}")
        return None


# ============ WebSocket Endpoints ============

SALA_PASS_HOURS = 8


def sala_guest_code(token: str) -> Optional[str]:
    from app.services.video_room_pass import parse_sala_guest_token

    parsed = parse_sala_guest_token(token)
    if not parsed:
        return None
    return parsed[0]


def sala_guest_allowed(token: str) -> Optional[str]:
    """Código si el QR de revisión sigue vivo o si el pase de la sala de vídeo es válido."""
    from app.config import get_settings
    from app.services.video_room_pass import parse_sala_guest_token, video_room_pass_ok

    parsed = parse_sala_guest_token(token)
    if not parsed:
        return None
    code, room_pass = parsed
    if video_room_pass_ok(code, room_pass, get_settings().SECRET_KEY):
        return code
    if sala_pass_is_live(code):
        return code
    return None


def sala_pass_is_live(code: str) -> bool:
    """El QR vale con una sesión de revisión abierta, o si el ordenador ya está en la sala de vídeo."""
    if manager.sala_peer_count(code) > 0:
        return True
    try:
        return _sala_db_pass_is_live(code)
    except Exception:
        logger.warning("sala pass db check failed for %s", code, exc_info=True)
        return False


def _sala_db_pass_is_live(code: str) -> bool:
    """El QR vale mientras la sala siga abierta y no haya pasado el pase."""
    from datetime import datetime, timedelta, timezone

    supabase = get_supabase()
    result = (
        supabase.table("revision_sessions")
        .select("created_at,updated_at")
        .eq("code", code.upper().strip())
        .limit(1)
        .execute()
    )
    if not result.data:
        return False
    raw = result.data[0].get("updated_at") or result.data[0].get("created_at")
    if not raw:
        return True
    try:
        stamp = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
    except ValueError:
        return True
    if stamp.tzinfo is None:
        stamp = stamp.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc) - stamp <= timedelta(hours=SALA_PASS_HOURS)


async def announce_sala_join(websocket: WebSocket, code: str, role: str) -> None:
    """Registra el aparato y le entrega la diapositiva que el ordenador ya mandó."""
    peers = manager.join_sala(websocket, code)
    await websocket.send_json({
        "type": "sala_joined",
        "session_code": code,
        "role": role,
        "peers": peers,
    })
    await manager.replay_sala_sync(websocket, code, role)
    await manager.broadcast_sala(
        code,
        {
            "type": "sala_peer_joined",
            "session_code": code,
            "role": role,
            "peers": peers,
        },
        exclude=websocket,
    )


async def relay_sala_sync(websocket: WebSocket, code: str, payload: dict) -> None:
    manager.remember_sala_sync(code, payload)
    await manager.broadcast_sala(code, payload, exclude=websocket)


@router.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    token: str = Query(...),
    equipo_id: Optional[str] = Query(None),
):
    """
    Main WebSocket endpoint.

    Connect with: ws://host/v1/ws?token=JWT_TOKEN&equipo_id=TEAM_ID

    Message types received:
    - notification: Personal notification
    - chat_message: Team chat message
    - presence: Online status updates

    Message types to send:
    - chat_send: Send a chat message to team
    - ping: Keep alive
    """
    if token.startswith("sala:"):
        guest_code = sala_guest_allowed(token)
        if not guest_code:
            await websocket.accept()
            await websocket.close(code=4003, reason="Pase de sala caducado")
            return
        await _serve_sala_guest(websocket, guest_code)
        return

    # Authenticate
    user = await _authenticate_ws(token)
    if not user:
        await websocket.close(code=4001, reason="Authentication failed")
        return

    user_id = user["id"]

    if equipo_id:
        sala_equipo = equipo_de_su_organizacion(get_supabase(), equipo_id, user.get("organizacion_id"))
        if not sala_equipo:
            logger.warning("ws: usuario %s pidió la sala de un equipo ajeno o inexistente (%s)", user_id, equipo_id)
        equipo_id = sala_equipo

    await manager.connect_user(websocket, user_id, equipo_id)

    # Notify team of user going online
    if equipo_id:
        await manager.broadcast_to_team(
            equipo_id,
            {
                "type": "presence",
                "user_id": user_id,
                "user_name": user.get("nombre", ""),
                "status": "online",
                "online_users": manager.get_online_users(equipo_id),
            },
            exclude_user=user_id,
        )

    try:
        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type")

            if msg_type == "ping":
                await websocket.send_json(_pong(data))

            elif msg_type == "chat_send" and equipo_id:
                await _handle_chat_message(user_id, user.get("nombre", ""), equipo_id, data)

            elif msg_type == "typing" and equipo_id:
                await manager.broadcast_to_team(
                    equipo_id,
                    {
                        "type": "typing",
                        "user_id": user_id,
                        "user_name": user.get("nombre", ""),
                    },
                    exclude_user=user_id,
                )

            elif msg_type == "collab_edit" and equipo_id:
                await manager.broadcast_to_team(
                    equipo_id,
                    {
                        "type": "collab_edit",
                        "user_id": user_id,
                        "user_name": user.get("nombre", ""),
                        "plan_id": data.get("plan_id"),
                        "field": data.get("field"),
                        "payload": data.get("payload"),
                    },
                    exclude_user=user_id,
                )

            elif msg_type == "sala_join":
                code = (data.get("session_code") or "").upper().strip()
                role = data.get("role") or "tablet"
                if code:
                    await announce_sala_join(websocket, code, role)

            elif msg_type == "sala_sync":
                code = (data.get("session_code") or "").upper().strip()
                if code:
                    payload = sala_sync_payload(data, user_id)
                    await relay_sala_sync(websocket, code, payload)

            elif msg_type == "sala_sync_ack":
                code = (data.get("session_code") or "").upper().strip()
                if code:
                    await manager.broadcast_sala(
                        code,
                        {
                            "type": "sala_sync_ack",
                            "session_code": code,
                            "seq": data.get("seq"),
                            "user_id": user_id,
                        },
                        exclude=websocket,
                    )

            elif msg_type == "sala_sync_request":
                code = (data.get("session_code") or "").upper().strip()
                if code:
                    await manager.broadcast_sala(
                        code,
                        {
                            "type": "sala_sync_request",
                            "session_code": code,
                            "role": data.get("role") or "tablet",
                            "user_id": user_id,
                        },
                        exclude=websocket,
                    )

            elif msg_type == "sala_ice_request":
                await enviar_ice(websocket)

            elif msg_type == "sala_video":
                code = (data.get("session_code") or "").upper().strip()
                if code:
                    await manager.broadcast_sala(code, sala_video_payload(data), exclude=websocket)

            elif msg_type == "sala_signal":
                code = (data.get("session_code") or "").upper().strip()
                if code:
                    await manager.broadcast_sala(
                        code,
                        {
                            "type": "sala_signal",
                            "session_code": code,
                            "role": data.get("role"),
                            "signal": data.get("signal"),
                            "user_id": user_id,
                        },
                        exclude=websocket,
                    )

            elif msg_type == "sala_frame":
                code = (data.get("session_code") or "").upper().strip()
                frame = sala_frame_payload(data, user_id)
                if code and frame:
                    await manager.broadcast_sala(code, frame, exclude=websocket)

    except WebSocketDisconnect:
        salas = list(manager.ws_salas.get(id(websocket), []))
        manager.disconnect_user(websocket, user_id, equipo_id)
        for code in salas:
            await manager.broadcast_sala(
                code,
                {
                    "type": "sala_peer_left",
                    "session_code": code,
                    "peers": manager.sala_peer_count(code),
                },
            )

        if equipo_id:
            await manager.broadcast_to_team(
                equipo_id,
                {
                    "type": "presence",
                    "user_id": user_id,
                    "status": "offline",
                    "online_users": manager.get_online_users(equipo_id),
                },
            )

    except Exception as e:
        logger.error(f"WebSocket error: {e}")
        salas = list(manager.ws_salas.get(id(websocket), []))
        manager.disconnect_user(websocket, user_id, equipo_id)
        for code in salas:
            await manager.broadcast_sala(
                code,
                {
                    "type": "sala_peer_left",
                    "session_code": code,
                    "peers": manager.sala_peer_count(code),
                },
            )


async def _serve_sala_guest(websocket: WebSocket, code: str) -> None:
    """Invitado del QR: solo la sala, sin usuario ni equipo."""
    await websocket.accept()
    user_id = f"guest:{code}"
    try:
        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type")
            if msg_type == "ping":
                await websocket.send_json(_pong(data))
                continue
            if msg_type == "sala_join":
                join_code = (data.get("session_code") or code).upper().strip()
                if join_code != code:
                    continue
                await announce_sala_join(websocket, join_code, data.get("role") or "tablet")
                continue
            if msg_type not in {"sala_sync", "sala_sync_request", "sala_sync_ack", "sala_signal", "sala_frame", "sala_video", "sala_ice_request"}:
                continue
            msg_code = (data.get("session_code") or "").upper().strip()
            if msg_code != code:
                continue
            if msg_type == "sala_sync":
                await relay_sala_sync(websocket, code, sala_sync_payload(data, user_id))
            elif msg_type == "sala_sync_request":
                await manager.broadcast_sala(
                    code,
                    {"type": "sala_sync_request", "session_code": code, "role": data.get("role") or "tablet"},
                    exclude=websocket,
                )
            elif msg_type == "sala_sync_ack":
                await manager.broadcast_sala(
                    code,
                    {"type": "sala_sync_ack", "session_code": code, "role": data.get("role"), "seq": data.get("seq")},
                    exclude=websocket,
                )
            elif msg_type == "sala_ice_request":
                await enviar_ice(websocket)
            elif msg_type == "sala_video":
                await manager.broadcast_sala(code, sala_video_payload(data), exclude=websocket)
            elif msg_type == "sala_signal":
                await manager.broadcast_sala(
                    code,
                    {
                        "type": "sala_signal",
                        "session_code": code,
                        "role": data.get("role"),
                        "signal": data.get("signal"),
                        "user_id": user_id,
                    },
                    exclude=websocket,
                )
            elif msg_type == "sala_frame":
                frame = sala_frame_payload(data, user_id)
                if frame:
                    await manager.broadcast_sala(code, frame, exclude=websocket)
    except WebSocketDisconnect:
        pass
    finally:
        salas = list(manager.ws_salas.get(id(websocket), []))
        manager.leave_all_salas(websocket)
        for room in salas:
            await manager.broadcast_sala(
                room,
                {"type": "sala_peer_left", "session_code": room, "peers": manager.sala_peer_count(room)},
            )


# ============ Message Handlers ============

FRAME_MAX_CHARS = 480_000

# Campos que viajan con cada mensaje pero no forman parte del estado que se repite al reconectar.
SALA_CAMPOS_NO_GUARDADOS = frozenset({"seq", "sid", "action", "direction", "delta"})
SALA_ROLES = frozenset({"host", "tablet"})
# Un salto de vídeo razonable; evita NaN/Infinity y valores absurdos.
SALA_DELTA_MAX = 600
# Órdenes que la tablet manda al ordenador por el servidor cuando no hay canal directo.
SALA_ACCIONES = frozenset({"toggle", "play", "pause", "frame", "jog", "select"})


def sala_frame_payload(data: dict, user_id: str) -> Optional[dict]:
    """Fotograma JPEG del ordenador. Se reenvía por el mismo canal que ya une la sala."""
    jpeg = data.get("jpeg")
    if not isinstance(jpeg, str) or not jpeg or len(jpeg) > FRAME_MAX_CHARS:
        return None
    payload: dict = {
        "type": "sala_frame",
        "user_id": user_id,
        "session_code": (data.get("session_code") or "").upper().strip(),
        "role": data.get("role"),
        "jpeg": jpeg,
    }
    if isinstance(data.get("t"), (int, float)) and not isinstance(data.get("t"), bool):
        payload["t"] = data.get("t")
    if isinstance(data.get("slide"), int) and not isinstance(data.get("slide"), bool):
        payload["slide"] = data.get("slide")
    return payload


async def enviar_ice(websocket: WebSocket) -> None:
    """Responde a quien lo pide con los servidores ICE (STUN y, si hay clave, TURN efímero)."""
    import asyncio

    from app.config import get_settings
    from app.services.sala_ice import ice_servers

    settings = get_settings()
    servidores = await asyncio.to_thread(
        ice_servers, settings.CLOUDFLARE_TURN_KEY_ID, settings.CLOUDFLARE_TURN_API_TOKEN
    )
    await websocket.send_json({"type": "sala_ice", "iceServers": servidores})


def sala_video_payload(data: dict) -> dict:
    """La tablet avisa de si le llega el vídeo directo (mensaje propio: un cliente viejo lo ignora)."""
    return {
        "type": "sala_video",
        "session_code": (data.get("session_code") or "").upper().strip(),
        "role": data.get("role") if data.get("role") in SALA_ROLES else "tablet",
        "ok": data.get("ok") is True,
    }


def _pong(data: dict) -> dict:
    """Responde al ping devolviendo su marca de tiempo, para que el cliente mida el retraso."""
    pong: dict = {"type": "pong"}
    t = data.get("t")
    if isinstance(t, (int, float)) and not isinstance(t, bool):
        pong["t"] = t
    return pong


def sala_sync_payload(data: dict, user_id: str) -> dict:
    """Forward clip sala fields plus presentation slide/show when present."""
    payload = {
        "type": "sala_sync",
        "user_id": user_id,
        "session_code": (data.get("session_code") or "").upper().strip(),
        "clip_id": data.get("clip_id"),
        "t": data.get("t"),
        "paused": data.get("paused"),
        "overlay": data.get("overlay"),
        "zoom": data.get("zoom"),
        "role": data.get("role"),
        "muted": data.get("muted"),
        "fullscreen": data.get("fullscreen"),
    }
    if "slide" in data:
        payload["slide"] = data.get("slide")
    if "show" in data:
        payload["show"] = data.get("show")
    if "seq" in data:
        payload["seq"] = data.get("seq")
    if isinstance(data.get("sid"), str) and 0 < len(data["sid"]) <= 64:
        payload["sid"] = data["sid"]
    accion = data.get("action")
    if isinstance(accion, str) and accion in SALA_ACCIONES:
        payload["action"] = accion
        direccion = data.get("direction")
        if direccion in (1, -1) and not isinstance(direccion, bool):
            payload["direction"] = direccion
        delta = data.get("delta")
        if (
            isinstance(delta, (int, float))
            and not isinstance(delta, bool)
            and math.isfinite(delta)
            and abs(delta) <= SALA_DELTA_MAX
        ):
            payload["delta"] = delta
    return payload

def _uuid_o_none(valor) -> Optional[str]:
    if not isinstance(valor, str):
        return None
    try:
        return str(UUID(valor))
    except ValueError:
        return None


def equipo_de_su_organizacion(supabase, equipo_id, organizacion_id) -> Optional[str]:
    """Id normalizado del equipo si existe y es de la organización del usuario; si no, None.

    La sala de equipo del socket (presencia, typing, chat) solo se abre así: un id de un equipo
    de otro club (o roto) conecta igual, pero sin sala de equipo."""
    eid = _uuid_o_none(equipo_id)
    if not eid or not organizacion_id:
        return None
    try:
        equipos = supabase.table("equipos").select("id, organizacion_id").eq("id", eid).limit(1).execute().data or []
    except Exception:
        logger.warning("ws: no se pudo comprobar el equipo %s", eid, exc_info=True)
        return None
    if not equipos or str(equipos[0].get("organizacion_id")) != str(organizacion_id):
        return None
    return eid


def _puede_chatear(supabase, user_id: str, equipo_id: str, conversacion_id) -> bool:
    """Solo participantes de una conversación de SU equipo; nunca el canal del club ni un
    hilo de llamamiento (esos se escriben por la API REST, que deja constancia)."""
    cid = _uuid_o_none(conversacion_id)
    if not cid:
        return False
    try:
        conversaciones = supabase.table("conversaciones").select("*").eq("id", cid).limit(1).execute().data or []
        if not conversaciones:
            return False
        conversacion = conversaciones[0]
        if conversacion.get("ambito") or str(conversacion.get("equipo_id")) != str(equipo_id):
            return False
        participa = supabase.table("conversacion_participantes").select("id").eq(
            "conversacion_id", cid
        ).eq("usuario_id", str(user_id)).limit(1).execute().data or []
        return bool(participa)
    except Exception:
        logger.warning("chat_send: no se pudo comprobar la conversación %s", cid, exc_info=True)
        return False


async def _handle_chat_message(user_id: str, user_name: str, equipo_id: str, data: dict):
    """Handle incoming chat message: save to DB and broadcast."""
    contenido = (data.get("contenido") or "").strip() if isinstance(data.get("contenido"), str) else ""
    conversacion_id = data.get("conversacion_id")

    if not contenido or not conversacion_id:
        return

    supabase = get_supabase()
    if not _puede_chatear(supabase, user_id, equipo_id, conversacion_id):
        logger.warning("chat_send rechazado: usuario %s, conversación %s", user_id, conversacion_id)
        return

    # Save message to DB
    msg_data = {
        "conversacion_id": conversacion_id,
        "autor_id": user_id,
        "contenido": contenido,
        "tipo": "texto",
    }

    result = supabase.table("mensajes").insert(msg_data).execute()

    if result.data:
        saved = result.data[0]
        # Broadcast to team
        await manager.broadcast_to_team(
            equipo_id,
            {
                "type": "chat_message",
                "message": {
                    "id": saved["id"],
                    "conversacion_id": conversacion_id,
                    "autor_id": user_id,
                    "autor_nombre": user_name,
                    "contenido": contenido,
                    "created_at": saved["created_at"],
                },
            },
            exclude_user=user_id,
        )


# ============ Helper Functions (for use by other services) ============

async def notify_user_realtime(user_id: str, notification: dict):
    """
    Send a real-time notification to a user.
    Call this from notification_service or other services.
    """
    await manager.send_to_user(user_id, {
        "type": "notification",
        "notification": notification,
    })


async def notify_team_realtime(team_id: str, event: dict, exclude_user: Optional[str] = None):
    """
    Send a real-time event to all team members.
    """
    await manager.broadcast_to_team(team_id, event, exclude_user)

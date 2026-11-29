"""
TrainingHub Pro - Canal interno del club
#general y #avisos de cada club y la conversación previa de cada llamamiento.
El cliente refresca por polling (SWR); el WebSocket no sirve el canal.
Sin la migración 095 estas rutas responden 503 (no-leidos: 200 con disponible=false).
"""

from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.database import get_supabase
from app.dependencies import AuthContext, require_permission
from app.models.canal_club import (
    CanalDetalleResponse,
    CanalesResponse,
    FijarMensaje,
    HistorialMensajeResponse,
    LeidoResponse,
    MensajeCanalCreate,
    MensajeCanalResponse,
    MensajeCanalUpdate,
    NoLeidosResponse,
    PaginaMensajesCanal,
)
from app.security.permissions import Permission
from app.services import canal_club as canal

router = APIRouter()

# Cuerpo técnico (por su rol de equipo) y directiva (por su rol de club). Jugadores: 403.
_MIEMBRO = require_permission(Permission.CLUB_CANAL, allow_club_roles=True)
# Mismo cálculo de permisos (suscripción, rol de equipo y de club) pero sin exigir ninguno.
_SESION = require_permission(allow_club_roles=True)


def _exigir_escritura(auth: AuthContext) -> None:
    if auth.is_read_only:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Suscripcion en periodo de gracia. Solo lectura permitida.",
        )


@router.get("/canales", response_model=CanalesResponse)
def listar_canales(auth: AuthContext = Depends(_MIEMBRO)):
    """#general, #avisos y mis conversaciones de llamamiento, con mensajes sin leer."""
    supabase = get_supabase()
    canal.exigir_migracion(supabase)
    return canal.listar(supabase, auth)


@router.get("/no-leidos", response_model=NoLeidosResponse)
def contar_no_leidos(auth: AuthContext = Depends(_SESION)):
    """Contador del menú. Nunca 503: sin la 095 responde disponible=false.

    El menú lo consulta cada minuto: sin club.canal responde vacío (200, sin datos) en vez
    de un 403 que dejaría una fila 'acceso_denegado' en audit_log por cada consulta."""
    if Permission.CLUB_CANAL not in (auth.permissions or set()):
        return {"total": 0, "disponible": False}
    return canal.resumen_no_leidos(get_supabase(), auth)


@router.get("/canales/{conversacion_id}", response_model=CanalDetalleResponse)
def ver_canal(conversacion_id: UUID, auth: AuthContext = Depends(_MIEMBRO)):
    supabase = get_supabase()
    conversacion = canal.exigir_conversacion(supabase, auth, conversacion_id)
    return canal.detalle(supabase, auth, conversacion)


@router.get("/canales/{conversacion_id}/mensajes", response_model=PaginaMensajesCanal)
def listar_mensajes_canal(
    conversacion_id: UUID,
    antes: Optional[str] = Query(None, max_length=40, description="created_at del mensaje más antiguo cargado"),
    limit: int = Query(50, ge=1, le=100),
    auth: AuthContext = Depends(_MIEMBRO),
):
    supabase = get_supabase()
    conversacion = canal.exigir_conversacion(supabase, auth, conversacion_id)
    return canal.listar_mensajes(supabase, auth, conversacion, antes=antes, limite=limit)


@router.post(
    "/canales/{conversacion_id}/mensajes",
    response_model=MensajeCanalResponse,
    status_code=status.HTTP_201_CREATED,
)
def enviar_mensaje_canal(conversacion_id: UUID, payload: MensajeCanalCreate, auth: AuthContext = Depends(_MIEMBRO)):
    _exigir_escritura(auth)
    supabase = get_supabase()
    conversacion = canal.exigir_conversacion(supabase, auth, conversacion_id)
    return canal.crear_mensaje(supabase, auth, conversacion, payload.model_dump(mode="json"))


@router.patch("/canales/{conversacion_id}/mensajes/{mensaje_id}", response_model=MensajeCanalResponse)
def editar_mensaje_canal(
    conversacion_id: UUID, mensaje_id: UUID, payload: MensajeCanalUpdate, auth: AuthContext = Depends(_MIEMBRO),
):
    _exigir_escritura(auth)
    supabase = get_supabase()
    conversacion = canal.exigir_conversacion(supabase, auth, conversacion_id)
    return canal.editar_mensaje(supabase, auth, conversacion, mensaje_id, payload.contenido)


@router.delete("/canales/{conversacion_id}/mensajes/{mensaje_id}", response_model=MensajeCanalResponse)
def borrar_mensaje_canal(conversacion_id: UUID, mensaje_id: UUID, auth: AuthContext = Depends(_MIEMBRO)):
    """Borrado lógico: el texto deja de verse y queda constancia (audit_log)."""
    _exigir_escritura(auth)
    supabase = get_supabase()
    conversacion = canal.exigir_conversacion(supabase, auth, conversacion_id)
    return canal.borrar_mensaje(supabase, auth, conversacion, mensaje_id)


@router.post("/canales/{conversacion_id}/mensajes/{mensaje_id}/fijar", response_model=MensajeCanalResponse)
def fijar_mensaje_canal(
    conversacion_id: UUID, mensaje_id: UUID, payload: FijarMensaje, auth: AuthContext = Depends(_MIEMBRO),
):
    _exigir_escritura(auth)
    supabase = get_supabase()
    conversacion = canal.exigir_conversacion(supabase, auth, conversacion_id)
    return canal.fijar_mensaje(supabase, auth, conversacion, mensaje_id, payload.fijado)


@router.get(
    "/canales/{conversacion_id}/mensajes/{mensaje_id}/historial",
    response_model=HistorialMensajeResponse,
)
def historial_mensaje_canal(conversacion_id: UUID, mensaje_id: UUID, auth: AuthContext = Depends(_MIEMBRO)):
    supabase = get_supabase()
    conversacion = canal.exigir_conversacion(supabase, auth, conversacion_id)
    return canal.historial(supabase, auth, conversacion, mensaje_id)


@router.post("/canales/{conversacion_id}/leido", response_model=LeidoResponse)
def marcar_canal_leido(conversacion_id: UUID, auth: AuthContext = Depends(_MIEMBRO)):
    supabase = get_supabase()
    conversacion = canal.exigir_conversacion(supabase, auth, conversacion_id)
    return canal.marcar_leido(supabase, auth, conversacion)

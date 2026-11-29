"""
TrainingHub Pro - Llamamientos de jugadores entre equipos del club
El equipo que llama pide, el equipo de origen (o la directiva) responde.
"""

from datetime import date
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status

from app.database import get_supabase
from app.dependencies import AuthContext, require_permission
from app.models.canal_club import CanalDetalleResponse
from app.models.llamamiento import (
    EstadoLlamamiento,
    LlamamientoCreate,
    LlamamientoRespuesta,
    LlamamientoResponse,
    LlamamientosBandejaResponse,
)
from app.security.permissions import Permission
from app.services import canal_club
from app.services import llamamientos as servicio

router = APIRouter()

# equipo_destino_id del body decide el rol con el que se pide.
_SOLICITAR = require_permission(
    Permission.LLAMAMIENTO_SOLICITAR, equipo_id_param="equipo_destino_id", allow_club_roles=True,
)
# Responder o cancelar se decide por el equipo del llamamiento dentro del servicio.
_LEER = require_permission(
    Permission.LLAMAMIENTO_READ, equipo_id_param="equipo_contexto", allow_club_roles=True,
)


def _run(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except servicio.LlamamientoError as exc:
        raise HTTPException(status_code=exc.status, detail=exc.detalle) from exc


def _exigir_escritura(auth: AuthContext) -> None:
    if auth.is_read_only:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Suscripcion en periodo de gracia. Solo lectura permitida.",
        )


@router.post("", response_model=LlamamientoResponse, status_code=status.HTTP_201_CREATED)
def solicitar_llamamiento(payload: LlamamientoCreate, auth: AuthContext = Depends(_SOLICITAR)):
    """El staff del equipo que llama pide contar con un jugador de otro equipo del club."""
    fila = _run(servicio.crear, get_supabase(), auth, payload.model_dump(), hoy=date.today())
    return LlamamientoResponse(**fila)


@router.get("", response_model=LlamamientosBandejaResponse)
def bandeja_llamamientos(
    estado: Optional[EstadoLlamamiento] = None,
    auth: AuthContext = Depends(_LEER),
):
    """Enviados por mis equipos, recibidos por mis equipos y, para la directiva, todo el club."""
    datos = _run(servicio.bandeja, get_supabase(), auth, hoy=date.today(), estado=estado)
    return LlamamientosBandejaResponse(**datos)


@router.post("/{llamamiento_id}/aceptar", response_model=LlamamientoResponse)
def aceptar_llamamiento(
    llamamiento_id: UUID,
    payload: Optional[LlamamientoRespuesta] = None,
    auth: AuthContext = Depends(_LEER),
):
    _exigir_escritura(auth)
    fila = _run(
        servicio.resolver, get_supabase(), auth, str(llamamiento_id),
        aceptar=True, motivo=payload.motivo if payload else None, hoy=date.today(),
    )
    return LlamamientoResponse(**fila)


@router.post("/{llamamiento_id}/rechazar", response_model=LlamamientoResponse)
def rechazar_llamamiento(
    llamamiento_id: UUID,
    payload: Optional[LlamamientoRespuesta] = None,
    auth: AuthContext = Depends(_LEER),
):
    _exigir_escritura(auth)
    fila = _run(
        servicio.resolver, get_supabase(), auth, str(llamamiento_id),
        aceptar=False, motivo=payload.motivo if payload else None, hoy=date.today(),
    )
    return LlamamientoResponse(**fila)


@router.post("/{llamamiento_id}/cancelar", response_model=LlamamientoResponse)
def cancelar_llamamiento(
    llamamiento_id: UUID,
    payload: Optional[LlamamientoRespuesta] = None,
    auth: AuthContext = Depends(_LEER),
):
    _exigir_escritura(auth)
    fila = _run(
        servicio.cancelar, get_supabase(), auth, str(llamamiento_id),
        motivo=payload.motivo if payload else None, hoy=date.today(),
    )
    return LlamamientoResponse(**fila)


@router.post("/{llamamiento_id}/conversacion", response_model=CanalDetalleResponse)
def abrir_conversacion_llamamiento(llamamiento_id: UUID, auth: AuthContext = Depends(_LEER)):
    """Conversación previa entre quien pide y el equipo de origen (se crea la primera vez).

    El servicio filtra por la organización del usuario (otro club: 404) y exige ser parte.
    """
    return canal_club.abrir_hilo_llamamiento(get_supabase(), auth, str(llamamiento_id))

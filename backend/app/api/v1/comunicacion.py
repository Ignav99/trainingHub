"""
TrainingHub Pro - Router de Comunicación
Chat interno: conversaciones, mensajes y participantes.
"""

from fastapi import APIRouter, HTTPException, Depends, Query, status
from typing import Optional
from uuid import UUID
from math import ceil

from app.models import (
    ConversacionCreate,
    ConversacionResponse,
    MensajeCreate,
    MensajeResponse,
    ParticipanteResponse,
)
from app.database import get_supabase
from app.dependencies import require_permission, AuthContext
from app.security.permissions import Permission
from app.services.acceso_recurso import exigir_recurso
from app.services.supabase_schema import is_missing_column_error

router = APIRouter()

MSG_CANAL = "Esta conversación es del canal del club: usa /comunicacion/canales"


def _rechazar_canal(conversacion: Optional[dict]) -> None:
    """El canal del club y los hilos de llamamiento tienen sus propias reglas (constancia).

    Sin la migración 095 la fila no trae ``ambito`` y todo sigue como antes."""
    if conversacion and conversacion.get("ambito"):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=MSG_CANAL)


def _rechazar_mensaje_de_canal(supabase, mensaje_id) -> None:
    mensajes = supabase.table("mensajes").select("conversacion_id").eq(
        "id", str(mensaje_id)
    ).limit(1).execute().data or []
    if not mensajes or not mensajes[0].get("conversacion_id"):
        return
    conversaciones = supabase.table("conversaciones").select("*").eq(
        "id", str(mensajes[0]["conversacion_id"])
    ).limit(1).execute().data or []
    _rechazar_canal(conversaciones[0] if conversaciones else None)


# ============ Conversaciones ============

@router.get("/conversaciones")
def list_conversaciones(
    auth: AuthContext = Depends(require_permission(Permission.COMUNICACION_SEND_MESSAGE)),
):
    """Lista conversaciones del usuario actual."""
    supabase = get_supabase()

    # Obtener conversaciones donde el usuario es participante
    participaciones = supabase.table("conversacion_participantes").select(
        "conversacion_id"
    ).eq("usuario_id", auth.user_id).execute()

    conv_ids = [p["conversacion_id"] for p in participaciones.data]

    if not conv_ids:
        return {"data": [], "total": 0}

    def consulta(solo_heredadas: bool):
        q = supabase.table("conversaciones").select(
            "*, conversacion_participantes(usuario_id, rol, ultimo_leido)"
        ).in_("id", conv_ids).eq("activa", True)
        if solo_heredadas:
            # El canal del club y los hilos de llamamiento tienen ámbito y su propia API.
            q = q.is_("ambito", "null")
        return q.order("updated_at", desc=True).execute()

    try:
        response = consulta(True)
    except Exception as exc:
        # Sin la migración 095 no existe la columna ambito: todas son heredadas.
        if not is_missing_column_error(exc):
            raise
        response = consulta(False)

    data = response.data or []
    return {"data": data, "total": len(data)}


@router.get("/conversaciones/{conversacion_id}")
def get_conversacion(
    conversacion_id: UUID,
    auth: AuthContext = Depends(require_permission(Permission.COMUNICACION_SEND_MESSAGE)),
):
    """Obtiene una conversación con sus participantes."""
    _rechazar_canal(exigir_recurso(get_supabase(), auth, "conversacion", conversacion_id))
    supabase = get_supabase()

    response = supabase.table("conversaciones").select(
        "*, conversacion_participantes(*, usuarios(nombre, apellidos, avatar_url))"
    ).eq("id", str(conversacion_id)).single().execute()

    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversación no encontrada"
        )

    return response.data


@router.post("/conversaciones", status_code=status.HTTP_201_CREATED)
def create_conversacion(
    conv: ConversacionCreate,
    auth: AuthContext = Depends(require_permission(Permission.COMUNICACION_CREATE_GRUPO)),
):
    """Crea una conversación y añade participantes."""
    supabase = get_supabase()

    # Crear conversación
    conv_data = {
        "tipo": conv.tipo.value,
        "nombre": conv.nombre,
        "creado_por": auth.user_id,
    }
    if conv.equipo_id:
        conv_data["equipo_id"] = str(conv.equipo_id)

    response = supabase.table("conversaciones").insert(conv_data).execute()

    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Error al crear conversación"
        )

    conv_id = response.data[0]["id"]

    # Añadir creador como admin
    participantes = [{
        "conversacion_id": conv_id,
        "usuario_id": auth.user_id,
        "rol": "admin",
    }]

    # Añadir otros participantes
    for uid in conv.participantes:
        if str(uid) != auth.user_id:
            participantes.append({
                "conversacion_id": conv_id,
                "usuario_id": str(uid),
                "rol": "miembro",
            })

    if participantes:
        supabase.table("conversacion_participantes").insert(participantes).execute()

    return response.data[0]


# ============ Mensajes ============

@router.get("/conversaciones/{conversacion_id}/mensajes")
def list_mensajes(
    conversacion_id: UUID,
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=100),
    auth: AuthContext = Depends(require_permission(Permission.COMUNICACION_SEND_MESSAGE)),
):
    """Lista mensajes de una conversación."""
    _rechazar_canal(exigir_recurso(get_supabase(), auth, "conversacion", conversacion_id))
    supabase = get_supabase()

    query = supabase.table("mensajes").select(
        "*, usuarios:autor_id(nombre, apellidos, avatar_url)",
        count="exact"
    ).eq("conversacion_id", str(conversacion_id))

    query = query.order("created_at", desc=True)

    offset = (page - 1) * limit
    query = query.range(offset, offset + limit - 1)

    response = query.execute()

    total = response.count or 0
    pages = ceil(total / limit) if total > 0 else 1

    # Actualizar último leído
    supabase.table("conversacion_participantes").update({
        "ultimo_leido": "now()"
    }).eq("conversacion_id", str(conversacion_id)).eq(
        "usuario_id", auth.user_id
    ).execute()

    return {
        "data": response.data,
        "total": total,
        "page": page,
        "limit": limit,
        "pages": pages,
    }


@router.post("/mensajes", status_code=status.HTTP_201_CREATED)
def create_mensaje(
    mensaje: MensajeCreate,
    auth: AuthContext = Depends(require_permission(Permission.COMUNICACION_SEND_MESSAGE)),
):
    """Envía un mensaje en una conversación."""
    supabase = get_supabase()
    _rechazar_canal(exigir_recurso(supabase, auth, "conversacion", mensaje.conversacion_id))

    data = {
        "conversacion_id": str(mensaje.conversacion_id),
        "autor_id": auth.user_id,
        "contenido": mensaje.contenido,
        "tipo": mensaje.tipo.value,
    }
    if mensaje.archivo_url:
        data["archivo_url"] = mensaje.archivo_url

    response = supabase.table("mensajes").insert(data).execute()

    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Error al enviar mensaje"
        )

    # Actualizar updated_at de la conversación
    supabase.table("conversaciones").update({
        "updated_at": "now()"
    }).eq("id", str(mensaje.conversacion_id)).execute()

    return response.data[0]


@router.put("/mensajes/{mensaje_id}")
def update_mensaje(
    mensaje_id: UUID,
    contenido: str = Query(..., min_length=1),
    auth: AuthContext = Depends(require_permission(Permission.COMUNICACION_SEND_MESSAGE)),
):
    """Edita un mensaje propio."""
    supabase = get_supabase()
    _rechazar_mensaje_de_canal(supabase, mensaje_id)

    response = supabase.table("mensajes").update({
        "contenido": contenido,
        "editado": True,
    }).eq("id", str(mensaje_id)).eq(
        "autor_id", auth.user_id
    ).execute()

    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Mensaje no encontrado o no eres el autor"
        )

    return response.data[0]


@router.delete("/mensajes/{mensaje_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_mensaje(
    mensaje_id: UUID,
    auth: AuthContext = Depends(require_permission(Permission.COMUNICACION_SEND_MESSAGE)),
):
    """Elimina un mensaje propio."""
    supabase = get_supabase()
    _rechazar_mensaje_de_canal(supabase, mensaje_id)

    supabase.table("mensajes").delete().eq(
        "id", str(mensaje_id)
    ).eq("autor_id", auth.user_id).execute()

    return None

"""Schemas de llamamientos y de la base de jugadores del club."""

from datetime import date, datetime
from typing import List, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field
from app.models.vacios import VaciosANone

TipoLlamamiento = Literal["sesion", "partido", "periodo"]
EstadoLlamamiento = Literal["pendiente", "aceptado", "rechazado", "cancelado", "expirado"]


class LlamamientoCreate(VaciosANone):
    jugador_id: UUID
    equipo_destino_id: UUID
    tipo: TipoLlamamiento
    sesion_id: Optional[UUID] = None
    partido_id: Optional[UUID] = None
    fecha_desde: Optional[date] = None
    fecha_hasta: Optional[date] = None
    motivo: Optional[str] = Field(None, max_length=1000)


class LlamamientoRespuesta(BaseModel):
    motivo: Optional[str] = Field(None, max_length=1000)


class ResumenJugador(BaseModel):
    id: UUID
    nombre: Optional[str] = None
    apellidos: Optional[str] = None
    foto_url: Optional[str] = None


class ResumenEquipo(BaseModel):
    id: UUID
    nombre: Optional[str] = None
    categoria: Optional[str] = None
    temporada: Optional[str] = None
    activo: Optional[bool] = None


class LlamamientoResponse(BaseModel):
    id: UUID
    organizacion_id: UUID
    jugador_id: UUID
    equipo_origen_id: UUID
    equipo_destino_id: UUID
    tipo: TipoLlamamiento
    sesion_id: Optional[UUID] = None
    partido_id: Optional[UUID] = None
    fecha_desde: date
    fecha_hasta: date
    motivo: Optional[str] = None
    estado: EstadoLlamamiento
    solicitado_por: Optional[UUID] = None
    resuelto_por: Optional[UUID] = None
    resuelto_en: Optional[datetime] = None
    respuesta_motivo: Optional[str] = None
    conversacion_id: Optional[UUID] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    jugador: Optional[ResumenJugador] = None
    equipo_origen: Optional[ResumenEquipo] = None
    equipo_destino: Optional[ResumenEquipo] = None
    puedo_resolver: bool = False


class LlamamientosBandejaResponse(BaseModel):
    enviados: List[LlamamientoResponse]
    recibidos: List[LlamamientoResponse]
    club: List[LlamamientoResponse]


class LlamamientoResumen(BaseModel):
    id: UUID
    estado: EstadoLlamamiento
    tipo: TipoLlamamiento
    fecha_desde: date
    fecha_hasta: date


class BaseJugadorItem(BaseModel):
    """Lo mínimo para encontrar y pedir a un jugador. Sin datos clínicos ni notas."""
    id: UUID
    nombre: Optional[str] = None
    apellidos: Optional[str] = None
    apodo: Optional[str] = None
    foto_url: Optional[str] = None
    dorsal: Optional[int] = None
    posicion_principal: Optional[str] = None
    anio_nacimiento: Optional[int] = None
    tipo_jugador: str
    disponible: bool
    equipo: ResumenEquipo
    es_de_mi_equipo: bool
    llamamiento: Optional[LlamamientoResumen] = None
    # Ids de MIS equipos que pueden convocarle según las normas del club; None = sin restricción
    convocable_para: Optional[List[str]] = None


class BaseJugadoresResponse(BaseModel):
    data: List[BaseJugadorItem]
    total: int
    page: int
    limit: int

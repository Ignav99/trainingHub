"""
TrainingHub Pro - Modelos de RPE (Rating of Perceived Exertion)
Registro de carga percibida y wellness de jugadores.
"""

from pydantic import BaseModel, Field
from typing import Optional, List, Literal
from datetime import datetime, date
from uuid import UUID
from app.models.vacios import VaciosANone


# ============ RPE ============

class RPEBase(BaseModel):
    """Schema base de registro RPE."""
    jugador_id: UUID
    sesion_id: Optional[UUID] = None
    partido_id: Optional[UUID] = None
    fecha: date = Field(default_factory=date.today)
    rpe: Optional[int] = Field(None, ge=1, le=10)
    duracion_percibida: Optional[int] = Field(None, ge=0, description="Minutos percibidos")
    tipo: str = Field(default="sesion")
    titulo: Optional[str] = None
    sueno: Optional[int] = Field(None, ge=1, le=5)
    fatiga: Optional[int] = Field(None, ge=1, le=5)
    dolor: Optional[int] = Field(None, ge=1, le=5)
    estres: Optional[int] = Field(None, ge=1, le=5)
    humor: Optional[int] = Field(None, ge=1, le=5)
    notas: Optional[str] = None


class RPECreate(RPEBase):
    """Schema para crear registro RPE."""
    tipo: Literal["sesion", "manual", "wellness", "partido"] = "sesion"


class RPESesionAssignItem(BaseModel):
    jugador_id: UUID
    rpe: Optional[int] = Field(None, ge=1, le=10)


class RPESesionAssignRequest(VaciosANone):
    items: List[RPESesionAssignItem]


class RPESesionJugador(BaseModel):
    jugador_id: UUID
    nombre: str
    apellidos: Optional[str] = None
    apodo: Optional[str] = None
    dorsal: Optional[int] = None
    tipo_jugador: Optional[str] = None
    presente: bool = False
    rpe: Optional[int] = None
    minutos_efectivos: int = 0
    registro_id: Optional[UUID] = None
    carga_sesion: Optional[float] = None


class RPESesionAssignResponse(BaseModel):
    sesion_id: UUID
    fecha: date
    titulo: Optional[str] = None
    jugadores: List[RPESesionJugador]
    saved: int = 0


class RPEUpdate(VaciosANone):
    """Schema para actualizar registro RPE."""
    rpe: Optional[int] = Field(None, ge=1, le=10)
    duracion_percibida: Optional[int] = Field(None, ge=0)
    titulo: Optional[str] = None
    notas: Optional[str] = None
    fecha: Optional[date] = None


class RPEResponse(RPEBase):
    """Schema de respuesta de registro RPE."""
    id: UUID
    carga_sesion: Optional[float] = None
    created_at: datetime

    class Config:
        from_attributes = True


class RPEListResponse(BaseModel):
    """Respuesta paginada de registros RPE."""
    data: List[RPEResponse]
    total: int
    page: int
    limit: int
    pages: int


# ============ Wellness ============

class WellnessCreate(VaciosANone):
    """Schema para crear registro de wellness (sin RPE)."""
    jugador_id: UUID
    fecha: date = Field(default_factory=date.today)
    sueno: int = Field(..., ge=1, le=5)
    fatiga: int = Field(..., ge=1, le=5)
    dolor: int = Field(..., ge=1, le=5)
    estres: int = Field(..., ge=1, le=5)
    humor: int = Field(..., ge=1, le=5)
    horas_sueno: Optional[float] = Field(None, ge=0, le=24)
    molestia: Optional[bool] = None
    molestia_texto: Optional[str] = None
    notas: Optional[str] = None


class WellnessResponse(BaseModel):
    """Schema de respuesta de registro wellness."""
    id: UUID
    jugador_id: UUID
    fecha: date
    sueno: int
    fatiga: int
    dolor: int
    estres: int
    humor: int
    total: int
    created_at: datetime
    horas_sueno: Optional[float] = None
    molestia: Optional[bool] = None
    molestia_texto: Optional[str] = None
    notas: Optional[str] = None

    class Config:
        from_attributes = True


class WellnessBulkItem(BaseModel):
    """Single item for bulk wellness import."""
    jugador_id: UUID
    fecha: date
    sueno: int = Field(..., ge=1, le=5)
    fatiga: int = Field(..., ge=1, le=5)
    dolor: int = Field(..., ge=1, le=5)
    estres: int = Field(..., ge=1, le=5)
    humor: int = Field(..., ge=1, le=5)
    horas_sueno: Optional[float] = Field(None, ge=0, le=24)
    molestia: Optional[bool] = None
    molestia_texto: Optional[str] = None
    notas: Optional[str] = None

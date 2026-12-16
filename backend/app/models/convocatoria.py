"""
TrainingHub Pro - Modelos de Convocatoria
Gestión de convocatorias y estadísticas de partido.
"""

from pydantic import BaseModel, Field
from typing import Optional, List, Any
from datetime import datetime
from uuid import UUID
from app.models.vacios import VaciosANone


# ============ Convocatoria ============

class ConvocatoriaBase(BaseModel):
    """Schema base de convocatoria."""
    partido_id: UUID
    jugador_id: UUID
    titular: bool = False
    posicion_asignada: Optional[str] = Field(None, max_length=50)
    dorsal: Optional[int] = Field(None, ge=1, le=99)
    minutos_jugados: int = Field(default=0, ge=0)
    goles: int = Field(default=0, ge=0)
    asistencias: int = Field(default=0, ge=0)
    tarjeta_amarilla: bool = False
    tarjeta_roja: bool = False
    rpe: Optional[int] = Field(None, ge=1, le=10)
    notas: Optional[str] = None


class ConvocatoriaCreate(ConvocatoriaBase):
    """Schema para crear convocatoria."""
    pass


class ConvocatoriaUpdate(VaciosANone):
    """Schema para actualizar convocatoria."""
    titular: Optional[bool] = None
    posicion_asignada: Optional[str] = Field(None, max_length=50)
    dorsal: Optional[int] = Field(None, ge=1, le=99)
    minutos_jugados: Optional[int] = Field(None, ge=0)
    goles: Optional[int] = Field(None, ge=0)
    asistencias: Optional[int] = Field(None, ge=0)
    tarjeta_amarilla: Optional[bool] = None
    tarjeta_roja: Optional[bool] = None
    rpe: Optional[int] = Field(None, ge=1, le=10)
    notas: Optional[str] = None


class ConvocatoriaResponse(ConvocatoriaBase):
    """Schema de respuesta de convocatoria."""
    id: UUID
    created_at: datetime
    updated_at: datetime
    jugadores: Optional[dict] = None  # Join data from Supabase
    rendimiento_media: Optional[float] = None
    rendimiento_num_notas: int = 0
    mi_nota_rendimiento: Optional[float] = None  # nota del usuario autenticado

    class Config:
        from_attributes = True


class ConvocatoriaListResponse(BaseModel):
    """Respuesta paginada de convocatorias."""
    data: List[ConvocatoriaResponse]
    total: int
    page: int
    limit: int
    pages: int


class RendimientoNotaUpsert(BaseModel):
    """Nota de rendimiento colaborativa (1-10)."""
    nota: float = Field(..., ge=1, le=10)


class RendimientoNotaResponse(BaseModel):
    convocatoria_id: UUID
    nota: float
    rendimiento_media: Optional[float] = None
    rendimiento_num_notas: int = 0
    mi_nota: Optional[float] = None


class JugadorResumenConvocatorias(BaseModel):
    """Resumen agregado de convocatorias de un jugador para el grid de plantilla."""
    jugador_id: UUID
    total_convocatorias: int = 0
    titularidades: int = 0
    suplencias: int = 0
    partidos_jugados: int = 0
    minutos_totales: int = 0
    goles: int = 0
    asistencias: int = 0
    amarillas: int = 0
    rojas: int = 0
    racha: List[str] = Field(default_factory=list)  # ["V","V","E","D","V"], más reciente al final
    rendimiento_reciente: Optional[float] = None
    rendimiento_partidos: int = 0
    # "sube" | "baja" | "igual"; None si hay menos de 3 notas
    tendencia_rendimiento: Optional[str] = None


class ResumenEquipoConvocatoriasResponse(BaseModel):
    data: List[JugadorResumenConvocatorias]

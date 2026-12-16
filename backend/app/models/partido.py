"""
TrainingHub Pro - Modelos de Partido y Rival
Gestión de partidos, rivales y calendario competitivo.
"""

import json
from pydantic import BaseModel, Field, field_validator
from typing import Optional, List, Literal, Any
from datetime import datetime, date
from uuid import UUID
from enum import Enum
from app.models.vacios import VaciosANone


def coerce_notas_pre(value: Any) -> Optional[str]:
    """Supabase JSON/JSONB arrives as dict; the API contract is a JSON string."""
    if value is None:
        return None
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, str):
        return value
    return str(value)


class TipoCompeticion(str, Enum):
    """Tipo de competición."""
    LIGA = "liga"
    COPA = "copa"
    AMISTOSO = "amistoso"
    TORNEO = "torneo"
    OTRO = "otro"


class LocaliaPartido(str, Enum):
    """Localía del partido."""
    LOCAL = "local"
    VISITANTE = "visitante"
    NEUTRAL = "neutral"


class ResultadoPartido(str, Enum):
    """Resultado del partido."""
    VICTORIA = "victoria"
    EMPATE = "empate"
    DERROTA = "derrota"


# ============ Rival ============

class RivalBase(BaseModel):
    """Schema base de rival."""
    nombre: str = Field(..., min_length=1, max_length=100)
    nombre_corto: Optional[str] = Field(None, max_length=10)
    escudo_url: Optional[str] = None
    estadio: Optional[str] = Field(None, max_length=100)
    ciudad: Optional[str] = Field(None, max_length=100)
    notas: Optional[str] = None
    rfef_nombre: Optional[str] = None
    sistema_juego: Optional[str] = Field(None, max_length=20)
    estilo: Optional[str] = Field(None, max_length=50)


class RivalCreate(RivalBase):
    """Schema para crear rival."""
    pass


class RivalUpdate(VaciosANone):
    """Schema para actualizar rival."""
    nombre: Optional[str] = Field(None, min_length=1, max_length=100)
    nombre_corto: Optional[str] = Field(None, max_length=10)
    escudo_url: Optional[str] = None
    estadio: Optional[str] = Field(None, max_length=100)
    ciudad: Optional[str] = Field(None, max_length=100)
    notas: Optional[str] = None
    rfef_nombre: Optional[str] = None
    sistema_juego: Optional[str] = Field(None, max_length=20)
    estilo: Optional[str] = Field(None, max_length=50)


class RivalResponse(RivalBase):
    """Schema de respuesta de rival."""
    id: UUID
    organizacion_id: UUID
    created_at: datetime
    updated_at: datetime
    # Solo lo rellena el listado (scout_manual / plan / rival_informes no vacíos)
    tiene_informe: Optional[bool] = None

    class Config:
        from_attributes = True


class RivalListResponse(BaseModel):
    """Respuesta paginada de rivales."""
    data: List[RivalResponse]
    total: int
    page: int
    limit: int
    pages: int


# ============ Partido ============

class PartidoBase(BaseModel):
    """Schema base de partido."""
    rival_id: UUID
    fecha: date
    hora: Optional[str] = Field(None, pattern=r"^\d{2}:\d{2}$")  # HH:MM
    localia: LocaliaPartido = LocaliaPartido.LOCAL
    competicion: TipoCompeticion = TipoCompeticion.LIGA
    jornada: Optional[int] = Field(None, ge=1)

    # Resultado
    goles_favor: Optional[int] = Field(None, ge=0)
    goles_contra: Optional[int] = Field(None, ge=0)

    # Notas y análisis
    notas_pre: Optional[str] = None
    notas_post: Optional[str] = None
    video_url: Optional[str] = None
    informe_url: Optional[str] = None

    @field_validator("notas_pre", mode="before")
    @classmethod
    def _coerce_notas_pre(cls, value: Any) -> Optional[str]:
        return coerce_notas_pre(value)

    # Competition link
    rfef_competicion_id: Optional[UUID] = None
    auto_creado: Optional[bool] = False
    ubicacion: Optional[str] = None
    arbitro: Optional[str] = Field(None, max_length=200)

    # Cartel de convocatoria
    hora_citacion: Optional[str] = Field(None, pattern=r"^\d{2}:\d{2}$")
    lugar_citacion: Optional[str] = Field(None, max_length=200)
    kit_convocatoria: Optional[str] = Field(
        None,
        max_length=40,
        pattern=r"^(local|visitante)(:(local|visitante)){0,2}$",
    )
    kit_portero: Optional[Literal["local", "visitante"]] = None

    # Auto-generated pre-match intelligence
    pre_match_intel: Optional[dict] = None


class PartidoCreate(PartidoBase):
    """Schema para crear partido."""
    equipo_id: Optional[UUID] = None  # Optional: backend will use default in test mode


class PartidoUpdate(VaciosANone):
    """Schema para actualizar partido."""
    rival_id: Optional[UUID] = None
    fecha: Optional[date] = None
    hora: Optional[str] = Field(None, pattern=r"^\d{2}:\d{2}$")
    localia: Optional[LocaliaPartido] = None
    competicion: Optional[TipoCompeticion] = None
    jornada: Optional[int] = Field(None, ge=1)
    goles_favor: Optional[int] = Field(None, ge=0)
    goles_contra: Optional[int] = Field(None, ge=0)
    notas_pre: Optional[str] = None
    notas_post: Optional[str] = None
    video_url: Optional[str] = None
    informe_url: Optional[str] = None

    @field_validator("notas_pre", mode="before")
    @classmethod
    def _coerce_notas_pre(cls, value: Any) -> Optional[str]:
        return coerce_notas_pre(value)

    ubicacion: Optional[str] = None
    arbitro: Optional[str] = Field(None, max_length=200)
    hora_citacion: Optional[str] = Field(None, pattern=r"^\d{2}:\d{2}$")
    lugar_citacion: Optional[str] = Field(None, max_length=200)
    kit_convocatoria: Optional[str] = Field(
        None,
        max_length=40,
        pattern=r"^(local|visitante)(:(local|visitante)){0,2}$",
    )
    kit_portero: Optional[Literal["local", "visitante"]] = None


class PartidoResponse(PartidoBase):
    """Schema de respuesta de partido."""
    id: UUID
    equipo_id: UUID
    resultado: Optional[ResultadoPartido] = None
    created_at: datetime
    updated_at: datetime

    # Relación
    rival: Optional[RivalResponse] = None

    class Config:
        from_attributes = True


class PartidoListResponse(BaseModel):
    """Respuesta paginada de partidos."""
    data: List[PartidoResponse]
    total: int
    page: int
    limit: int
    pages: int


class PartidoFiltros(BaseModel):
    """Filtros para listar partidos."""
    equipo_id: Optional[UUID] = None
    rival_id: Optional[UUID] = None
    competicion: Optional[TipoCompeticion] = None
    fecha_desde: Optional[date] = None
    fecha_hasta: Optional[date] = None
    solo_jugados: bool = False
    solo_pendientes: bool = False

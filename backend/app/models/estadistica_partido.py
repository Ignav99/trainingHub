"""
TrainingHub Pro - Modelos de Estadísticas de Partido
Estadísticas de equipo y análisis táctico por partido.
"""

from pydantic import BaseModel, Field
from typing import Optional, Dict, List, Any
from datetime import datetime
from uuid import UUID
from app.models.vacios import VaciosANone


class EstadisticaPartidoBase(BaseModel):
    """Schema base de estadísticas de partido."""
    # Nuestro equipo
    tiros_a_puerta: int = Field(default=0, ge=0)
    ocasiones_gol: int = Field(default=0, ge=0)
    saques_esquina: int = Field(default=0, ge=0)
    penaltis: int = Field(default=0, ge=0)
    fueras_juego: int = Field(default=0, ge=0)
    faltas_cometidas: int = Field(default=0, ge=0)
    tarjetas_amarillas: int = Field(default=0, ge=0)
    tarjetas_rojas: int = Field(default=0, ge=0)
    balones_perdidos: int = Field(default=0, ge=0)
    balones_recuperados: int = Field(default=0, ge=0)

    # Rival
    rival_tiros_a_puerta: int = Field(default=0, ge=0)
    rival_ocasiones_gol: int = Field(default=0, ge=0)
    rival_saques_esquina: int = Field(default=0, ge=0)
    rival_penaltis: int = Field(default=0, ge=0)
    rival_fueras_juego: int = Field(default=0, ge=0)
    rival_faltas_cometidas: int = Field(default=0, ge=0)
    rival_tarjetas_amarillas: int = Field(default=0, ge=0)
    rival_tarjetas_rojas: int = Field(default=0, ge=0)
    rival_balones_perdidos: int = Field(default=0, ge=0)
    rival_balones_recuperados: int = Field(default=0, ge=0)

    # Goal analysis
    goles_por_periodo: Optional[Dict[str, Any]] = Field(default_factory=dict)
    tipos_gol_favor: Optional[Dict[str, Any]] = Field(default_factory=dict)
    tipos_gol_contra: Optional[Dict[str, Any]] = Field(default_factory=dict)

    # Detailed goal & foul data
    goles_detalle_favor: Optional[List[Dict[str, Any]]] = Field(default_factory=list)
    goles_detalle_contra: Optional[List[Dict[str, Any]]] = Field(default_factory=list)
    faltas_mapa_cometidas: Optional[List[Dict[str, Any]]] = Field(default_factory=list)
    faltas_mapa_recibidas: Optional[List[Dict[str, Any]]] = Field(default_factory=list)

    # Tactical notes
    comentario_tactico: str = Field(default="", max_length=5000)
    # Reflexión 1er/2º entrenador (mejora) → Sala del Lunes siguiente microciclo
    reflexion_entrenador: str = Field(default="", max_length=5000)
    # 1ª / 2ª parte (anotador). JSON: {1: {...}, 2: {...}, total, closed}
    stats_periodos: Optional[Dict[str, Any]] = Field(default_factory=dict)


class EstadisticaPartidoCreate(EstadisticaPartidoBase):
    """Schema para crear estadísticas de partido."""
    partido_id: UUID


class EstadisticaPartidoUpdate(VaciosANone):
    """Schema para actualizar estadísticas de partido (todos opcionales)."""
    tiros_a_puerta: Optional[int] = Field(None, ge=0)
    ocasiones_gol: Optional[int] = Field(None, ge=0)
    saques_esquina: Optional[int] = Field(None, ge=0)
    penaltis: Optional[int] = Field(None, ge=0)
    fueras_juego: Optional[int] = Field(None, ge=0)
    faltas_cometidas: Optional[int] = Field(None, ge=0)
    tarjetas_amarillas: Optional[int] = Field(None, ge=0)
    tarjetas_rojas: Optional[int] = Field(None, ge=0)
    balones_perdidos: Optional[int] = Field(None, ge=0)
    balones_recuperados: Optional[int] = Field(None, ge=0)

    rival_tiros_a_puerta: Optional[int] = Field(None, ge=0)
    rival_ocasiones_gol: Optional[int] = Field(None, ge=0)
    rival_saques_esquina: Optional[int] = Field(None, ge=0)
    rival_penaltis: Optional[int] = Field(None, ge=0)
    rival_fueras_juego: Optional[int] = Field(None, ge=0)
    rival_faltas_cometidas: Optional[int] = Field(None, ge=0)
    rival_tarjetas_amarillas: Optional[int] = Field(None, ge=0)
    rival_tarjetas_rojas: Optional[int] = Field(None, ge=0)
    rival_balones_perdidos: Optional[int] = Field(None, ge=0)
    rival_balones_recuperados: Optional[int] = Field(None, ge=0)

    goles_por_periodo: Optional[Dict[str, Any]] = None
    tipos_gol_favor: Optional[Dict[str, Any]] = None
    tipos_gol_contra: Optional[Dict[str, Any]] = None

    goles_detalle_favor: Optional[List[Dict[str, Any]]] = None
    goles_detalle_contra: Optional[List[Dict[str, Any]]] = None
    faltas_mapa_cometidas: Optional[List[Dict[str, Any]]] = None
    faltas_mapa_recibidas: Optional[List[Dict[str, Any]]] = None

    comentario_tactico: Optional[str] = Field(None, max_length=5000)
    reflexion_entrenador: Optional[str] = Field(None, max_length=5000)
    stats_periodos: Optional[Dict[str, Any]] = None


class EstadisticaPartidoResponse(EstadisticaPartidoBase):
    """Schema de respuesta de estadísticas de partido."""
    id: UUID
    partido_id: UUID
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

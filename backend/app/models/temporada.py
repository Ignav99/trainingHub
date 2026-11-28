"""Schemas de temporadas y plantilla por temporada."""

from datetime import date
from typing import List, Optional
from uuid import UUID

from pydantic import BaseModel


class PlantillaTemporadaItem(BaseModel):
    jugador_id: UUID
    nombre: Optional[str] = None
    apellidos: Optional[str] = None
    apodo: Optional[str] = None
    foto_url: Optional[str] = None
    posicion_principal: Optional[str] = None
    dorsal: Optional[int] = None
    categoria: Optional[str] = None
    temporada_id: Optional[UUID] = None
    fecha_alta: Optional[date] = None
    fecha_baja: Optional[date] = None
    equipo_actual_id: Optional[UUID] = None


class PlantillaTemporadaResponse(BaseModel):
    data: List[PlantillaTemporadaItem]
    total: int

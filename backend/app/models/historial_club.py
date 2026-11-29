"""Schemas de la trayectoria de un jugador en el club. Sin datos clínicos."""

from datetime import date
from typing import List, Optional
from uuid import UUID

from pydantic import BaseModel

from app.models.llamamiento import EstadoLlamamiento, ResumenEquipo, TipoLlamamiento


class PertenenciaClub(BaseModel):
    equipo: Optional[ResumenEquipo] = None
    temporada: Optional[str] = None
    rol: Optional[str] = None
    dorsal: Optional[int] = None
    categoria: Optional[str] = None
    fecha_alta: Optional[date] = None
    fecha_baja: Optional[date] = None


class LlamamientoHistorial(BaseModel):
    id: str
    estado: EstadoLlamamiento
    tipo: TipoLlamamiento
    fecha_desde: date
    fecha_hasta: date
    motivo: Optional[str] = None
    equipo_origen: Optional[ResumenEquipo] = None
    equipo_destino: Optional[ResumenEquipo] = None


class LesionResumen(BaseModel):
    id: str
    tipo: str
    estado: Optional[str] = None
    fecha_inicio: date
    fecha_alta: Optional[date] = None
    equipo: Optional[ResumenEquipo] = None


class EvaluacionResumen(BaseModel):
    id: str
    bloque: Optional[str] = None
    fecha: Optional[date] = None


class NumerosTemporada(BaseModel):
    temporada: str
    convocatorias: int = 0
    titularidades: int = 0
    minutos: int = 0
    goles: int = 0
    asistencias: int = 0


class HistorialClubResponse(BaseModel):
    jugador_id: UUID
    equipo_principal: Optional[ResumenEquipo] = None
    pertenencias: List[PertenenciaClub]
    llamamientos: List[LlamamientoHistorial]
    lesiones: List[LesionResumen]
    evaluaciones: List[EvaluacionResumen]
    temporadas: List[NumerosTemporada]

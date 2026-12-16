"""Cuerpos de petición del canal interno del club."""

from typing import Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field, model_validator
from app.models.vacios import VaciosANone


class MensajeCanalCreate(VaciosANone):
    contenido: str = Field(..., min_length=1, max_length=4000)
    entidad_tipo: Optional[Literal["jugador", "sesion", "partido"]] = None
    entidad_id: Optional[UUID] = None

    @model_validator(mode="after")
    def _enlace_completo(self):
        if (self.entidad_tipo is None) != (self.entidad_id is None):
            raise ValueError("El enlace necesita tipo e id")
        return self


class MensajeCanalUpdate(VaciosANone):
    contenido: str = Field(..., min_length=1, max_length=4000)


class FijarMensaje(BaseModel):
    fijado: bool


# --------------------------------------------------------------- respuestas --
# Las fechas viajan como texto tal cual las da Postgres: ``siguiente_antes`` vuelve al
# servidor como cursor y no debe cambiar de formato por el camino.

class AutorCanal(BaseModel):
    id: str
    nombre: Optional[str] = None
    apellidos: Optional[str] = None
    avatar_url: Optional[str] = None
    rol: Optional[str] = None


class EntidadCanal(BaseModel):
    tipo: str
    id: str
    titulo: str
    foto_url: Optional[str] = None
    fecha: Optional[str] = None


class MensajeCanalResponse(BaseModel):
    id: str
    conversacion_id: str
    autor_id: str
    autor: Optional[AutorCanal] = None
    contenido: Optional[str] = None
    tipo: str = "texto"
    fijado: bool = False
    editado: bool = False
    editado_en: Optional[str] = None
    borrado: bool = False
    borrado_en: Optional[str] = None
    borrado_por: Optional[str] = None
    entidad: Optional[EntidadCanal] = None
    created_at: Optional[str] = None


class PaginaMensajesCanal(BaseModel):
    data: list[MensajeCanalResponse]
    fijados: list[MensajeCanalResponse]
    hay_mas: bool
    siguiente_antes: Optional[str] = None


class CanalResumen(BaseModel):
    id: str
    ambito: Optional[str] = None
    tipo: Optional[str] = None
    nombre: str
    referencia_id: Optional[str] = None
    puede_escribir: bool
    puede_fijar: bool
    no_leidos: int = 0
    updated_at: Optional[str] = None


class CanalesResponse(BaseModel):
    canales: list[CanalResumen]
    hilos: list[CanalResumen]
    total_no_leidos: int


class NoLeidosResponse(BaseModel):
    total: int
    disponible: bool


class ParticipanteCanal(AutorCanal):
    ultimo_leido: Optional[str] = None


class CanalDetalleResponse(CanalResumen):
    participantes: list[ParticipanteCanal]


class VersionMensaje(BaseModel):
    contenido: Optional[str] = None
    editado_por: Optional[AutorCanal] = None
    editado_en: Optional[str] = None


class HistorialMensajeResponse(BaseModel):
    mensaje_id: str
    contenido_actual: Optional[str] = None
    borrado: bool
    versiones: list[VersionMensaje]


class LeidoResponse(BaseModel):
    ok: bool
    ultimo_leido: Optional[str] = None

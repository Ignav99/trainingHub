"""Cuerpos de petición del canal interno del club."""

from typing import Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field, model_validator


class MensajeCanalCreate(BaseModel):
    contenido: str = Field(..., min_length=1, max_length=4000)
    entidad_tipo: Optional[Literal["jugador", "sesion", "partido"]] = None
    entidad_id: Optional[UUID] = None

    @model_validator(mode="after")
    def _enlace_completo(self):
        if (self.entidad_tipo is None) != (self.entidad_id is None):
            raise ValueError("El enlace necesita tipo e id")
        return self


class MensajeCanalUpdate(BaseModel):
    contenido: str = Field(..., min_length=1, max_length=4000)


class FijarMensaje(BaseModel):
    fijado: bool

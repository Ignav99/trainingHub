"""Base para modelos de entrada: una cadena vacía en un campo que no es texto equivale a «sin valor».

Los formularios mandan '' en las fechas, números y opciones en blanco. Sin esto, Pydantic responde
422 («not a valid date») y el usuario solo ve «Error al guardar». En los campos de texto el '' se
respeta (es un texto vacío legítimo).
"""

from typing import Any, Union, get_args, get_origin

from pydantic import BaseModel, model_validator


def _admite_texto(anotacion: Any) -> bool:
    if anotacion is str:
        return True
    if get_origin(anotacion) is Union or str(get_origin(anotacion)) == "<class 'types.UnionType'>":
        return any(_admite_texto(a) for a in get_args(anotacion))
    return False


class VaciosANone(BaseModel):
    @model_validator(mode="before")
    @classmethod
    def _vacio_a_none(cls, datos: Any) -> Any:
        if not isinstance(datos, dict):
            return datos
        limpio = dict(datos)
        for nombre, campo in cls.model_fields.items():
            clave = campo.alias or nombre
            if limpio.get(clave) == "" and not _admite_texto(campo.annotation):
                limpio[clave] = None
        return limpio

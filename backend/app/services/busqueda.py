"""Texto de búsqueda seguro para filtros ``or_`` de PostgREST.

Comas, paréntesis, asteriscos, dos puntos, comillas, barras invertidas y ``%`` cambian la
expresión de ``or_`` (añaden condiciones o comodines). Se sustituyen por espacios y se corta a 50.
"""

from __future__ import annotations

import re
from typing import Optional

_PELIGROSOS = re.compile(r'[,()*:\\"%]')


def limpiar_busqueda(texto: Optional[str]) -> str:
    if not texto:
        return ""
    return _PELIGROSOS.sub(" ", texto)[:50].strip()

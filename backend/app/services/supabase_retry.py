"""Reintento único de consultas postgrest ante una desconexión de transporte.

Supabase cierra conexiones HTTP/2 inactivas y el cliente puede reutilizar una ya cerrada:
``httpx.RemoteProtocolError: Server disconnected``. Es transitorio; sin reintento se vuelve 500.

Solo se reintentan errores de TRANSPORTE (no llegó respuesta). Nunca los de PostgREST/HTTP ni
los de datos (4xx, columna inexistente, unicidad...): esos son de negocio y se propagan.
Úsese en lecturas o escrituras idempotentes.
"""

from __future__ import annotations

import logging
import time

import httpx

logger = logging.getLogger(__name__)

ERRORES_DE_TRANSPORTE = (
    httpx.RemoteProtocolError,
    httpx.ReadError,
    httpx.WriteError,
    httpx.ConnectError,
    httpx.CloseError,
)
PAUSA_SEGUNDOS = 0.15


def ejecutar(consulta):
    """``consulta.execute()`` con un único reintento (tras una pausa corta) ante un corte de transporte."""
    try:
        return consulta.execute()
    except ERRORES_DE_TRANSPORTE as exc:
        logger.warning("Supabase: conexión cortada (%s); reintentando una vez", exc.__class__.__name__)
        time.sleep(PAUSA_SEGUNDOS)
        return consulta.execute()

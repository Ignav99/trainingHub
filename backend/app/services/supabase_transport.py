"""Transporte HTTP del cliente Supabase global: reintenta una vez ante una conexión ya cortada.

Supabase cierra las conexiones HTTP/2 inactivas y el pool puede reutilizar una ya cerrada:
``httpx.RemoteProtocolError: Server disconnected``. La pantalla de un microciclo hace ~15
consultas seguidas, así que cualquiera de ellas podía tumbar toda la respuesta con un 500.

Reglas del reintento (una sola vez, tras una pausa corta):
- ``RemoteProtocolError`` y ``ConnectError``: la petición no llegó a procesarse (la conexión
  estaba muerta), así que se reintenta en cualquier método.
- ``ReadError``, ``WriteError``, ``CloseError``: pueden ocurrir con la petición ya enviada, así que
  solo se reintentan en métodos idempotentes (GET, HEAD, PUT, DELETE, OPTIONS).
- Los errores de PostgREST/HTTP (4xx/5xx con respuesta) nunca pasan por aquí: no son de transporte.
"""

from __future__ import annotations

import logging
import time

import httpx

logger = logging.getLogger(__name__)

SIEMPRE = (httpx.RemoteProtocolError, httpx.ConnectError)
SOLO_IDEMPOTENTES = (httpx.ReadError, httpx.WriteError, httpx.CloseError)
METODOS_IDEMPOTENTES = {"GET", "HEAD", "PUT", "DELETE", "OPTIONS"}
PAUSA_SEGUNDOS = 0.15
# Menos que lo que Supabase tarda en cerrar una conexión ociosa: evita reutilizar una muerta.
KEEPALIVE_SEGUNDOS = 10.0


class TransporteConReintento(httpx.BaseTransport):
    def __init__(self, interno: httpx.BaseTransport | None = None):
        self._interno = interno or httpx.HTTPTransport(
            http2=True,
            limits=httpx.Limits(keepalive_expiry=KEEPALIVE_SEGUNDOS),
        )

    def _reintentable(self, error: Exception, metodo: str) -> bool:
        if isinstance(error, SIEMPRE):
            return True
        return isinstance(error, SOLO_IDEMPOTENTES) and metodo.upper() in METODOS_IDEMPOTENTES

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        try:
            return self._interno.handle_request(request)
        except (*SIEMPRE, *SOLO_IDEMPOTENTES) as exc:
            if not self._reintentable(exc, request.method):
                raise
            logger.warning("Supabase: conexión cortada (%s); reintentando una vez", exc.__class__.__name__)
            time.sleep(PAUSA_SEGUNDOS)
            return self._interno.handle_request(request)

    def close(self) -> None:
        self._interno.close()


def con_reintento(cliente):
    """Cambia la sesión postgrest del cliente por una con ``TransporteConReintento``."""
    anterior = cliente.postgrest.session
    cliente.postgrest.session = httpx.Client(
        base_url=anterior.base_url,
        headers=anterior.headers,
        timeout=anterior.timeout,
        follow_redirects=True,
        transport=TransporteConReintento(),
    )
    try:
        anterior.close()
    except Exception:  # pragma: no cover - cierre best effort
        pass
    return cliente

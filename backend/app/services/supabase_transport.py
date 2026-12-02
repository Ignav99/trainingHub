"""Transporte HTTP del cliente Supabase global: reintenta una vez ante una conexión ya cortada.

Supabase cierra las conexiones HTTP/2 inactivas y el pool puede reutilizar una ya cerrada:
``httpx.RemoteProtocolError: Server disconnected``. La pantalla de un microciclo hace ~15
consultas seguidas, así que cualquiera de ellas podía tumbar toda la respuesta con un 500.

El cliente usa HTTP/1.1: con HTTP/2 todas las peticiones concurrentes comparten UNA conexión y, si
Supabase la corta, mueren todas a la vez (y el reintento caía en la misma conexión agonizante: en
producción fallaban los dos intentos). Con HTTP/1.1 cada petición tiene la suya y el reintento abre
una conexión nueva.

Reglas del reintento (hasta dos veces, con una pausa creciente):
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
PAUSAS_SEGUNDOS = (0.1, 0.3)
# Menos que lo que Supabase tarda en cerrar una conexión ociosa: evita reutilizar una muerta.
KEEPALIVE_SEGUNDOS = 10.0


class TransporteConReintento(httpx.BaseTransport):
    def __init__(self, interno: httpx.BaseTransport | None = None):
        self._interno = interno or httpx.HTTPTransport(
            http2=False,
            limits=httpx.Limits(max_keepalive_connections=20, keepalive_expiry=KEEPALIVE_SEGUNDOS),
        )

    def _reintentable(self, error: Exception, metodo: str) -> bool:
        if isinstance(error, SIEMPRE):
            return True
        return isinstance(error, SOLO_IDEMPOTENTES) and metodo.upper() in METODOS_IDEMPOTENTES

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        for pausa in PAUSAS_SEGUNDOS:
            try:
                return self._interno.handle_request(request)
            except (*SIEMPRE, *SOLO_IDEMPOTENTES) as exc:
                if not self._reintentable(exc, request.method):
                    raise
                logger.warning("Supabase: conexión cortada (%s); reintentando", exc.__class__.__name__)
                time.sleep(pausa)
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

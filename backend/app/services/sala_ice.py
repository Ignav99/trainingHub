"""Servidores ICE de la sala tablet-ordenador.

Solo STUN por defecto. Si hay clave de Cloudflare Realtime TURN configurada, se piden credenciales
efímeras (1 h) para que el vídeo directo funcione también tras CGNAT móvil. La clave nunca sale del servidor.
"""

from __future__ import annotations

import logging
import threading
import time

import requests

logger = logging.getLogger(__name__)

STUN_PUBLICO = [{"urls": ["stun:stun.l.google.com:19302"]}]
TTL_CREDENCIALES_S = 3600
# Se reutilizan las credenciales ya pedidas durante este tiempo (sobra con TTL_CREDENCIALES_S).
CACHE_S = 1800
# Si Cloudflare falla, no se insiste durante este tiempo.
REINTENTO_TRAS_FALLO_S = 60
_API = "https://rtc.live.cloudflare.com/v1/turn/keys/{key_id}/credentials/generate-ice-servers"

_lock = threading.Lock()
_cache: dict = {"hasta": 0.0, "servidores": None}


def turn_configurado(key_id: str | None, token: str | None) -> bool:
    return bool((key_id or "").strip() and (token or "").strip())


def _entrada_valida(entrada) -> bool:
    """Solo entradas con urls stun/turn/turns; el resto se ignora."""
    if not isinstance(entrada, dict):
        return False
    urls = entrada.get("urls")
    lista = [urls] if isinstance(urls, str) else urls
    if not isinstance(lista, list) or not lista:
        return False
    return all(isinstance(u, str) and u.split(":", 1)[0] in {"stun", "turn", "turns"} for u in lista)


def ice_servers(key_id: str | None, token: str | None, ahora: float | None = None) -> list[dict]:
    """STUN siempre; más TURN si está configurado y Cloudflare responde."""
    if not turn_configurado(key_id, token):
        return list(STUN_PUBLICO)
    ahora = time.time() if ahora is None else ahora
    with _lock:
        if _cache["servidores"] is not None and ahora < _cache["hasta"]:
            return list(_cache["servidores"])
        try:
            resp = requests.post(
                _API.format(key_id=key_id.strip()),
                headers={"Authorization": f"Bearer {token.strip()}", "Content-Type": "application/json"},
                json={"ttl": TTL_CREDENCIALES_S},
                timeout=4,
            )
            resp.raise_for_status()
            crudos = resp.json().get("iceServers")
            lista = [crudos] if isinstance(crudos, dict) else crudos
            turn = [e for e in (lista or []) if _entrada_valida(e)]
            if not turn:
                raise ValueError("respuesta sin servidores")
            servidores = turn + list(STUN_PUBLICO)
            _cache.update(servidores=servidores, hasta=ahora + CACHE_S)
            return list(servidores)
        except Exception as exc:  # la sala sigue funcionando solo con STUN
            logger.warning("sala: no se pudieron pedir credenciales TURN (%s)", type(exc).__name__)
            _cache.update(servidores=list(STUN_PUBLICO), hasta=ahora + REINTENTO_TRAS_FALLO_S)
            return list(STUN_PUBLICO)

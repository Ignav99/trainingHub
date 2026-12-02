"""Normas para convocar: quién puede subir a qué equipo.

Un jugador de otro equipo solo se puede llamar/convocar si:
- tiene marcada ``convocable_superior``,
- ambos equipos tienen ``nivel`` (1 = el más alto) y el destino NO es de nivel más bajo, y
- hay una regla origen -> destino definida en Gestión.
Su propio equipo siempre puede. Solo se exige con ``config.reglas_convocatoria`` encendido en la
organización; apagado (o sin la migración 097) todo funciona como antes.
"""

from __future__ import annotations

import logging
from typing import Iterable, Optional

logger = logging.getLogger(__name__)

CLAVE_CONFIG = "reglas_convocatoria"
DETALLE_SIN_REGLA = "Las normas del club no permiten que este equipo convoque a este jugador."

Niveles = dict
Pares = set


def _filas(respuesta) -> list[dict]:
    return list(getattr(respuesta, "data", None) or [])


def reglas_activas(supabase, organizacion_id) -> bool:
    if not organizacion_id:
        return False
    try:
        rows = _filas(
            supabase.table("organizaciones").select("config").eq("id", str(organizacion_id)).limit(1).execute()
        )
    except Exception:
        logger.warning("No se pudo leer la config de la organización %s", organizacion_id, exc_info=True)
        return False
    config = (rows[0].get("config") if rows else None) or {}
    return bool(config.get(CLAVE_CONFIG))


def cargar_reglas(supabase, organizacion_id) -> Optional[tuple[Niveles, Pares]]:
    """(niveles por equipo, pares origen->destino). ``None`` si no se pueden leer (no se bloquea a nadie)."""
    try:
        equipos = _filas(
            supabase.table("equipos").select("id, nivel").eq("organizacion_id", str(organizacion_id)).execute()
        )
        pares = _filas(
            supabase.table("reglas_convocatoria").select("equipo_origen_id, equipo_destino_id")
            .eq("organizacion_id", str(organizacion_id)).execute()
        )
    except Exception:
        logger.warning("No se pudieron leer las normas de convocatoria de %s", organizacion_id, exc_info=True)
        return None
    niveles = {str(e["id"]): e.get("nivel") for e in equipos}
    return niveles, {(str(p["equipo_origen_id"]), str(p["equipo_destino_id"])) for p in pares}


def nivel_valido_para_subir(nivel_origen: Optional[int], nivel_destino: Optional[int]) -> bool:
    """Nunca se baja: el destino tiene el mismo nivel o uno más alto (número menor)."""
    return nivel_origen is not None and nivel_destino is not None and nivel_destino <= nivel_origen


def puede_subir(jugador: dict, destino_id, niveles: Niveles, pares: Pares) -> bool:
    origen = str(jugador.get("equipo_id"))
    destino = str(destino_id)
    if origen == destino:
        return True
    if not jugador.get("convocable_superior"):
        return False
    if not nivel_valido_para_subir(niveles.get(origen), niveles.get(destino)):
        return False
    return (origen, destino) in pares


def equipos_a_los_que_puede_subir(jugador: dict, equipos_ids: Iterable, niveles: Niveles, pares: Pares) -> list[str]:
    return [str(e) for e in equipos_ids if puede_subir(jugador, e, niveles, pares)]


def hay_que_exigir(supabase, organizacion_id) -> Optional[tuple[Niveles, Pares]]:
    """Las normas cargadas si hay que aplicarlas; ``None`` si no se exigen (o no se pueden leer)."""
    if not reglas_activas(supabase, organizacion_id):
        return None
    return cargar_reglas(supabase, organizacion_id)

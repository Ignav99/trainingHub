"""Ámbito estadístico: competición real vs amistosos.

Los amistosos se pueden consultar (minutos, lo ocurrido en el partido),
pero no entran en resultados ni en agregados de competición salvo que
el usuario pida explícitamente «amistosos» o «todos».
"""

from __future__ import annotations

from typing import Any, Iterable, Optional

AMBITO_COMPETICION = "competicion"
AMBITO_AMISTOSOS = "amistosos"
AMBITO_TODOS = "todos"

AMBITOS = (AMBITO_COMPETICION, AMBITO_AMISTOSOS, AMBITO_TODOS)

COMPETICIONES_OFICIALES = frozenset({"liga", "copa", "torneo"})
COMPETICION_AMISTOSO = "amistoso"

AMBITO_LABELS = {
    AMBITO_COMPETICION: "Solo competición",
    AMBITO_AMISTOSOS: "Solo amistosos",
    AMBITO_TODOS: "Competición y amistosos",
}


def normalize_ambito(raw: Optional[str]) -> str:
    value = (raw or AMBITO_COMPETICION).strip().lower()
    if value in ("oficial", "oficiales", "liga"):
        return AMBITO_COMPETICION
    if value in ("amistoso", "friendly", "friendlies"):
        return AMBITO_AMISTOSOS
    if value in ("conjunto", "conjunta", "all", "ambos"):
        return AMBITO_TODOS
    if value in AMBITOS:
        return value
    return AMBITO_COMPETICION


def competicion_de(row: Any) -> Optional[str]:
    if not isinstance(row, dict):
        return None
    raw = row.get("competicion")
    if raw:
        return str(raw)
    nested = row.get("partidos")
    if isinstance(nested, dict) and nested.get("competicion"):
        return str(nested["competicion"])
    return None


def es_oficial(competicion: Optional[str]) -> bool:
    return (competicion or "") in COMPETICIONES_OFICIALES


def es_amistoso(competicion: Optional[str]) -> bool:
    return (competicion or "") == COMPETICION_AMISTOSO


def en_ambito(competicion: Optional[str], ambito: str) -> bool:
    ambito = normalize_ambito(ambito)
    if ambito == AMBITO_TODOS:
        return True
    if ambito == AMBITO_AMISTOSOS:
        return es_amistoso(competicion)
    return es_oficial(competicion)


def filtrar_por_ambito(rows: Iterable[Any], ambito: str) -> list:
    return [r for r in rows if en_ambito(competicion_de(r), ambito)]


def cuenta_titular_suplente(convocatorias: Iterable[Any]) -> tuple[int, int]:
    """Titularidades y suplencias de quien fue convocado.

    El once sale del informe del partido (`titular`). El resto de la
    convocatoria es suplente y cuenta igual, aunque no haya jugado
    minutos: el portero del banquillo no entra y aun así es suplente.
    """
    titularidades = 0
    suplencias = 0
    for row in convocatorias:
        if not isinstance(row, dict):
            continue
        if row.get("titular"):
            titularidades += 1
        else:
            suplencias += 1
    return titularidades, suplencias


def rendimiento_reciente(convocatorias: Iterable[Any], limite: int = 5) -> tuple[Optional[float], int]:
    """Media de las últimas notas de partido (1-10) en las que jugó minutos.

    El orden lo trae quien llama: el partido más reciente primero. Sin minutos
    o sin nota no cuenta. Una sola nota no basta para decir cómo rinde.
    """
    notas: list[float] = []
    tope = max(1, limite)
    for row in convocatorias:
        if not isinstance(row, dict):
            continue
        if (row.get("minutos_jugados") or 0) <= 0:
            continue
        nota = row.get("rendimiento_media")
        if nota is None:
            continue
        notas.append(float(nota))
        if len(notas) >= tope:
            break
    if not notas:
        return None, 0
    return round(sum(notas) / len(notas), 2), len(notas)


UMBRAL_TENDENCIA = 0.5  # puntos de nota: por debajo de esto se considera "igual"


def tendencia_rendimiento(convocatorias: Iterable[Any]) -> Optional[str]:
    """Hacia dónde va su rendimiento: ``sube``, ``baja`` o ``igual``.

    Compara la media de sus 2 últimas notas con la de las 3 anteriores (el partido más reciente
    primero, como en ``rendimiento_reciente``). Hacen falta al menos 3 notas: con menos no hay
    "antes" con el que comparar y se devuelve ``None``.
    """
    notas: list[float] = []
    for row in convocatorias:
        if not isinstance(row, dict) or (row.get("minutos_jugados") or 0) <= 0:
            continue
        nota = row.get("rendimiento_media")
        if nota is None:
            continue
        notas.append(float(nota))
        if len(notas) >= 5:
            break
    if len(notas) < 3:
        return None
    reciente = sum(notas[:2]) / 2
    anterior = notas[2:]
    diferencia = reciente - sum(anterior) / len(anterior)
    if diferencia >= UMBRAL_TENDENCIA:
        return "sube"
    if diferencia <= -UMBRAL_TENDENCIA:
        return "baja"
    return "igual"


def tarjetas_por_jugador(convocatorias: Iterable[Any], ambito: str) -> dict[str, dict[str, int]]:
    """Amarillas/rojas de convocatorias filtradas por ámbito (amistosos fuera por defecto)."""
    tarjetas_map: dict[str, dict[str, int]] = {}
    for c in filtrar_por_ambito(convocatorias, ambito):
        if not isinstance(c, dict):
            continue
        jid = c.get("jugador_id")
        if not jid:
            continue
        bucket = tarjetas_map.setdefault(jid, {"amarillas": 0, "rojas": 0})
        if c.get("tarjeta_amarilla"):
            bucket["amarillas"] += 1
        if c.get("tarjeta_roja"):
            bucket["rojas"] += 1
    return tarjetas_map

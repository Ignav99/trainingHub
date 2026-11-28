"""Temporadas del club y pertenencia de cada jugador a un equipo por temporada.

jugadores.equipo_id = equipo principal ACTUAL. jugador_equipo_temporada guarda el
historial: una fila por paso por un equipo, con fecha_alta/fecha_baja y una sola
abierta por jugador. Nada se borra: cerrar es poner fecha_baja.
Si la migración 094 no está aplicada, todo degrada sin romper (devuelve None o la
plantilla actual).
"""

from __future__ import annotations

import logging
import re
from datetime import date
from typing import Iterable, Optional

from app.services.acceso_jugador import filas

logger = logging.getLogger(__name__)

SIN_TEMPORADA = "Sin temporada"
_ANIO = re.compile(r"^\s*([1-9][0-9]{3})")
# '2025-2026', '2025/2026', '2025-26', '2025/26' -> '2025/26'. Misma regla que
# public.th_nombre_temporada() en la migración 094: si cambias una, cambia la otra.
_RANGO = re.compile(r"^([0-9]{4})\s*[-/]\s*([0-9]{2}|[0-9]{4})$")
_TABLA = "jugador_equipo_temporada"


def nombre_temporada(valor: Optional[str]) -> str:
    limpio = (valor or "").strip(" ")
    if not limpio:
        return SIN_TEMPORADA
    rango = _RANGO.fullmatch(limpio)
    if rango:
        anio, fin = int(rango.group(1)), rango.group(2)
        siguiente = (anio + 1) % 100 if len(fin) == 2 else anio + 1
        if int(fin) == siguiente:
            return f"{rango.group(1)}/{(anio + 1) % 100:02d}"
    return limpio[:20]


def fechas_temporada(nombre: str) -> tuple[Optional[date], Optional[date]]:
    coincide = _ANIO.match(nombre or "")
    if not coincide:
        return None, None
    anio = int(coincide.group(1))
    return date(anio, 7, 1), date(anio + 1, 6, 30)


def asegurar_temporada(supabase, organizacion_id, nombre) -> Optional[dict]:
    nombre = nombre_temporada(nombre)
    try:
        existentes = filas(
            supabase.table("temporadas").select("*")
            .eq("organizacion_id", str(organizacion_id)).eq("nombre", nombre).limit(1).execute()
        )
        if existentes:
            return existentes[0]
        inicio, fin = fechas_temporada(nombre)
        creadas = filas(supabase.table("temporadas").insert({
            "organizacion_id": str(organizacion_id),
            "nombre": nombre,
            "fecha_inicio": inicio.isoformat() if inicio else None,
            "fecha_fin": fin.isoformat() if fin else None,
            "activa": False,
        }).execute())
        return creadas[0] if creadas else None
    except Exception:
        logger.warning("temporadas no disponible (¿migración 094?)", exc_info=True)
        return None


def activar_si_mas_reciente(supabase, organizacion_id, temporada: dict) -> None:
    org = str(organizacion_id)
    try:
        activas = filas(supabase.table("temporadas").select("*").eq("organizacion_id", org).eq("activa", True).execute())
        actual = activas[0] if activas else None
        if actual and str(actual["id"]) == str(temporada["id"]):
            return
        if actual and str(actual.get("fecha_inicio") or "") >= str(temporada.get("fecha_inicio") or ""):
            return
        supabase.table("temporadas").update({"activa": False}).eq("organizacion_id", org).eq("activa", True).execute()
        supabase.table("temporadas").update({"activa": True}).eq("id", str(temporada["id"])).execute()
    except Exception:
        logger.warning("No se pudo activar la temporada %s", temporada.get("id"), exc_info=True)


def _temporada_de_equipo(supabase, organizacion_id, equipo: dict) -> Optional[str]:
    if equipo.get("temporada_id"):
        return str(equipo["temporada_id"])
    temporada = asegurar_temporada(supabase, organizacion_id, equipo.get("temporada"))
    return str(temporada["id"]) if temporada else None


def _cerrar_fila(supabase, fila: dict, hoy: date) -> None:
    alta = str(fila.get("fecha_alta") or hoy.isoformat())[:10]
    cierre = max(hoy.isoformat(), alta)
    supabase.table(_TABLA).update({"fecha_baja": cierre}).eq("id", fila["id"]).execute()


def sincronizar_pertenencia(supabase, *, organizacion_id, jugador_id, equipo: dict, dorsal=None, hoy: date) -> Optional[dict]:
    """Deja al jugador con una única pertenencia principal abierta: la de ``equipo``."""
    temporada_id = _temporada_de_equipo(supabase, organizacion_id, equipo)
    if not temporada_id:
        return None
    try:
        abiertas = filas(
            supabase.table(_TABLA).select("*").eq("jugador_id", str(jugador_id))
            .eq("rol", "principal").is_("fecha_baja", "null").execute()
        )
        for fila in abiertas:
            if str(fila.get("equipo_id")) == str(equipo["id"]):
                return fila
        for fila in abiertas:
            _cerrar_fila(supabase, fila, hoy)
        creadas = filas(supabase.table(_TABLA).insert({
            "jugador_id": str(jugador_id),
            "equipo_id": str(equipo["id"]),
            "temporada_id": temporada_id,
            "rol": "principal",
            "dorsal": dorsal,
            "categoria": equipo.get("categoria"),
            "fecha_alta": hoy.isoformat(),
            "fecha_baja": None,
        }).execute())
        return creadas[0] if creadas else None
    except Exception:
        logger.warning("No se pudo registrar la pertenencia de %s", jugador_id, exc_info=True)
        return None


def cerrar_plantilla(supabase, equipo_id, hoy: date) -> int:
    try:
        abiertas = filas(
            supabase.table(_TABLA).select("*").eq("equipo_id", str(equipo_id)).is_("fecha_baja", "null").execute()
        )
        for fila in abiertas:
            _cerrar_fila(supabase, fila, hoy)
        return len(abiertas)
    except Exception:
        logger.warning("No se pudo cerrar la plantilla de %s", equipo_id, exc_info=True)
        return 0


def traspasar_temporada(supabase, *, organizacion_id, equipo_anterior_id, equipo_nuevo: dict,
                        continuan: Iterable, promociones: Iterable[tuple], hoy: date) -> dict:
    """Cierra la plantilla que termina y abre la nueva pertenencia de quien sigue o sube."""
    anterior = str(equipo_anterior_id)
    nuevo_id = str(equipo_nuevo["id"])
    destino_por_jugador = {str(j): nuevo_id for j in continuan}
    for jugador_id, equipo_id in promociones:
        destino_por_jugador[str(jugador_id)] = str(equipo_id)

    cerrar_plantilla(supabase, anterior, hoy)
    if not destino_por_jugador:
        return {"movidos": 0, "promocionados": 0}

    propios = {
        str(j["id"]): j
        for j in filas(
            supabase.table("jugadores").select("id, dorsal, equipo_id")
            .eq("equipo_id", anterior).in_("id", list(destino_por_jugador)).execute()
        )
    }
    destinos = {
        str(e["id"]): e
        for e in filas(
            supabase.table("equipos").select("*").eq("organizacion_id", str(organizacion_id))
            .in_("id", sorted(set(destino_por_jugador.values()))).execute()
        )
    }

    movidos = promocionados = 0
    for jugador_id, destino_id in destino_por_jugador.items():
        if jugador_id not in propios or destino_id not in destinos or destino_id == anterior:
            continue
        supabase.table("jugadores").update({"equipo_id": destino_id}).eq("id", jugador_id).execute()
        sincronizar_pertenencia(
            supabase, organizacion_id=organizacion_id, jugador_id=jugador_id,
            equipo=destinos[destino_id], dorsal=propios[jugador_id].get("dorsal"), hoy=hoy,
        )
        if destino_id == nuevo_id:
            movidos += 1
        else:
            promocionados += 1
    return {"movidos": movidos, "promocionados": promocionados}


def plantilla_temporada(supabase, equipo_id) -> list[dict]:
    """Todos los que pasaron por el equipo (también los que ya no siguen)."""
    try:
        pertenencias = filas(
            supabase.table(_TABLA).select("*").eq("equipo_id", str(equipo_id)).order("fecha_alta").execute()
        )
    except Exception:
        logger.warning("jugador_equipo_temporada no disponible (¿migración 094?)", exc_info=True)
        pertenencias = [
            {"jugador_id": j["id"], "dorsal": j.get("dorsal"), "categoria": None,
             "temporada_id": None, "fecha_alta": None, "fecha_baja": None}
            for j in filas(supabase.table("jugadores").select("*").eq("equipo_id", str(equipo_id)).execute())
        ]
    ids = sorted({str(p["jugador_id"]) for p in pertenencias})
    jugadores = {}
    if ids:
        jugadores = {
            str(j["id"]): j
            for j in filas(
                supabase.table("jugadores")
                .select("id, nombre, apellidos, apodo, foto_url, posicion_principal, equipo_id")
                .in_("id", ids).execute()
            )
        }
    salida = []
    for p in pertenencias:
        j = jugadores.get(str(p["jugador_id"]), {})
        salida.append({
            "jugador_id": str(p["jugador_id"]),
            "nombre": j.get("nombre"),
            "apellidos": j.get("apellidos"),
            "apodo": j.get("apodo"),
            "foto_url": j.get("foto_url"),
            "posicion_principal": j.get("posicion_principal"),
            "dorsal": p.get("dorsal"),
            "categoria": p.get("categoria"),
            "temporada_id": p.get("temporada_id"),
            "fecha_alta": p.get("fecha_alta"),
            "fecha_baja": p.get("fecha_baja"),
            "equipo_actual_id": j.get("equipo_id"),
        })
    salida.sort(key=lambda f: ((f["apellidos"] or "").lower(), (f["nombre"] or "").lower()))
    return salida

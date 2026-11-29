"""Trayectoria de un jugador en el club: equipos por temporada, llamamientos, lesiones
(resumen sin diagnóstico, tratamiento ni medicación), valoraciones y números por temporada.

Quien llama ya comprobó la lectura (exigir_lectura). Solo se enseñan equipos de la
organización. Si falta una tabla (migración 094 sin aplicar), esa parte sale vacía.
"""

from __future__ import annotations

import logging
from datetime import date
from typing import Callable, Optional

from app.services.acceso_jugador import filas

logger = logging.getLogger(__name__)


def _leer(consulta: Callable[[], object], que: str) -> list[dict]:
    try:
        return filas(consulta())
    except Exception:
        logger.warning("historial-club: %s no disponible", que, exc_info=True)
        return []


def _dia(valor) -> Optional[date]:
    if not valor:
        return None
    try:
        return date.fromisoformat(str(valor)[:10])
    except ValueError:
        return None


def temporada_por_fecha(dia: date) -> str:
    """Temporada de fútbol: de julio a junio (misma regla que fechas_temporada)."""
    anio = dia.year if dia.month >= 7 else dia.year - 1
    return f"{anio}/{(anio + 1) % 100:02d}"


def _temporada_de(dia: date, temporadas: list[dict]) -> str:
    for t in temporadas:
        ini, fin = _dia(t.get("fecha_inicio")), _dia(t.get("fecha_fin"))
        if ini and fin and ini <= dia <= fin and t.get("nombre"):
            return t["nombre"]
    return temporada_por_fecha(dia)


def _resumen(e: Optional[dict]) -> Optional[dict]:
    if not e:
        return None
    return {"id": e["id"], "nombre": e.get("nombre"), "categoria": e.get("categoria"),
            "temporada": e.get("temporada"), "activo": e.get("activo")}


def historial_club(supabase, organizacion_id, jugador: dict, *, incluir_clinico: bool = False) -> dict:
    """``incluir_clinico``: lesiones y valoraciones solo si quien llama tiene lectura clínica
    (MEDICAL_READ / MEDICAL_READ_SUMMARY, directiva deportiva o superadmin). Si no, salen vacías."""
    org = str(organizacion_id)
    jid = str(jugador["id"])

    equipos = {
        str(e["id"]): e for e in _leer(
            lambda: supabase.table("equipos").select("id, nombre, categoria, temporada, activo, temporada_id")
            .eq("organizacion_id", org).execute(), "equipos",
        )
    }
    temporadas = _leer(
        lambda: supabase.table("temporadas").select("id, nombre, fecha_inicio, fecha_fin")
        .eq("organizacion_id", org).execute(), "temporadas",
    )
    nombre_temporada_por_id = {str(t["id"]): t.get("nombre") for t in temporadas}

    pertenencias = _leer(
        lambda: supabase.table("jugador_equipo_temporada").select("*")
        .eq("jugador_id", jid).order("fecha_alta").execute(), "jugador_equipo_temporada",
    )
    if not pertenencias and jugador.get("equipo_id"):
        actual = equipos.get(str(jugador["equipo_id"]), {})
        pertenencias = [{
            "equipo_id": jugador["equipo_id"], "temporada_id": actual.get("temporada_id"), "rol": "principal",
            "dorsal": jugador.get("dorsal"), "categoria": actual.get("categoria"), "fecha_alta": None, "fecha_baja": None,
        }]
    salida_pertenencias = []
    for p in pertenencias:
        e = equipos.get(str(p.get("equipo_id")))
        if e is None:  # equipo de otro club: nunca se enseña
            continue
        salida_pertenencias.append({
            "equipo": _resumen(e),
            "temporada": nombre_temporada_por_id.get(str(p.get("temporada_id"))) or e.get("temporada"),
            "rol": p.get("rol"),
            "dorsal": p.get("dorsal"),
            "categoria": p.get("categoria") or e.get("categoria"),
            "fecha_alta": p.get("fecha_alta"),
            "fecha_baja": p.get("fecha_baja"),
        })

    llamamientos = _leer(
        lambda: supabase.table("llamamientos_jugador").select("*").eq("jugador_id", jid)
        .eq("organizacion_id", org).order("fecha_desde", desc=True).execute(), "llamamientos_jugador",
    )
    salida_llamamientos = [{
        "id": str(l["id"]), "estado": l["estado"], "tipo": l["tipo"],
        "fecha_desde": l["fecha_desde"], "fecha_hasta": l["fecha_hasta"], "motivo": l.get("motivo"),
        "equipo_origen": _resumen(equipos.get(str(l.get("equipo_origen_id")))),
        "equipo_destino": _resumen(equipos.get(str(l.get("equipo_destino_id")))),
    } for l in llamamientos]

    # Resumen médico: nunca diagnóstico, tratamiento ni medicación.
    registros = [] if not incluir_clinico else _leer(
        lambda: supabase.table("registros_medicos").select("id, equipo_id, tipo, estado, fecha_inicio, fecha_alta")
        .eq("jugador_id", jid).order("fecha_inicio", desc=True).execute(), "registros_medicos",
    )
    salida_lesiones = [{
        "id": str(r["id"]), "tipo": r.get("tipo") or "otro", "estado": r.get("estado"),
        "fecha_inicio": r.get("fecha_inicio"), "fecha_alta": r.get("fecha_alta"),
        "equipo": _resumen(equipos.get(str(r.get("equipo_id")))),
    } for r in registros if r.get("fecha_inicio") and (not r.get("equipo_id") or str(r["equipo_id"]) in equipos)]

    evaluaciones = [] if not incluir_clinico else _leer(
        lambda: supabase.table("jugador_evaluaciones").select("id, bloque, fecha")
        .eq("jugador_id", jid).order("fecha", desc=True).execute(), "jugador_evaluaciones",
    )
    salida_evaluaciones = [{"id": str(e["id"]), "bloque": e.get("bloque"), "fecha": e.get("fecha")} for e in evaluaciones]

    convocatorias = _leer(
        lambda: supabase.table("convocatorias").select("partido_id, titular, minutos_jugados, goles, asistencias")
        .eq("jugador_id", jid).execute(), "convocatorias",
    )
    partido_ids = sorted({str(c["partido_id"]) for c in convocatorias if c.get("partido_id")})
    partidos = {
        str(p["id"]): p for p in _leer(
            lambda: supabase.table("partidos").select("id, fecha, equipo_id").in_("id", partido_ids).execute(), "partidos",
        )
    } if partido_ids else {}
    numeros: dict[str, dict] = {}
    for c in convocatorias:
        partido = partidos.get(str(c.get("partido_id")))
        dia = _dia(partido.get("fecha")) if partido else None
        if not dia or str(partido.get("equipo_id")) not in equipos:
            continue
        nombre = _temporada_de(dia, temporadas)
        n = numeros.setdefault(nombre, {"temporada": nombre, "convocatorias": 0, "titularidades": 0,
                                        "minutos": 0, "goles": 0, "asistencias": 0})
        n["convocatorias"] += 1
        n["titularidades"] += 1 if c.get("titular") else 0
        n["minutos"] += int(c.get("minutos_jugados") or 0)
        n["goles"] += int(c.get("goles") or 0)
        n["asistencias"] += int(c.get("asistencias") or 0)

    return {
        "jugador_id": jid,
        "equipo_principal": _resumen(equipos.get(str(jugador.get("equipo_id")))),
        "pertenencias": salida_pertenencias,
        "llamamientos": salida_llamamientos,
        "lesiones": salida_lesiones,
        "evaluaciones": salida_evaluaciones,
        "temporadas": sorted(numeros.values(), key=lambda n: n["temporada"], reverse=True),
    }

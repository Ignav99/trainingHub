"""Base de jugadores del club: búsqueda para cualquier staff con campos mínimos.

No devuelve datos clínicos, notas ni fecha de nacimiento completa. Para ver la ficha
hace falta un llamamiento aceptado (ver acceso_jugador).
"""

from __future__ import annotations

import unicodedata
from datetime import date
from typing import Optional

from fastapi import HTTPException, status

from app.services import reglas_convocatoria
from app.services.acceso_jugador import equipos_staff, filas
from app.services.jugador_tipo import resolve_tipo_jugador

_CAMPOS = (
    "id, nombre, apellidos, apodo, foto_url, dorsal, posicion_principal, fecha_nacimiento, "
    "tipo_jugador, es_invitado, estado, disponibilidad, equipo_id, convocable_superior"
)


def _normalizar(texto: Optional[str]) -> str:
    plano = unicodedata.normalize("NFKD", texto or "")
    return "".join(c for c in plano if not unicodedata.combining(c)).lower().strip()


def _anio(fecha) -> Optional[int]:
    try:
        return int(str(fecha)[:4]) if fecha else None
    except ValueError:
        return None


def base_jugadores(supabase, auth, *, busqueda: Optional[str] = None, equipo_id: Optional[str] = None,
                   posicion: Optional[str] = None, page: int = 1, limit: int = 50, hoy: date) -> dict:
    org = str(auth.organizacion_id)
    equipos = {
        str(e["id"]): e for e in filas(
            supabase.table("equipos").select("id, nombre, categoria, temporada, activo, organizacion_id")
            .eq("organizacion_id", org).execute()
        )
    }
    if equipo_id and str(equipo_id) not in equipos:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Equipo no encontrado")
    if not equipos:
        return {"data": [], "total": 0, "page": page, "limit": limit}

    jugadores = filas(supabase.table("jugadores").select(_CAMPOS).in_("equipo_id", sorted(equipos)).execute())
    if equipo_id:
        jugadores = [j for j in jugadores if str(j.get("equipo_id")) == str(equipo_id)]
    if posicion:
        jugadores = [j for j in jugadores if j.get("posicion_principal") == posicion]
    texto = _normalizar(busqueda)
    if texto:
        jugadores = [
            j for j in jugadores
            if texto in _normalizar(f"{j.get('nombre') or ''} {j.get('apellidos') or ''} {j.get('apodo') or ''}")
        ]
    # Normas del club: con ellas activas, a quien tiene equipo solo se le ofrece lo que sus equipos pueden convocar.
    mis_equipos = equipos_staff(supabase, auth.user_id)
    normas = reglas_convocatoria.hay_que_exigir(supabase, auth.organizacion_id) if mis_equipos else None
    convocable_para: dict[str, list[str]] = {}
    if normas is not None:
        visibles = []
        for j in jugadores:
            destinos = reglas_convocatoria.equipos_a_los_que_puede_subir(j, mis_equipos, *normas)
            if destinos:
                convocable_para[str(j["id"])] = destinos
                visibles.append(j)
        jugadores = visibles
    jugadores.sort(key=lambda j: (_normalizar(j.get("apellidos")), _normalizar(j.get("nombre"))))
    total = len(jugadores)
    pagina = jugadores[(page - 1) * limit: page * limit]

    llamados: dict[str, dict] = {}
    if mis_equipos and pagina:
        try:
            rows = filas(
                supabase.table("llamamientos_jugador")
                .select("id, jugador_id, estado, tipo, fecha_desde, fecha_hasta, equipo_destino_id")
                .in_("jugador_id", [str(j["id"]) for j in pagina])
                .in_("equipo_destino_id", sorted(mis_equipos))
                .in_("estado", ["pendiente", "aceptado"])
                .gte("fecha_hasta", hoy.isoformat()).execute()
            )
        except Exception:
            rows = []
        for r in rows:
            previo = llamados.get(str(r["jugador_id"]))
            if previo is None or (previo["estado"] == "pendiente" and r["estado"] == "aceptado"):
                llamados[str(r["jugador_id"])] = r

    data = []
    for j in pagina:
        equipo = equipos[str(j["equipo_id"])]
        ll = llamados.get(str(j["id"]))
        data.append({
            "id": j["id"],
            "nombre": j.get("nombre"),
            "apellidos": j.get("apellidos"),
            "apodo": j.get("apodo"),
            "foto_url": j.get("foto_url"),
            "dorsal": j.get("dorsal"),
            "posicion_principal": j.get("posicion_principal"),
            "anio_nacimiento": _anio(j.get("fecha_nacimiento")),
            "tipo_jugador": resolve_tipo_jugador(j),
            "disponible": (j.get("estado") or "activo") == "activo" and (j.get("disponibilidad") or "pleno") == "pleno",
            "equipo": {"id": equipo["id"], "nombre": equipo.get("nombre"), "categoria": equipo.get("categoria"),
                       "temporada": equipo.get("temporada"), "activo": equipo.get("activo")},
            "es_de_mi_equipo": str(j["equipo_id"]) in mis_equipos,
            "llamamiento": {k: ll[k] for k in ("id", "estado", "tipo", "fecha_desde", "fecha_hasta")} if ll else None,
            "convocable_para": convocable_para.get(str(j["id"])) if normas is not None else None,
        })
    return {"data": data, "total": total, "page": page, "limit": limit}

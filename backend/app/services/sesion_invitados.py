"""Invitados externos de una sesión (migración 096).

Un invitado externo es SOLO un nombre (y posición opcional) dentro de una sesión: no tiene ficha,
ni carga, ni historial, y no vive en ``jugadores``. Si se usa en otra sesión se vuelve a crear.
Las filas antiguas de ``jugadores`` con ``tipo_jugador = 'invitado'`` no se tocan.

Sin la migración 096 las rutas de alta y borrado responden 503 y la lectura devuelve ``None``
(la sesión se sirve como antes, sin ``invitados_externos``).
"""

from __future__ import annotations

from typing import Optional

from fastapi import HTTPException

from app.services.supabase_schema import is_missing_column_error

TABLA = "sesion_invitados"
MSG_SIN_096 = "Falta aplicar la migración 096 (invitados externos de sesión)"
MAX_INVITADOS_POR_SESION = 30
MAX_NOMBRE = 80
MAX_POSICION = 40
CAMPOS = "id, sesion_id, nombre, posicion, created_at"


def limpiar_texto(valor: Optional[str], maximo: int) -> Optional[str]:
    """Colapsa espacios; ``None`` si queda vacío; recorta al máximo."""
    texto = " ".join(str(valor or "").split())
    return texto[:maximo] or None


def _publico(fila: dict) -> dict:
    return {
        "id": str(fila.get("id")),
        "sesion_id": str(fila.get("sesion_id")),
        "nombre": fila.get("nombre"),
        "posicion": fila.get("posicion"),
        "created_at": fila.get("created_at"),
    }


def listar(supabase, sesion_id, organizacion_id) -> Optional[list[dict]]:
    """Invitados externos de la sesión, o ``None`` si la 096 no está aplicada."""
    try:
        res = (
            supabase.table(TABLA).select(CAMPOS)
            .eq("sesion_id", str(sesion_id)).eq("organizacion_id", str(organizacion_id))
            .order("created_at").execute()
        )
    except Exception as exc:
        if is_missing_column_error(exc):
            return None
        raise
    return [_publico(f) for f in (res.data if res and res.data else [])]


def crear(supabase, sesion_id, organizacion_id, creado_por, nombre: str, posicion: Optional[str]) -> dict:
    try:
        existentes = (
            supabase.table(TABLA).select("id")
            .eq("sesion_id", str(sesion_id)).eq("organizacion_id", str(organizacion_id)).execute()
        )
        if len(existentes.data if existentes and existentes.data else []) >= MAX_INVITADOS_POR_SESION:
            raise HTTPException(
                status_code=400,
                detail=f"Una sesión admite como máximo {MAX_INVITADOS_POR_SESION} invitados externos",
            )
        res = supabase.table(TABLA).insert({
            "sesion_id": str(sesion_id),
            "organizacion_id": str(organizacion_id),
            "nombre": nombre,
            "posicion": posicion,
            "creado_por": str(creado_por) if creado_por else None,
        }).execute()
    except HTTPException:
        raise
    except Exception as exc:
        if is_missing_column_error(exc):
            raise HTTPException(status_code=503, detail=MSG_SIN_096) from exc
        raise
    if not res or not res.data:
        raise HTTPException(status_code=400, detail="Error al crear el invitado")
    return _publico(res.data[0])


def borrar(supabase, sesion_id, organizacion_id, invitado_id) -> dict:
    """Borra un invitado de ESA sesión y de ESA organización; 404 si no existe."""
    filtros = {
        "id": str(invitado_id),
        "sesion_id": str(sesion_id),
        "organizacion_id": str(organizacion_id),
    }
    try:
        res = supabase.table(TABLA).select(CAMPOS).match(filtros).execute()
        fila = (res.data or [None])[0] if res else None
        if not fila:
            raise HTTPException(status_code=404, detail="Invitado no encontrado")
        supabase.table(TABLA).delete().match(filtros).execute()
    except HTTPException:
        raise
    except Exception as exc:
        if is_missing_column_error(exc):
            raise HTTPException(status_code=503, detail=MSG_SIN_096) from exc
        raise
    return _publico(fila)

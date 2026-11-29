"""Auditoría de lecturas clínicas de la directiva deportiva (RGPD art. 9).

La directiva lee la ficha clínica completa de los jugadores de su club sin ser del cuerpo
técnico. Cada lectura deja una fila ``ver_datos_medicos`` en ``audit_log`` (también si no
hay registros); las rutas de ``registros_medicos`` además escriben ``accesos_medicos_log``
por registro, como ya hacía el módulo médico.
"""

from __future__ import annotations

from typing import Optional

from app.security.permissions import ROLES_DIRECTIVA_DEPORTIVA
from app.services.acceso_jugador import auditar, rol_de

ACCION_LECTURA_CLINICA = "ver_datos_medicos"
MOTIVO_DIRECTIVA = "directiva_club"


def es_directiva_deportiva(auth) -> bool:
    return rol_de(auth) in ROLES_DIRECTIVA_DEPORTIVA


def auditar_lectura_clinica(
    supabase, auth, *, entidad_tipo: str, entidad_id, jugador_id=None, equipo_id=None,
    registros: Optional[int] = None,
) -> None:
    """Deja constancia de una lectura clínica de la directiva. Para el resto de roles no hace nada."""
    if not es_directiva_deportiva(auth):
        return
    datos = {"motivo": MOTIVO_DIRECTIVA, "rol": rol_de(auth)}
    if jugador_id:
        datos["jugador_id"] = str(jugador_id)
    if registros is not None:
        datos["registros"] = registros
    auditar(
        supabase, auth, accion=ACCION_LECTURA_CLINICA, entidad_tipo=entidad_tipo,
        entidad_id=entidad_id, datos=datos, equipo_id=equipo_id,
    )

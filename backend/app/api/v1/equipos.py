"""
TrainingHub Pro - Router de Equipos
"""

from datetime import date

from fastapi import APIRouter, HTTPException, Depends, status
from typing import Optional
from uuid import UUID

from app.models import (
    EquipoCreate,
    EquipoUpdate,
    EquipoResponse,
    EquipoListResponse,
    NuevaTemporadaRequest,
    NuevaTemporadaResponse,
)
from app.models.temporada import PlantillaTemporadaResponse
from app.database import get_supabase
from app.dependencies import require_permission, AuthContext
from app.security.permissions import DIRECTIVA_CIERRE_TEMPORADA, ROLES_DIRECTIVA_DEPORTIVA, Permission
from app.security.license_checker import LicenseChecker
from app.services.temporadas import (
    activar_si_mas_reciente,
    asegurar_temporada,
    nombre_temporada,
    plantilla_temporada,
    traspasar_temporada,
)

router = APIRouter()


@router.get("", response_model=EquipoListResponse)
def list_equipos(auth: AuthContext = Depends(require_permission(Permission.PLANTILLA_READ, directiva=DIRECTIVA_CIERRE_TEMPORADA))):
    """Lista los equipos del usuario (usuarios_equipos).

    El staff de un equipo (entrenador, delegado, fisio, etc.) unicamente ve los equipos a los que
    esta realmente asignado. La directiva deportiva ve TODOS los equipos activos del club, tengan
    o no cuerpo tecnico: asi puede dar de alta y mover jugadores en un equipo sin entrenador.
    """
    supabase = get_supabase()

    if auth.rol_organizacion in ROLES_DIRECTIVA_DEPORTIVA and auth.organizacion_id:
        todos = supabase.table("equipos").select("*").eq(
            "organizacion_id", auth.organizacion_id
        ).eq("activo", True).order("nombre").execute()
        return EquipoListResponse(data=todos.data or [], total=len(todos.data or []))

    membresias = (
        supabase.table("usuarios_equipos")
        .select("equipo_id")
        .eq("usuario_id", auth.user_id)
        .execute()
    )
    team_ids = [m["equipo_id"] for m in (membresias.data or [])]
    if not team_ids:
        return EquipoListResponse(data=[], total=0)

    response = supabase.table("equipos").select("*").eq(
        "organizacion_id", auth.organizacion_id
    ).eq("activo", True).in_("id", team_ids).execute()

    return EquipoListResponse(data=response.data, total=len(response.data))


@router.get("/{equipo_id}", response_model=EquipoResponse)
def get_equipo(equipo_id: UUID, auth: AuthContext = Depends(require_permission(Permission.PLANTILLA_READ, equipo_id_param="equipo_id"))):
    """Obtiene un equipo por ID."""
    supabase = get_supabase()
    response = supabase.table("equipos").select("*").eq("id", str(equipo_id)).eq(
        "organizacion_id", auth.organizacion_id
    ).limit(1).execute()

    if not response or not response.data:
        raise HTTPException(status_code=404, detail="Equipo no encontrado")

    return EquipoResponse(**response.data[0])


@router.post("", response_model=EquipoResponse, status_code=status.HTTP_201_CREATED)
def create_equipo(equipo: EquipoCreate, auth: AuthContext = Depends(require_permission(Permission.CONFIG_TEAM))):
    """Crea un nuevo equipo."""
    # Check team limit for the organization's plan
    allowed, msg = LicenseChecker.check_team_limit(auth.organizacion_id)
    if not allowed:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=msg)

    supabase = get_supabase()
    data = equipo.model_dump()
    # Always use auth context for organizacion_id
    data["organizacion_id"] = auth.organizacion_id

    response = supabase.table("equipos").insert(data).execute()
    return EquipoResponse(**response.data[0])


@router.put("/{equipo_id}", response_model=EquipoResponse)
def update_equipo(equipo_id: UUID, equipo: EquipoUpdate, auth: AuthContext = Depends(require_permission(Permission.CONFIG_TEAM, equipo_id_param="equipo_id"))):
    """Actualiza un equipo."""
    supabase = get_supabase()
    data = equipo.model_dump(exclude_unset=True)

    supabase.table("equipos").update(data).eq("id", str(equipo_id)).eq(
        "organizacion_id", auth.organizacion_id
    ).execute()
    response = supabase.table("equipos").select("*").eq("id", str(equipo_id)).eq(
        "organizacion_id", auth.organizacion_id
    ).limit(1).execute()

    if not response or not response.data:
        raise HTTPException(status_code=404, detail="Equipo no encontrado")

    return EquipoResponse(**response.data[0])


@router.delete("/{equipo_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_equipo(equipo_id: UUID, auth: AuthContext = Depends(require_permission(Permission.CONFIG_TEAM, equipo_id_param="equipo_id"))):
    """Desactiva un equipo."""
    supabase = get_supabase()
    supabase.table("equipos").update({"activo": False}).eq("id", str(equipo_id)).eq(
        "organizacion_id", auth.organizacion_id
    ).execute()
    return None


DETALLE_YA_CERRADO = (
    "Esta temporada ya se cerró o el cierre quedó a medias. Revisa Equipos y Jugadores antes de repetir."
)


@router.post("/{equipo_id}/nueva-temporada", response_model=NuevaTemporadaResponse, status_code=status.HTTP_201_CREATED)
def nueva_temporada(
    equipo_id: UUID,
    data: NuevaTemporadaRequest,
    auth: AuthContext = Depends(require_permission(
        Permission.CONFIG_TEAM, equipo_id_param="equipo_id", directiva=DIRECTIVA_CIERRE_TEMPORADA,
    )),
):
    """
    Crea la siguiente temporada de un equipo existente.

    Crea un equipo nuevo (mismo club, categoria, sistema y config) enlazado al anterior
    via temporada_anterior_id. La plantilla de la temporada que acaba se conserva en
    jugador_equipo_temporada: sus filas se cierran con fecha_baja, no se borran, asi
    que el equipo anterior sigue mostrando su plantilla (GET /{id}/plantilla-temporada).
    jugadores_continuan pasan al equipo nuevo; promociones, al equipo del club indicado
    (p. ej. suben de categoria). jugadores.equipo_id sigue siendo el equipo principal
    actual. Ningun historial (convocatorias, cargas, RPE, fichas medicas) se toca.
    """
    supabase = get_supabase()
    hoy = date.today()

    anterior = (
        supabase.table("equipos")
        .select("*")
        .eq("id", str(equipo_id))
        .eq("organizacion_id", auth.organizacion_id)
        .limit(1)
        .execute()
    )
    if not anterior or not anterior.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Equipo no encontrado")
    old = anterior.data[0]

    if nombre_temporada(old.get("temporada")) == nombre_temporada(data.temporada):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="La nueva temporada debe ser distinta de la actual")

    # Doble envío, cierre concurrente o cierre a medias: nunca un segundo equipo sucesor.
    if old.get("activo") is False:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=DETALLE_YA_CERRADO)
    sucesor = (
        supabase.table("equipos").select("id").eq("temporada_anterior_id", str(equipo_id))
        .eq("organizacion_id", auth.organizacion_id).limit(1).execute()
    )
    if sucesor and sucesor.data:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=DETALLE_YA_CERRADO)

    allowed, msg = LicenseChecker.check_team_limit(auth.organizacion_id)
    if not allowed:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=msg)

    # Reserva condicional (activo=true -> false): de dos cierres simultáneos solo uno la gana.
    reserva = (
        supabase.table("equipos").update({"activo": False}).eq("id", str(equipo_id))
        .eq("organizacion_id", auth.organizacion_id).eq("activo", True).execute()
    )
    if not reserva or not reserva.data:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=DETALLE_YA_CERRADO)
    progreso = {"creado": False}
    try:
        return _crear_temporada_siguiente(supabase, auth, equipo_id, data, old, hoy, progreso)
    except Exception:
        # Sin equipo nuevo creado, el anterior vuelve a estar activo. Si el insert llegó a
        # aplicarse (p. ej. timeout tardío), el sucesor bloquea el reintento con 409.
        if progreso["creado"]:
            raise
        supabase.table("equipos").update({"activo": True}).eq("id", str(equipo_id)).eq(
            "organizacion_id", auth.organizacion_id
        ).execute()
        raise


def _crear_temporada_siguiente(supabase, auth, equipo_id, data, old, hoy, progreso):
    temporada = asegurar_temporada(supabase, auth.organizacion_id, data.temporada)

    nuevo_data = {
        "organizacion_id": auth.organizacion_id,
        "nombre": data.nombre or old["nombre"],
        "categoria": old.get("categoria"),
        "temporada": data.temporada,
        "num_jugadores_plantilla": old.get("num_jugadores_plantilla", 22),
        "sistema_juego": old.get("sistema_juego", "1-4-3-3"),
        "config": old.get("config") or {},
        "temporada_anterior_id": str(equipo_id),
    }
    if temporada:
        nuevo_data["temporada_id"] = temporada["id"]
    try:
        nuevo_result = supabase.table("equipos").insert(nuevo_data).execute()
    except Exception as exc:
        # Sin migracion 094 la columna temporada_id no existe todavia. Cualquier otro error
        # (timeout, red...) se propaga: reintentar podría duplicar el equipo.
        if "temporada_id" not in nuevo_data or "temporada_id" not in str(exc):
            raise
        nuevo_data.pop("temporada_id", None)
        nuevo_result = supabase.table("equipos").insert(nuevo_data).execute()
    if not nuevo_result.data:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Error al crear la nueva temporada")
    nuevo = nuevo_result.data[0]
    progreso["creado"] = True

    resultado = traspasar_temporada(
        supabase,
        organizacion_id=auth.organizacion_id,
        equipo_anterior_id=str(equipo_id),
        equipo_nuevo=nuevo,
        continuan=data.jugadores_continuan,
        promociones=[(p.jugador_id, p.equipo_id) for p in data.promociones],
        hoy=hoy,
    )
    if temporada:
        activar_si_mas_reciente(supabase, auth.organizacion_id, temporada)

    return NuevaTemporadaResponse(
        equipo_anterior_id=equipo_id,
        equipo_nuevo=EquipoResponse(**nuevo),
        jugadores_movidos=resultado["movidos"],
        jugadores_promocionados=resultado["promocionados"],
        temporada_id=temporada["id"] if temporada else None,
    )


@router.get("/{equipo_id}/plantilla-temporada", response_model=PlantillaTemporadaResponse)
def get_plantilla_temporada(
    equipo_id: UUID,
    auth: AuthContext = Depends(require_permission(
        Permission.PLANTILLA_READ, equipo_id_param="equipo_id", directiva=DIRECTIVA_CIERRE_TEMPORADA,
    )),
):
    """Plantilla del equipo en su temporada, incluidos los que ya no siguen (fecha_baja)."""
    supabase = get_supabase()
    equipo = (
        supabase.table("equipos").select("id").eq("id", str(equipo_id))
        .eq("organizacion_id", auth.organizacion_id).limit(1).execute()
    )
    if not equipo or not equipo.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Equipo no encontrado")
    data = plantilla_temporada(supabase, str(equipo_id))
    return PlantillaTemporadaResponse(data=data, total=len(data))

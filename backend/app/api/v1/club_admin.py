"""
TrainingHub Pro - Club Admin Panel
Endpoints for club-level management: teams, staff, invitations, cross-team views.
Accessible by presidente, director_deportivo, secretario, admin, superadmin_plataforma.
"""

import hashlib
from concurrent.futures import ThreadPoolExecutor
import logging
import secrets
from datetime import date, datetime, timedelta, timezone
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.database import get_supabase
from app.dependencies import AuthContext, get_current_user, require_permission
from app.models import UsuarioResponse
from app.models.llamamiento import BaseJugadoresResponse
from app.models.usuario import EquipoDetalleResponse
from app.security.permissions import Permission
from app.services.base_jugadores import base_jugadores
from app.services.audit_service import log_action
from app.services.busqueda import limpiar_busqueda
from app.services import reglas_convocatoria as reglas
from app.services.temporadas import asegurar_temporada, nombre_temporada

logger = logging.getLogger(__name__)

router = APIRouter()


# ============ Dependency ============

CLUB_ADMIN_ROLES = {
    "administrador_club", "coordinador_club",
    "presidente", "director_deportivo", "secretario",
    "admin", "superadmin_plataforma",
}


async def require_club_admin(
    current_user: UsuarioResponse = Depends(get_current_user),
) -> UsuarioResponse:
    """Verifica que el usuario tiene rol de directiva del club."""
    if current_user.rol not in CLUB_ADMIN_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Acceso restringido a directiva del club.",
        )
    if not current_user.organizacion_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No perteneces a ninguna organizacion.",
        )
    return current_user


# ============ Schemas ============

class BatchInviteRequest(BaseModel):
    equipo_id: str
    nombres: list[str]


class CreateEquipoRequest(BaseModel):
    nombre: str
    categoria: Optional[str] = None
    temporada: Optional[str] = None


class UpdateEquipoRequest(BaseModel):
    nombre: Optional[str] = None
    categoria: Optional[str] = None
    temporada: Optional[str] = None
    sistema_juego: Optional[str] = None


class ChangeRolRequest(BaseModel):
    rol: str


class InviteStaffRequest(BaseModel):
    equipo_id: Optional[str] = None
    email: str
    nombre: Optional[str] = None
    rol_en_equipo: str = "segundo_entrenador"
    rol_organizacion: Optional[str] = None


# ============ Dashboard ============

@router.get("/dashboard")
def club_dashboard(user: UsuarioResponse = Depends(require_club_admin)):
    """KPIs agregados de toda la organizacion."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)

    # Get all team IDs for this org
    teams = (
        supabase.table("equipos")
        .select("id")
        .eq("organizacion_id", org_id)
        .eq("activo", True)
        .execute()
    )
    team_ids = [t["id"] for t in (teams.data or [])]

    # Total jugadores (excluding guest/invited players)
    total_jugadores = 0
    if team_ids:
        jug = (
            supabase.table("jugadores")
            .select("id", count="exact")
            .in_("equipo_id", team_ids)
        )
        jug = _sin_invitados(jug).execute()
        total_jugadores = jug.count or 0

    # Total staff (excluding jugador and tutor roles — those aren't staff)
    staff = (
        supabase.table("usuarios")
        .select("id", count="exact")
        .eq("organizacion_id", org_id)
        .neq("rol", "jugador")
        .neq("rol", "tutor")
        .execute()
    )

    # Sessions & tareas last 30 days (use date string for DATE column comparison)
    thirty_days_ago = (datetime.now(timezone.utc) - timedelta(days=30)).strftime("%Y-%m-%d")

    sesiones_mes = 0
    if team_ids:
        ses = (
            supabase.table("sesiones")
            .select("id", count="exact")
            .in_("equipo_id", team_ids)
            .gte("fecha", thirty_days_ago)
            .execute()
        )
        sesiones_mes = ses.count or 0

    # Tareas last 30 days (query by org directly — more efficient)
    tar = (
        supabase.table("tareas")
        .select("id", count="exact")
        .eq("organizacion_id", org_id)
        .gte("created_at", thirty_days_ago)
        .execute()
    )
    tareas_mes = tar.count or 0

    # Matches this season
    partidos_temporada = 0
    if team_ids:
        par = (
            supabase.table("partidos")
            .select("id", count="exact")
            .in_("equipo_id", team_ids)
            .execute()
        )
        partidos_temporada = par.count or 0

    # Active injuries only (tipo=lesion, estado activo or en_recuperacion)
    lesiones_activas = 0
    if team_ids:
        les = (
            supabase.table("registros_medicos")
            .select("id", count="exact")
            .in_("equipo_id", team_ids)
            .eq("tipo", "lesion")
            .in_("estado", ["activo", "en_recuperacion"])
            .execute()
        )
        lesiones_activas = les.count or 0

    return {
        "total_jugadores": total_jugadores,
        "total_staff": staff.count or 0,
        "sesiones_mes": sesiones_mes,
        "tareas_mes": tareas_mes,
        "partidos_temporada": partidos_temporada,
        "lesiones_activas": lesiones_activas,
    }


# ============ Equipos ============

def _sin_invitados(consulta):
    """Jugadores del equipo salvo los invitados puntuales (juvenil y prueba sí cuentan).

    ``es_invitado`` es la marca antigua y vale true para todo lo que no es plantilla: un juvenil
    que pasa a otro equipo llegaba con esa marca y el contador lo dejaba en 0.
    """
    return consulta.or_("tipo_jugador.neq.invitado,and(tipo_jugador.is.null,es_invitado.eq.false)")


def _temporada_para_equipo(supabase, org_id: str, nombre: Optional[str]) -> Optional[str]:
    """``temporada_id`` del equipo: la de su nombre de temporada o, sin él, la activa del club."""
    try:
        if nombre:
            t = asegurar_temporada(supabase, org_id, nombre)
            return str(t["id"]) if t else None
        activas = (
            supabase.table("temporadas").select("id").eq("organizacion_id", org_id)
            .eq("activa", True).limit(1).execute()
        ).data or []
        return str(activas[0]["id"]) if activas else None
    except Exception:
        logger.warning("No se pudo resolver la temporada del equipo", exc_info=True)
        return None


@router.get("/equipos")
def club_list_equipos(user: UsuarioResponse = Depends(require_club_admin)):
    """Lista todos los equipos de la org con stats por equipo."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)

    teams = (
        supabase.table("equipos")
        .select("*")
        .eq("organizacion_id", org_id)
        .eq("activo", True)
        .order("created_at")
        .execute()
    )

    def _conteo(tabla: str, tid: str, **filtros) -> int:
        q = supabase.table(tabla).select("id", count="exact").eq("equipo_id", tid)
        for campo, valor in filtros.items():
            q = q.eq(campo, valor)
        if tabla == "jugadores":
            q = _sin_invitados(q)
        return q.execute().count or 0

    def _staff(tid: str) -> int:
        return (
            supabase.table("usuarios_equipos").select("id", count="exact")
            .eq("equipo_id", tid).neq("rol_en_equipo", "jugador").execute().count or 0
        )

    def _stats(team: dict) -> dict:
        tid = team["id"]
        return {
            **team,
            "num_jugadores": _conteo("jugadores", tid),
            "num_staff": _staff(tid),
            "total_sesiones": _conteo("sesiones", tid),
            "total_tareas": _conteo("tareas", tid),
            "num_partidos": _conteo("partidos", tid),
        }

    # Cada equipo hace cinco conteos independientes: en paralelo, no uno detrás de otro.
    equipos_org = teams.data or []
    if not equipos_org:
        return []
    with ThreadPoolExecutor(max_workers=min(8, len(equipos_org))) as pool:
        result = list(pool.map(_stats, equipos_org))

    return result


@router.post("/equipos")
def club_create_equipo(
    data: CreateEquipoRequest,
    user: UsuarioResponse = Depends(require_club_admin),
):
    """Crea un equipo en la org, verificando limites del plan."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)

    # Check plan limits
    sub = (
        supabase.table("suscripciones")
        .select("*, planes(*)")
        .eq("organizacion_id", org_id)
        .maybe_single()
        .execute()
    )
    if sub and sub.data:
        plan = sub.data.get("planes", {})
        max_equipos = plan.get("max_equipos", 1) if plan else 1

        current = (
            supabase.table("equipos")
            .select("id", count="exact")
            .eq("organizacion_id", org_id)
            .eq("activo", True)
            .execute()
        )
        if (current.count or 0) >= max_equipos:
            raise HTTPException(
                status_code=400,
                detail=f"Limite de equipos alcanzado ({max_equipos}). Mejora tu plan.",
            )

    team_data = {
        "organizacion_id": org_id,
        "nombre": data.nombre.strip(),
        "activo": True,
    }
    if data.categoria:
        team_data["categoria"] = data.categoria
    if data.temporada:
        team_data["temporada"] = data.temporada

    # Sin temporada_id el equipo no sale en los listados de Gestión filtrados por temporada.
    temporada_id = _temporada_para_equipo(supabase, org_id, data.temporada)
    if temporada_id:
        team_data["temporada_id"] = temporada_id
    try:
        result = supabase.table("equipos").insert(team_data).execute()
    except Exception as exc:
        # Sin la migración 094 la columna no existe; cualquier otro error se propaga.
        if "temporada_id" not in team_data or "temporada_id" not in str(exc):
            raise
        team_data.pop("temporada_id", None)
        result = supabase.table("equipos").insert(team_data).execute()
    if not result.data:
        raise HTTPException(status_code=500, detail="Error al crear equipo")

    log_action(
        usuario_id=str(user.id),
        accion="crear",
        entidad_tipo="equipo",
        entidad_id=result.data[0]["id"],
        datos_nuevos=team_data,
        organizacion_id=org_id,
        severidad="info",
    )

    return result.data[0]


@router.patch("/equipos/{equipo_id}")
def club_update_equipo(
    equipo_id: str,
    data: UpdateEquipoRequest,
    user: UsuarioResponse = Depends(require_club_admin),
):
    """Edita un equipo de la org."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)

    # Verify team belongs to org
    team = (
        supabase.table("equipos")
        .select("*")
        .eq("id", equipo_id)
        .eq("organizacion_id", org_id)
        .maybe_single()
        .execute()
    )
    if not team or not team.data:
        raise HTTPException(status_code=404, detail="Equipo no encontrado en tu organizacion")

    update_fields = {}
    if data.nombre is not None:
        update_fields["nombre"] = data.nombre.strip()
    if data.categoria is not None:
        update_fields["categoria"] = data.categoria
    if data.temporada is not None:
        update_fields["temporada"] = data.temporada
        nueva = _temporada_para_equipo(supabase, org_id, data.temporada)
        if nueva:
            update_fields["temporada_id"] = nueva
    if data.sistema_juego is not None:
        update_fields["sistema_juego"] = data.sistema_juego

    if not update_fields:
        raise HTTPException(status_code=400, detail="No hay cambios")

    update_fields["updated_at"] = datetime.now(timezone.utc).isoformat()
    try:
        result = supabase.table("equipos").update(update_fields).eq("id", equipo_id).execute()
    except Exception as exc:
        if "temporada_id" not in update_fields or "temporada_id" not in str(exc):
            raise
        update_fields.pop("temporada_id", None)
        result = supabase.table("equipos").update(update_fields).eq("id", equipo_id).execute()

    log_action(
        usuario_id=str(user.id),
        accion="actualizar",
        entidad_tipo="equipo",
        entidad_id=equipo_id,
        datos_anteriores={"nombre": team.data.get("nombre")},
        datos_nuevos=update_fields,
        organizacion_id=org_id,
        severidad="info",
    )

    return result.data[0] if result.data else {"ok": True}


@router.get("/equipos/{equipo_id}", response_model=EquipoDetalleResponse)
def club_get_equipo_detalle(
    equipo_id: str,
    user: UsuarioResponse = Depends(require_club_admin),
):
    """Detalle de un equipo de la org con contadores agregados."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)

    team = (
        supabase.table("equipos")
        .select("*")
        .eq("id", equipo_id)
        .eq("organizacion_id", org_id)
        .maybe_single()
        .execute()
    )
    if not team or not team.data:
        raise HTTPException(status_code=404, detail="Equipo no encontrado en tu organizacion")
    equipo = team.data

    # Real player headcount — mirrors the filter used by the club-wide
    # /club/equipos list (_sin_invitados) so both views agree on what
    # "Jugadores" means. `num_jugadores_plantilla` on `equipo` is a separate,
    # editable target roster size and must never be used as a live count.
    num_jugadores = _sin_invitados(
        supabase.table("jugadores").select("id", count="exact").eq("equipo_id", equipo_id)
    ).execute()
    num_staff = (
        supabase.table("usuarios_equipos")
        .select("id", count="exact")
        .eq("equipo_id", equipo_id)
        .execute()
    )
    num_partidos = (
        supabase.table("partidos")
        .select("id", count="exact")
        .eq("equipo_id", equipo_id)
        .execute()
    )
    num_lesiones = (
        supabase.table("registros_medicos")
        .select("id", count="exact")
        .eq("tipo", "lesion")
        .in_("estado", ["activo", "en_recuperacion"])
        .eq("equipo_id", equipo_id)
        .execute()
    )

    return EquipoDetalleResponse(
        **equipo,
        num_jugadores=num_jugadores.count or 0,
        num_staff=num_staff.count or 0,
        num_partidos=num_partidos.count or 0,
        num_lesiones_activas=num_lesiones.count or 0,
    )


@router.get("/equipos/{equipo_id}/staff")
def club_get_equipo_staff(
    equipo_id: str,
    user: UsuarioResponse = Depends(require_club_admin),
):
    """Lista el staff vinculado a un equipo especifico de la org."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)

    equipo_check = (
        supabase.table("equipos")
        .select("id")
        .eq("id", equipo_id)
        .eq("organizacion_id", org_id)
        .execute()
    )
    if not equipo_check.data:
        raise HTTPException(status_code=404, detail="Equipo no encontrado en tu organizacion")

    result = (
        supabase.table("usuarios_equipos")
        .select(
            "id, usuario_id, equipo_id, rol_en_equipo, created_at, "
            "usuarios(id, email, nombre, apellidos, rol, activo)"
        )
        .eq("equipo_id", equipo_id)
        .execute()
    )
    return result.data or []


@router.delete("/equipos/{equipo_id}/staff/{user_id}")
def club_unlink_staff_from_equipo(
    equipo_id: str,
    user_id: str,
    user: UsuarioResponse = Depends(require_club_admin),
):
    """Desvincula un usuario de un equipo especifico, sin desactivar su cuenta."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)

    equipo_check = (
        supabase.table("equipos")
        .select("id")
        .eq("id", equipo_id)
        .eq("organizacion_id", org_id)
        .execute()
    )
    if not equipo_check.data:
        raise HTTPException(status_code=404, detail="Equipo no encontrado en tu organizacion")

    row = (
        supabase.table("usuarios_equipos")
        .select("id")
        .eq("equipo_id", equipo_id)
        .eq("usuario_id", user_id)
        .execute()
    )
    if not row.data:
        raise HTTPException(status_code=404, detail="El usuario no pertenece a este equipo")

    supabase.table("usuarios_equipos").delete().eq("id", row.data[0]["id"]).execute()

    log_action(
        usuario_id=str(user.id),
        accion="eliminar",
        entidad_tipo="usuario_equipo",
        entidad_id=row.data[0]["id"],
        datos_anteriores={"equipo_id": equipo_id, "usuario_id": user_id},
        organizacion_id=org_id,
        severidad="warning",
    )

    return {"ok": True}


# ============ Miembros ============

@router.get("/miembros")
def club_list_miembros(user: UsuarioResponse = Depends(require_club_admin)):
    """Lista todos los miembros de la org con equipos y roles."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)

    members = (
        supabase.table("usuarios")
        .select("id, email, nombre, apellidos, rol, activo, created_at, ultimo_acceso, usuarios_equipos(equipo_id, rol_en_equipo, equipos(id, nombre))")
        .eq("organizacion_id", org_id)
        .order("created_at", desc=True)
        .execute()
    )

    return members.data or []


@router.patch("/miembros/{user_id}/rol")
def club_change_member_role(
    user_id: str,
    data: ChangeRolRequest,
    user: UsuarioResponse = Depends(require_club_admin),
):
    """Cambia el rol de un miembro de la org."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)

    # Verify user belongs to org
    target = (
        supabase.table("usuarios")
        .select("id, rol, organizacion_id")
        .eq("id", user_id)
        .eq("organizacion_id", org_id)
        .maybe_single()
        .execute()
    )
    if not target or not target.data:
        raise HTTPException(status_code=404, detail="Usuario no encontrado en tu organizacion")

    # Can't change your own role
    if user_id == str(user.id):
        raise HTTPException(status_code=400, detail="No puedes cambiar tu propio rol")

    valid_roles = {
        "administrador_club", "coordinador_club",
        "presidente", "director_deportivo", "secretario",
        "admin", "tecnico_principal", "entrenador_principal", "segundo_entrenador",
        "preparador_fisico", "fisio", "delegado", "delegado_equipo",
        "analista", "entrenador_porteros", "nutricionista",
    }
    if data.rol not in valid_roles:
        raise HTTPException(status_code=400, detail=f"Rol no valido: {data.rol}")

    old_rol = target.data.get("rol")
    supabase.table("usuarios").update({
        "rol": data.rol,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }).eq("id", user_id).execute()

    log_action(
        usuario_id=str(user.id),
        accion="cambiar_rol",
        entidad_tipo="usuario",
        entidad_id=user_id,
        datos_anteriores={"rol": old_rol},
        datos_nuevos={"rol": data.rol},
        organizacion_id=org_id,
        severidad="warning",
    )

    return {"ok": True, "old_rol": old_rol, "new_rol": data.rol}


@router.delete("/miembros/{user_id}")
def club_deactivate_member(
    user_id: str,
    user: UsuarioResponse = Depends(require_club_admin),
):
    """Desactiva un miembro de la org (soft delete)."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)

    if user_id == str(user.id):
        raise HTTPException(status_code=400, detail="No puedes desactivar tu propia cuenta")

    target = (
        supabase.table("usuarios")
        .select("id, email, nombre, rol, organizacion_id")
        .eq("id", user_id)
        .eq("organizacion_id", org_id)
        .maybe_single()
        .execute()
    )
    if not target or not target.data:
        raise HTTPException(status_code=404, detail="Usuario no encontrado en tu organizacion")

    supabase.table("usuarios").update({
        "activo": False,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }).eq("id", user_id).execute()

    log_action(
        usuario_id=str(user.id),
        accion="eliminar",
        entidad_tipo="usuario",
        entidad_id=user_id,
        datos_anteriores=target.data,
        organizacion_id=org_id,
        severidad="critical",
    )

    return {"ok": True}


# ============ Invitaciones ============

@router.post("/invitaciones")
def club_invite_staff(
    data: InviteStaffRequest,
    user: UsuarioResponse = Depends(require_club_admin),
):
    """Crea una invitacion para staff CT."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)

    # Check duplicate
    existing = (
        supabase.table("invitaciones")
        .select("id")
        .eq("email", data.email)
        .eq("organizacion_id", org_id)
        .eq("estado", "pendiente")
        .maybe_single()
        .execute()
    )
    if existing and existing.data:
        raise HTTPException(status_code=409, detail=f"Ya existe una invitacion pendiente para {data.email}")

    # Check if already a member of the SPECIFIC team being invited to. A
    # staff member can legitimately belong to several teams at once (each
    # with its own rol_en_equipo) -- already existing somewhere else in the
    # org must never block adding them to a different team.
    existing_user = (
        supabase.table("usuarios")
        .select("id")
        .eq("email", data.email)
        .eq("organizacion_id", org_id)
        .maybe_single()
        .execute()
    )
    if existing_user and existing_user.data:
        if data.equipo_id:
            existing_membership = (
                supabase.table("usuarios_equipos")
                .select("id")
                .eq("usuario_id", existing_user.data["id"])
                .eq("equipo_id", str(data.equipo_id))
                .execute()
            )
            if existing_membership.data:
                raise HTTPException(status_code=409, detail=f"{data.email} ya pertenece a ese equipo")
        else:
            raise HTTPException(status_code=409, detail=f"{data.email} ya es miembro de tu organizacion")

    # Get equipo_id
    equipo_id = data.equipo_id
    if not equipo_id:
        first_team = (
            supabase.table("equipos")
            .select("id")
            .eq("organizacion_id", org_id)
            .eq("activo", True)
            .limit(1)
            .execute()
        )
        if first_team.data:
            equipo_id = first_team.data[0]["id"]

    token = secrets.token_urlsafe(96)
    token_hash = hashlib.sha256(token.encode()).hexdigest()

    invite_data = {
        "email": data.email,
        "nombre": data.nombre,
        "organizacion_id": org_id,
        "equipo_id": equipo_id,
        "rol_en_equipo": data.rol_en_equipo,
        "token": token,
        "token_hash": token_hash,
        "estado": "pendiente",
        "expira_en": (datetime.now(timezone.utc) + timedelta(days=30)).isoformat(),
        "invitado_por": str(user.id),
    }
    if data.rol_organizacion:
        invite_data["rol_organizacion"] = data.rol_organizacion

    result = supabase.table("invitaciones").insert(invite_data).execute()

    log_action(
        usuario_id=str(user.id),
        accion="invitar",
        entidad_tipo="invitacion",
        entidad_id=result.data[0]["id"] if result.data else None,
        datos_nuevos={"email": data.email, "rol": data.rol_en_equipo},
        organizacion_id=org_id,
        severidad="info",
    )

    return {
        "invitacion": result.data[0] if result.data else None,
        "token": token,
        "link": f"/join?token={token}",
    }


@router.post("/invitaciones/batch")
def club_batch_invite_players(
    data: BatchInviteRequest,
    user: UsuarioResponse = Depends(require_club_admin),
):
    """Invitacion masiva de jugadores. Recibe lista de nombres y crea una invitacion por cada uno."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)

    # Verify team belongs to org
    team = (
        supabase.table("equipos")
        .select("id")
        .eq("id", data.equipo_id)
        .eq("organizacion_id", org_id)
        .maybe_single()
        .execute()
    )
    if not team or not team.data:
        raise HTTPException(status_code=404, detail="Equipo no encontrado en tu organizacion")

    if not data.nombres or len(data.nombres) == 0:
        raise HTTPException(status_code=400, detail="Debes proporcionar al menos un nombre")

    if len(data.nombres) > 50:
        raise HTTPException(status_code=400, detail="Maximo 50 invitaciones por lote")

    invitaciones = []
    for nombre in data.nombres:
        nombre = nombre.strip()
        if not nombre:
            continue

        token = secrets.token_urlsafe(96)
        token_hash = hashlib.sha256(token.encode()).hexdigest()

        invite_data = {
            "nombre": nombre,
            "organizacion_id": org_id,
            "equipo_id": data.equipo_id,
            "rol_en_equipo": "jugador",
            "token": token,
            "token_hash": token_hash,
            "estado": "pendiente",
            "expira_en": (datetime.now(timezone.utc) + timedelta(days=30)).isoformat(),
            "invitado_por": str(user.id),
        }

        result = supabase.table("invitaciones").insert(invite_data).execute()

        if result.data:
            invitaciones.append({
                "nombre": nombre,
                "token": token,
                "link": f"/join?token={token}",
                "id": result.data[0]["id"],
            })

    log_action(
        usuario_id=str(user.id),
        accion="invitar",
        entidad_tipo="invitacion_batch",
        datos_nuevos={"equipo_id": data.equipo_id, "count": len(invitaciones)},
        organizacion_id=org_id,
        severidad="info",
    )

    return {
        "created": len(invitaciones),
        "invitaciones": invitaciones,
    }


@router.delete("/invitaciones/{invite_id}")
def club_revoke_invite(
    invite_id: str,
    user: UsuarioResponse = Depends(require_club_admin),
):
    """Revoca una invitacion pendiente."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)

    invite = (
        supabase.table("invitaciones")
        .select("id, email, nombre, estado, organizacion_id")
        .eq("id", invite_id)
        .eq("organizacion_id", org_id)
        .maybe_single()
        .execute()
    )
    if not invite or not invite.data:
        raise HTTPException(status_code=404, detail="Invitacion no encontrada")

    if invite.data["estado"] != "pendiente":
        raise HTTPException(status_code=400, detail="Solo se pueden revocar invitaciones pendientes")

    supabase.table("invitaciones").update({"estado": "revocada"}).eq("id", invite_id).execute()

    log_action(
        usuario_id=str(user.id),
        accion="revocar_acceso",
        entidad_tipo="invitacion",
        entidad_id=invite_id,
        datos_anteriores={"estado": "pendiente"},
        datos_nuevos={"estado": "revocada"},
        organizacion_id=org_id,
        severidad="info",
    )

    return {"ok": True}


# ============ Cross-team views ============

@router.get("/tareas")
def club_list_tareas(
    equipo_id: Optional[str] = None,
    categoria: Optional[str] = None,
    fase_juego: Optional[str] = None,
    creado_por: Optional[str] = None,
    search: Optional[str] = None,
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
    user: UsuarioResponse = Depends(require_club_admin),
):
    """Biblioteca completa de tareas del club con filtros."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)

    query = (
        supabase.table("tareas")
        .select(
            "id, titulo, descripcion, fase_juego, principio_tactico, "
            "duracion_total, num_jugadores_min, num_jugadores_max, "
            "objetivo_fisico, nivel_cognitivo, match_days_recomendados, "
            "created_at, equipo_id, creado_por, grafico_url, "
            "categorias_tarea(codigo, nombre, color)",
            count="exact",
        )
        .eq("organizacion_id", org_id)
        .order("created_at", desc=True)
    )

    if equipo_id:
        query = query.eq("equipo_id", equipo_id)
    if categoria:
        cat = supabase.table("categorias_tarea").select("id").eq("codigo", categoria).maybe_single().execute()
        if cat and cat.data:
            query = query.eq("categoria_id", cat.data["id"])
    if fase_juego:
        query = query.eq("fase_juego", fase_juego)
    if creado_por:
        query = query.eq("creado_por", creado_por)
    if search:
        query = query.ilike("titulo", f"%{search}%")

    offset = (page - 1) * limit
    query = query.range(offset, offset + limit - 1)
    result = query.execute()

    return {"data": result.data or [], "total": result.count or 0}


@router.get("/categorias")
def club_list_categorias(user: UsuarioResponse = Depends(require_club_admin)):
    """Lista todas las categorias de tarea disponibles."""
    supabase = get_supabase()
    result = (
        supabase.table("categorias_tarea")
        .select("id, codigo, nombre, nombre_corto, color, naturaleza, orden")
        .eq("activo", True)
        .order("orden")
        .execute()
    )
    return result.data or []


@router.get("/sesiones")
def club_list_sesiones(
    equipo_id: Optional[str] = None,
    match_day: Optional[str] = None,
    estado: Optional[str] = None,
    fase_juego: Optional[str] = None,
    search: Optional[str] = None,
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
    user: UsuarioResponse = Depends(require_club_admin),
):
    """Todas las sesiones del club con filtros completos."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)

    teams = (
        supabase.table("equipos")
        .select("id")
        .eq("organizacion_id", org_id)
        .eq("activo", True)
        .execute()
    )
    team_ids = [t["id"] for t in (teams.data or [])]

    if not team_ids:
        return {"data": [], "total": 0}

    query = (
        supabase.table("sesiones")
        .select(
            "id, titulo, fecha, match_day, duracion_total, equipo_id, "
            "creado_por, estado, objetivo_principal, fase_juego_principal, "
            "principio_tactico_principal, rival, competicion",
            count="exact",
        )
        .in_("equipo_id", team_ids)
        .order("fecha", desc=True)
    )

    if equipo_id:
        if equipo_id not in team_ids:
            raise HTTPException(status_code=403, detail="Equipo no pertenece a tu organizacion")
        query = query.eq("equipo_id", equipo_id)
    if match_day:
        query = query.eq("match_day", match_day)
    if estado:
        query = query.eq("estado", estado)
    if fase_juego:
        query = query.eq("fase_juego_principal", fase_juego)
    if search:
        query = query.ilike("titulo", f"%{search}%")

    offset = (page - 1) * limit
    query = query.range(offset, offset + limit - 1)
    result = query.execute()

    return {"data": result.data or [], "total": result.count or 0}


@router.get("/jugadores")
def club_list_jugadores(
    equipo_id: Optional[str] = None,
    search: Optional[str] = None,
    categoria: Optional[str] = Query(None, max_length=50),
    temporada: Optional[str] = Query(None, max_length=20, description="Solo clubes sin migración 094 (sin ids de temporada)"),
    temporada_id: Optional[UUID] = None,
    estado: Optional[str] = Query(None, max_length=30),
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
    user: UsuarioResponse = Depends(require_club_admin),
):
    """Base de jugadores de todos los equipos del club con filtros (equipo, categoría, temporada, estado).

    ``temporada_id`` filtra por ``equipos.temporada_id`` (la temporada debe ser del club: si no, 404).
    Sin ``temporada_id`` ni ``temporada``: todas las temporadas.
    """
    supabase = get_supabase()
    org_id = str(user.organizacion_id)

    if temporada_id is not None:
        try:
            propia = (
                supabase.table("temporadas").select("id, nombre").eq("id", str(temporada_id))
                .eq("organizacion_id", org_id).limit(1).execute()
            ).data or []
        except Exception:
            logger.warning("club/jugadores: tabla temporadas no disponible (¿migración 094?)", exc_info=True)
            propia = []
        if not propia:
            raise HTTPException(status_code=404, detail="Temporada no encontrada")

    # temporada_id solo existe tras la migración 094 (si se pidió, la temporada ya se resolvió).
    nombre_de_la_temporada = nombre_temporada(propia[0].get("nombre")) if temporada_id is not None else None
    columnas = "id, categoria, temporada, activo" + (", temporada_id" if temporada_id is not None else "")
    equipos = (
        supabase.table("equipos").select(columnas).eq("organizacion_id", org_id).execute()
    ).data or []
    team_ids = [str(t["id"]) for t in equipos]
    if not team_ids:
        return {"data": [], "total": 0}
    if equipo_id and equipo_id not in team_ids:
        raise HTTPException(status_code=403, detail="Equipo no pertenece a tu organizacion")

    objetivo = nombre_temporada(temporada) if temporada else None
    candidatos = [
        str(t["id"]) for t in equipos
        if (not equipo_id or str(t["id"]) == equipo_id)
        and (not categoria or (t.get("categoria") or "") == categoria)
        and (
            temporada_id is None
            or str(t.get("temporada_id") or "") == str(temporada_id)
            # Equipos creados sin temporada_id: valen por el nombre de su temporada.
            or (not t.get("temporada_id") and nombre_temporada(t.get("temporada")) == nombre_de_la_temporada)
        )
        and (temporada_id is not None or objetivo is None or nombre_temporada(t.get("temporada")) == objetivo)
    ]
    if not candidatos:
        return {"data": [], "total": 0}

    query = (
        supabase.table("jugadores")
        .select(
            "id, nombre, apellidos, apodo, foto_url, dorsal, posicion_principal, "
            "fecha_nacimiento, nivel_tecnico, nivel_tactico, nivel_fisico, nivel_mental, "
            "estado, disponibilidad, tipo_jugador, equipo_id, equipos(id, nombre, categoria, temporada, activo)",
            count="exact",
        )
        .in_("equipo_id", candidatos)
    )
    if estado:
        query = query.eq("estado", estado)
    termino = limpiar_busqueda(search)
    if termino:
        query = query.or_(f"nombre.ilike.%{termino}%,apellidos.ilike.%{termino}%")
    query = query.order("apellidos")

    offset = (page - 1) * limit
    result = query.range(offset, offset + limit - 1).execute()
    return {"data": result.data or [], "total": result.count or 0}


@router.get("/base-jugadores", response_model=BaseJugadoresResponse)
def club_base_jugadores(
    busqueda: Optional[str] = Query(None, max_length=100),
    equipo_id: Optional[UUID] = None,
    posicion: Optional[str] = Query(None, max_length=20),
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
    # equipo_id es un filtro, no el equipo del usuario: el permiso se resuelve sin él.
    auth: AuthContext = Depends(require_permission(
        Permission.LLAMAMIENTO_READ, equipo_id_param="equipo_contexto", allow_club_roles=True,
    )),
):
    """Base de jugadores del club para cualquier staff: quién es, de qué equipo y si ya se le pidió."""
    datos = base_jugadores(
        get_supabase(), auth,
        busqueda=busqueda, equipo_id=str(equipo_id) if equipo_id else None,
        posicion=posicion, page=page, limit=limit, hoy=date.today(),
    )
    return BaseJugadoresResponse(**datos)


# ============ Normas para convocar ============

class NivelEquipoRequest(BaseModel):
    nivel: Optional[int] = Field(None, ge=1, le=99, description="1 = el equipo más alto; null = sin nivel")


class ReglaConvocatoriaRequest(BaseModel):
    origen_id: UUID
    destino_id: UUID
    permitida: bool


class ReglasActivasRequest(BaseModel):
    activas: bool


def _equipos_con_nivel(supabase, org_id: str) -> list[dict]:
    return (
        supabase.table("equipos").select("id, nombre, categoria, nivel")
        .eq("organizacion_id", org_id).eq("activo", True).order("nombre").execute()
    ).data or []


def _pares_de_la_org(supabase, org_id: str) -> list[dict]:
    return (
        supabase.table("reglas_convocatoria").select("id, equipo_origen_id, equipo_destino_id")
        .eq("organizacion_id", org_id).execute()
    ).data or []


@router.get("/reglas-convocatoria")
def club_get_reglas_convocatoria(user: UsuarioResponse = Depends(require_club_admin)):
    """Niveles de los equipos, reglas origen -> destino y si el club las exige."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)
    return {
        "activas": reglas.reglas_activas(supabase, org_id),
        "equipos": _equipos_con_nivel(supabase, org_id),
        "reglas": [
            {"origen_id": str(r["equipo_origen_id"]), "destino_id": str(r["equipo_destino_id"])}
            for r in _pares_de_la_org(supabase, org_id)
        ],
    }


@router.put("/equipos/{equipo_id}/nivel")
def club_set_nivel_equipo(
    equipo_id: UUID,
    data: NivelEquipoRequest,
    user: UsuarioResponse = Depends(require_club_admin),
):
    """Fija el nivel de un equipo. Las reglas que pasen a "bajar" se borran (nunca se baja)."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)
    equipos = _equipos_con_nivel(supabase, org_id)
    if str(equipo_id) not in {str(e["id"]) for e in equipos}:
        raise HTTPException(status_code=404, detail="Equipo no encontrado en tu organizacion")

    supabase.table("equipos").update({"nivel": data.nivel}).eq("id", str(equipo_id)).eq("organizacion_id", org_id).execute()
    niveles = {str(e["id"]): e.get("nivel") for e in equipos}
    niveles[str(equipo_id)] = data.nivel

    invalidas = [
        r for r in _pares_de_la_org(supabase, org_id)
        if not reglas.nivel_valido_para_subir(niveles.get(str(r["equipo_origen_id"])), niveles.get(str(r["equipo_destino_id"])))
    ]
    for r in invalidas:
        supabase.table("reglas_convocatoria").delete().eq("id", r["id"]).execute()

    log_action(
        usuario_id=str(user.id), accion="actualizar", entidad_tipo="equipo", entidad_id=str(equipo_id),
        datos_nuevos={"nivel": data.nivel, "reglas_eliminadas": len(invalidas)},
        organizacion_id=org_id, severidad="info",
    )
    return {"id": str(equipo_id), "nivel": data.nivel, "reglas_eliminadas": len(invalidas)}


@router.put("/reglas-convocatoria/regla")
def club_set_regla_convocatoria(
    data: ReglaConvocatoriaRequest,
    user: UsuarioResponse = Depends(require_club_admin),
):
    """Permite o quita que los jugadores de un equipo suban a otro."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)
    origen, destino = str(data.origen_id), str(data.destino_id)
    if origen == destino:
        raise HTTPException(status_code=400, detail="Origen y destino deben ser equipos distintos")
    equipos = {str(e["id"]): e for e in _equipos_con_nivel(supabase, org_id)}
    if origen not in equipos or destino not in equipos:
        raise HTTPException(status_code=404, detail="Equipo no encontrado en tu organizacion")

    if data.permitida:
        n_origen, n_destino = equipos[origen].get("nivel"), equipos[destino].get("nivel")
        if n_origen is None or n_destino is None:
            raise HTTPException(status_code=400, detail="Define primero el nivel de los dos equipos")
        if not reglas.nivel_valido_para_subir(n_origen, n_destino):
            raise HTTPException(status_code=400, detail="Solo se puede subir: el destino no puede ser de un nivel más bajo")
        ya = (
            supabase.table("reglas_convocatoria").select("id")
            .eq("equipo_origen_id", origen).eq("equipo_destino_id", destino).limit(1).execute()
        ).data
        if not ya:
            supabase.table("reglas_convocatoria").insert({
                "organizacion_id": org_id, "equipo_origen_id": origen, "equipo_destino_id": destino,
                "creado_por": str(user.id),
            }).execute()
    else:
        supabase.table("reglas_convocatoria").delete().eq("organizacion_id", org_id)             .eq("equipo_origen_id", origen).eq("equipo_destino_id", destino).execute()

    log_action(
        usuario_id=str(user.id), accion="actualizar", entidad_tipo="reglas_convocatoria", entidad_id=origen,
        datos_nuevos={"origen_id": origen, "destino_id": destino, "permitida": data.permitida},
        organizacion_id=org_id, severidad="info",
    )
    return {"ok": True}


@router.put("/reglas-convocatoria/activas")
def club_set_reglas_activas(
    data: ReglasActivasRequest,
    user: UsuarioResponse = Depends(require_club_admin),
):
    """Enciende o apaga la exigencia de las normas (apagado: todo el club se puede convocar)."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)
    fila = (
        supabase.table("organizaciones").select("config").eq("id", org_id).limit(1).execute()
    ).data or []
    config = dict((fila[0].get("config") if fila else None) or {})
    config[reglas.CLAVE_CONFIG] = data.activas
    supabase.table("organizaciones").update({"config": config}).eq("id", org_id).execute()
    log_action(
        usuario_id=str(user.id), accion="actualizar", entidad_tipo="organizacion", entidad_id=org_id,
        datos_nuevos={reglas.CLAVE_CONFIG: data.activas}, organizacion_id=org_id, severidad="warning",
    )
    return {"activas": data.activas}


# ============ Temporadas y control ============

ESTADOS_BAJA = ("lesionado", "en_recuperacion", "enfermo")


class ClubTemporadaResponse(BaseModel):
    id: Optional[str] = None
    nombre: Optional[str] = None
    fecha_inicio: Optional[date] = None
    fecha_fin: Optional[date] = None
    activa: bool = False


class LesionadosEquipo(BaseModel):
    equipo_id: str
    nombre: Optional[str] = None
    categoria: Optional[str] = None
    lesionados: int


class ControlClubResponse(BaseModel):
    llamamientos_pendientes: int
    jugadores_sin_equipo_activo: int
    lesionados_por_equipo: list[LesionadosEquipo]
    temporada_activa: Optional[str] = None


@router.get("/temporadas", response_model=list[ClubTemporadaResponse])
def club_temporadas(user: UsuarioResponse = Depends(require_club_admin)):
    """Temporadas del club, la más reciente primero. Sin migración 094 se deducen de los equipos."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)
    try:
        filas_t = (
            supabase.table("temporadas").select("id, nombre, fecha_inicio, fecha_fin, activa")
            .eq("organizacion_id", org_id).execute()
        ).data or []
    except Exception:
        logger.warning("club/temporadas: tabla temporadas no disponible (¿migración 094?)", exc_info=True)
        filas_t = []
    if not filas_t:
        equipos = (supabase.table("equipos").select("temporada").eq("organizacion_id", org_id).execute()).data or []
        nombres = sorted({nombre_temporada(e.get("temporada")) for e in equipos if e.get("temporada")}, reverse=True)
        filas_t = [{"id": None, "nombre": n, "fecha_inicio": None, "fecha_fin": None, "activa": i == 0}
                   for i, n in enumerate(nombres)]
    filas_t.sort(key=lambda t: (str(t.get("fecha_inicio") or ""), t.get("nombre") or ""), reverse=True)
    return [
        ClubTemporadaResponse(
            id=str(t["id"]) if t.get("id") else None, nombre=t.get("nombre"),
            fecha_inicio=t.get("fecha_inicio"), fecha_fin=t.get("fecha_fin"), activa=bool(t.get("activa")),
        )
        for t in filas_t
    ]


PAGINA_POSTGREST = 1000  # max-rows por defecto de PostgREST
MAX_PAGINAS_CONTROL = 200  # tope de seguridad (200.000 filas)


def _todas_las_filas(construir, *, pagina: int = PAGINA_POSTGREST, max_paginas: int = MAX_PAGINAS_CONTROL) -> list:
    """Lee todas las filas de una consulta por páginas con ``.range``.

    ``construir`` devuelve una consulta nueva (con orden estable). PostgREST corta cada
    respuesta en ``max-rows``: sin paginar, los KPIs se quedaban cortos a partir de 1000 filas.
    """
    filas: list = []
    for n in range(max_paginas):
        desde = n * pagina
        lote = construir().range(desde, desde + pagina - 1).execute().data or []
        filas.extend(lote)
        if len(lote) < pagina:
            break
    return filas


@router.get("/control", response_model=ControlClubResponse)
def club_control(user: UsuarioResponse = Depends(require_club_admin)):
    """KPIs de control: llamamientos pendientes, jugadores sin equipo esta temporada y bajas por equipo."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)
    equipos = (
        supabase.table("equipos").select("id, nombre, categoria, temporada, activo").eq("organizacion_id", org_id).execute()
    ).data or []
    por_id = {str(e["id"]): e for e in equipos}

    try:
        pendientes = len(_todas_las_filas(
            lambda: supabase.table("llamamientos_jugador").select("id")
            .eq("organizacion_id", org_id).eq("estado", "pendiente").order("id")
        ))
    except Exception:
        logger.warning("club/control: llamamientos_jugador no disponible (¿migración 094?)", exc_info=True)
        pendientes = 0

    jugadores: list[dict] = []
    if por_id:
        jugadores = _todas_las_filas(
            lambda: supabase.table("jugadores").select("id, equipo_id, estado, es_invitado")
            .in_("equipo_id", list(por_id)).order("id")
        )

    # "Sin equipo esta temporada": siguen apuntando a un equipo ya cerrado (activo = false).
    sin_equipo = sum(
        1 for j in jugadores
        if por_id.get(str(j.get("equipo_id")), {}).get("activo") is False and not j.get("es_invitado")
    )
    bajas: dict[str, int] = {}
    for j in jugadores:
        e = por_id.get(str(j.get("equipo_id")))
        if e and e.get("activo") is not False and j.get("estado") in ESTADOS_BAJA:
            bajas[str(e["id"])] = bajas.get(str(e["id"]), 0) + 1

    try:
        activas = (
            supabase.table("temporadas").select("nombre").eq("organizacion_id", org_id).eq("activa", True).execute()
        ).data or []
        temporada_activa = activas[0]["nombre"] if activas else None
    except Exception:
        logger.warning("club/control: tabla temporadas no disponible (¿migración 094?)", exc_info=True)
        temporada_activa = None

    return ControlClubResponse(
        llamamientos_pendientes=pendientes,
        jugadores_sin_equipo_activo=sin_equipo,
        lesionados_por_equipo=sorted(
            [LesionadosEquipo(equipo_id=eid, nombre=por_id[eid].get("nombre"),
                              categoria=por_id[eid].get("categoria"), lesionados=n)
             for eid, n in bajas.items()],
            key=lambda x: (-x.lesionados, x.nombre or ""),
        ),
        temporada_activa=temporada_activa,
    )

# ============ Analytics ============

@router.get("/analytics")
def club_analytics(
    meses: int = Query(6, ge=1, le=12),
    user: UsuarioResponse = Depends(require_club_admin),
):
    """Analiticas de uso: sesiones/tareas/AI por equipo por mes, actividad por coach."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)

    teams = (
        supabase.table("equipos")
        .select("id, nombre")
        .eq("organizacion_id", org_id)
        .eq("activo", True)
        .execute()
    )

    now = datetime.now(timezone.utc)
    start_date = (now - timedelta(days=30 * meses)).isoformat()

    per_team = []
    for team in (teams.data or []):
        tid = team["id"]

        sesiones = (
            supabase.table("sesiones")
            .select("id, fecha, creado_por", count="exact")
            .eq("equipo_id", tid)
            .gte("fecha", start_date)
            .execute()
        )

        tareas = (
            supabase.table("tareas")
            .select("id", count="exact")
            .eq("equipo_id", tid)
            .gte("created_at", start_date)
            .execute()
        )

        per_team.append({
            "equipo_id": tid,
            "equipo_nombre": team["nombre"],
            "sesiones": sesiones.count or 0,
            "tareas": tareas.count or 0,
        })

    # Per-coach activity
    staff = (
        supabase.table("usuarios")
        .select("id, nombre, apellidos, rol, ultimo_acceso")
        .eq("organizacion_id", org_id)
        .neq("rol", "jugador")
        .execute()
    )

    coach_activity = []
    for s in (staff.data or []):
        # Count sessions created by this user
        ses_count = 0
        for team in (teams.data or []):
            ses = (
                supabase.table("sesiones")
                .select("id", count="exact")
                .eq("equipo_id", team["id"])
                .eq("creado_por", s["id"])
                .gte("fecha", start_date)
                .execute()
            )
            ses_count += ses.count or 0

        coach_activity.append({
            "id": s["id"],
            "nombre": f"{s.get('nombre', '')} {s.get('apellidos', '')}".strip(),
            "rol": s["rol"],
            "sesiones_creadas": ses_count,
            "last_login": s.get("ultimo_acceso"),
        })

    return {
        "per_team": per_team,
        "coach_activity": coach_activity,
        "periodo_meses": meses,
    }


@router.get("/actividad")
def club_recent_activity(
    limit: int = Query(20, ge=1, le=100),
    user: UsuarioResponse = Depends(require_club_admin),
):
    """Actividad reciente de toda la org (audit_log)."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)

    result = (
        supabase.table("audit_log")
        .select("id, usuario_id, accion, entidad_tipo, entidad_id, severidad, created_at, datos_nuevos")
        .eq("organizacion_id", org_id)
        .order("created_at", desc=True)
        .limit(limit)
        .execute()
    )

    return result.data or []


@router.get("/audit")
def club_audit_log(
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
    accion: Optional[str] = None,
    severidad: Optional[str] = None,
    user: UsuarioResponse = Depends(require_club_admin),
):
    """Audit log completo de la org (paginado, filtrable)."""
    supabase = get_supabase()
    org_id = str(user.organizacion_id)

    query = (
        supabase.table("audit_log")
        .select("*", count="exact")
        .eq("organizacion_id", org_id)
        .order("created_at", desc=True)
    )

    if accion:
        query = query.eq("accion", accion)
    if severidad:
        query = query.eq("severidad", severidad)

    offset = (page - 1) * limit
    query = query.range(offset, offset + limit - 1)
    result = query.execute()

    return {
        "data": result.data or [],
        "total": result.count or 0,
    }

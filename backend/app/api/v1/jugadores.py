"""
TrainingHub Pro - Router de Jugadores
"""

from fastapi import APIRouter, HTTPException, Depends, Query, UploadFile, File, status
from typing import Optional, Union
from uuid import UUID
from datetime import date, datetime
import logging

from app.models import (
    JugadorCreate,
    JugadorUpdate,
    JugadorMoverEquipo,
    JugadorResponse,
    JugadorListResponse,
    PosicionListResponse,
    PosicionResponse,
)
from app.database import get_supabase
from app.dependencies import require_permission, require_any_permission, AuthContext
from app.security.permissions import DIRECTIVA_LECTURA_FICHA, ROLES_GESTION_CLUB, Permission
from app.services.audit_service import log_create, log_update, log_delete
from app.services.medical_availability_service import sync_jugador_disponibilidad
from app.services.notification_service import notify_jugador_lesion
from app.services.player_photo_service import delete_player_photo, upload_player_photo
from app.services.acceso_jugador import (
    equipo_en_org,
    equipos_de_org,
    exigir_equipo_en_org,
    exigir_gestion,
    exigir_lectura,
    filtrar_legibles,
    org_de_equipo,
)
from app.services.auditoria_clinica import auditar_lectura_clinica, es_directiva_deportiva
from app.services.acceso_jugador import rol_de
from app.services.busqueda import limpiar_busqueda
from app.services.historial_club import historial_club
from app.services.temporadas import sincronizar_pertenencia
from app.models.historial_club import HistorialClubResponse

logger = logging.getLogger(__name__)

router = APIRouter()


def calculate_age(birth_date: Union[date, str, None]) -> Optional[int]:
    """Calcula la edad a partir de la fecha de nacimiento."""
    if not birth_date:
        return None

    # Si es string, convertir a date
    if isinstance(birth_date, str):
        try:
            birth_date = datetime.strptime(birth_date, "%Y-%m-%d").date()
        except ValueError:
            return None

    today = date.today()
    return today.year - birth_date.year - ((today.month, today.day) < (birth_date.month, birth_date.day))


def calculate_nivel_global(jugador: dict) -> float:
    """Calcula el nivel global del jugador."""
    niveles = [
        jugador.get('nivel_tecnico', 5),
        jugador.get('nivel_tactico', 5),
        jugador.get('nivel_fisico', 5),
        jugador.get('nivel_mental', 5),
    ]
    return round(sum(niveles) / len(niveles), 1)


# Whitelist: only these fields exist in the Supabase jugadores table.
# Any field NOT in this set will be silently dropped before insert/update.
_DB_COLUMNS = {
    "nombre", "apellidos", "apodo", "dorsal", "fecha_nacimiento",
    "posicion_principal", "posiciones_secundarias", "pierna_dominante",
    "altura", "peso",
    "nivel_tecnico", "nivel_tactico", "nivel_fisico", "nivel_mental",
    "nivel_tecnico_comentario", "nivel_tactico_comentario",
    "nivel_fisico_comentario", "nivel_mental_comentario",
    "estado", "fecha_lesion", "fecha_vuelta_estimada", "motivo_baja",
    "es_capitan", "es_convocable", "es_portero", "es_invitado", "convocable_superior",
    "tipo_jugador", "ficha_estado", "fecha_fin_prueba",
    "notas", "foto_url",
    "equipo_id", "equipo_origen_id",
}

_FICHA_DEFAULTS = {
    "plantilla": "completa",
    "juvenil": "pre_ficha",
    "prueba": "pre_ficha",
    "invitado": "minima",
}


def _sanitize_jugador_data(data: dict) -> dict:
    """Keep only fields that exist in the Supabase jugadores table."""
    return {k: v for k, v in data.items() if k in _DB_COLUMNS}


def _apply_tipo_defaults(data: dict) -> dict:
    """Sync tipo_jugador ↔ es_invitado ↔ ficha_estado."""
    tipo = data.get("tipo_jugador")
    if not tipo and data.get("es_invitado"):
        tipo = "invitado"
        data["tipo_jugador"] = tipo
    if not tipo:
        tipo = "plantilla"
        data["tipo_jugador"] = tipo

    data["es_invitado"] = tipo != "plantilla"
    if not data.get("ficha_estado"):
        data["ficha_estado"] = _FICHA_DEFAULTS.get(tipo, "completa")
    if tipo == "plantilla":
        data["ficha_estado"] = data.get("ficha_estado") or "completa"
        data["es_invitado"] = False
    return data


def con_equipo(supabase, jugador: dict) -> dict:
    """Añade ``equipos`` {nombre, categoria} a la fila; si falla la consulta, la deja como está."""
    if jugador.get("equipos") or not jugador.get("equipo_id"):
        return jugador
    try:
        eq = (
            supabase.table("equipos").select("nombre, categoria")
            .eq("id", str(jugador["equipo_id"])).limit(1).execute()
        )
        if eq.data:
            return {**jugador, "equipos": eq.data[0]}
    except Exception:
        logger.exception("No se pudo leer el equipo del jugador %s", jugador.get("id"))
    return jugador


def enrich_jugador(jugador: dict) -> dict:
    """Enriquece los datos del jugador con campos calculados."""
    if jugador.get('fecha_nacimiento'):
        jugador['edad'] = calculate_age(jugador['fecha_nacimiento'])
    else:
        jugador['edad'] = None
    jugador['nivel_global'] = calculate_nivel_global(jugador)
    # Compatibilidad si aún no se ha aplicado la migración 059
    if not jugador.get("tipo_jugador"):
        jugador["tipo_jugador"] = "invitado" if jugador.get("es_invitado") else "plantilla"
    if not jugador.get("ficha_estado"):
        jugador["ficha_estado"] = _FICHA_DEFAULTS.get(jugador["tipo_jugador"], "completa")
    return jugador


def _registrar_pertenencia(supabase, organizacion_id: str, jugador: dict) -> None:
    """Abre la fila de jugador_equipo_temporada del equipo principal (no rompe si falta la 094)."""
    equipo = equipo_en_org(supabase, jugador.get("equipo_id"), organizacion_id)
    if equipo:
        sincronizar_pertenencia(
            supabase,
            organizacion_id=organizacion_id,
            jugador_id=str(jugador["id"]),
            equipo=equipo,
            dorsal=jugador.get("dorsal"),
            hoy=date.today(),
        )


def _validar_traslado(supabase, auth, data: dict, actual: dict):
    """Si ``data`` cambia el equipo: destino del club y permiso sobre él. Devuelve el destino o None."""
    if "equipo_id" not in data:
        return None
    destino = data.get("equipo_id")
    if not destino:
        data.pop("equipo_id")
        return None
    destino = str(destino)
    data["equipo_id"] = destino
    if destino == str(actual.get("equipo_id")):
        data.pop("equipo_id")
        return None
    exigir_equipo_en_org(supabase, auth, destino)
    if not (es_directiva_deportiva(auth) or rol_de(auth) in ROLES_GESTION_CLUB):
        mios = supabase.table("usuarios_equipos").select("equipo_id").eq("usuario_id", auth.user_id).execute()
        if destino not in {str(m["equipo_id"]) for m in (mios.data or [])}:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Solo puedes mover jugadores a un equipo en el que trabajas, o pídeselo a la directiva.",
            )
    return destino


@router.get("", response_model=JugadorListResponse)
def list_jugadores(
    equipo_id: Optional[UUID] = Query(None, description="Filtrar por equipo"),
    organizacion_completa: bool = Query(False, description="Incluir jugadores de todos los equipos de la organizacion"),
    posicion: Optional[str] = Query(None, description="Filtrar por posición"),
    estado: Optional[str] = Query(None, description="Filtrar por estado"),
    es_convocable: Optional[bool] = Query(None, description="Solo convocables"),
    tipo_jugador: Optional[str] = Query(None, description="plantilla|juvenil|prueba|invitado"),
    ficha_estado: Optional[str] = Query(None, description="completa|pre_ficha|minima"),
    solo_plantilla: Optional[bool] = Query(None, description="Solo jugadores de plantilla oficial"),
    busqueda: Optional[str] = Query(None, description="Buscar por nombre"),
    auth: AuthContext = Depends(require_permission(Permission.PLANTILLA_READ, directiva=DIRECTIVA_LECTURA_FICHA)),
):
    """Lista jugadores con filtros opcionales.

    Si se pasa equipo_id, filtra por ese equipo.
    Si se pasa organizacion_completa=true sin equipo_id, devuelve jugadores
    de todos los equipos de la organizacion (acceso cross-team).
    """
    supabase = get_supabase()

    # Siempre dentro de la organización: un equipo de otro club da 404.
    if equipo_id:
        exigir_equipo_en_org(supabase, auth, str(equipo_id))
        query = supabase.table("jugadores").select("*, equipos(nombre, categoria)").eq("equipo_id", str(equipo_id))
    else:
        equipo_ids = equipos_de_org(supabase, auth.organizacion_id)
        if not equipo_ids:
            return JugadorListResponse(data=[], total=0)
        query = supabase.table("jugadores").select("*, equipos(nombre, categoria)").in_("equipo_id", equipo_ids)

    if posicion:
        query = query.eq("posicion_principal", posicion)

    if estado:
        query = query.eq("estado", estado)

    if es_convocable is not None:
        query = query.eq("es_convocable", es_convocable)

    if solo_plantilla is True:
        # Compat: es_invitado=false ≡ plantilla (tras sync de tipología)
        query = query.eq("es_invitado", False)

    termino = limpiar_busqueda(busqueda)
    if termino:
        query = query.or_(f"nombre.ilike.%{termino}%,apellidos.ilike.%{termino}%")

    query = query.order("apellidos", desc=False)

    # tipo_jugador / ficha_estado pueden no existir aún (migración 059)
    try:
        if tipo_jugador:
            response = query.eq("tipo_jugador", tipo_jugador).execute()
        elif ficha_estado:
            response = query.eq("ficha_estado", ficha_estado).execute()
        else:
            response = query.execute()
    except Exception:
        response = query.execute()

    jugadores = [enrich_jugador(j) for j in response.data]
    if tipo_jugador:
        jugadores = [j for j in jugadores if j.get("tipo_jugador") == tipo_jugador]
    if ficha_estado:
        jugadores = [j for j in jugadores if j.get("ficha_estado") == ficha_estado]
    if solo_plantilla is True:
        jugadores = [j for j in jugadores if j.get("tipo_jugador") == "plantilla"]

    jugadores = filtrar_legibles(supabase, auth, jugadores)
    return JugadorListResponse(data=jugadores, total=len(jugadores))


@router.get("/posiciones", response_model=PosicionListResponse)
def list_posiciones():
    """Lista todas las posiciones disponibles."""
    supabase = get_supabase()
    response = supabase.table("posiciones").select("*").order("orden").execute()
    return PosicionListResponse(data=response.data)


@router.get("/{jugador_id}", response_model=JugadorResponse)
def get_jugador(
    jugador_id: UUID,
    auth: AuthContext = Depends(require_permission(Permission.PLANTILLA_READ, directiva=DIRECTIVA_LECTURA_FICHA)),
):
    """Obtiene un jugador por ID (su equipo, la directiva o un llamamiento aceptado)."""
    supabase = get_supabase()
    row = exigir_lectura(supabase, auth, str(jugador_id))
    # Estado, fecha de lesión y motivo de baja: la lectura de la directiva queda auditada (una vez).
    auditar_lectura_clinica(supabase, auth, entidad_tipo="jugador", entidad_id=str(jugador_id),
                            jugador_id=str(jugador_id), equipo_id=row.get("equipo_id"))
    # Recalcula si parece de baja: molestias antiguas no deben dejarlo lesionado.
    estado = row.get("estado")
    disp = row.get("disponibilidad")
    if estado in ("lesionado", "en_recuperacion", "enfermo") or (disp and disp != "pleno"):
        try:
            synced = sync_jugador_disponibilidad(supabase, str(jugador_id))
            if synced:
                row = {**row, **synced}
        except Exception:
            logger.exception("Error sync disponibilidad al leer jugador %s", jugador_id)

    return JugadorResponse(**enrich_jugador(con_equipo(supabase, row)))


@router.get("/{jugador_id}/historial-club", response_model=HistorialClubResponse)
def get_historial_club(
    jugador_id: UUID,
    auth: AuthContext = Depends(require_permission(Permission.PLANTILLA_READ, directiva=DIRECTIVA_LECTURA_FICHA)),
):
    """Trayectoria fechada en el club (su equipo, la directiva, un equipo de otra temporada o un llamamiento)."""
    supabase = get_supabase()
    jugador = exigir_lectura(supabase, auth, str(jugador_id))
    # Organización del jugador (ya comprobada por exigir_lectura; para superadmin, la del club del jugador).
    org = org_de_equipo(supabase, jugador.get("equipo_id")) or auth.organizacion_id
    # Lesiones y valoraciones: jugador y tutor (PLANTILLA_READ por defecto) no las ven.
    directiva = es_directiva_deportiva(auth)
    clinico = directiva or bool(auth.permissions & {Permission.MEDICAL_READ, Permission.MEDICAL_READ_SUMMARY})
    if directiva:
        auditar_lectura_clinica(
            supabase, auth, entidad_tipo="jugador", entidad_id=str(jugador_id),
            jugador_id=str(jugador_id), equipo_id=jugador.get("equipo_id"),
        )
    return HistorialClubResponse(**historial_club(supabase, org, jugador, incluir_clinico=clinico))


@router.post("", response_model=JugadorResponse, status_code=status.HTTP_201_CREATED)
def create_jugador(jugador: JugadorCreate, auth: AuthContext = Depends(require_permission(Permission.PLANTILLA_MANAGE, directiva=frozenset({Permission.PLANTILLA_MANAGE})))):
    """Crea un nuevo jugador (su equipo o la directiva, aunque el equipo no tenga entrenador)."""
    supabase = get_supabase()

    data = jugador.model_dump(mode='json', exclude_none=True)
    data["equipo_id"] = str(data["equipo_id"])
    exigir_equipo_en_org(supabase, auth, data["equipo_id"])
    if data.get("equipo_origen_id"):
        data["equipo_origen_id"] = str(data["equipo_origen_id"])
        exigir_equipo_en_org(supabase, auth, data["equipo_origen_id"])
    data = _apply_tipo_defaults(data)
    data = _sanitize_jugador_data(data)

    # Determinar si es portero
    data["es_portero"] = data.get("posicion_principal") == "POR"

    try:
        response = supabase.table("jugadores").insert(data).execute()
    except Exception:
        # Compat si aún no se aplicó migración 059
        legacy = {k: v for k, v in data.items() if k not in ("tipo_jugador", "ficha_estado", "fecha_fin_prueba")}
        response = supabase.table("jugadores").insert(legacy).execute()

    created = response.data[0]
    log_create(auth.user_id, "jugador", created["id"], {"nombre": created.get("nombre")})
    if auth.organizacion_id:
        _registrar_pertenencia(supabase, auth.organizacion_id, created)

    return JugadorResponse(**enrich_jugador(created))


@router.put("/{jugador_id}", response_model=JugadorResponse)
def update_jugador(jugador_id: UUID, jugador: JugadorUpdate, auth: AuthContext = Depends(require_permission(Permission.JUGADOR_UPDATE))):
    """Actualiza un jugador."""
    supabase = get_supabase()
    exigir_gestion(supabase, auth, str(jugador_id))

    data = jugador.model_dump(exclude_unset=True, mode='json')
    # foto_url solo vía POST/DELETE /jugadores/{id}/foto
    data.pop("foto_url", None)
    if "equipo_origen_id" in data and data["equipo_origen_id"] is not None:
        data["equipo_origen_id"] = str(data["equipo_origen_id"])
        exigir_equipo_en_org(supabase, auth, data["equipo_origen_id"])
    if "tipo_jugador" in data or "es_invitado" in data or "ficha_estado" in data:
        data = _apply_tipo_defaults(data)
    data = _sanitize_jugador_data(data)

    # Actualizar flag de portero si cambia la posición
    if data.get("posicion_principal"):
        data["es_portero"] = data["posicion_principal"] == "POR"

    if not data:
        raise HTTPException(status_code=400, detail="No hay campos válidos para actualizar")

    supabase.table("jugadores").update(data).eq("id", str(jugador_id)).execute()
    response = supabase.table("jugadores").select("*").eq("id", str(jugador_id)).single().execute()

    if not response.data:
        raise HTTPException(status_code=404, detail="Jugador no encontrado")

    log_update(auth.user_id, "jugador", str(jugador_id), datos_nuevos=data)

    return JugadorResponse(**enrich_jugador(con_equipo(supabase, response.data)))


@router.put("/{jugador_id}/equipo", response_model=JugadorResponse)
def mover_jugador_de_equipo(
    jugador_id: UUID,
    cuerpo: JugadorMoverEquipo,
    auth: AuthContext = Depends(require_permission(
        Permission.JUGADOR_UPDATE, directiva=frozenset({Permission.JUGADOR_UPDATE}),
    )),
):
    """Mueve un jugador a otro equipo del club (ascenso, cesión interna, equipo sin entrenador...).

    Lo hace su equipo actual o la directiva deportiva; el destino debe ser del club y, si no eres
    directiva, un equipo en el que trabajas. Cierra su pertenencia anterior y abre la nueva.
    Esta ruta no edita nada más: el resto de la ficha sigue en ``PUT /jugadores/{id}``.
    """
    supabase = get_supabase()
    actual = exigir_gestion(supabase, auth, str(jugador_id))
    data = {"equipo_id": str(cuerpo.equipo_id)}
    destino = _validar_traslado(supabase, auth, data, actual)
    if destino:
        supabase.table("jugadores").update({"equipo_id": destino}).eq("id", str(jugador_id)).execute()
        log_update(auth.user_id, "jugador", str(jugador_id), datos_nuevos={"equipo_id": destino})
    fila = supabase.table("jugadores").select("*").eq("id", str(jugador_id)).single().execute()
    if not fila.data:
        raise HTTPException(status_code=404, detail="Jugador no encontrado")
    if destino and auth.organizacion_id:
        _registrar_pertenencia(supabase, auth.organizacion_id, fila.data)
    return JugadorResponse(**enrich_jugador(con_equipo(supabase, fila.data)))


@router.post("/{jugador_id}/foto", response_model=JugadorResponse)
async def upload_jugador_foto(
    jugador_id: UUID,
    file: UploadFile = File(...),
    auth: AuthContext = Depends(require_permission(Permission.JUGADOR_UPDATE)),
):
    """Sube o reemplaza la foto del jugador (JPEG/PNG/WebP, máx. 5MB)."""
    if not auth.organizacion_id:
        raise HTTPException(status_code=403, detail="Organización no disponible")

    supabase = get_supabase()
    jid = str(jugador_id)
    existing = exigir_gestion(supabase, auth, jid)

    content = await file.read()
    try:
        foto_url, _path = upload_player_photo(
            supabase,
            organizacion_id=auth.organizacion_id,
            jugador_id=jid,
            content=content,
            content_type=file.content_type or "",
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error("Error uploading player photo %s: %s", jid, e)
        raise HTTPException(status_code=500, detail="Error al subir la foto del jugador")

    supabase.table("jugadores").update({"foto_url": foto_url}).eq("id", jid).execute()
    response = supabase.table("jugadores").select("*").eq("id", jid).single().execute()
    log_update(
        auth.user_id,
        "jugador",
        jid,
        datos_anteriores={"foto_url": existing.get("foto_url")},
        datos_nuevos={"foto_url": foto_url},
    )
    return JugadorResponse(**enrich_jugador(response.data))


@router.delete("/{jugador_id}/foto", response_model=JugadorResponse)
def delete_jugador_foto(
    jugador_id: UUID,
    auth: AuthContext = Depends(require_permission(Permission.JUGADOR_UPDATE)),
):
    """Elimina la foto del jugador (storage + campo foto_url)."""
    if not auth.organizacion_id:
        raise HTTPException(status_code=403, detail="Organización no disponible")

    supabase = get_supabase()
    jid = str(jugador_id)
    existing = exigir_gestion(supabase, auth, jid)

    try:
        delete_player_photo(
            supabase,
            organizacion_id=auth.organizacion_id,
            jugador_id=jid,
        )
    except Exception as e:
        logger.warning("Could not delete player photo files for %s: %s", jid, e)

    supabase.table("jugadores").update({"foto_url": None}).eq("id", jid).execute()
    response = supabase.table("jugadores").select("*").eq("id", jid).single().execute()
    log_update(
        auth.user_id,
        "jugador",
        jid,
        datos_anteriores={"foto_url": existing.get("foto_url")},
        datos_nuevos={"foto_url": None},
    )
    return JugadorResponse(**enrich_jugador(response.data))


@router.post("/{jugador_id}/promover-plantilla", response_model=JugadorResponse)
def promover_a_plantilla(
    jugador_id: UUID,
    body: Optional[dict] = None,
    auth: AuthContext = Depends(require_permission(Permission.PLANTILLA_MANAGE)),
):
    """Convierte juvenil/prueba/invitado en jugador de plantilla con ficha completa."""
    from app.models.jugador import JugadorPromoverPlantilla

    supabase = get_supabase()
    exigir_gestion(supabase, auth, str(jugador_id))

    payload = JugadorPromoverPlantilla(**(body or {}))
    data = {
        "tipo_jugador": "plantilla",
        "ficha_estado": "completa",
        "es_invitado": False,
        "es_convocable": payload.es_convocable,
        "fecha_fin_prueba": None,
    }
    if payload.dorsal is not None:
        data["dorsal"] = payload.dorsal
    if payload.notas is not None:
        data["notas"] = payload.notas

    data = _sanitize_jugador_data(data)
    try:
        supabase.table("jugadores").update(data).eq("id", str(jugador_id)).execute()
    except Exception:
        legacy = {k: v for k, v in data.items() if k not in ("tipo_jugador", "ficha_estado", "fecha_fin_prueba")}
        supabase.table("jugadores").update(legacy).eq("id", str(jugador_id)).execute()
    response = supabase.table("jugadores").select("*").eq("id", str(jugador_id)).single().execute()
    log_update(auth.user_id, "jugador", str(jugador_id), datos_nuevos=data)
    return JugadorResponse(**enrich_jugador(response.data))


@router.delete("/{jugador_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_jugador(jugador_id: UUID, auth: AuthContext = Depends(require_permission(Permission.PLANTILLA_MANAGE))):
    """Elimina un jugador y sus referencias en otras tablas."""
    supabase = get_supabase()
    jid = str(jugador_id)
    exigir_gestion(supabase, auth, jid)

    # Best-effort: remove avatar from storage before row delete
    if auth.organizacion_id:
        try:
            delete_player_photo(
                supabase,
                organizacion_id=auth.organizacion_id,
                jugador_id=jid,
            )
        except Exception:
            pass

    # Delete from referencing tables first (cascade)
    for table in ("convocatorias", "asistencias_sesion", "registros_rpe", "carga_acumulada_jugador"):
        try:
            supabase.table(table).delete().eq("jugador_id", jid).execute()
        except Exception:
            pass  # Table might not exist or have no rows

    # Medical records cascade: accesos_medicos_log -> registros_medicos -> jugador
    try:
        med_res = supabase.table("registros_medicos").select("id").eq("jugador_id", jid).execute()
        registro_ids = [r["id"] for r in (med_res.data or [])]
        if registro_ids:
            supabase.table("accesos_medicos_log").delete().in_("registro_medico_id", registro_ids).execute()
        supabase.table("registros_medicos").delete().eq("jugador_id", jid).execute()
    except Exception:
        pass

    supabase.table("jugadores").delete().eq("id", jid).execute()
    log_delete(auth.user_id, "jugador", jid)
    return None


@router.patch("/{jugador_id}/estado")
def update_estado_jugador(
    jugador_id: UUID,
    estado: str = Query(..., description="Nuevo estado"),
    motivo: Optional[str] = Query(None, description="Motivo del cambio"),
    fecha_vuelta: Optional[date] = Query(None, description="Fecha estimada de vuelta"),
    auth: AuthContext = Depends(require_permission(Permission.JUGADOR_UPDATE)),
):
    """Actualiza el estado de un jugador (lesión, sanción, etc)."""
    supabase = get_supabase()
    exigir_gestion(supabase, auth, str(jugador_id))

    # La baja no se elige aquí. Sin lesión en fuera, margen o grupo, el jugador sigue disponible.
    if estado == "baja":
        estado = "activo"

    data = {"estado": estado}

    # Mapear disponibilidad operativa coherente con el estado manual
    if estado == "activo":
        data["disponibilidad"] = "pleno"
        data["fecha_lesion"] = None
        data["fecha_vuelta_estimada"] = None
        data["motivo_baja"] = None
    elif estado == "lesionado":
        data["disponibilidad"] = "fuera"
        data["fecha_lesion"] = date.today().isoformat()
        data["fecha_vuelta_estimada"] = fecha_vuelta.isoformat() if fecha_vuelta else None
        data["motivo_baja"] = motivo
    elif estado == "en_recuperacion":
        data["disponibilidad"] = "individual"
        data["fecha_vuelta_estimada"] = fecha_vuelta.isoformat() if fecha_vuelta else None
        data["motivo_baja"] = motivo
    elif estado == "enfermo":
        data["disponibilidad"] = "fuera"
        data["motivo_baja"] = motivo
        data["fecha_vuelta_estimada"] = fecha_vuelta.isoformat() if fecha_vuelta else None
    elif estado in ("sancionado", "viaje", "permiso", "seleccion"):
        data["disponibilidad"] = "fuera"
        data["motivo_baja"] = motivo
        data["fecha_vuelta_estimada"] = fecha_vuelta.isoformat() if fecha_vuelta else None

    supabase.table("jugadores").update(data).eq("id", str(jugador_id)).execute()
    response = supabase.table("jugadores").select("*").eq("id", str(jugador_id)).single().execute()

    if not response.data:
        raise HTTPException(status_code=404, detail="Jugador no encontrado")

    # Notify staff if player was marked as injured
    if estado == "lesionado":
        jugador_data = response.data
        notify_jugador_lesion(
            jugador_nombre=f"{jugador_data.get('nombre', '')} {jugador_data.get('apellidos', '')}".strip(),
            equipo_id=jugador_data["equipo_id"],
            jugador_id=str(jugador_id),
        )

    return {"message": "Estado actualizado", "jugador": enrich_jugador(response.data)}


@router.get("/equipo/{equipo_id}/estadisticas")
def get_estadisticas_equipo(equipo_id: UUID, auth: AuthContext = Depends(require_permission(Permission.PLANTILLA_READ, equipo_id_param="equipo_id"))):
    """Obtiene estadísticas del equipo."""
    supabase = get_supabase()

    response = supabase.table("jugadores").select("*").eq("equipo_id", str(equipo_id)).eq("es_invitado", False).execute()

    jugadores = response.data
    total = len(jugadores)

    if total == 0:
        return {
            "total_jugadores": 0,
            "por_posicion": {},
            "por_estado": {},
            "niveles_promedio": {},
            "edad_promedio": None,
        }

    # Conteo por posición
    por_posicion = {}
    for j in jugadores:
        pos = j.get('posicion_principal', 'N/A')
        por_posicion[pos] = por_posicion.get(pos, 0) + 1

    # Conteo por estado
    por_estado = {}
    for j in jugadores:
        est = j.get('estado', 'activo')
        por_estado[est] = por_estado.get(est, 0) + 1

    # Niveles promedio
    niveles = {
        'tecnico': sum(j.get('nivel_tecnico', 5) for j in jugadores) / total,
        'tactico': sum(j.get('nivel_tactico', 5) for j in jugadores) / total,
        'fisico': sum(j.get('nivel_fisico', 5) for j in jugadores) / total,
        'mental': sum(j.get('nivel_mental', 5) for j in jugadores) / total,
    }

    # Edad promedio
    edades = [calculate_age(j['fecha_nacimiento']) for j in jugadores if j.get('fecha_nacimiento')]
    edad_promedio = sum(edades) / len(edades) if edades else None

    return {
        "total_jugadores": total,
        "por_posicion": por_posicion,
        "por_estado": por_estado,
        "niveles_promedio": {k: round(v, 1) for k, v in niveles.items()},
        "edad_promedio": round(edad_promedio, 1) if edad_promedio else None,
    }


# ─── PLAYER MARGIN WORKOUT HISTORY ─────────────────────────

@router.get("/{jugador_id}/entrenamientos-margen")
def get_entrenamientos_margen_jugador(
    jugador_id: UUID,
    auth: AuthContext = Depends(require_permission(Permission.PLANTILLA_READ, directiva=DIRECTIVA_LECTURA_FICHA)),
):
    """Historial de entrenamientos al margen de un jugador."""
    supabase = get_supabase()
    exigir_lectura(supabase, auth, str(jugador_id))

    response = supabase.table("entrenamientos_margen").select(
        "*, sesiones(id, titulo, fecha, match_day)"
    ).eq("jugador_id", str(jugador_id)).order("created_at", desc=True).execute()

    results = []
    for ent in (response.data or []):
        sesion = ent.pop("sesiones", None)
        if sesion:
            ent["sesion"] = sesion

        # Fetch tareas count
        tareas_res = supabase.table("entrenamientos_margen_tareas").select(
            "id", count="exact"
        ).eq("entrenamiento_margen_id", ent["id"]).execute()
        ent["num_tareas"] = tareas_res.count if tareas_res.count is not None else len(tareas_res.data or [])

        # Fetch registro_medico title if linked
        if ent.get("registro_medico_id"):
            try:
                rm_res = supabase.table("registros_medicos").select(
                    "id, titulo, tipo"
                ).eq("id", ent["registro_medico_id"]).single().execute()
                ent["registro_medico"] = rm_res.data
            except Exception:
                ent["registro_medico"] = None

        results.append(ent)

    return {"data": results, "total": len(results)}

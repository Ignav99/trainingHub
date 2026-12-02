"""
TrainingHub Pro - Permission Enum and Default Permission Matrix
Defines all granular permissions and the default set per team role.
"""

from enum import Enum


class Permission(str, Enum):
    """All granular permissions in the system."""

    # Sessions
    SESSION_CREATE = "session.create"
    SESSION_READ = "session.read"
    SESSION_UPDATE = "session.update"
    SESSION_DELETE = "session.delete"

    # Tasks
    TASK_CREATE = "task.create"
    TASK_READ = "task.read"
    TASK_UPDATE = "task.update"
    TASK_DELETE = "task.delete"

    # Microcycles
    MICROCICLO_CREATE = "microciclo.create"
    MICROCICLO_READ = "microciclo.read"
    MICROCICLO_UPDATE = "microciclo.update"
    MICROCICLO_DELETE = "microciclo.delete"

    # Squad / Players
    PLANTILLA_READ = "plantilla.read"
    PLANTILLA_MANAGE = "plantilla.manage"  # alta/baja jugadores
    JUGADOR_UPDATE = "jugador.update"

    # Medical
    MEDICAL_CREATE = "medical.create"
    MEDICAL_READ = "medical.read"
    MEDICAL_UPDATE = "medical.update"
    MEDICAL_READ_SUMMARY = "medical.read_summary"  # limited view for entrenador_principal

    # Matches / Rivals
    PARTIDO_CREATE = "partido.create"
    PARTIDO_READ = "partido.read"
    PARTIDO_UPDATE = "partido.update"
    PARTIDO_DELETE = "partido.delete"
    RIVAL_CREATE = "rival.create"
    RIVAL_READ = "rival.read"
    RIVAL_UPDATE = "rival.update"
    RIVAL_DELETE = "rival.delete"

    # Convocatorias
    CONVOCATORIA_CREATE = "convocatoria.create"
    CONVOCATORIA_READ = "convocatoria.read"
    CONVOCATORIA_UPDATE = "convocatoria.update"

    # RPE / Wellness
    RPE_READ = "rpe.read"
    RPE_CREATE = "rpe.create"

    # Communication
    COMUNICACION_CREATE_GRUPO = "comunicacion.create_grupo"
    COMUNICACION_SEND_MESSAGE = "comunicacion.send_message"
    COMUNICACION_MSG_JUGADORES = "comunicacion.msg_jugadores"

    # Video / Media
    VIDEO_UPLOAD = "video.upload"
    VIDEO_READ = "video.read"
    VIDEO_TAG_CREATE = "video_tag.create"
    VIDEO_TAG_READ = "video_tag.read"
    VIDEO_TAG_DELETE = "video_tag.delete"

    # Exports
    EXPORT_DATA = "export.data"

    # AI
    AI_USE = "ai.use"
    KB_READ = "kb.read"
    KB_CREATE = "kb.create"
    KB_UPDATE = "kb.update"
    KB_DELETE = "kb.delete"

    # Team config
    CONFIG_TEAM = "config.team"
    INVITACION_MANAGE = "invitacion.manage"
    TRANSFERIR_PROPIEDAD = "transferir.propiedad"

    # Club-level permissions
    CLUB_VIEW_ALL_TEAMS = "club.view_all_teams"
    CLUB_EDIT_CROSS_TEAM = "club.edit_cross_team"
    CLUB_MANAGE_BILLING = "club.manage_billing"
    CLUB_INVITE_USERS = "club.invite_users"
    CLUB_MANAGE_TEAMS = "club.manage_teams"
    CLUB_VIEW_STATS = "club.view_stats"
    CLUB_MANAGE_ORG = "club.manage_org"
    CLUB_VIEW_AUDIT = "club.view_audit"

    # ABP (Set Pieces)
    ABP_CREATE = "abp.create"
    ABP_READ = "abp.read"
    ABP_UPDATE = "abp.update"
    ABP_DELETE = "abp.delete"

    # Tactical Board (Pizarra Táctica)
    TACTICAL_BOARD_CREATE = "tactical_board.create"
    TACTICAL_BOARD_READ = "tactical_board.read"
    TACTICAL_BOARD_UPDATE = "tactical_board.update"
    TACTICAL_BOARD_DELETE = "tactical_board.delete"

    # Game Model (Modelo de Juego)
    GAME_MODEL_CREATE = "game_model.create"
    GAME_MODEL_READ = "game_model.read"
    GAME_MODEL_UPDATE = "game_model.update"
    GAME_MODEL_DELETE = "game_model.delete"

    # Nutrition
    NUTRITION_CREATE = "nutrition.create"
    NUTRITION_READ = "nutrition.read"
    NUTRITION_UPDATE = "nutrition.update"

    # Llamamientos: contar con un jugador de otro equipo del club
    LLAMAMIENTO_READ = "club.llamamiento.read"
    LLAMAMIENTO_SOLICITAR = "club.llamamiento.solicitar"
    LLAMAMIENTO_RESOLVER = "club.llamamiento.resolver"

    # Canal interno del club (#general, #avisos e hilos de llamamiento)
    CLUB_CANAL = "club.canal"

    # Player/Tutor permissions
    PLAYER_VIEW_SHARED = "player.view_shared"
    PLAYER_SEND_RPE = "player.send_rpe"
    PLAYER_CHAT_STAFF = "player.chat_staff"
    PLAYER_VIEW_PROFILE = "player.view_profile"
    PLAYER_EDIT_BASIC = "player.edit_basic"
    PLAYER_VIEW_MEDICAL = "player.view_medical"
    TUTOR_REVOKE_ACCESS = "tutor.revoke_access"


# ============ Default Permissions by Team Role ============

# Full permissions shared by ALL coaching staff (CT) roles.
# Every CT member can create, read, update and delete everything.
_CT_FULL_PERMISSIONS = {
    # Sessions
    Permission.SESSION_CREATE, Permission.SESSION_READ,
    Permission.SESSION_UPDATE, Permission.SESSION_DELETE,
    # Tasks
    Permission.TASK_CREATE, Permission.TASK_READ,
    Permission.TASK_UPDATE, Permission.TASK_DELETE,
    # Microcycles
    Permission.MICROCICLO_CREATE, Permission.MICROCICLO_READ,
    Permission.MICROCICLO_UPDATE, Permission.MICROCICLO_DELETE,
    # Squad / Players
    Permission.PLANTILLA_READ, Permission.PLANTILLA_MANAGE,
    Permission.JUGADOR_UPDATE,
    # Medical
    Permission.MEDICAL_CREATE, Permission.MEDICAL_READ,
    Permission.MEDICAL_UPDATE, Permission.MEDICAL_READ_SUMMARY,
    # Matches / Rivals
    Permission.PARTIDO_CREATE, Permission.PARTIDO_READ,
    Permission.PARTIDO_UPDATE, Permission.PARTIDO_DELETE,
    Permission.RIVAL_CREATE, Permission.RIVAL_READ,
    Permission.RIVAL_UPDATE, Permission.RIVAL_DELETE,
    # Convocatorias
    Permission.CONVOCATORIA_CREATE, Permission.CONVOCATORIA_READ,
    Permission.CONVOCATORIA_UPDATE,
    # RPE / Wellness
    Permission.RPE_READ, Permission.RPE_CREATE,
    # Communication
    Permission.COMUNICACION_CREATE_GRUPO, Permission.COMUNICACION_SEND_MESSAGE,
    Permission.COMUNICACION_MSG_JUGADORES,
    # Video / Media
    Permission.VIDEO_UPLOAD, Permission.VIDEO_READ,
    Permission.VIDEO_TAG_CREATE, Permission.VIDEO_TAG_READ, Permission.VIDEO_TAG_DELETE,
    # Exports
    Permission.EXPORT_DATA,
    # AI / Knowledge Base
    Permission.AI_USE,
    Permission.KB_READ, Permission.KB_CREATE,
    Permission.KB_UPDATE, Permission.KB_DELETE,
    # ABP
    Permission.ABP_CREATE, Permission.ABP_READ,
    Permission.ABP_UPDATE, Permission.ABP_DELETE,
    # Tactical Board
    Permission.TACTICAL_BOARD_CREATE, Permission.TACTICAL_BOARD_READ,
    Permission.TACTICAL_BOARD_UPDATE, Permission.TACTICAL_BOARD_DELETE,
    # Game Model
    Permission.GAME_MODEL_CREATE, Permission.GAME_MODEL_READ,
    Permission.GAME_MODEL_UPDATE, Permission.GAME_MODEL_DELETE,
    # Nutrition
    Permission.NUTRITION_CREATE, Permission.NUTRITION_READ,
    Permission.NUTRITION_UPDATE,
    # Llamamientos (ver y pedir; responder va aparte)
    Permission.LLAMAMIENTO_READ, Permission.LLAMAMIENTO_SOLICITAR,
    # Canal interno del club
    Permission.CLUB_CANAL,
    # Team config
    Permission.CONFIG_TEAM,
    Permission.INVITACION_MANAGE,
    Permission.TRANSFERIR_PROPIEDAD,
}

# Player read-only permissions (no create/update/delete on team data)
_PLAYER_READ_ONLY = {
    Permission.PLAYER_VIEW_SHARED,
    Permission.PLAYER_VIEW_PROFILE,
    Permission.PLAYER_VIEW_MEDICAL,
    Permission.PLAYER_CHAT_STAFF,
    Permission.PLAYER_SEND_RPE,
    Permission.SESSION_READ,
    Permission.PLANTILLA_READ,
    Permission.PARTIDO_READ,
    Permission.CONVOCATORIA_READ,
    Permission.RIVAL_READ,
    Permission.RPE_READ,
    Permission.VIDEO_READ,
    Permission.VIDEO_TAG_READ,
    Permission.ABP_READ,
    Permission.TACTICAL_BOARD_READ,
    Permission.GAME_MODEL_READ,
}

# CT roles that are NOT the head coach don't get INVITACION_MANAGE — only
# entrenador_principal (head coach) and club-level roles (administrador_club/
# coordinador_club) can invite/manage staff.
_CT_FULL_PERMISSIONS_NO_INVITE = _CT_FULL_PERMISSIONS - {Permission.INVITACION_MANAGE}

# Aceptar o rechazar que otro equipo cuente con un jugador propio: solo entrenadores.
_RESOLVER_LLAMAMIENTOS = {Permission.LLAMAMIENTO_RESOLVER}

DEFAULT_PERMISSIONS: dict[str, set[Permission]] = {
    # Head coach: full permissions including staff invites
    "entrenador_principal": set(_CT_FULL_PERMISSIONS) | _RESOLVER_LLAMAMIENTOS,

    # Rest of the team staff: full sporting/operational access, no staff invites
    "segundo_entrenador":   set(_CT_FULL_PERMISSIONS_NO_INVITE) | _RESOLVER_LLAMAMIENTOS,
    "preparador_fisico":    set(_CT_FULL_PERMISSIONS_NO_INVITE),
    "entrenador_porteros":  set(_CT_FULL_PERMISSIONS_NO_INVITE),
    "analista":             set(_CT_FULL_PERMISSIONS_NO_INVITE),
    "fisio":                set(_CT_FULL_PERMISSIONS_NO_INVITE),
    "nutricionista":        set(_CT_FULL_PERMISSIONS_NO_INVITE),
    "delegado":             set(_CT_FULL_PERMISSIONS_NO_INVITE),
    "delegado_equipo":      set(_CT_FULL_PERMISSIONS_NO_INVITE),

    # Players: read-only (+ nutrition read)
    "jugador": set(_PLAYER_READ_ONLY) | {Permission.NUTRITION_READ},

    # Tutors: same as player + revoke access
    "tutor": set(_PLAYER_READ_ONLY) | {Permission.TUTOR_REVOKE_ACCESS},
}

# ============ Club Role Permissions ============

CLUB_ROLE_PERMISSIONS: dict[str, set[Permission]] = {
    "administrador_club": {
        Permission.CLUB_VIEW_ALL_TEAMS,
        Permission.CLUB_EDIT_CROSS_TEAM,
        Permission.CLUB_MANAGE_BILLING,
        Permission.CLUB_INVITE_USERS,
        Permission.CLUB_MANAGE_TEAMS,
        Permission.CLUB_VIEW_STATS,
        Permission.CLUB_MANAGE_ORG,
        Permission.CLUB_VIEW_AUDIT,
        Permission.LLAMAMIENTO_READ,
        Permission.LLAMAMIENTO_SOLICITAR,
        Permission.LLAMAMIENTO_RESOLVER,
    },
    "coordinador_club": {
        Permission.CLUB_VIEW_ALL_TEAMS,
        Permission.CLUB_INVITE_USERS,
        Permission.CLUB_MANAGE_TEAMS,
        Permission.CLUB_VIEW_STATS,
        Permission.LLAMAMIENTO_READ,
        Permission.LLAMAMIENTO_SOLICITAR,
        Permission.LLAMAMIENTO_RESOLVER,
    },
    "presidente": {
        Permission.CLUB_VIEW_ALL_TEAMS,
        Permission.CLUB_EDIT_CROSS_TEAM,
        Permission.CLUB_MANAGE_BILLING,
        Permission.CLUB_INVITE_USERS,
        Permission.CLUB_MANAGE_TEAMS,
        Permission.CLUB_VIEW_STATS,
        Permission.CLUB_MANAGE_ORG,
        Permission.CLUB_VIEW_AUDIT,
        Permission.LLAMAMIENTO_READ,
        Permission.LLAMAMIENTO_SOLICITAR,
        Permission.LLAMAMIENTO_RESOLVER,
    },
    "director_deportivo": {
        Permission.CLUB_VIEW_ALL_TEAMS,
        Permission.CLUB_INVITE_USERS,
        Permission.CLUB_MANAGE_TEAMS,
        Permission.CLUB_VIEW_STATS,
        Permission.LLAMAMIENTO_READ,
        Permission.LLAMAMIENTO_SOLICITAR,
        Permission.LLAMAMIENTO_RESOLVER,
    },
    "secretario": {
        Permission.CLUB_VIEW_ALL_TEAMS,
        Permission.CLUB_INVITE_USERS,
        Permission.CLUB_VIEW_STATS,
        Permission.CLUB_MANAGE_ORG,
        Permission.CLUB_VIEW_AUDIT,
        Permission.LLAMAMIENTO_READ,
    },
}

# Canal interno del club: toda la directiva (secretaría incluida) lee y escribe en #general.
for _permisos_de_club in CLUB_ROLE_PERMISSIONS.values():
    _permisos_de_club.add(Permission.CLUB_CANAL)

# ============ Directiva deportiva: permisos de equipo por ruta ============
# CLUB_ROLE_PERMISSIONS solo concede permisos ``club.*``. Estos conjuntos son permisos de
# EQUIPO que la directiva deportiva recibe SOLO en las rutas que los pasan explícitamente
# (``require_permission(..., directiva=...)``). La organización se comprueba siempre antes
# (equipo_id del guard o exigir_lectura en la ruta): otro club sigue siendo 404.
# Secretaría no forma parte de la directiva deportiva.

ROLES_DIRECTIVA_DEPORTIVA: frozenset[str] = frozenset({
    "presidente", "coordinador_club", "administrador_club", "director_deportivo",
})

# Quien gestiona los equipos del club: la directiva deportiva y el administrador del club ("admin",
# que ya tiene todos los permisos). Ve todos los equipos y mueve jugadores entre ellos. No amplía
# la lectura clínica: ROLES_DIRECTIVA_DEPORTIVA no cambia.
ROLES_GESTION_CLUB: frozenset[str] = ROLES_DIRECTIVA_DEPORTIVA | frozenset({"admin"})

# Ficha completa de un jugador en lectura, clínica incluida (decisión de producto: la
# directiva ve "todos los datos"; cada lectura clínica queda auditada en la ruta).
DIRECTIVA_LECTURA_FICHA: frozenset[Permission] = frozenset({
    Permission.PLANTILLA_READ,
    Permission.CONVOCATORIA_READ,
    Permission.RPE_READ,
    Permission.MEDICAL_READ,
})

# Cierre de temporada de un equipo del club (nueva-temporada) y plantilla por temporada.
DIRECTIVA_CIERRE_TEMPORADA: frozenset[Permission] = frozenset({
    Permission.CONFIG_TEAM,
    Permission.PLANTILLA_READ,
})

# ============ Feature Flags mapped to plan features ============

FEATURE_PERMISSIONS: dict[str, str] = {
    "video": "video_enabled",
    "rival_analysis": "rival_analysis_enabled",
    "rfef": "rfef_enabled",
    "medical": "medical_enabled",
    "branding": "branding_enabled",
    "advanced_stats": "advanced_stats_enabled",
}

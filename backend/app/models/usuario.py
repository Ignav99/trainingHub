"""
TrainingHub Pro - Modelos de Usuario, Equipo y Organizacion
"""

from pydantic import BaseModel, Field, EmailStr
from typing import Optional, List
from datetime import datetime, date
from uuid import UUID
from enum import Enum
from app.models.vacios import VaciosANone


class RolUsuario(str, Enum):
    """Roles de usuario en el sistema."""
    # Platform
    SUPERADMIN_PLATAFORMA = "superadmin_plataforma"
    # Legacy (backwards compat)
    ADMIN = "admin"
    TECNICO_PRINCIPAL = "tecnico_principal"
    TECNICO_ASISTENTE = "tecnico_asistente"
    VISUALIZADOR = "visualizador"
    # Club roles
    ADMINISTRADOR_CLUB = "administrador_club"
    COORDINADOR_CLUB = "coordinador_club"
    PRESIDENTE = "presidente"
    DIRECTOR_DEPORTIVO = "director_deportivo"
    SECRETARIO = "secretario"
    # Team roles (when used as global rol)
    ENTRENADOR_PRINCIPAL = "entrenador_principal"
    SEGUNDO_ENTRENADOR = "segundo_entrenador"
    PREPARADOR_FISICO = "preparador_fisico"
    ENTRENADOR_PORTEROS = "entrenador_porteros"
    ANALISTA = "analista"
    FISIO = "fisio"
    NUTRICIONISTA = "nutricionista"
    DELEGADO = "delegado"
    DELEGADO_EQUIPO = "delegado_equipo"
    # Player/Tutor
    JUGADOR = "jugador"
    TUTOR = "tutor"


class RolEnEquipo(str, Enum):
    """Roles especificos dentro de un equipo."""
    ENTRENADOR_PRINCIPAL = "entrenador_principal"
    SEGUNDO_ENTRENADOR = "segundo_entrenador"
    PREPARADOR_FISICO = "preparador_fisico"
    ENTRENADOR_PORTEROS = "entrenador_porteros"
    ANALISTA = "analista"
    FISIO = "fisio"
    NUTRICIONISTA = "nutricionista"
    DELEGADO = "delegado"
    DELEGADO_EQUIPO = "delegado_equipo"
    JUGADOR = "jugador"


# ============ Organizacion ============

class OrganizacionBase(BaseModel):
    """Schema base de organizacion."""
    nombre: str = Field(..., min_length=2, max_length=255)
    color_primario: str = Field(default="#1a365d", pattern="^#[0-9A-Fa-f]{6}$")
    color_secundario: str = Field(default="#ffffff", pattern="^#[0-9A-Fa-f]{6}$")
    config: dict = Field(default_factory=dict)


class OrganizacionCreate(OrganizacionBase):
    """Schema para crear organizacion."""
    tipo_licencia: str = Field(default="equipo")


class OrganizacionUpdate(VaciosANone):
    """Schema para actualizar organizacion."""
    nombre: Optional[str] = Field(None, min_length=2, max_length=255)
    color_primario: Optional[str] = None
    color_secundario: Optional[str] = None
    config: Optional[dict] = None
    tipo_licencia: Optional[str] = None


class OrganizacionResponse(OrganizacionBase):
    """Schema de respuesta de organizacion."""
    id: UUID
    logo_url: Optional[str] = None
    tipo_licencia: str = "equipo"
    owner_id: Optional[UUID] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# ============ Equipo ============

class EquipoBase(BaseModel):
    """Schema base de equipo."""
    nombre: str = Field(..., min_length=2, max_length=255)
    categoria: Optional[str] = Field(None, max_length=100)
    temporada: Optional[str] = Field(None, max_length=20)
    num_jugadores_plantilla: int = Field(default=22, ge=5, le=50)
    sistema_juego: str = Field(default="1-4-3-3", max_length=20)
    config: dict = Field(default_factory=dict)


class EquipoCreate(EquipoBase):
    """Schema para crear equipo."""
    organizacion_id: Optional[UUID] = None


class EquipoUpdate(VaciosANone):
    """Schema para actualizar equipo."""
    nombre: Optional[str] = Field(None, min_length=2, max_length=255)
    categoria: Optional[str] = None
    temporada: Optional[str] = None
    num_jugadores_plantilla: Optional[int] = None
    sistema_juego: Optional[str] = None
    config: Optional[dict] = None
    activo: Optional[bool] = None


class EquipoResponse(EquipoBase):
    """Schema de respuesta de equipo."""
    id: UUID
    organizacion_id: UUID
    activo: bool
    temporada_anterior_id: Optional[UUID] = None
    temporada_id: Optional[UUID] = None
    created_at: datetime
    updated_at: datetime

    # Estadisticas
    num_sesiones: Optional[int] = None
    num_tareas: Optional[int] = None

    class Config:
        from_attributes = True


class EquipoDetalleResponse(EquipoResponse):
    """EquipoResponse + contadores de detalle para la vista de un equipo.

    Nota: `num_jugadores_plantilla` (heredado de EquipoBase) es la capacidad
    objetivo configurada para el equipo (5-50, editable), NO el numero real
    de jugadores dados de alta. Ese conteo real va en `num_jugadores`.
    """
    num_jugadores: int = 0
    num_staff: int = 0
    num_partidos: int = 0
    num_lesiones_activas: int = 0


class PromocionJugador(BaseModel):
    """Jugador que pasa a otro equipo del club en la nueva temporada (p. ej. sube de categoría)."""
    jugador_id: UUID
    equipo_id: UUID


class NuevaTemporadaRequest(VaciosANone):
    """Crea la siguiente temporada de un equipo existente."""
    temporada: str = Field(..., min_length=2, max_length=20)
    nombre: Optional[str] = None
    jugadores_continuan: List[UUID] = Field(default_factory=list)
    promociones: List[PromocionJugador] = Field(default_factory=list)


class NuevaTemporadaResponse(BaseModel):
    equipo_anterior_id: UUID
    equipo_nuevo: EquipoResponse
    jugadores_movidos: int
    jugadores_promocionados: int = 0
    temporada_id: Optional[UUID] = None


class EquipoListResponse(BaseModel):
    """Schema para lista de equipos."""
    data: List[EquipoResponse]
    total: int


# ============ Usuario ============

class UsuarioBase(BaseModel):
    """Schema base de usuario."""
    email: EmailStr
    username: Optional[str] = Field(None, min_length=3, max_length=50)
    nombre: str = Field(..., min_length=2, max_length=255)
    apellidos: Optional[str] = Field(None, max_length=255)
    rol: RolUsuario = Field(default=RolUsuario.TECNICO_ASISTENTE)
    config: dict = Field(default_factory=dict)


class UsuarioCreate(UsuarioBase):
    """Schema para crear usuario (registro)."""
    password: str = Field(..., min_length=8)
    organizacion_nombre: Optional[str] = None
    fecha_nacimiento: Optional[date] = None
    gdpr_consentimiento: bool = False


class UsuarioUpdate(VaciosANone):
    """Schema para actualizar usuario."""
    nombre: Optional[str] = Field(None, min_length=2, max_length=255)
    apellidos: Optional[str] = None
    config: Optional[dict] = None
    fecha_nacimiento: Optional[date] = None


class UsuarioUpdateAdmin(UsuarioUpdate):
    """Schema para que admin actualice usuario."""
    rol: Optional[RolUsuario] = None
    activo: Optional[bool] = None
    mfa_enabled: Optional[bool] = None


class UsuarioResponse(UsuarioBase):
    """Schema de respuesta de usuario."""
    id: UUID
    organizacion_id: Optional[UUID] = None
    avatar_url: Optional[str] = None
    activo: bool = True
    es_menor: bool = False
    fecha_nacimiento: Optional[date] = None
    mfa_enabled: bool = False
    gdpr_consentimiento: bool = False
    gdpr_consentimiento_fecha: Optional[datetime] = None
    ultimo_acceso: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime

    # Equipos del usuario
    equipos: List[EquipoResponse] = []

    # Organizacion
    organizacion: Optional[OrganizacionResponse] = None

    class Config:
        from_attributes = True


class UsuarioListResponse(BaseModel):
    """Schema para lista de usuarios."""
    data: List[UsuarioResponse]
    total: int


# ============ Relacion Usuario-Equipo ============

class UsuarioEquipoBase(BaseModel):
    """Schema base de relacion usuario-equipo."""
    usuario_id: UUID
    equipo_id: UUID
    rol_en_equipo: RolEnEquipo = Field(default=RolEnEquipo.SEGUNDO_ENTRENADOR)


class UsuarioEquipoCreate(UsuarioEquipoBase):
    """Schema para asignar usuario a equipo."""
    pass


class UsuarioEquipoResponse(UsuarioEquipoBase):
    """Schema de respuesta de relacion."""
    id: UUID
    created_at: datetime

    usuario: Optional[UsuarioResponse] = None
    equipo: Optional[EquipoResponse] = None

    class Config:
        from_attributes = True


# ============ Auth ============

class LoginRequest(VaciosANone):
    """Schema para login. `email` acepta tanto un email real (staff invitado)
    como un username plano (superadmin/administrador_club/coordinador_club)."""
    email: str
    password: str


class TokenResponse(BaseModel):
    """Schema de respuesta de token."""
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UsuarioResponse


class RefreshTokenRequest(VaciosANone):
    """Schema para refrescar token."""
    refresh_token: str

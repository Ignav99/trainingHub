"""
TrainingHub Pro - Modelos de Tarea
Schemas Pydantic para tareas de entrenamiento.
"""

from pydantic import BaseModel, Field, computed_field, model_validator
from typing import Optional, List, Any
from datetime import datetime
from uuid import UUID
from enum import Enum
from app.models.vacios import VaciosANone


class FaseJuego(str, Enum):
    """Fases del juego."""
    ATAQUE_ORGANIZADO = "ataque_organizado"
    DEFENSA_ORGANIZADA = "defensa_organizada"
    TRANSICION_AD = "transicion_ataque_defensa"
    TRANSICION_DA = "transicion_defensa_ataque"
    BALON_PARADO_OFENSIVO = "balon_parado_ofensivo"
    BALON_PARADO_DEFENSIVO = "balon_parado_defensivo"


class Densidad(str, Enum):
    """Densidad del esfuerzo."""
    ALTA = "alta"
    MEDIA = "media"
    BAJA = "baja"


class NivelCognitivo(int, Enum):
    """Niveles de carga cognitiva."""
    BAJO = 1
    MEDIO = 2
    ALTO = 3


class ModalidadTarea(str, Enum):
    """Enfoque metodológico de la tarea."""
    ANALITICA = "analitica"
    GLOBAL = "global"
    COMPETITIVA = "competitiva"
    GENERAL = "general"


class TipoContraccion(str, Enum):
    """Tipos de contracción muscular."""
    CONCENTRICA = "concentrica"
    EXCENTRICA = "excentrica"
    ISOMETRICA = "isometrica"
    PLIOMETRICA = "pliometrica"


class ZonaCuerpo(str, Enum):
    """Zona corporal del ejercicio."""
    TREN_SUPERIOR = "tren_superior"
    TREN_INFERIOR = "tren_inferior"
    CORE = "core"
    FULL_BODY = "full_body"


class ObjetivoGym(str, Enum):
    """Objetivo del ejercicio de gimnasio."""
    FUERZA_MAXIMA = "fuerza_maxima"
    HIPERTROFIA = "hipertrofia"
    POTENCIA = "potencia"
    RESISTENCIA_MUSCULAR = "resistencia_muscular"
    MOVILIDAD = "movilidad"
    ACTIVACION = "activacion"
    RECUPERACION = "recuperacion"


# ============ Schemas de Categoría ============

class CategoriaTareaBase(BaseModel):
    """Schema base de categoría de tarea."""
    codigo: str = Field(..., max_length=10, example="JDP")
    nombre: str = Field(..., max_length=100, example="Juego de Posición")
    nombre_corto: Optional[str] = None
    descripcion: Optional[str] = None
    naturaleza: Optional[str] = None  # micro, meso, macro
    objetivo_principal: Optional[str] = None
    icono: Optional[str] = None
    color: Optional[str] = None


class CategoriaTareaResponse(CategoriaTareaBase):
    """Schema de respuesta de categoría."""
    id: UUID
    orden: int
    activo: bool
    
    class Config:
        from_attributes = True


# ============ Schemas de Tarea ============

class ReglaProvocacion(BaseModel):
    """Schema para una regla de provocación."""
    texto: str
    tipo: Optional[str] = None  # técnica, táctica, psicológica


class CoachingPoint(BaseModel):
    """Schema para un coaching point."""
    texto: str
    prioridad: Optional[int] = 1  # 1-3


class TareaBase(BaseModel):
    """Schema base de tarea - campos comunes."""
    titulo: str = Field(..., min_length=1, max_length=255)
    codigo: Optional[str] = Field(None, max_length=50)
    
    # Tiempo
    duracion_total: int = Field(..., gt=0, description="Duración en minutos")
    num_series: int = Field(default=1, ge=1)
    duracion_serie: Optional[int] = None
    tiempo_descanso: Optional[int] = Field(default=0, description="Descanso en segundos")
    
    # Espacio
    espacio_largo: Optional[float] = Field(None, ge=0)
    espacio_ancho: Optional[float] = Field(None, ge=0)
    espacio_forma: str = Field(default="rectangular")
    
    # Jugadores
    num_jugadores_min: int = Field(..., ge=1)
    num_jugadores_max: Optional[int] = None
    num_porteros: int = Field(default=0, ge=0)
    estructura_equipos: Optional[str] = Field(None, example="4vs4+3")
    
    # Descripción
    descripcion: Optional[str] = None
    desarrollo: Optional[str] = None
    reglas: Optional[str] = None
    anotaciones: Optional[str] = None
    como_inicia: Optional[str] = None
    como_finaliza: Optional[str] = None
    
    # Reglas de provocación (legacy arrays; preferir `reglas` texto)
    reglas_tecnicas: List[str] = Field(default_factory=list)
    reglas_tacticas: List[str] = Field(default_factory=list)
    reglas_psicologicas: List[str] = Field(default_factory=list)
    forma_puntuar: Optional[str] = None
    # Formulario "Crea tu ejercicio" (docs/mejoras/crear_tarea.png)
    complejidad: Optional[str] = None
    dificultad: Optional[int] = Field(None, ge=1, le=5)
    exigencia: Optional[int] = Field(None, ge=1, le=5)
    complejidad_go: Optional[int] = Field(None, ge=1, le=5, description="SIATE GO 1–5")
    complejidad_pes: Optional[int] = Field(None, ge=1, le=5, description="SIATE PES 1–5")
    
    # Familia madre → variantes
    tarea_origen_id: Optional[UUID] = None
    tipo_variante: Optional[str] = Field(
        None,
        description="original | progresion | regresion | adaptacion | contexto | reglas",
    )
    
    # Contenido táctico
    fase_juego: Optional[FaseJuego] = None
    principio_tactico: Optional[str] = None
    subprincipio_tactico: Optional[str] = None
    accion_tecnica: Optional[str] = None
    intencion_tactica: Optional[str] = None
    modalidad: Optional[ModalidadTarea] = None
    objetivos_tacticos: List[str] = Field(default_factory=list)
    objetivos_tecnicos: List[str] = Field(default_factory=list)
    orientaciones_fisicas: List[str] = Field(default_factory=list)
    etiquetas_fisicas: List[str] = Field(default_factory=list)
    
    # Carga física
    tipo_esfuerzo: Optional[str] = None
    ratio_trabajo_descanso: Optional[str] = None
    densidad: Optional[Densidad] = None
    fc_esperada_min: Optional[int] = Field(None, ge=0, le=220)
    fc_esperada_max: Optional[int] = Field(None, ge=0, le=220)
    
    # Carga cognitiva
    nivel_cognitivo: Optional[NivelCognitivo] = None
    
    # Coaching points
    consignas_ofensivas: List[str] = Field(default_factory=list)
    consignas_defensivas: List[str] = Field(default_factory=list)
    errores_comunes: List[str] = Field(default_factory=list)
    
    # Gráfico
    grafico_svg: Optional[str] = None
    grafico_data: Optional[dict] = None

    # Extended fields
    objetivo_fisico: Optional[str] = None
    objetivo_psicologico: Optional[str] = None
    variantes: List[str] = Field(default_factory=list)
    progresiones: List[str] = Field(default_factory=list)
    regresiones: List[str] = Field(default_factory=list)
    material: List[str] = Field(default_factory=list)
    video_url: Optional[str] = None

    # Metadata
    es_plantilla: bool = False
    es_publica: bool = False
    tags: List[str] = Field(default_factory=list)

    # Campos de preparación física / gimnasio
    es_complementaria: Optional[bool] = False
    grupo_muscular: Optional[List[str]] = None
    equipamiento: Optional[List[str]] = None
    tipo_contraccion: Optional[TipoContraccion] = None
    zona_cuerpo: Optional[ZonaCuerpo] = None
    objetivo_gym: Optional[ObjetivoGym] = None
    series_repeticiones: Optional[dict] = None  # {"series":4,"repeticiones":"8-10","descanso_seg":90,"porcentaje_rm":75}
    protocolo_progresion: Optional[str] = None

    @model_validator(mode="before")
    @classmethod
    def coerce_list_fields(cls, data: Any) -> Any:
        """Coerce string values to lists for JSONB array fields.
        AI-created tasks may store these as strings instead of arrays."""
        if not isinstance(data, dict):
            return data
        list_fields = [
            "reglas_tecnicas", "reglas_tacticas", "reglas_psicologicas",
            "consignas_ofensivas", "consignas_defensivas", "errores_comunes",
            "tags", "variantes", "progresiones", "regresiones", "material",
            "grupo_muscular", "equipamiento",
            "objetivos_tacticos", "objetivos_tecnicos",
            "orientaciones_fisicas", "etiquetas_fisicas",
        ]
        for field in list_fields:
            val = data.get(field)
            if val is None or isinstance(val, list):
                continue
            if isinstance(val, str):
                # Split on newlines if multi-line, otherwise single-element list
                stripped = val.strip()
                if not stripped:
                    data[field] = []
                elif "\n" in stripped:
                    data[field] = [line.strip() for line in stripped.split("\n") if line.strip()]
                else:
                    data[field] = [stripped]
            else:
                data[field] = []
        return data


class TareaCreate(TareaBase):
    """Schema para crear tarea.
    categoria_id accepts either a UUID or a category codigo (e.g. 'JDP').
    The endpoint resolves codigos to UUIDs before inserting.
    """
    categoria_id: str  # UUID or codigo — resolved in endpoint
    equipo_id: Optional[UUID] = None  # None = disponible para toda la org


class TareaUpdate(VaciosANone):
    """Schema para actualizar tarea - todos los campos opcionales."""
    titulo: Optional[str] = Field(None, min_length=3, max_length=255)
    categoria_id: Optional[str] = None  # UUID or codigo — resolved in endpoint

    duracion_total: Optional[int] = Field(None, gt=0)
    num_series: Optional[int] = Field(None, ge=1)
    duracion_serie: Optional[int] = None
    tiempo_descanso: Optional[int] = None

    espacio_largo: Optional[float] = None
    espacio_ancho: Optional[float] = None
    espacio_forma: Optional[str] = None

    num_jugadores_min: Optional[int] = Field(None, ge=1)
    num_jugadores_max: Optional[int] = None
    num_porteros: Optional[int] = None
    estructura_equipos: Optional[str] = None

    descripcion: Optional[str] = None
    desarrollo: Optional[str] = None
    reglas: Optional[str] = None
    anotaciones: Optional[str] = None
    como_inicia: Optional[str] = None
    como_finaliza: Optional[str] = None

    reglas_tecnicas: Optional[List[str]] = None
    reglas_tacticas: Optional[List[str]] = None
    reglas_psicologicas: Optional[List[str]] = None
    forma_puntuar: Optional[str] = None
    # Formulario "Crea tu ejercicio" (docs/mejoras/crear_tarea.png)
    complejidad: Optional[str] = None
    dificultad: Optional[int] = Field(None, ge=1, le=5)
    exigencia: Optional[int] = Field(None, ge=1, le=5)
    complejidad_go: Optional[int] = Field(None, ge=1, le=5)
    complejidad_pes: Optional[int] = Field(None, ge=1, le=5)

    tarea_origen_id: Optional[UUID] = None
    tipo_variante: Optional[str] = None

    fase_juego: Optional[FaseJuego] = None
    principio_tactico: Optional[str] = None
    subprincipio_tactico: Optional[str] = None
    accion_tecnica: Optional[str] = None
    intencion_tactica: Optional[str] = None
    modalidad: Optional[ModalidadTarea] = None
    objetivos_tacticos: Optional[List[str]] = None
    objetivos_tecnicos: Optional[List[str]] = None
    orientaciones_fisicas: Optional[List[str]] = None
    etiquetas_fisicas: Optional[List[str]] = None

    tipo_esfuerzo: Optional[str] = None
    m2_por_jugador: Optional[float] = None
    ratio_trabajo_descanso: Optional[str] = None
    densidad: Optional[Densidad] = None
    fc_esperada_min: Optional[int] = None
    fc_esperada_max: Optional[int] = None

    nivel_cognitivo: Optional[NivelCognitivo] = None

    consignas_ofensivas: Optional[List[str]] = None
    consignas_defensivas: Optional[List[str]] = None
    errores_comunes: Optional[List[str]] = None

    grafico_svg: Optional[str] = None
    grafico_data: Optional[dict] = None

    es_plantilla: Optional[bool] = None
    es_publica: Optional[bool] = None
    tags: Optional[List[str]] = None

    # Extended fields
    objetivo_fisico: Optional[str] = None
    objetivo_psicologico: Optional[str] = None
    variantes: Optional[List[str]] = None
    progresiones: Optional[List[str]] = None
    regresiones: Optional[List[str]] = None
    material: Optional[List[str]] = None
    video_url: Optional[str] = None

    # Campos de preparación física / gimnasio
    es_complementaria: Optional[bool] = None
    grupo_muscular: Optional[List[str]] = None
    equipamiento: Optional[List[str]] = None
    tipo_contraccion: Optional[TipoContraccion] = None
    zona_cuerpo: Optional[ZonaCuerpo] = None
    objetivo_gym: Optional[ObjetivoGym] = None
    series_repeticiones: Optional[dict] = None
    protocolo_progresion: Optional[str] = None


class TareaResponse(TareaBase):
    """Schema de respuesta de tarea."""
    id: UUID
    categoria_id: Optional[UUID] = None
    organizacion_id: UUID
    equipo_id: Optional[UUID] = None
    creado_por: Optional[UUID] = None
    
    grafico_url: Optional[str] = None
    
    m2_por_jugador: Optional[float] = None
    valoracion_media: Optional[float] = None
    num_usos: int = 0
    
    created_at: datetime
    updated_at: datetime
    
    # Relaciones
    categoria: Optional[CategoriaTareaResponse] = None

    # Campos enriquecidos (vienen del JOIN, no de la tabla)
    creador_nombre: Optional[str] = None
    equipo_nombre: Optional[str] = None
    num_variantes: Optional[int] = None
    madre_titulo: Optional[str] = None

    @computed_field
    @property
    def m2_calculado(self) -> Optional[float]:
        """Calcula m² por jugador automáticamente."""
        if self.espacio_largo and self.espacio_ancho and self.num_jugadores_min:
            area = self.espacio_largo * self.espacio_ancho
            return round(area / self.num_jugadores_min, 1)
        return None
    
    class Config:
        from_attributes = True


class TareaListResponse(BaseModel):
    """Schema para lista de tareas con paginación."""
    data: List[TareaResponse]
    total: int
    page: int
    limit: int
    pages: int


# ============ Schemas para Filtros ============

class TareaFiltros(BaseModel):
    """Filtros canónicos para buscar tareas (alineados con el creador)."""
    categoria: Optional[str] = None  # código de tipología
    fase_juego: Optional[FaseJuego] = None
    modalidad: Optional[ModalidadTarea] = None
    principio_tactico: Optional[str] = None  # subfase
    objetivo_tactico: Optional[str] = None
    objetivo_tecnico: Optional[str] = None
    orientacion_fisica: Optional[str] = None
    jugadores_min: Optional[int] = None
    jugadores_max: Optional[int] = None
    duracion_min: Optional[int] = None
    duracion_max: Optional[int] = None
    solo_plantillas: bool = False
    solo_publicas: bool = False
    solo_madres: bool = False
    solo_variantes: bool = False
    tipo_variante: Optional[str] = None
    tarea_origen_id: Optional[UUID] = None
    equipo_id: Optional[UUID] = None
    busqueda: Optional[str] = None
    es_complementaria: Optional[bool] = None
    zona_cuerpo: Optional[ZonaCuerpo] = None
    objetivo_gym: Optional[ObjetivoGym] = None


class CrearVarianteRequest(VaciosANone):
    """Crear una variante a partir de una tarea madre."""
    tipo_variante: str = Field(
        default="adaptacion",
        pattern="^(progresion|regresion|adaptacion|contexto|reglas)$",
    )
    titulo: Optional[str] = Field(None, min_length=3, max_length=255)
    desarrollo: Optional[str] = None
    reglas: Optional[str] = None
    anotaciones: Optional[str] = None
    objetivos_tacticos: Optional[List[str]] = None
    objetivos_tecnicos: Optional[List[str]] = None
    es_publica: Optional[bool] = True

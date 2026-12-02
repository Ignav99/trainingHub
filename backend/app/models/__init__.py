"""
TrainingHub Pro - Models Package
Exporta todos los modelos Pydantic.
"""

from app.models.tarea import (
    FaseJuego,
    Densidad,
    NivelCognitivo,
    ModalidadTarea,
    TipoContraccion,
    ZonaCuerpo,
    ObjetivoGym,
    CategoriaTareaBase,
    CategoriaTareaResponse,
    TareaBase,
    TareaCreate,
    TareaUpdate,
    TareaResponse,
    TareaListResponse,
    TareaFiltros,
    CrearVarianteRequest,
)

from app.models.sesion import (
    MatchDay,
    FaseSesion,
    EstadoSesion,
    Intensidad,
    GrupoFormacion,
    EspacioFormacion,
    FormacionEquipos,
    FormacionEquiposUpdate,
    SesionTareaBase,
    SesionTareaCreate,
    SesionTareaResponse,
    SesionTareaUpdate,
    SesionTareasBatchUpdate,
    SesionBase,
    SesionCreate,
    SesionUpdate,
    SesionResponse,
    SesionListResponse,
    SesionFiltros,
    RecomendadorInput,
    RecomendadorOutput,
    TareaRecomendada,
    MatchDayConfig,
    # AI Recommender
    AITareaNueva,
    AIRecomendadorInput,
    AIRecomendadorOutput,
    AIFaseRecomendacion,
    AICargaEstimada,
    # Drag & Drop Reordenar
    ReordenarSesionItem,
    ReordenarSesionesRequest,
)

from app.models.asistencia import (
    MotivoAusencia,
    TipoParticipacion,
    AsistenciaCreate,
    AsistenciaBatchCreate,
    AsistenciaUpdate,
    AsistenciaResponse,
    AsistenciaListResponse,
    AsistenciaResumen,
    AsistenciaHistoricoJugador,
    AsistenciaHistoricoResponse,
)

from app.models.usuario import (
    RolUsuario,
    RolEnEquipo,
    OrganizacionBase,
    OrganizacionCreate,
    OrganizacionUpdate,
    OrganizacionResponse,
    EquipoBase,
    EquipoCreate,
    EquipoUpdate,
    EquipoResponse,
    EquipoListResponse,
    EquipoDetalleResponse,
    NuevaTemporadaRequest,
    NuevaTemporadaResponse,
    UsuarioBase,
    UsuarioCreate,
    UsuarioUpdate,
    UsuarioUpdateAdmin,
    UsuarioResponse,
    UsuarioListResponse,
    UsuarioEquipoBase,
    UsuarioEquipoCreate,
    UsuarioEquipoResponse,
    LoginRequest,
    TokenResponse,
    RefreshTokenRequest,
)

from app.models.jugador import (
    PiernaDominante,
    EstadoJugador,
    Posicion,
    JugadorBase,
    JugadorCreate,
    JugadorUpdate,
    JugadorMoverEquipo,
    JugadorResponse,
    JugadorListResponse,
    JugadorFiltros,
    JugadorInvitadoCreate,
    PosicionResponse,
    PosicionListResponse,
)

from app.models.partido import (
    TipoCompeticion,
    LocaliaPartido,
    ResultadoPartido,
    RivalBase,
    RivalCreate,
    RivalUpdate,
    RivalResponse,
    RivalListResponse,
    PartidoBase,
    PartidoCreate,
    PartidoUpdate,
    PartidoResponse,
    PartidoListResponse,
    PartidoFiltros,
)

from app.models.microciclo import (
    EstadoMicrociclo,
    MicrocicloBase,
    MicrocicloCreate,
    MicrocicloUpdate,
    MicrocicloResponse,
    MicrocicloListResponse,
)

from app.models.rpe import (
    RPEBase,
    RPECreate,
    RPEUpdate,
    RPEResponse,
    RPEListResponse,
    RPESesionAssignItem,
    RPESesionAssignRequest,
    RPESesionJugador,
    RPESesionAssignResponse,
    WellnessCreate,
    WellnessResponse,
    WellnessBulkItem,
)

from app.models.carga import (
    NivelCarga,
    CargaJugadorResponse,
    CargaEquipoResponse,
    WellnessUpdate,
)

from app.models.convocatoria import (
    ConvocatoriaBase,
    ConvocatoriaCreate,
    ConvocatoriaUpdate,
    ConvocatoriaResponse,
    ConvocatoriaListResponse,
    RendimientoNotaUpsert,
    RendimientoNotaResponse,
    JugadorResumenConvocatorias,
    ResumenEquipoConvocatoriasResponse,
)

from app.models.estadistica_partido import (
    EstadisticaPartidoBase,
    EstadisticaPartidoCreate,
    EstadisticaPartidoUpdate,
    EstadisticaPartidoResponse,
)

from app.models.comunicacion import (
    TipoConversacion,
    TipoMensaje,
    RolParticipante,
    PrioridadNotificacion,
    ConversacionBase,
    ConversacionCreate,
    ConversacionResponse,
    MensajeBase,
    MensajeCreate,
    MensajeResponse,
    ParticipanteResponse,
    NotificacionBase,
    NotificacionCreate,
    NotificacionResponse,
    NotificacionListResponse,
)

from app.models.ai_chat import (
    RolMensajeAI,
    AIConversacionBase,
    AIConversacionCreate,
    AIConversacionResponse,
    AIMensajeBase,
    AIMensajeCreate,
    AIMensajeResponse,
    AIChatRequest,
    AIChatResponse,
)

from app.models.knowledge_base import (
    TipoDocumentoKB,
    EstadoDocumentoKB,
    DocumentoKBBase,
    DocumentoKBCreate,
    DocumentoKBResponse,
    ChunkKBResponse,
    KBSearchRequest,
    KBSearchResult,
    KBSearchResponse,
)

# New models for licensing, roles, and security
from app.models.suscripcion import (
    TipoLicencia,
    EstadoSuscripcion,
    CicloSuscripcion,
    AccionHistorial,
    PlanResponse,
    PlanListResponse,
    SuscripcionResponse,
    SuscripcionCreate,
    SuscripcionUpdate,
    SuscripcionUpgrade,
    CheckoutSessionRequest,
    CheckoutSessionResponse,
    HistorialSuscripcionResponse,
    HistorialListResponse,
    UsageResponse,
)

from app.models.invitacion import (
    EstadoInvitacion,
    EstadoTransferencia,
    InvitacionCreate,
    InvitacionResponse,
    InvitacionListResponse,
    InvitacionVerifyResponse,
    InvitacionAcceptRequest,
    TransferenciaCreate,
    TransferenciaResponse,
)

from app.models.gdpr import (
    TipoConsentimiento,
    TipoSolicitudGDPR,
    EstadoSolicitudGDPR,
    RelacionTutor,
    MetodoConsentimiento,
    VinculoTutorCreate,
    VinculoTutorResponse,
    VinculoTutorListResponse,
    ConsentimientoCreate,
    ConsentimientoResponse,
    ConsentimientoListResponse,
    ConsentimientoBulkCreate,
    SolicitudGDPRCreate,
    SolicitudGDPRResponse,
    SolicitudGDPRListResponse,
    SolicitudGDPRUpdateAdmin,
    TutorVerifyResponse,
    TutorAcceptRequest,
    DataExportResponse,
)

from app.models.rival_informe import (
    RivalInformeResponse,
)

from app.models.descanso import (
    DescansoCreate,
    DescansoResponse,
)

from app.models.abp import (
    TipoABP,
    LadoABP,
    SubtipoABP,
    SistemaMarcaje,
    ABPPlayerRol,
    ABPFase,
    ABPAsignacion,
    ABPJugadaBase,
    ABPJugadaCreate,
    ABPJugadaUpdate,
    ABPJugadaResponse,
    ABPRivalJugadaBase,
    ABPRivalJugadaCreate,
    ABPRivalJugadaUpdate,
    ABPRivalJugadaResponse,
    ABPPartidoJugadaCreate,
    ABPPartidoJugadaResponse,
    ABPSesionJugadaCreate,
    ABPSesionJugadaResponse,
    ABPPartidoPlanJugadaItem,
    ABPPartidoPlanFullSave,
    ABPPartidoPlanResponse,
    ABPPartidoPlanFullResponse,
)

from app.models.portero_tarea import (
    TipoPorteroTarea,
    PorteroTareaBase,
    PorteroTareaCreate,
    PorteroTareaUpdate,
    PorteroTareaResponse,
)

from app.models.video import (
    VideoPartidoCreate,
    VideoPartidoUpdate,
    VideoPartidoResponse,
)

from app.models.video_anotacion import (
    VideoAnotacionCreate,
    VideoAnotacionUpdate,
    VideoAnotacionResponse,
)

from app.models.nutricion import (
    ObjetivoNutricional,
    TipoComida,
    ContextoNutricional,
    AlimentoItem,
    ComidaPlan,
    PerfilNutricionalCreate,
    PerfilNutricionalUpdate,
    PerfilNutricionalResponse,
    PlantillaNutricionalCreate,
    PlantillaNutricionalUpdate,
    PlantillaNutricionalResponse,
    PlanNutricionalDiaCreate,
    PlanNutricionalDiaUpdate,
    PlanNutricionalDiaResponse,
    SuplementacionCreate,
    SuplementacionUpdate,
    SuplementacionResponse,
    ComposicionCorporalCreate,
    ComposicionCorporalResponse,
    NutricionOverviewResponse,
)

from app.models.ficha_clinica import (
    BloqueEvaluacion,
    MomentoEvaluacion,
    EvaluacionCreate,
    EvaluacionUpdate,
    EvaluacionResponse,
    EvaluacionListResponse,
)

from app.models.medico import (
    TipoRegistroMedico,
    EstadoRegistroMedico,
    AccionMedica,
    DisponibilidadOperativa,
    SeveridadLesion,
    LadoCorporal,
    FaseRTP,
    TipoPruebaMedica,
    RegistroMedicoCreate,
    RegistroMedicoUpdate,
    RegistroMedicoResponse,
    RegistroMedicoSummary,
    RegistroMedicoListResponse,
    MarkFitRequest,
    PruebaMedicaCreate,
    PruebaMedicaUpdate,
    PruebaMedicaResponse,
    AccesoMedicoLogResponse,
    AccesoMedicoLogListResponse,
    PermisosPersonalizadosCreate,
    PermisosPersonalizadosResponse,
)

from app.models.video_tag import (
    VideoTagCategoryCreate,
    VideoTagCategoryUpdate,
    VideoTagCategoryResponse,
    VideoTagDescriptorCreate,
    VideoTagDescriptorUpdate,
    VideoTagDescriptorResponse,
    VideoTagCreate,
    VideoTagBulkCreate,
    VideoTagUpdate,
    VideoTagResponse,
)

from app.models.video_playlist import (
    VideoPlaylistCreate,
    VideoPlaylistUpdate,
    VideoPlaylistResponse,
    VideoPlaylistItemCreate,
    VideoPlaylistItemResponse,
)

from app.models.entrenamiento_margen import (
    EstadoEntrenamientoMargen,
    FaseRecuperacion,
    TipoEjercicioMargen,
    EntrenamientoMargenTareaCreate,
    EntrenamientoMargenTareaResponse,
    EntrenamientoMargenCreate,
    EntrenamientoMargenUpdate,
    EntrenamientoMargenResponse,
    FASES_RECUPERACION_INFO,
    TIPOS_EJERCICIO_MARGEN_INFO,
)

# Fase 1 — Plan de Partido, Informe Rival, Alertas
from app.models.plan_partido import (
    EstadoPlanPartido,
    AlturaBloque,
    TipoPresion,
    TipoEmparejamiento,
    MovimientoClave,
    Emparejamiento,
    EspacioCampo,
    FasePlan,
    FasePlanABP,
    CambioPrevisto,
    MomentoPartido,
    EscenarioPartido,
    PlanPartidoBase,
    PlanPartidoCreate,
    PlanPartidoUpdate,
    PlanPartidoResponse,
    RivalJugadorClave,
    RivalPartidoHistorico,
    InformeRivalEnriquecidoCreate,
    InformeRivalEnriquecidoResponse,
    TipoAlerta,
    PrioridadAlerta,
    AlertaCreate,
    AlertaUpdate,
    AlertaResponse,
    VistaCompletaMicrociclo,
)

from app.models.equipacion import (
    PatronCamiseta,
    TipoEquipacion,
    EquipacionBase,
    EquipacionUpsert,
    EquipacionResponse,
)

__all__ = [
    # Tarea
    "FaseJuego", "Densidad", "NivelCognitivo", "ModalidadTarea",
    "TipoContraccion", "ZonaCuerpo", "ObjetivoGym",
    "CategoriaTareaBase", "CategoriaTareaResponse",
    "TareaBase", "TareaCreate", "TareaUpdate", "TareaResponse",
    "TareaListResponse", "TareaFiltros", "CrearVarianteRequest",
    # Sesion
    "MatchDay", "FaseSesion", "EstadoSesion", "Intensidad",
    "GrupoFormacion", "EspacioFormacion", "FormacionEquipos", "FormacionEquiposUpdate",
    "SesionTareaBase", "SesionTareaCreate", "SesionTareaResponse",
    "SesionTareaUpdate", "SesionTareasBatchUpdate",
    "SesionBase", "SesionCreate", "SesionUpdate", "SesionResponse",
    "SesionListResponse", "SesionFiltros",
    "RecomendadorInput", "RecomendadorOutput", "TareaRecomendada", "MatchDayConfig",
    "AITareaNueva", "AIRecomendadorInput", "AIRecomendadorOutput",
    "AIFaseRecomendacion", "AICargaEstimada", "ReordenarSesionItem", "ReordenarSesionesRequest",
    # Asistencia
    "MotivoAusencia", "TipoParticipacion", "AsistenciaCreate", "AsistenciaBatchCreate",
    "AsistenciaUpdate", "AsistenciaResponse", "AsistenciaListResponse",
    "AsistenciaResumen",
    "AsistenciaHistoricoJugador", "AsistenciaHistoricoResponse",
    # Usuario
    "RolUsuario", "RolEnEquipo",
    "OrganizacionBase", "OrganizacionCreate", "OrganizacionUpdate", "OrganizacionResponse",
    "EquipoBase", "EquipoCreate", "EquipoUpdate", "EquipoResponse", "EquipoListResponse",
    "EquipoDetalleResponse",
    "NuevaTemporadaRequest", "NuevaTemporadaResponse",
    "UsuarioBase", "UsuarioCreate", "UsuarioUpdate", "UsuarioUpdateAdmin",
    "UsuarioResponse", "UsuarioListResponse",
    "UsuarioEquipoBase", "UsuarioEquipoCreate", "UsuarioEquipoResponse",
    "LoginRequest", "TokenResponse", "RefreshTokenRequest",
    # Jugador
    "PiernaDominante", "EstadoJugador", "Posicion",
    "JugadorBase", "JugadorCreate", "JugadorUpdate", "JugadorResponse",
    "JugadorListResponse", "JugadorFiltros", "JugadorInvitadoCreate",
    "PosicionResponse", "PosicionListResponse",
    # Partido y Rival
    "TipoCompeticion", "LocaliaPartido", "ResultadoPartido",
    "RivalBase", "RivalCreate", "RivalUpdate", "RivalResponse", "RivalListResponse",
    "PartidoBase", "PartidoCreate", "PartidoUpdate", "PartidoResponse",
    "PartidoListResponse", "PartidoFiltros",
    # Microciclo
    "EstadoMicrociclo",
    "MicrocicloBase", "MicrocicloCreate", "MicrocicloUpdate",
    "MicrocicloResponse", "MicrocicloListResponse",
    # RPE
    "RPEBase", "RPECreate", "RPEUpdate", "RPEResponse", "RPEListResponse",
    "RPESesionAssignItem", "RPESesionAssignRequest", "RPESesionJugador",
    "RPESesionAssignResponse",
    "WellnessCreate", "WellnessResponse", "WellnessBulkItem",
    # Carga
    "NivelCarga", "CargaJugadorResponse", "CargaEquipoResponse", "WellnessUpdate",
    # Convocatoria
    "ConvocatoriaBase", "ConvocatoriaCreate", "ConvocatoriaUpdate",
    "ConvocatoriaResponse", "ConvocatoriaListResponse",
    "RendimientoNotaUpsert", "RendimientoNotaResponse",
    "JugadorResumenConvocatorias", "ResumenEquipoConvocatoriasResponse",
    # Estadistica Partido
    "EstadisticaPartidoBase", "EstadisticaPartidoCreate",
    "EstadisticaPartidoUpdate", "EstadisticaPartidoResponse",
    # Comunicacion
    "TipoConversacion", "TipoMensaje", "RolParticipante", "PrioridadNotificacion",
    "ConversacionBase", "ConversacionCreate", "ConversacionResponse",
    "MensajeBase", "MensajeCreate", "MensajeResponse",
    "ParticipanteResponse",
    "NotificacionBase", "NotificacionCreate", "NotificacionResponse", "NotificacionListResponse",
    # AI Chat
    "RolMensajeAI",
    "AIConversacionBase", "AIConversacionCreate", "AIConversacionResponse",
    "AIMensajeBase", "AIMensajeCreate", "AIMensajeResponse",
    "AIChatRequest", "AIChatResponse",
    # Knowledge Base
    "TipoDocumentoKB", "EstadoDocumentoKB",
    "DocumentoKBBase", "DocumentoKBCreate", "DocumentoKBResponse",
    "ChunkKBResponse", "KBSearchRequest", "KBSearchResult", "KBSearchResponse",
    # Suscripciones
    "TipoLicencia", "EstadoSuscripcion", "CicloSuscripcion", "AccionHistorial",
    "PlanResponse", "PlanListResponse",
    "SuscripcionResponse", "SuscripcionCreate", "SuscripcionUpdate", "SuscripcionUpgrade",
    "CheckoutSessionRequest", "CheckoutSessionResponse",
    "HistorialSuscripcionResponse", "HistorialListResponse", "UsageResponse",
    # Invitaciones
    "EstadoInvitacion", "EstadoTransferencia",
    "InvitacionCreate", "InvitacionResponse", "InvitacionListResponse",
    "InvitacionVerifyResponse", "InvitacionAcceptRequest",
    "TransferenciaCreate", "TransferenciaResponse",
    # GDPR
    "TipoConsentimiento", "TipoSolicitudGDPR", "EstadoSolicitudGDPR",
    "RelacionTutor", "MetodoConsentimiento",
    "VinculoTutorCreate", "VinculoTutorResponse", "VinculoTutorListResponse",
    "ConsentimientoCreate", "ConsentimientoResponse", "ConsentimientoListResponse",
    "ConsentimientoBulkCreate",
    "SolicitudGDPRCreate", "SolicitudGDPRResponse", "SolicitudGDPRListResponse",
    "SolicitudGDPRUpdateAdmin",
    "TutorVerifyResponse", "TutorAcceptRequest", "DataExportResponse",
    # Rival Informes
    "RivalInformeResponse",
    # Descansos
    "DescansoCreate", "DescansoResponse",
    # Nutricion
    "ObjetivoNutricional", "TipoComida", "ContextoNutricional",
    "AlimentoItem", "ComidaPlan",
    "PerfilNutricionalCreate", "PerfilNutricionalUpdate", "PerfilNutricionalResponse",
    "PlantillaNutricionalCreate", "PlantillaNutricionalUpdate", "PlantillaNutricionalResponse",
    "PlanNutricionalDiaCreate", "PlanNutricionalDiaUpdate", "PlanNutricionalDiaResponse",
    "SuplementacionCreate", "SuplementacionUpdate", "SuplementacionResponse",
    "ComposicionCorporalCreate", "ComposicionCorporalResponse",
    "NutricionOverviewResponse",
    # Ficha clinica
    "BloqueEvaluacion", "MomentoEvaluacion",
    "EvaluacionCreate", "EvaluacionUpdate", "EvaluacionResponse", "EvaluacionListResponse",
    # Medico
    "TipoRegistroMedico", "EstadoRegistroMedico", "AccionMedica",
    "DisponibilidadOperativa", "SeveridadLesion", "LadoCorporal", "FaseRTP", "TipoPruebaMedica",
    "RegistroMedicoCreate", "RegistroMedicoUpdate", "RegistroMedicoResponse",
    "RegistroMedicoSummary", "RegistroMedicoListResponse",
    "MarkFitRequest", "PruebaMedicaCreate", "PruebaMedicaUpdate", "PruebaMedicaResponse",
    "AccesoMedicoLogResponse", "AccesoMedicoLogListResponse",
    "PermisosPersonalizadosCreate", "PermisosPersonalizadosResponse",
    # Videos Partido
    "VideoPartidoCreate", "VideoPartidoUpdate", "VideoPartidoResponse",
    # Video Anotaciones
    "VideoAnotacionCreate", "VideoAnotacionUpdate", "VideoAnotacionResponse",
    # Portero Tareas
    "TipoPorteroTarea",
    "PorteroTareaBase", "PorteroTareaCreate", "PorteroTareaUpdate", "PorteroTareaResponse",
    # Entrenamientos al Margen
    "EstadoEntrenamientoMargen", "FaseRecuperacion", "TipoEjercicioMargen",
    "EntrenamientoMargenTareaCreate", "EntrenamientoMargenTareaResponse",
    "EntrenamientoMargenCreate", "EntrenamientoMargenUpdate", "EntrenamientoMargenResponse",
    "FASES_RECUPERACION_INFO", "TIPOS_EJERCICIO_MARGEN_INFO",
    # ABP (Balón Parado)
    "TipoABP", "LadoABP", "SubtipoABP", "SistemaMarcaje", "ABPPlayerRol",
    "ABPFase", "ABPAsignacion",
    "ABPJugadaBase", "ABPJugadaCreate", "ABPJugadaUpdate", "ABPJugadaResponse",
    "ABPRivalJugadaBase", "ABPRivalJugadaCreate", "ABPRivalJugadaUpdate", "ABPRivalJugadaResponse",
    "ABPPartidoJugadaCreate", "ABPPartidoJugadaResponse",
    "ABPSesionJugadaCreate", "ABPSesionJugadaResponse",
    "ABPPartidoPlanJugadaItem", "ABPPartidoPlanFullSave",
    "ABPPartidoPlanResponse", "ABPPartidoPlanFullResponse",
    # Video Tags
    "VideoTagCategoryCreate", "VideoTagCategoryUpdate", "VideoTagCategoryResponse",
    "VideoTagDescriptorCreate", "VideoTagDescriptorUpdate", "VideoTagDescriptorResponse",
    "VideoTagCreate", "VideoTagBulkCreate", "VideoTagUpdate", "VideoTagResponse",
    # Video Playlists
    "VideoPlaylistCreate", "VideoPlaylistUpdate", "VideoPlaylistResponse",
    "VideoPlaylistItemCreate", "VideoPlaylistItemResponse",
    # Fase 1 — Plan de Partido + Informe Rival + Alertas
    "EstadoPlanPartido", "AlturaBloque", "TipoPresion", "TipoEmparejamiento",
    "MovimientoClave", "Emparejamiento", "EspacioCampo",
    "FasePlan", "FasePlanABP", "CambioPrevisto",
    "MomentoPartido", "EscenarioPartido",
    "PlanPartidoBase", "PlanPartidoCreate", "PlanPartidoUpdate", "PlanPartidoResponse",
    "RivalJugadorClave", "RivalPartidoHistorico",
    "InformeRivalEnriquecidoCreate", "InformeRivalEnriquecidoResponse",
    "TipoAlerta", "PrioridadAlerta",
    "AlertaCreate", "AlertaUpdate", "AlertaResponse",
    "VistaCompletaMicrociclo",
    # Equipaciones
    "PatronCamiseta", "TipoEquipacion",
    "EquipacionBase", "EquipacionUpsert", "EquipacionResponse",
]

import { api } from './client'
import {
  Sesion,
  SesionFiltros,
  PaginatedResponse,
  RecomendadorInput,
  RecomendadorOutput,
  AIRecomendadorInput,
  AIRecomendadorOutput,
  AsistenciaListResponse,
  Asistencia,
  AsistenciaResumen,
  SugerirEquiposResponse,
  FormacionEquipos,
  InvitadoExterno,
  PorteroTarea,
  PorteroTareaCreate,
} from '@/types'

export interface SesionCreateData {
  titulo: string
  fecha: string
  equipo_id?: string  // Optional: backend will use default in test mode
  match_day: string
  rival?: string
  rival_id?: string
  competicion?: string
  objetivo_principal?: string
  fase_juego_principal?: string
  principio_tactico_principal?: string
  carga_fisica_objetivo?: string
  intensidad_objetivo?: string
  duracion_total?: number
  hora?: string
  lugar?: string
  notas_pre?: string
  id?: string
  materiales?: string[]
  staff_asistentes?: { nombre: string; rol: string; presente?: boolean }[]
  fase_notas?: Record<string, string>
  estructura_fases?: import('@/types').SesionBloque[]
  microciclo_id?: string
  dia_numero?: number
  orden?: number
  plan_partido_id?: string
  fase_plan?: string
  // Variables de diseño de sesión (docs/mejoras/variables_sesion.png)
  espacio_disponible?: string
  jugadores_campo?: number
  numero_sesion?: number
  objetivos?: string[]
  contenidos_ofensivos?: string[]
  contenidos_defensivos?: string[]
  // Taxonomía rediseño
  fases_juego?: string[]
  subfases?: { fase: string; subfase: string; opcion?: string | null }[]
  abp_config?: {
    activo: boolean
    ofensivo?: string[]
    defensivo?: string[]
    lado?: string | null
    lados?: string[]
    tipos?: string[]
  } | null
  contenidos_tecnicos_of?: string[]
  contenidos_tecnicos_def?: string[]
  keywords?: string[]
  objetivo_fisico?: string
  objetivo_psicologico?: string
  contexto_periodo?: string
  dia_carga?: string
  partido_id?: string
  es_pretemporada?: boolean
}

export interface SesionUpdateData extends Partial<SesionCreateData> {
  estado?: string
  notas_post?: string
  microciclo_id?: string
}

interface ListSesionesParams {
  page?: number
  limit?: number
  equipo_id?: string
  match_day?: string
  fecha_desde?: string
  fecha_hasta?: string
  estado?: string
  busqueda?: string
  [key: string]: string | number | boolean | undefined
}

export const sesionesApi = {
  async list(params?: ListSesionesParams): Promise<PaginatedResponse<Sesion>> {
    return api.get<PaginatedResponse<Sesion>>('/sesiones', { params })
  },

  async get(id: string): Promise<Sesion> {
    return api.get<Sesion>(`/sesiones/${id}`)
  },

  async create(data: SesionCreateData): Promise<Sesion> {
    return api.post<Sesion>('/sesiones', data)
  },

  async update(id: string, data: SesionUpdateData): Promise<Sesion> {
    return api.put<Sesion>(`/sesiones/${id}`, data)
  },

  async delete(id: string): Promise<void> {
    return api.delete(`/sesiones/${id}`)
  },

  async addTarea(sesionId: string, data: {
    tarea_id: string
    orden: number
    fase_sesion: string
    duracion_override?: number
    notas?: string
    responsable?: string
  }): Promise<void> {
    return api.post(`/sesiones/${sesionId}/tareas`, data)
  },

  async removeTarea(sesionId: string, tareaId: string): Promise<void> {
    return api.delete(`/sesiones/${sesionId}/tareas/${tareaId}`)
  },

  async updateTarea(sesionId: string, sesionTareaId: string, data: {
    orden?: number
    fase_sesion?: string
    duracion_override?: number
    minutos_efectivos?: number | null
    notas?: string
    responsable?: string
    jugadores_margen?: string[]
  }): Promise<Sesion> {
    return api.put<Sesion>(`/sesiones/${sesionId}/tareas/${sesionTareaId}`, data)
  },

  async batchUpdateTareas(sesionId: string, tareas: {
    tarea_id: string
    orden: number
    fase_sesion: string
    duracion_override?: number
    minutos_efectivos?: number | null
    notas?: string
    responsable?: string
    jugadores_margen?: string[]
  }[], quitarTareaIds: string[] = []): Promise<Sesion> {
    // El servidor solo borra las tareas listadas en `quitar_tarea_ids`; las que no conoce este
    // cliente (datos viejos) se conservan.
    return api.put<Sesion>(`/sesiones/${sesionId}/tareas-batch`, { tareas, quitar_tarea_ids: quitarTareaIds })
  },

  async generatePdf(
    id: string,
    variant: 'reducido' | 'extendido' | 'plegado' = 'reducido',
    opts?: { fecha?: string | null },
  ): Promise<void> {
    const blob = await api.getBlob(`/sesiones/${id}/pdf?variant=${variant}&preview=false`, {
      timeout: 120000,
    })
    const pdfBlob = blob.type === 'application/pdf'
      ? blob
      : new Blob([blob], { type: 'application/pdf' })
    const url = URL.createObjectURL(pdfBlob)
    const a = document.createElement('a')
    a.href = url
    const fecha = String(opts?.fecha || '').slice(0, 10)
    const base = fecha ? `sesion_${fecha}` : `sesion_${id}`
    a.download = `${base}_${variant}.pdf`
    a.style.display = 'none'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 30_000)
  },

  async previewPdf(
    id: string,
    variant: 'reducido' | 'extendido' | 'plegado' = 'reducido',
    opts?: { fecha?: string | null },
  ): Promise<void> {
    // Abrir la pestaña de forma síncrona evita el bloqueo de popups tras el await.
    const win = window.open('about:blank', '_blank')
    try {
      const blob = await api.getBlob(`/sesiones/${id}/pdf?preview=true&variant=${variant}`, {
        timeout: 120000,
      })
      const pdfBlob = blob.type === 'application/pdf'
        ? blob
        : new Blob([blob], { type: 'application/pdf' })
      const url = URL.createObjectURL(pdfBlob)
      if (win && !win.closed) {
        win.location.href = url
      } else {
        const a = document.createElement('a')
        a.href = url
        a.target = '_blank'
        const fecha = String(opts?.fecha || '').slice(0, 10)
        const base = fecha ? `sesion_${fecha}` : `sesion_${id}`
        a.download = `${base}_${variant}.pdf`
        a.click()
      }
      setTimeout(() => URL.revokeObjectURL(url), 120_000)
    } catch (err) {
      try { win?.close() } catch { /* ignore */ }
      throw err
    }
  },

  async cerrarPlanificacion(id: string): Promise<Sesion> {
    return api.post<Sesion>(`/sesiones/${id}/cerrar-planificacion`)
  },

  async enableShare(id: string): Promise<Sesion> {
    return api.post<Sesion>(`/sesiones/${id}/share`)
  },

  async getByShareToken(token: string): Promise<{
    sesion: Sesion & { equipo_nombre?: string }
    tareas: {
      orden: number
      duracion: number
      carga_calculada?: number
      titulo?: string
      descripcion?: string
      categoria?: unknown
      notas?: string
      fase_sesion?: string
      fase_juego?: string
      modalidad?: string
      objetivos_tacticos?: string[]
      objetivos_tecnicos?: string[]
      has_board?: boolean
      tarea_id?: string
    }[]
    asistencia?: {
      nombre?: string
      apellidos?: string
      dorsal?: number | null
      presente: boolean
      tipos: string[]
      motivo_ausencia?: string | null
    }[]
    rpe_por_tarea: { tarea_id?: string; rpe_medio: number; n: number }[]
  }> {
    return api.get(`/sesiones/share/${token}`, { public: true })
  },

  async completarVencidas(): Promise<{ completadas: number; sesiones: string[] }> {
    return api.post('/sesiones/completar-vencidas')
  },

  // Asistencia
  async getAsistencias(sesionId: string): Promise<AsistenciaListResponse> {
    return api.get<AsistenciaListResponse>(`/sesiones/${sesionId}/asistencias`)
  },

  async saveAsistenciasBatch(sesionId: string, asistencias: {
    jugador_id: string
    presente: boolean
    motivo_ausencia?: string
    notas?: string
    tipo_participacion?: string[]
  }[]): Promise<AsistenciaListResponse> {
    return api.post<AsistenciaListResponse>(`/sesiones/${sesionId}/asistencias/batch`, { asistencias })
  },

  async upsertAsistenciaJugador(sesionId: string, data: {
    jugador_id: string
    presente?: boolean
    motivo_ausencia?: string
    notas?: string
    tipo_participacion?: string[]
  }): Promise<Asistencia> {
    return api.post<Asistencia>(`/sesiones/${sesionId}/asistencias/jugador`, data)
  },

  async deleteAsistenciaJugador(sesionId: string, jugadorId: string): Promise<void> {
    await api.delete(`/sesiones/${sesionId}/asistencias/jugador/${jugadorId}`)
  },

  async deleteAsistenciasFilial(sesionId: string): Promise<void> {
    await api.delete(`/sesiones/${sesionId}/asistencias/filial`)
  },

  async updateAsistencia(sesionId: string, asistenciaId: string, data: {
    presente?: boolean
    motivo_ausencia?: string
    notas?: string
    tipo_participacion?: string[]
  }): Promise<Asistencia> {
    return api.put<Asistencia>(`/sesiones/${sesionId}/asistencias/${asistenciaId}`, data)
  },

  async getAsistenciaResumen(sesionId: string): Promise<AsistenciaResumen> {
    return api.get<AsistenciaResumen>(`/sesiones/${sesionId}/asistencias/resumen`)
  },

  // Equipos IA (legacy session-level)
  async sugerirEquipos(sesionId: string, params: {
    estructura: string
    criterio?: string
  }): Promise<SugerirEquiposResponse> {
    return api.post<SugerirEquiposResponse>(`/sesiones/${sesionId}/sugerir-equipos`, params)
  },

  // Task editing endpoints
  async duplicarYEditarTarea(sesionId: string, sesionTareaId: string, cambios: Record<string, any>): Promise<any> {
    return api.post(`/sesiones/${sesionId}/tareas/${sesionTareaId}/duplicar-y-editar`, cambios)
  },

  async aiEditTarea(sesionId: string, sesionTareaId: string, instruccion: string): Promise<any> {
    return api.post(`/sesiones/${sesionId}/tareas/${sesionTareaId}/ai-edit`, { instruccion }, { timeout: 120000 })
  },

  // Per-task formation endpoints
  async generarEquiposTarea(sesionId: string, sesionTareaId: string, criterio?: string): Promise<FormacionEquipos> {
    return api.post<FormacionEquipos>(`/sesiones/${sesionId}/tareas/${sesionTareaId}/generar-equipos`, {
      criterio: criterio || 'equilibrado',
    })
  },

  async guardarFormacion(sesionId: string, sesionTareaId: string, formacion: FormacionEquipos): Promise<FormacionEquipos> {
    return api.put<FormacionEquipos>(`/sesiones/${sesionId}/tareas/${sesionTareaId}/formacion`, formacion)
  },

  async limpiarFormacion(sesionId: string, sesionTareaId: string): Promise<void> {
    return api.delete(`/sesiones/${sesionId}/tareas/${sesionTareaId}/formacion`)
  },

  // Asistencia historico
  async getAsistenciaHistorico(equipoId: string, desde?: string, hasta?: string): Promise<{
    data: {
      jugador_id: string
      nombre: string
      apellidos: string
      dorsal: number | null
      posicion_principal: string
      total_sesiones: number
      presencias: number
      ausencias: number
      porcentaje: number
      motivos: Record<string, number>
      ultima_ausencia: string | null
    }[]
    periodo: { desde: string | null; hasta: string | null }
    media_equipo: number
  }> {
    const params: Record<string, string> = { equipo_id: equipoId }
    if (desde) params.fecha_desde = desde
    if (hasta) params.fecha_hasta = hasta
    return api.get('/sesiones/asistencia-historico', { params })
  },

  // Invitados
  async addCrossTeamPlayer(sesionId: string, jugadorId: string): Promise<Asistencia> {
    return api.post<Asistencia>(`/sesiones/${sesionId}/invitados/from-org`, { jugador_id: jugadorId })
  },

  /** Invitado externo: solo un nombre dentro de la sesión (no crea ficha, carga ni historial). */
  async quickAddGuest(sesionId: string, data: {
    nombre: string
    posicion?: string | null
  }): Promise<InvitadoExterno> {
    return api.post<InvitadoExterno>(`/sesiones/${sesionId}/invitados/quick-add`, data)
  },

  async removeGuest(sesionId: string, invitadoId: string): Promise<void> {
    return api.delete(`/sesiones/${sesionId}/invitados-externos/${invitadoId}`)
  },

  // Create task from scratch in session
  async createTareaInSesion(sesionId: string, data: {
    titulo: string
    descripcion?: string
    desarrollo?: string
    reglas?: string
    variantes?: string[]
    anotaciones?: string
    duracion_total?: number
    fase_sesion: string
    num_jugadores_min?: number
    num_jugadores_max?: number
    estructura_equipos?: string
    espacio_largo?: number
    espacio_ancho?: number
    fase_juego?: string
    principio_tactico?: string
    subprincipio_tactico?: string
    densidad?: string
    nivel_cognitivo?: number
    num_series?: number
    material?: string[]
    errores_comunes?: string | string[]
    progresiones?: string | string[]
    posicion_entrenador?: string
    // Ficha completa de "Crea tu ejercicio"
    categoria_id?: string
    modalidad?: string
    objetivos_tacticos?: string[]
    objetivos_tecnicos?: string[]
    orientaciones_fisicas?: string[]
    etiquetas_fisicas?: string[]
    num_porteros?: number
    espacio_forma?: string
    duracion_serie?: number
    tiempo_descanso?: number
    complejidad?: string
    forma_puntuar?: string
    dificultad?: number
    exigencia?: number
    tags?: string[]
    consignas_ofensivas?: string[]
    consignas_defensivas?: string[]
    grafico_data?: unknown
    m2_por_jugador?: number
    tipo_esfuerzo?: string
    fc_esperada_min?: number
    fc_esperada_max?: number
    tarea_origen_id?: string
    tipo_variante?: string
    es_publica?: boolean
  }): Promise<Sesion> {
    return api.post<Sesion>(`/sesiones/${sesionId}/tareas/crear`, data)
  },

  // AI-generate task from prompt in session
  async aiCreateTareaInSesion(sesionId: string, data: {
    prompt: string
    fase_sesion: string
  }): Promise<Sesion> {
    return api.post<Sesion>(`/sesiones/${sesionId}/tareas/ai-crear`, data, { timeout: 120000 })
  },
}

// ============ Portero Tareas API ============

export const porteroTareasApi = {
  async list(sesionId: string): Promise<{ data: PorteroTarea[] }> {
    return api.get<{ data: PorteroTarea[] }>(`/sesiones/${sesionId}/portero-tareas`)
  },

  async create(sesionId: string, data: PorteroTareaCreate): Promise<PorteroTarea> {
    return api.post<PorteroTarea>(`/sesiones/${sesionId}/portero-tareas`, data)
  },

  async update(sesionId: string, id: string, data: Partial<PorteroTarea>): Promise<PorteroTarea> {
    return api.put<PorteroTarea>(`/sesiones/${sesionId}/portero-tareas/${id}`, data)
  },

  async delete(sesionId: string, id: string): Promise<void> {
    return api.delete(`/sesiones/${sesionId}/portero-tareas/${id}`)
  },

  async reorder(sesionId: string, items: { id: string; orden: number }[]): Promise<void> {
    return api.put(`/sesiones/${sesionId}/portero-tareas/reorder`, items)
  },

  async saveToLibrary(sesionId: string, data: {
    nombre: string
    descripcion?: string
    duracion?: number
    grafico_data?: any
  }): Promise<any> {
    return api.post(`/sesiones/${sesionId}/portero-tareas/save-to-library`, data)
  },

  async aiDesign(sesionId: string, prompt: string, context: Record<string, any>): Promise<{
    respuesta: string
    tarea_propuesta?: {
      nombre: string
      descripcion: string
      duracion: number
      intensidad: string
      tipo: string
      coaching_points?: string[]
      material_necesario?: string[]
      variantes?: string[]
    }
  }> {
    return api.post(`/sesiones/${sesionId}/portero-tareas/ai-design`, { prompt, context }, { timeout: 120000 })
  },
}

// Session Design Chat (conversational AI)
export interface SessionDesignMessage {
  rol: 'user' | 'assistant'
  contenido: string
}

export interface SessionDesignResponse {
  respuesta: string
  sesion_propuesta?: any // structured session proposal from AI
  herramientas_usadas: any[]
}

export type SessionDesignSSEEvent =
  | { type: 'progress'; stage: 'thinking' }
  | { type: 'progress'; stage: 'session_ready' }
  | { type: 'progress'; stage: 'diagrams_start'; count: number }
  | { type: 'done'; respuesta: string; sesion_propuesta: any | null }
  | { type: 'error'; message: string }

export const sessionDesignApi = {
  async chat(mensajes: SessionDesignMessage[], equipo_id?: string): Promise<SessionDesignResponse> {
    return api.post<SessionDesignResponse>('/sesiones/design-chat', {
      mensajes,
      equipo_id,
    }, { timeout: 120000 })
  },

  stream(mensajes: SessionDesignMessage[], equipo_id?: string): AsyncGenerator<SessionDesignSSEEvent, void, unknown> {
    return api.postStream<SessionDesignSSEEvent>('/sesiones/design-chat/stream', {
      mensajes,
      equipo_id,
    })
  },
}

export const recomendadorApi = {
  async getRecomendaciones(input: RecomendadorInput): Promise<RecomendadorOutput> {
    return api.post<RecomendadorOutput>('/recomendador/sesion', input)
  },

  async getAIRecomendaciones(input: AIRecomendadorInput): Promise<AIRecomendadorOutput> {
    return api.post<AIRecomendadorOutput>('/recomendador/ai-sesion', input)
  },
}

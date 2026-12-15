'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft,
  Save,
  Loader2,
  Target,
  Zap,
  Plus,
} from 'lucide-react'
import { sesionesApi, SesionCreateData, recomendadorApi } from '@/lib/api/sesiones'
import { tareasApi } from '@/lib/api/tareas'
import { microciclosApi } from '@/lib/api/microciclos'
import { MultiSelect } from '@/components/ui/multi-select'
import {
  OBJETIVOS_TAREA,
  CONTENIDOS_OFENSIVOS,
  CONTENIDOS_DEFENSIVOS,
  FASES_JUEGO,
} from '@/lib/catalogos/canonico'
import { planPartidoApi } from '@/lib/api/planPartido'
import {
  Tarea,
  AIRecomendadorOutput,
  AIFaseRecomendacion,
  Microciclo,
  PlanPartido,
  SesionBloque,
  FaseSesion,
} from '@/types'
import { useEquipoStore } from '@/stores/equipoStore'
import type { PlayerAttendance } from '@/components/sesiones/AttendanceStep'
import { SesionDefinirForm } from '@/components/sesiones/SesionDefinirForm'
import { SesionBloquesDraftPanel } from '@/components/sesiones/SesionBloquesDraftPanel'
import { TaskPickerDialog } from '@/components/tareas/TaskPickerDialog'
import TareaCreatorFullscreen, { type TareaCreatorData } from '@/components/tareas/TareaCreatorFullscreen'
import { FASE_LABELS, ensureBloqueForFase } from '@/lib/sesionEstructura'
import { tiemposSesion } from '@/lib/duracionEfectiva'
import { madreToCreatorPrefill } from '@/lib/tareaVariante'
import { jugadoresApi } from '@/lib/api/jugadores'
import {
  contextoDesdePlan,
  matchDayDesdePartido,
  microcicloCubreFecha,
  tipoDesdePlan,
} from '@/lib/sesionMicrociclo'
import { useAppearance } from '@/lib/useAppearance'
import { rivalDesdeMicrociclo } from '@/lib/sesionContextoRival'
import {
  canPersistDraft,
  clearCreacion,
  creacionAsistida,
  markCreacion,
  pasoToWizardStep,
  persistedTaskRows,
  readCreacionPaso,
  taskSyncKey,
  wizardStepToPaso,
  type CreacionPaso,
} from '@/lib/sesionBorrador'
import { estadoAlCrear } from '@/lib/sesionEstadoInicial'

function newClientSesionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

const MATCH_DAYS = [
  { value: 'MD+1', label: 'MD+1 - Recuperación', color: 'bg-green-100 text-green-800' },
  { value: 'MD+2', label: 'MD+2 - Regeneración', color: 'bg-green-50 text-green-700' },
  { value: 'MD-4', label: 'MD-4 - Fuerza/Tensión', color: 'bg-red-100 text-red-800' },
  { value: 'MD-3', label: 'MD-3 - Resistencia', color: 'bg-orange-100 text-orange-800' },
  { value: 'MD-2', label: 'MD-2 - Velocidad', color: 'bg-blue-100 text-blue-800' },
  { value: 'MD-1', label: 'MD-1 - Activación', color: 'bg-purple-100 text-purple-800' },
]

const FASES_SESION = [
  { value: 'activacion', label: 'Activación', duration: '10-15 min' },
  { value: 'desarrollo_1', label: 'Desarrollo 1', duration: '20-25 min' },
  { value: 'desarrollo_2', label: 'Desarrollo 2', duration: '25-30 min' },
  { value: 'vuelta_calma', label: 'Vuelta a calma', duration: '5-10 min' },
]

interface TareaEnSesion {
  tarea: Tarea
  fase: string
  orden: number
  duracion_override?: number
}

export default function NuevaSesionPage() {
  const router = useRouter()
  const cal = useAppearance() === 'cal'
  const searchParams = useSearchParams()
  const isAssisted = searchParams.get('mode') === 'assisted'
  const microcicloIdFromQuery = searchParams.get('microciclo_id')
  const planPartidoIdFromQuery = searchParams.get('plan_partido_id')
  const fechaFromQuery = searchParams.get('fecha')
  const matchDayParam = searchParams.get('match_day')
  const matchDayFromQuery = matchDayParam && /^MD([+-][1-5])?$/.test(matchDayParam)
    ? (matchDayParam as import('@/types').MatchDay)
    : null
  const { equipoActivo } = useEquipoStore()

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [step, setStep] = useState(0)
  const totalSteps = isAssisted ? 4 : 3
  // Móvil: la configuración se reparte en 3 pantallas cortas (qué y cuándo · contenido · objetivos).
  const [subPaso, setSubPaso] = useState<1 | 2 | 3>(1)

  // Form data
  const [formData, setFormData] = useState<SesionCreateData>({
    titulo: '',
    fecha: fechaFromQuery || new Date().toISOString().split('T')[0],
    equipo_id: '', // TODO: Obtener del contexto
    match_day: matchDayFromQuery || 'MD-3',
    rival: '',
    rival_id: undefined,
    competicion: 'liga',
    objetivo_principal: '',
    fase_juego_principal: '',
    principio_tactico_principal: '',
    intensidad_objetivo: 'media',
    duracion_total: 90,
    notas_pre: '',
    plan_partido_id: planPartidoIdFromQuery || undefined,
    fase_plan: '',
    // Variables de diseño: con esto se filtran las sesiones y se recomiendan tareas
    espacio_disponible: 'campo_completo',
    jugadores_campo: undefined,
    numero_sesion: undefined,
    objetivos: [],
    contenidos_ofensivos: [],
    contenidos_defensivos: [],
    fases_juego: [],
    subfases: [],
    abp_config: null,
    contenidos_tecnicos_of: [],
    contenidos_tecnicos_def: [],
    keywords: [],
    objetivo_fisico: '',
    objetivo_psicologico: '',
    contexto_periodo: 'competicion',
    es_pretemporada: false,
  })

  // Diseño: bloques y tareas (opcional al crear)
  const [estructuraFases, setEstructuraFases] = useState<SesionBloque[]>([])
  const [tareasEnSesion, setTareasEnSesion] = useState<TareaEnSesion[]>([])
  const [taskPickerOpen, setTaskPickerOpen] = useState(false)
  const [taskPickerFase, setTaskPickerFase] = useState<FaseSesion>('activacion')
  const [creatorOpen, setCreatorOpen] = useState(false)
  const [creatorFromMother, setCreatorFromMother] = useState<Tarea | null>(null)

  // Contexto desde microciclo/plan
  const [microcicloContexto, setMicrocicloContexto] = useState<Microciclo | null>(null)
  const [planContexto, setPlanContexto] = useState<PlanPartido | null>(null)
  const matchDayTouched = useRef(Boolean(matchDayFromQuery))
  const contextoTouched = useRef(false)
  const rivalTouched = useRef(false)
  const creatingRef = useRef(false)
  const clientSesionIdRef = useRef(newClientSesionId())
  const draftReadyRef = useRef(false)
  const faseNotasRef = useRef<Record<string, string>>({})
  const tasksSyncedRef = useRef('')
  // Tareas que el servidor ya tiene de este borrador: solo las que el usuario quita se borran allí.
  const tasksSyncedIdsRef = useRef<Set<string>>(new Set())
  const hydratingRef = useRef(searchParams.get('continuar') != null)
  const persistChainRef = useRef(Promise.resolve())
  const [draftState, setDraftState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const snapshotRef = useRef({
    formData,
    estructuraFases,
    tareasEnSesion,
    step,
    isAssisted,
    equipoId: equipoActivo?.id as string | undefined,
    microcicloIdFromQuery,
    planPartidoIdFromQuery,
  })
  snapshotRef.current = {
    formData,
    estructuraFases,
    tareasEnSesion,
    step,
    isAssisted,
    equipoId: equipoActivo?.id,
    microcicloIdFromQuery,
    planPartidoIdFromQuery,
  }

  // Recomendador asistido
  const [aiRecommendations, setAiRecommendations] = useState<AIRecomendadorOutput | null>(null)
  const [loadingRecommendations, setLoadingRecommendations] = useState(false)
  const [recommendationError, setRecommendationError] = useState<string | null>(null)
  const [jugadoresCount, setJugadoresCount] = useState(16)

  useEffect(() => {
    if (equipoActivo?.id) {
      jugadoresApi.list({ equipo_id: equipoActivo.id, estado: 'activo', limit: 100 }).then(r => {
        setJugadoresCount(r.total || 16)
      }).catch(() => setJugadoresCount(16))
    }
    if (planPartidoIdFromQuery) {
      planPartidoApi.get(planPartidoIdFromQuery).then(p => {
        setPlanContexto(p)
      }).catch(() => {})
    }
  }, [equipoActivo?.id, planPartidoIdFromQuery])

  useEffect(() => {
    matchDayTouched.current = false
    contextoTouched.current = false
    rivalTouched.current = false
  }, [formData.fecha])

  useEffect(() => {
    const equipo = formData.equipo_id || equipoActivo?.id
    const fecha = formData.fecha
    if (!equipo || !fecha) return
    let cancelled = false

    const applyMicro = (m: Microciclo | null) => {
      if (cancelled) return
      setMicrocicloContexto(m)
      if (!m) {
        setFormData((prev) => {
          const next = { ...prev, microciclo_id: undefined }
          if (!rivalTouched.current) {
            next.rival_id = undefined
            next.rival = ''
          }
          return next
        })
        return
      }
      const inherited = contextoDesdePlan(m.plan_ct)
      const partidoFecha = m.partidos?.fecha || m.fecha_fin
      const suggestedMd = matchDayDesdePartido(fecha, partidoFecha)
      const rivalCtx = rivalDesdeMicrociclo(m)
      setFormData((prev) => {
        const next = { ...prev, microciclo_id: m.id }
        if (!contextoTouched.current) {
          next.contexto_periodo = inherited.contexto_periodo
          next.es_pretemporada = inherited.es_pretemporada
        }
        if (suggestedMd && !matchDayTouched.current) {
          next.match_day = suggestedMd
        }
        if (!rivalTouched.current) {
          next.rival_id = rivalCtx.rival_id
          next.rival = rivalCtx.rival
          next.competicion = rivalCtx.competicion
        } else if (!prev.competicion) {
          next.competicion = rivalCtx.competicion
        }
        return next
      })
    }

    ;(async () => {
      if (microcicloIdFromQuery) {
        try {
          const m = await microciclosApi.get(microcicloIdFromQuery)
          if (microcicloCubreFecha(m, fecha) || !fecha) applyMicro(m)
          else applyMicro(m)
        } catch {
          applyMicro(null)
        }
        return
      }
      try {
        const res = await microciclosApi.list({
          equipo_id: equipo,
          fecha_desde: fecha,
          fecha_hasta: fecha,
          limit: 10,
        })
        const covering = (res.data || [])
          .filter((m) => microcicloCubreFecha(m, fecha))
          .sort((a, b) => b.fecha_inicio.localeCompare(a.fecha_inicio))
        applyMicro(covering[0] || null)
      } catch {
        applyMicro(null)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [formData.fecha, formData.equipo_id, equipoActivo?.id, microcicloIdFromQuery])

  const generateRecommendations = async () => {
    if (!formData.match_day) return
    setLoadingRecommendations(true)
    setRecommendationError(null)
    try {
      const recs = await recomendadorApi.getAIRecomendaciones({
        match_day: formData.match_day as import('@/types').MatchDay,
        num_jugadores: jugadoresCount,
        num_porteros: 2,
        duracion_total: formData.duracion_total || 90,
        fase_juego: formData.fase_juego_principal || undefined,
        principio_tactico: formData.principio_tactico_principal || undefined,
        plan_partido_id: formData.plan_partido_id || undefined,
        fase_plan: formData.fase_plan || undefined,
        excluir_tareas: tareasEnSesion.map(t => t.tarea.id),
      })
      setAiRecommendations(recs)
    } catch (err: any) {
      setRecommendationError(err.message || 'Error al generar recomendaciones')
    } finally {
      setLoadingRecommendations(false)
    }
  }

  const applyRecommendation = (fase: string, rec: AIFaseRecomendacion) => {
    if (rec.tarea) {
      addTareaToSesion(rec.tarea, fase)
    } else if (rec.tarea_nueva) {
      // Crear una tarea temporal a partir de la sugerencia nueva
      const tareaNueva = {
        id: rec.tarea_nueva.temp_id,
        titulo: rec.tarea_nueva.titulo,
        descripcion: rec.tarea_nueva.descripcion,
        duracion_total: rec.tarea_nueva.duracion_total,
        num_series: rec.tarea_nueva.num_series || 1,
        tiempo_descanso: 0,
        espacio_forma: 'libre',
        num_jugadores_min: rec.tarea_nueva.num_jugadores_min || jugadoresCount,
        num_jugadores_max: rec.tarea_nueva.num_jugadores_max,
        num_porteros: rec.tarea_nueva.num_porteros || 0,
        categoria_id: '',
        organizacion_id: '',
        creado_por: '',
        reglas_tecnicas: [],
        reglas_tacticas: [],
        reglas_psicologicas: [],
        consignas_ofensivas: rec.tarea_nueva.consignas || [],
        consignas_defensivas: [],
        errores_comunes: [],
        fase_juego: rec.tarea_nueva.fase_juego as any,
        principio_tactico: rec.tarea_nueva.principio_tactico,
      } as unknown as Tarea
      addTareaToSesion(tareaNueva, fase)
    }
  }

  const persistDraft = useCallback((paso?: CreacionPaso | null, opts?: { force?: boolean }) => {
    const run = async () => {
      if (creatingRef.current && !opts?.force) return
      const snap = snapshotRef.current
      if (!canPersistDraft(snap.formData)) return
      const resolvedPaso = paso === undefined
        ? wizardStepToPaso(snap.step, snap.isAssisted)
        : paso
      const fase_notas = resolvedPaso
        ? markCreacion(faseNotasRef.current, resolvedPaso, snap.isAssisted)
        : clearCreacion(faseNotasRef.current)
      const { rival_id: _omitRivalId, ...rest } = snap.formData
      const body = {
        ...rest,
        equipo_id: rest.equipo_id || snap.equipoId || undefined,
        microciclo_id: snap.microcicloIdFromQuery || rest.microciclo_id || undefined,
        plan_partido_id: snap.planPartidoIdFromQuery || rest.plan_partido_id || undefined,
        estructura_fases: snap.estructuraFases,
        competicion: rest.competicion || 'liga',
        rival: rest.rival || undefined,
        fase_notas,
        // Al cerrar el asistente: a ≤48 h de la sesión nace «planificada»; si no, sigue borrador.
        ...(resolvedPaso ? {} : (() => {
          const estado = estadoAlCrear(rest.fecha, rest.hora)
          return estado ? { estado } : {}
        })()),
      }
      setDraftState('saving')
      try {
        if (!draftReadyRef.current) {
          const sesion = await sesionesApi.create({
            ...body,
            id: clientSesionIdRef.current,
          })
          draftReadyRef.current = true
          clientSesionIdRef.current = sesion.id
          faseNotasRef.current = (sesion.fase_notas as Record<string, string>) || fase_notas
        } else {
          const sesion = await sesionesApi.update(clientSesionIdRef.current, body)
          faseNotasRef.current = (sesion.fase_notas as Record<string, string>) || fase_notas
        }
        const rows = persistedTaskRows(snap.tareasEnSesion)
        const key = taskSyncKey(rows)
        if (key !== tasksSyncedRef.current) {
          const actuales = new Set(rows.map((r) => r.tarea_id))
          const quitar = Array.from(tasksSyncedIdsRef.current).filter((id) => !actuales.has(id))
          await sesionesApi.batchUpdateTareas(clientSesionIdRef.current, rows, quitar)
          tasksSyncedRef.current = key
          tasksSyncedIdsRef.current = actuales
        }
        setDraftState('saved')
      } catch (err) {
        setDraftState('error')
        if (opts?.force) throw err
      }
    }

    const next = persistChainRef.current.then(run, run)
    persistChainRef.current = next.then(() => undefined, () => undefined)
    return next
  }, [])

  const handleSubmit = async (
    attendanceOverride?: PlayerAttendance[] | null,
    abrirFase?: 'convocatoria',
  ) => {
    if (creatingRef.current) return
    if (!canPersistDraft(formData)) {
      setError('Pon un título de al menos 3 letras, la fecha y el match day.')
      return
    }
    creatingRef.current = true
    setLoading(true)
    setError(null)

    try {
      await persistDraft(null, { force: true })
      const sesionId = clientSesionIdRef.current

      const attendance = attendanceOverride
      if (attendance && attendance.length > 0) {
        try {
          await sesionesApi.saveAsistenciasBatch(
            sesionId,
            attendance.map((a) => ({
              jugador_id: a.jugador_id,
              presente: a.presente,
              motivo_ausencia: a.presente ? undefined : a.motivo_ausencia,
              tipo_participacion: a.presente
                ? (a.tipo_participacion?.length ? a.tipo_participacion : ['sesion'])
                : [],
            }))
          )
        } catch {
          console.warn('Attendance batch save failed')
        }
      }

      if (abrirFase) router.replace(`/sesiones/${sesionId}?fase=${abrirFase}`)
      else router.push(`/sesiones/${sesionId}`)
    } catch (err: any) {
      creatingRef.current = false
      setLoading(false)
      setError(err.message || 'Error al guardar la sesión')
    }
  }

  const continuarId = searchParams.get('continuar')

  useEffect(() => {
    if (!continuarId) {
      hydratingRef.current = false
      return
    }
    let cancelled = false
    sesionesApi.get(continuarId).then((sesion) => {
      if (cancelled) return
      clientSesionIdRef.current = sesion.id
      draftReadyRef.current = true
      const notas = (sesion.fase_notas || {}) as Record<string, string>
      faseNotasRef.current = notas
      if (creacionAsistida(notas) && !isAssisted) {
        router.replace(`/sesiones/nueva?continuar=${sesion.id}&mode=assisted`)
        return
      }
      const paso = readCreacionPaso(notas)
      const assisted = creacionAsistida(notas) || isAssisted
      if (sesion.rival) rivalTouched.current = true
      if (sesion.match_day) matchDayTouched.current = true
      if (sesion.contexto_periodo) contextoTouched.current = true
      setFormData((prev) => ({
        ...prev,
        titulo: sesion.titulo || prev.titulo,
        fecha: sesion.fecha || prev.fecha,
        hora: sesion.hora,
        lugar: sesion.lugar,
        match_day: sesion.match_day || prev.match_day,
        rival: sesion.rival || '',
        competicion: sesion.competicion || 'liga',
        objetivo_principal: sesion.objetivo_principal || '',
        fase_juego_principal: sesion.fase_juego_principal || '',
        principio_tactico_principal: sesion.principio_tactico_principal || '',
        intensidad_objetivo: sesion.intensidad_objetivo || prev.intensidad_objetivo,
        duracion_total: sesion.duracion_total || prev.duracion_total,
        notas_pre: sesion.notas_pre || '',
        plan_partido_id: sesion.plan_partido_id,
        fase_plan: sesion.fase_plan || '',
        equipo_id: sesion.equipo_id,
        microciclo_id: sesion.microciclo_id,
        espacio_disponible: sesion.espacio_disponible || prev.espacio_disponible,
        jugadores_campo: sesion.jugadores_campo,
        numero_sesion: sesion.numero_sesion,
        objetivos: sesion.objetivos || [],
        contenidos_ofensivos: sesion.contenidos_ofensivos || [],
        contenidos_defensivos: sesion.contenidos_defensivos || [],
        fases_juego: sesion.fases_juego || [],
        subfases: sesion.subfases || [],
        abp_config: sesion.abp_config || null,
        contenidos_tecnicos_of: sesion.contenidos_tecnicos_of || [],
        contenidos_tecnicos_def: sesion.contenidos_tecnicos_def || [],
        keywords: sesion.keywords || [],
        objetivo_fisico: sesion.objetivo_fisico || '',
        objetivo_psicologico: sesion.objetivo_psicologico || '',
        contexto_periodo: sesion.contexto_periodo || 'competicion',
        es_pretemporada: !!sesion.es_pretemporada,
        dia_carga: sesion.dia_carga,
        partido_id: sesion.partido_id,
      }))
      setEstructuraFases((sesion.estructura_fases || []) as SesionBloque[])
      const tareas = (sesion.tareas || []).flatMap((st) => {
        if (!st.tarea?.id) return []
        return [{
          tarea: st.tarea,
          fase: st.fase_sesion || 'desarrollo_1',
          orden: st.orden || 1,
        }]
      })
      setTareasEnSesion(tareas)
      tasksSyncedRef.current = taskSyncKey(persistedTaskRows(tareas))
      tasksSyncedIdsRef.current = new Set(persistedTaskRows(tareas).map((r) => r.tarea_id))
      setStep(pasoToWizardStep(paso, assisted))
      setDraftState('saved')
      hydratingRef.current = false
    }).catch(() => {
      if (cancelled) return
      hydratingRef.current = false
      setError('No se pudo abrir el borrador de la sesión')
    })
    return () => {
      cancelled = true
    }
  }, [continuarId, isAssisted])

  useEffect(() => {
    if (hydratingRef.current) return
    if (!canPersistDraft(formData)) return
    const timer = setTimeout(() => {
      void persistDraft()
    }, 700)
    return () => clearTimeout(timer)
  }, [formData, estructuraFases, tareasEnSesion, step, isAssisted, persistDraft])

  useEffect(() => {
    const hide = () => {
      void persistDraft()
    }
    const onVis = () => {
      if (document.visibilityState === 'hidden') void persistDraft()
    }
    window.addEventListener('pagehide', hide)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.removeEventListener('pagehide', hide)
      document.removeEventListener('visibilitychange', onVis)
      void persistDraft()
    }
  }, [persistDraft])

  const esConvocatoriaPaso = (step === 2 && !isAssisted) || (step === 3 && isAssisted)
  useEffect(() => {
    if (!esConvocatoriaPaso || hydratingRef.current) return
    void handleSubmit(null, 'convocatoria')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [esConvocatoriaPaso])

  const addTareaToSesion = (tarea: Tarea, fase: string) => {
    setEstructuraFases((prev) => ensureBloqueForFase(prev, fase as FaseSesion))
    setTareasEnSesion((prev) => {
      const orden = prev.filter((t) => t.fase === fase).length + 1
      return [...prev, { tarea, fase, orden }]
    })
    setTaskPickerOpen(false)
  }

  const removeTareaFromSesion = (index: number) => {
    setTareasEnSesion((prev) => prev.filter((_, i) => i !== index))
  }

  const handleCreateTask = async (data: TareaCreatorData) => {
    const created = await tareasApi.create({
      ...data,
      categoria_id: data.categoria_id || 'TAM',
      modalidad: data.modalidad || 'general',
      es_publica: true,
      equipo_id: equipoActivo?.id,
    } as Parameters<typeof tareasApi.create>[0])
    addTareaToSesion(created, taskPickerFase)
    setCreatorOpen(false)
    setCreatorFromMother(null)
  }

  const tiemposNueva = tiemposSesion(
    tareasEnSesion.map((t) => ({
      fase: t.fase,
      duracion_override: t.duracion_override,
      tarea: t.tarea,
    })),
  )
  const calcularDuracionTotal = () => tiemposNueva.reloj

  // Flujo: Config → (IA) → Tareas → Convocatoria opcional
  const canGoNext = () => {
    switch (step) {
      case 0:
        return canPersistDraft(formData)
      case 1:
        return true
      case 2:
        return true
      default:
        return true
    }
  }

  const handleNext = () => {
    if (creatingRef.current || loading) return
    const next = step + 1
    if (isAssisted && step === 0) {
      void generateRecommendations()
    }
    setStep(next)
    void persistDraft(wizardStepToPaso(next, isAssisted))
  }

  const stepLabels = isAssisted
    ? ['Configuración', 'Recomendación IA', 'Tareas', 'Convocatoria']
    : ['Configuración', 'Tareas', 'Convocatoria']


  const SUBPASOS = ['Qué y cuándo', 'Contenido', 'Objetivos'] as const
  const pasosMovil = isAssisted
    ? [...SUBPASOS, 'Recomendación IA', 'Tareas', 'Convocatoria']
    : [...SUBPASOS, 'Tareas', 'Convocatoria']
  const pasoMovilIdx = step === 0 ? subPaso - 1 : step + 2
  const esConvocatoria = (step === 2 && !isAssisted) || (step === 3 && isAssisted)
  const esTareas = (step === 1 && !isAssisted) || (step === 2 && isAssisted)
  const atrasMovil = () => {
    if (step === 0) {
      if (subPaso > 1) setSubPaso((subPaso - 1) as 1 | 2)
      return
    }
    const prev = Math.max(0, step - 1)
    if (prev === 0) setSubPaso(3)
    setStep(prev)
    void persistDraft(wizardStepToPaso(prev, isAssisted))
  }
  const siguienteMovil = () => {
    if (step === 0 && subPaso < 3) {
      if (subPaso === 1 && !canPersistDraft(formData)) {
        setError('Pon un título de al menos 3 letras, la fecha y el match day.')
        return
      }
      setError(null)
      setSubPaso((subPaso + 1) as 2 | 3)
      void persistDraft('definir')
      window.scrollTo({ top: 0 })
      return
    }
    handleNext()
    window.scrollTo({ top: 0 })
  }

  return (
    <div className="max-w-4xl mx-auto max-md:pb-16">
      {/* Header */}
      <div className="flex items-center gap-4 mb-6 max-md:hidden">
        <Link
          href="/sesiones"
          onClick={() => { void persistDraft() }}
          className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-gray-900">Nueva Sesión</h1>
            {isAssisted && (
              <span className={cal ? 'inline-flex items-center gap-1 text-xs font-semibold text-warning' : 'inline-flex items-center gap-1 px-2 py-1 bg-amber-100 text-amber-700 rounded-full text-xs font-medium'}>
                <Zap className="h-3 w-3" />
                Asistida
              </span>
            )}
          </div>
          <p className="text-gray-500">
            {stepLabels[step] || `Paso ${step + 1} de ${totalSteps}`}
            {draftState === 'saving' ? ' · Guardando borrador…' : ''}
            {draftState === 'saved' ? ' · Borrador guardado' : ''}
            {draftState === 'error' ? ' · No se pudo guardar el borrador' : ''}
          </p>
        </div>
      </div>

      {/* Progreso en móvil: un segmento por pantalla */}
      <div className="mb-4 md:hidden" aria-label={`Paso ${pasoMovilIdx + 1} de ${pasosMovil.length}`}>
        <p className="mb-2 flex items-baseline justify-between gap-2 text-sm">
          <span className="font-semibold">{pasosMovil[pasoMovilIdx]}</span>
          <span className="tabular-nums text-muted-foreground">
            {draftState === 'saving' ? 'Guardando… · ' : draftState === 'saved' ? 'Guardado · ' : draftState === 'error' ? 'Sin guardar · ' : ''}
            Paso {pasoMovilIdx + 1} de {pasosMovil.length}
          </span>
        </p>
        <div className="flex gap-1" aria-hidden="true">
          {pasosMovil.map((_, i) => (
            <div key={i} className={`h-1.5 flex-1 ${i <= pasoMovilIdx ? 'bg-primary' : 'bg-border'}`} />
          ))}
        </div>
      </div>

      {/* Progress bar */}
      <div className="mb-8 max-md:hidden">
        <div className="flex gap-2">
          {Array.from({ length: totalSteps }).map((_, i) => (
            <div
              key={i}
              className={cal ? `flex-1 h-1.5 ${i < step ? 'bg-primary' : 'bg-border'}` : `flex-1 h-2 rounded-full ${i < step ? 'bg-primary' : 'bg-gray-200'}`}
            />
          ))}
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg text-red-600">
          {error}
        </div>
      )}

      {/* Paso 0: Configuración */}
      {step === 0 && (
        <div className="space-y-4">
          {(microcicloContexto || planContexto) && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm space-y-2">
              {microcicloContexto && (
                <p className="text-amber-900">
                  Microciclo: {new Date(microcicloContexto.fecha_inicio).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })} – {new Date(microcicloContexto.fecha_fin).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })}
                </p>
              )}
              {planContexto && (
                <div className="space-y-2">
                  <p className="font-medium text-amber-900">Plan de partido · {planContexto.sistema_juego}</p>
                  <select
                    className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                    value={formData.fase_plan || ''}
                    onChange={(e) => setFormData({ ...formData, fase_plan: e.target.value || undefined })}
                  >
                    <option value="">Fase del plan: general</option>
                    <option value="ataque_organizado">Ataque organizado</option>
                    <option value="defensa_organizada">Defensa organizada</option>
                    <option value="transicion_ofensiva">Transición ofensiva</option>
                    <option value="transicion_defensiva">Transición defensiva</option>
                    <option value="abp_ofensivo">ABP ofensivo</option>
                    <option value="abp_defensivo">ABP defensivo</option>
                  </select>
                </div>
              )}
            </div>
          )}
          <SesionDefinirForm
            pasoMovil={subPaso}
            value={{
              titulo: formData.titulo,
              fecha: formData.fecha,
              hora: formData.hora,
              lugar: formData.lugar,
              match_day: formData.match_day,
              dia_carga: formData.dia_carga,
              contexto_periodo: formData.contexto_periodo || 'competicion',
              es_pretemporada: !!formData.es_pretemporada,
              numero_sesion: formData.numero_sesion,
              rival: formData.rival,
              rival_id: formData.rival_id,
              competicion: formData.competicion || 'liga',
              partido_id: formData.partido_id || null,
              fases_juego: formData.fases_juego || [],
              subfases: formData.subfases || [],
              abp_config: formData.abp_config || null,
              contenidos_tecnicos_of: formData.contenidos_tecnicos_of || [],
              contenidos_tecnicos_def: formData.contenidos_tecnicos_def || [],
              objetivo_principal: formData.objetivo_principal || '',
              keywords: formData.keywords || [],
              objetivo_fisico: formData.objetivo_fisico,
              objetivo_psicologico: formData.objetivo_psicologico,
            }}
            linkedMicrociclo={
              microcicloContexto
                ? {
                    id: microcicloContexto.id,
                    fecha_inicio: microcicloContexto.fecha_inicio,
                    fecha_fin: microcicloContexto.fecha_fin,
                    tipo: tipoDesdePlan(microcicloContexto.plan_ct),
                    rival_id: microcicloContexto.rival_id || null,
                    rival_nombre:
                      microcicloContexto.rivales?.nombre ||
                      microcicloContexto.partidos?.rival?.nombre ||
                      null,
                  }
                : null
            }
            rivalLocked={!!formData.partido_id && !formData.es_pretemporada}
            onChange={(patch) => {
              if (patch.match_day !== undefined) matchDayTouched.current = true
              if (patch.contexto_periodo !== undefined) contextoTouched.current = true
              setFormData((prev) => {
                if (patch.rival !== undefined || patch.rival_id !== undefined) {
                  const inheritedId = rivalDesdeMicrociclo(microcicloContexto).rival_id
                  const fillingInheritedName =
                    !prev.rival &&
                    !!patch.rival_id &&
                    patch.rival_id === inheritedId
                  if (!fillingInheritedName) rivalTouched.current = true
                }
                const { partido_id, numero_sesion, ...rest } = patch
                const next: SesionCreateData = {
                  ...prev,
                  ...rest,
                  ...(partido_id !== undefined
                    ? { partido_id: partido_id || undefined }
                    : {}),
                  ...(numero_sesion !== undefined
                    ? { numero_sesion: numero_sesion || undefined }
                    : {}),
                }
                if (patch.fases_juego?.length) {
                  next.fase_juego_principal = patch.fases_juego[0]
                }
                if ('contenidos_tecnicos_of' in patch) {
                  next.contenidos_ofensivos = patch.contenidos_tecnicos_of
                }
                if ('contenidos_tecnicos_def' in patch) {
                  next.contenidos_defensivos = patch.contenidos_tecnicos_def
                }
                return next
              })
            }}
          />
        </div>
      )}

      {/* Paso 1 assisted: Recomendación IA */}
      {step === 1 && isAssisted && (
        <div className={cal ? 'cal-linea bg-card p-6 space-y-6 max-md:p-4' : 'bg-white rounded-xl border border-gray-200 p-6 space-y-6'}>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2 text-primary">
                <Zap className="h-5 w-5" />
                <h2 className="text-lg font-semibold">Recomendación asistida</h2>
              </div>
              <button
                type="button"
                onClick={generateRecommendations}
                disabled={loadingRecommendations}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-sm text-primary border border-primary rounded-lg hover:bg-primary/5 disabled:opacity-50"
              >
                {loadingRecommendations ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                Regenerar
              </button>
            </div>

            {recommendationError && (
              <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">
                {recommendationError}
              </div>
            )}

            {loadingRecommendations && (
              <div className="flex flex-col items-center justify-center py-12 gap-3">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
                <p className="text-sm text-gray-500">La IA está diseñando la sesión óptima para {formData.match_day}...</p>
              </div>
            )}

            {!loadingRecommendations && aiRecommendations && (
              <div className="space-y-4">
                {aiRecommendations.resumen && (
                  <div className="p-4 bg-blue-50 border border-blue-100 rounded-lg text-sm text-gray-700">
                    <p className="font-medium text-blue-900 mb-1">{aiRecommendations.titulo_sugerido}</p>
                    <p>{aiRecommendations.resumen}</p>
                    {aiRecommendations.carga_estimada && (
                      <p className="mt-2 text-xs text-blue-700">
                        Carga: {aiRecommendations.carga_estimada.fisica} · Duración: {aiRecommendations.carga_estimada.duracion_total} min
                      </p>
                    )}
                  </div>
                )}

                <div className="space-y-4">
                  {FASES_SESION.map((fase) => {
                    const faseKey = fase.value as keyof typeof aiRecommendations.fases
                    const rec = aiRecommendations.fases?.[faseKey]
                    const tarea = rec?.tarea
                    const tareaNueva = rec?.tarea_nueva
                    if (!rec || (!tarea && !tareaNueva)) return null
                    return (
                      <div key={fase.value} className="border border-gray-200 rounded-lg p-4">
                        <div className="flex items-center justify-between mb-2">
                          <div>
                            <h3 className="font-medium text-gray-900">{fase.label}</h3>
                            <p className="text-xs text-gray-500">{fase.duration}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => applyRecommendation(fase.value, rec)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-sm text-primary border border-primary rounded-lg hover:bg-primary/5"
                          >
                            <Plus className="h-4 w-4" />
                            Añadir
                          </button>
                        </div>
                        <div className="p-3 bg-gray-50 rounded-lg">
                          <p className="text-sm font-medium text-gray-900">{tarea?.titulo || tareaNueva?.titulo}</p>
                          <p className="text-xs text-gray-500 mt-1">
                            {tarea?.duracion_total || tareaNueva?.duracion_total} min · {rec.razon}
                          </p>
                          {rec.coaching_points && rec.coaching_points.length > 0 && (
                            <ul className="mt-2 text-xs text-gray-600 list-disc list-inside">
                              {rec.coaching_points.slice(0, 3).map((cp: string, i: number) => <li key={i}>{cp}</li>)}
                            </ul>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>

                {aiRecommendations.coherencia_tactica && (
                  <div className="p-3 bg-gray-50 rounded-lg text-xs text-gray-600">
                    <span className="font-medium">Coherencia táctica:</span> {aiRecommendations.coherencia_tactica}
                  </div>
                )}
              </div>
            )}

            {!loadingRecommendations && !aiRecommendations && !recommendationError && (
              <div className="text-center py-12 text-gray-500">
                <p>Pulsa &quot;Siguiente&quot; desde configuración para generar recomendaciones.</p>
              </div>
            )}
        </div>
      )}

      {/* Tareas: step 1 normal / step 2 assisted */}
      {((step === 1 && !isAssisted) || (step === 2 && isAssisted)) && (
        <div className={cal ? 'cal-linea bg-card p-6 space-y-6 max-md:p-4' : 'bg-white rounded-xl border border-gray-200 p-6 space-y-6'}>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2 text-primary">
                <Target className="h-5 w-5" />
                <h2 className="text-lg font-semibold">Estructura de la sesión</h2>
              </div>
              <div className="text-sm text-gray-500">
                Duración total: <span className="font-medium text-gray-900">{calcularDuracionTotal()} min</span>
                {tiemposNueva.efectivo !== tiemposNueva.reloj ? ` · ${tiemposNueva.efectivo} efect.` : ''}
              </div>
            </div>
            <p className="text-sm text-gray-500 -mt-2 mb-4">
              Añade bloques y tareas si quieres. Si sales ahora, la sesión queda en Sesiones
              como borrador sin terminar y la retomas en este punto.
            </p>
            <SesionBloquesDraftPanel
              bloques={estructuraFases}
              onBloquesChange={setEstructuraFases}
              tareas={tareasEnSesion}
              onOpenTaskPicker={(fase) => {
                setTaskPickerFase(fase)
                setTaskPickerOpen(true)
              }}
              onRemoveTarea={removeTareaFromSesion}
            />
        </div>
      )}

      {/* Convocatoria: es el mismo panel del detalle (margen, juveniles, base del club) */}
      {esConvocatoria && (
        <div className={cal ? 'cal-linea bg-card p-6 max-md:p-4' : 'bg-white rounded-xl border border-gray-200 p-6'}>
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            {error ? (
              <>
                <p className="text-sm text-destructive">{error}</p>
                <button
                  type="button"
                  className="px-4 py-2 bg-primary text-white rounded-lg disabled:opacity-50"
                  onClick={() => void handleSubmit(null, 'convocatoria')}
                  disabled={loading}
                >
                  Reintentar
                </button>
              </>
            ) : (
              <>
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                <p className="text-sm text-muted-foreground">
                  Guardando la sesión y abriendo la convocatoria…
                </p>
              </>
            )}
          </div>
        </div>
      )}

      {/* Móvil: Atrás / Siguiente fijos abajo (en convocatoria manda AttendanceStep) */}
      {!esConvocatoria && (
        <div className="md:hidden">
          <div className="acciones-fijas">
            {(step > 0 || subPaso > 1) && (
              <button
                type="button"
                data-compacto
                onClick={atrasMovil}
                className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius)] border border-border bg-card px-4 text-sm font-semibold"
              >
                Atrás
              </button>
            )}
            {esTareas && (
              <button
                type="button"
                onClick={() => handleSubmit(null)}
                disabled={loading || !formData.titulo || !formData.fecha}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[var(--radius)] border border-primary bg-card px-3 text-sm font-semibold text-primary disabled:opacity-50"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Crear ya
              </button>
            )}
            <button
              type="button"
              onClick={siguienteMovil}
              disabled={loading || (step > 0 && !canGoNext())}
              className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius)] bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              {step === 0 && subPaso < 3 ? `Siguiente: ${pasosMovil[subPaso]}` : 'Siguiente'}
            </button>
          </div>
        </div>
      )}

      {/* Navegación — oculta en convocatoria (AttendanceStep tiene sus botones) */}
      {!esConvocatoria && (
        <div className="flex justify-between mt-8 pt-6 border-t border-gray-200 max-md:hidden">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => {
                const prev = Math.max(0, step - 1)
                setStep(prev)
                void persistDraft(wizardStepToPaso(prev, isAssisted))
              }}
              className="px-6 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
            >
              Anterior
            </button>
          ) : (
            <div />
          )}

          <div className="flex gap-2">
            {/* Desde tareas: crear directo sin convocatoria */}
            {((step === 1 && !isAssisted) || (step === 2 && isAssisted)) && (
              <button
                type="button"
                onClick={() => handleSubmit(null)}
                disabled={loading || !formData.titulo || !formData.fecha}
                className="inline-flex items-center gap-2 px-6 py-2 border border-primary text-primary rounded-lg hover:bg-primary/5 disabled:opacity-50"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Crear sin convocatoria
              </button>
            )}
            <button
              type="button"
              onClick={handleNext}
              disabled={loading || !canGoNext()}
              className="px-6 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Siguiente
            </button>
          </div>
        </div>
      )}

      <TaskPickerDialog
        open={taskPickerOpen}
        onOpenChange={setTaskPickerOpen}
        faseLabel={FASE_LABELS[taskPickerFase] || taskPickerFase}
        onAdd={(tarea) => addTareaToSesion(tarea, taskPickerFase)}
        onCreateManual={() => {
          setCreatorFromMother(null)
          setCreatorOpen(true)
        }}
        onCreateVariante={(madre) => {
          setTaskPickerOpen(false)
          setCreatorFromMother(madre)
          setCreatorOpen(true)
        }}
      />

      <TareaCreatorFullscreen
        open={creatorOpen}
        onClose={() => {
          setCreatorOpen(false)
          setCreatorFromMother(null)
        }}
        onSubmit={handleCreateTask}
        onClonar={() => {
          setCreatorOpen(false)
          setCreatorFromMother(null)
          setTaskPickerOpen(true)
        }}
        numJugadoresDefault={jugadoresCount}
        faseLabel={FASE_LABELS[taskPickerFase] || taskPickerFase}
        initialFromMother={
          creatorFromMother ? madreToCreatorPrefill(creatorFromMother) : undefined
        }
        title={creatorFromMother ? 'Crear variante' : undefined}
      />
    </div>
  )
}

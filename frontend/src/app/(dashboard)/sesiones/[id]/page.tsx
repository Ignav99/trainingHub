'use client'

import { useEffect, useState, useCallback, useRef, useMemo } from 'react'
import useSWR, { mutate } from 'swr'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft,
  Calendar,
  Clock,
  Users,
  Target,
  Trash2,
  Loader2,
  AlertCircle,
  CheckCircle,
  AlertTriangle,
  Plus,
  Download,
  Eye,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  X,
  Search,
  Shuffle,
  Save,
  GripVertical,
  Package,
  UserCheck,
  UserX,
  RefreshCw,
  Minus,
  Pencil,
  Copy,
  UserCircle,
  ClipboardList,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { DetailPageSkeleton } from '@/components/ui/page-skeletons'
import { PageHeader } from '@/components/ui/page-header'
import ABPSessionLink from '@/components/abp/ABPSessionLink'
import TareaGraphicEditor from '@/components/tarea-editor/TareaGraphicEditor'
import { emptyDiagramData } from '@/components/tarea-editor/types'
import { TacticalBoardMini } from '@/components/task-preview'
import { FormacionEquiposDialog } from '@/components/sesion/FormacionEquiposDialog'
import GKTrainingSection from '@/components/portero/GKTrainingSection'
import { PorAspecto } from '@/components/appearance/PorAspecto'
import { SesionCabeceraCal } from '@/components/sesiones/SesionCabeceraCal'
import { SesionPhaseNav, normalizeSesionPhase, type SesionPhase } from '@/components/sesiones/SesionPhaseNav'
import { SesionCierrePanel } from '@/components/sesiones/SesionCierrePanel'
import { SesionDefinirForm } from '@/components/sesiones/SesionDefinirForm'
import { SesionMaterialMinimo } from '@/components/sesiones/SesionMaterialMinimo'
import { SesionBloquesPanel } from '@/components/sesiones/SesionBloquesPanel'
import { ConvocatoriaSesionCal } from '@/components/sesiones/ConvocatoriaSesionCal'
import { InvitadosExternosLista } from '@/components/sesiones/InvitadosExternosLista'
import { conInvitado, prepararInvitado, sinInvitado } from '@/lib/invitadosExternos'
import { BaseClubDesplegable } from '@/components/llamamientos/BaseClubDesplegable'
import { useBaseClub } from '@/lib/hooks/useLlamamientos'
import type { BaseJugadorItem } from '@/lib/llamamientos'
import { sesionesApi, SesionUpdateData } from '@/lib/api/sesiones'
import { isPartialParticipation } from '@/lib/participacionSesion'
import { microciclosApi } from '@/lib/api/microciclos'
import { jugadoresApi, POSICIONES } from '@/lib/api/jugadores'
import {
  Sesion,
  SesionTarea,
  SesionBloque,
  EstadoSesion,
  FaseSesion,
  Tarea,
  Jugador,
  Asistencia,
  AsistenciaListResponse,
  MotivoAusencia,
  TipoParticipacion,
  FormacionEquipos,
  EntrenamientoMargen,
} from '@/types'
import { PlayerStatusBadges } from '@/components/player/PlayerStatusBadges'
import { PlayerAvatar } from '@/components/player/PlayerAvatar'
import TareaCreatorFullscreen, { type TareaCreatorData } from '@/components/tareas/TareaCreatorFullscreen'
import { madreToCreatorPrefill } from '@/lib/tareaVariante'
import { variantesFromReglas } from '@/lib/tareaNarrative'
import { cargaApi } from '@/lib/api/carga'
import { entrenamientosMargenApi } from '@/lib/api/entrenamientosMargen'
import { suggestAttendanceFromDisponibilidad, isPlantilla, isFilial, resolveTipoJugador, splitSesionAsistenciaRoster, TIPO_JUGADOR_LABELS } from '@/lib/jugadorTipo'
import { MOTIVOS_AUSENCIA as MOTIVOS_AUSENCIA_CATALOGO } from '@/lib/catalogos/canonico'
import { MostrarFilialToggle } from '@/components/jugadores/MostrarFilialToggle'
import type { CargaJugador, InvitadoExterno } from '@/types'
import { MATCH_DAYS as MATCH_DAYS_CATALOG, DIAS_CARGA } from '@/lib/catalogos/canonico'
import { TaskPickerDialog } from '@/components/tareas/TaskPickerDialog'
import MargenPanel from '@/components/margen/MargenPanel'
import { CampogramaEstimadoPanel } from '@/components/sesion/CampogramaEstimadoPanel'
import {
  CAMPOGRAMA_ESTIMADO_KEY,
  parseCampograma,
  serializeCampograma,
  type CampogramaEstimado,
} from '@/lib/campogramaEstimado'
import { duracionBloquePartido, faseSesionFromBloque, isPartidoCondicionado, resolveEstructura } from '@/lib/sesionEstructura'
import { tiemposSesion } from '@/lib/duracionEfectiva'
import { tipoDesdePlan } from '@/lib/sesionMicrociclo'
import {
  clearCreacion,
  continuarWizardHref,
  pasoToPhase,
  PASO_LABEL,
  readCreacionPaso,
} from '@/lib/sesionBorrador'

const MATCH_DAY_COLORS: Record<string, string> = {
  'MD+1': 'bg-green-100 text-green-800',
  'MD+2': 'bg-green-50 text-green-700',
  'MD-4': 'bg-red-100 text-red-800',
  'MD-3': 'bg-orange-100 text-orange-800',
  'MD-2': 'bg-blue-100 text-blue-800',
  'MD-1': 'bg-purple-100 text-purple-800',
  'MD': 'bg-amber-100 text-amber-800',
  'PT-R': 'bg-emerald-50 text-emerald-800',
  'PT-A': 'bg-sky-100 text-sky-800',
  'PT-V': 'bg-amber-100 text-amber-900',
  'PT-I': 'bg-orange-100 text-orange-900',
  'PT-E': 'bg-indigo-100 text-indigo-800',
  'PT-F': 'bg-rose-100 text-rose-800',
}

const FASE_LABELS: Record<string, string> = {
  activacion: 'Activación',
  desarrollo_1: 'Desarrollo 1',
  desarrollo_2: 'Desarrollo 2',
  desarrollo_3: 'Desarrollo 3',
  desarrollo_4: 'Desarrollo 4',
  desarrollo_5: 'Desarrollo 5',
  desarrollo_6: 'Desarrollo 6',
  vuelta_calma: 'Vuelta a calma',
  compensatorio_1: 'Grupo A',
  compensatorio_2: 'Grupo B',
  compensatorio_3: 'Grupo C',
  compensatorio_4: 'Grupo D',
  compensatorio_5: 'Grupo E',
  compensatorio_6: 'Grupo F',
  compensatorio_7: 'Grupo G',
  compensatorio_8: 'Grupo H',
}

const ALL_DESARROLLO_FASES: FaseSesion[] = ['desarrollo_1', 'desarrollo_2', 'desarrollo_3', 'desarrollo_4', 'desarrollo_5', 'desarrollo_6']

const FASE_ORDER: FaseSesion[] = ['activacion', 'desarrollo_1', 'desarrollo_2', 'desarrollo_3', 'desarrollo_4', 'desarrollo_5', 'desarrollo_6', 'vuelta_calma']

const ESTADO_CONFIG: Record<string, { color: string; label: string }> = {
  borrador: { color: 'bg-amber-100 text-amber-700 border-amber-200', label: 'Borrador' },
  planificada: { color: 'bg-blue-100 text-blue-700 border-blue-200', label: 'Planificada' },
  completada: { color: 'bg-green-100 text-green-700 border-green-200', label: 'Completada' },
  cancelada: { color: 'bg-red-100 text-red-700 border-red-200', label: 'Cancelada' },
}

const MATCH_DAYS = MATCH_DAYS_CATALOG.map((d) => d.codigo)
const INTENSIDADES = ['alta', 'media', 'baja', 'muy_baja']
const MATERIALES_SUGERIDOS = ['Petos', 'Conos', 'Vallas', 'Porterias reducidas', 'Balones', 'Picas', 'Escaleras', 'Gomas']
const MOTIVOS_AUSENCIA: { value: MotivoAusencia; label: string }[] = MOTIVOS_AUSENCIA_CATALOGO.map((m) => ({
  value: m.codigo,
  label: m.nombre,
}))

const POSITION_ORDER: Record<string, number> = {
  POR: 0, DFC: 1, LTD: 2, LTI: 3, CAD: 4, CAI: 5,
  MCD: 6, MC: 7, MCO: 8, MID: 9, MII: 10,
  EXD: 11, EXI: 12, MP: 13, DC: 14, SD: 15,
}

// ============ Helper: Debounced auto-save ============
function useAutoSave(sesionId: string, delay = 800) {
  const timerRef = useRef<NodeJS.Timeout>()
  const pendingRef = useRef<SesionUpdateData>({})
  const [saving, setSaving] = useState(false)
  const dirtyRef = useRef(false)

  const flush = useCallback(async () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = undefined
    }
    const data = pendingRef.current
    if (!data || Object.keys(data).length === 0) {
      dirtyRef.current = false
      return
    }
    pendingRef.current = {}
    setSaving(true)
    try {
      await sesionesApi.update(sesionId, data)
    } catch (err: any) {
      console.error('Auto-save failed:', err)
      const msg: string = err?.message || ''
      if (msg.includes('permiso') || msg.includes('plan') || msg.includes('suscripci')) {
        toast.error(msg)
      }
      // Re-queue so a later flush can retry
      pendingRef.current = { ...data, ...pendingRef.current }
      dirtyRef.current = true
      throw err
    } finally {
      if (Object.keys(pendingRef.current).length === 0) {
        dirtyRef.current = false
      }
      setSaving(false)
    }
  }, [sesionId])

  const save = useCallback(
    (data: SesionUpdateData) => {
      dirtyRef.current = true
      // Merge: evita que un patch (keywords) pise otro pendiente (objetivo)
      pendingRef.current = { ...pendingRef.current, ...data }
      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = setTimeout(() => {
        void flush()
      }, delay)
    },
    [delay, flush]
  )

  return { save, flush, saving, dirtyRef }
}

// ============ Main Component ============
export default function SesionDetailPage() {
  const params = useParams()
  const router = useRouter()
  const searchParams = useSearchParams()
  const sesionId = params.id as string

  // Core data fetching via SWR
  const { data: sesionData, error: swrError, isLoading } = useSWR<Sesion>(
    sesionId ? `/sesiones/${sesionId}` : null
  )
  const { data: microLinked } = useSWR(
    sesionData?.microciclo_id ? `/microciclos/${sesionData.microciclo_id}` : null,
    () => microciclosApi.get(sesionData!.microciclo_id!)
  )
  const [sesion, setSesion] = useState<Sesion | null>(null)
  const loading = isLoading && !sesion
  const error = swrError ? (swrError.message || 'Error al cargar la sesion') : null

  const { save: autoSave, flush: flushAutoSave, saving: autoSaving, dirtyRef } = useAutoSave(sesionId)

  // Sync SWR data to local state (skip if autosave is pending to prevent overwriting edits)
  useEffect(() => {
    if (sesionData && !dirtyRef.current) {
      setSesion(sesionData)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sesionData])

  // Invitados externos: vienen del GET de la sesión (null si la migración 096 no está aplicada).
  useEffect(() => {
    if (sesionData) setInvitadosExternos(sesionData.invitados_externos ?? [])
  }, [sesionData])

  // Action states
  const [deleting, setDeleting] = useState(false)
  const [generatingPdf, setGeneratingPdf] = useState(false)
  const [previewingPdf, setPreviewingPdf] = useState(false)
  const [savingTareas, setSavingTareas] = useState(false)
  const [pasoDefinir, setPasoDefinir] = useState<1 | 2 | 3>(1)
  const [phase, setPhase] = useState<SesionPhase>(() => normalizeSesionPhase(searchParams.get('fase') || 'definir'))
  const phaseTouchedRef = useRef(false)
  const phaseAppliedRef = useRef(false)
  const [asistenciaSavedOnce, setAsistenciaSavedOnce] = useState(false)

  // Task picker
  const [taskPickerOpen, setTaskPickerOpen] = useState(false)
  const [taskPickerFase, setTaskPickerFase] = useState<FaseSesion>('activacion')

  // Asistencia state
  const [jugadores, setJugadores] = useState<Jugador[]>([])
  const jugadoresRef = useRef<Jugador[]>([])
  useEffect(() => { jugadoresRef.current = jugadores }, [jugadores])
  const [asistencias, setAsistencias] = useState<Map<string, { presente: boolean; motivo?: MotivoAusencia; notas?: string; tipo_participacion: TipoParticipacion[] }>>(new Map())
  const [asistenciasLoaded, setAsistenciasLoaded] = useState(false)
  const [savingAsistencias, setSavingAsistencias] = useState(false)

  // Carga data for asistencia badges
  const [cargaMap, setCargaMap] = useState<Map<string, CargaJugador>>(new Map())

  // Entrenamientos al margen
  const [margenMap, setMargenMap] = useState<Map<string, EntrenamientoMargen>>(new Map())
  const [margenLoaded, setMargenLoaded] = useState(false)
  const [convocatoriaTab, setConvocatoriaTab] = useState<'asistencia' | 'margen' | 'campograma'>('asistencia')

  // Per-task formation panel state
  const [formacionDialogStId, setFormacionDialogStId] = useState<string | null>(null)

  // Clipboard for copy/paste formations between tasks
  const [copiedFormacion, setCopiedFormacion] = useState<{
    formacion: FormacionEquipos
    taskName: string
  } | null>(null)

  // Invitados state
  const [quickAddDialogOpen, setQuickAddDialogOpen] = useState(false)
  const [orgJugadores, setOrgJugadores] = useState<Jugador[]>([])
  const [orgSearchQuery, setOrgSearchQuery] = useState('')
  const [addingInvitado, setAddingInvitado] = useState(false)
  // Invitados externos: solo un nombre dentro de la sesión (sin ficha, carga ni historial).
  const [quickAddForm, setQuickAddForm] = useState({ nombre: '', posicion: '' })
  const [invitadosExternos, setInvitadosExternos] = useState<InvitadoExterno[]>([])
  const [quitandoInvitado, setQuitandoInvitado] = useState<string | null>(null)

  // Jugadores de otros equipos del club: procedencia en la lista y selector con llamamientos.
  type ConEquipos = { equipos?: { nombre?: string | null; categoria?: string | null } | null }
  const hayAjenosEnSesion = !!sesion?.equipo_id && jugadores.some((j) => !!j.equipo_id && j.equipo_id !== sesion.equipo_id)
  const baseClubSesion = useBaseClub(hayAjenosEnSesion)
  const equiposClub = useMemo(() => {
    const m = new Map<string, { nombre: string | null; categoria?: string | null }>()
    for (const j of orgJugadores) {
      const e = (j as unknown as ConEquipos).equipos
      if (j.equipo_id && e?.nombre) m.set(j.equipo_id, { nombre: e.nombre, categoria: e.categoria ?? null })
    }
    for (const b of baseClubSesion.data ?? []) m.set(b.equipo.id, b.equipo)
    return m
  }, [orgJugadores, baseClubSesion.data])
  const procedenciaDe = useCallback(
    (j: Jugador) => {
      const propio = (j as unknown as ConEquipos).equipos
      if (propio?.nombre) return { nombre: propio.nombre, categoria: propio.categoria ?? null }
      return (j.equipo_id ? equiposClub.get(j.equipo_id) : undefined) ?? null
    },
    [equiposClub]
  )

  // Task creation state
  const [creatorOpen, setCreatorOpen] = useState(false)
  const [creatorFromMother, setCreatorFromMother] = useState<Tarea | null>(null)
  const [aiCreating, setAiCreating] = useState(false)
  const legacyEstructuraMigrated = useRef(false)

  // Build jugadores lookup map
  const jugadoresMap = new Map<string, Jugador>()
  for (const j of jugadores) {
    jugadoresMap.set(j.id, j)
  }
  // Los invitados de la sesión se tratan como un jugador más (reparto de equipos, grupos, etc.).
  for (const inv of invitadosExternos) {
    jugadoresMap.set(inv.id, {
      id: inv.id,
      nombre: inv.nombre,
      apellidos: '',
      posicion_principal: inv.posicion || 'MC',
      es_portero: (inv.posicion || '').toUpperCase() === 'POR',
      es_invitado: true,
    } as unknown as Jugador)
  }

  // ============ Load data ============
  const jugadoresLoadedRef = useRef(false)

  const loadJugadores = async () => {
    if (!sesion?.equipo_id || jugadoresLoadedRef.current) return
    try {
      const response = await jugadoresApi.list({ equipo_id: sesion.equipo_id, limit: 100 })
      const teamPlayers = (response.data as unknown as Jugador[]).filter(
        (j) => isPlantilla(j) || isFilial(j)
      )
      const teamIds = new Set(teamPlayers.map((j) => j.id))
      // Preserve invitados/cross-team players already in state (from loadAsistencias)
      setJugadores((prev) => {
        const extras = prev.filter((j) => !teamIds.has(j.id))
        return [...teamPlayers, ...extras]
      })
      jugadoresLoadedRef.current = true
    } catch (err) {
      console.error('Error loading jugadores:', err)
    }
  }

  const loadAsistencias = async () => {
    // Sin el equipo de la sesión no se sabe quién es «de otro equipo» (Base del club): cargar antes
    // marcaba la convocatoria como cargada y dejaba a esos jugadores fuera de la lista, aunque
    // siguieran guardados. El efecto de abajo vuelve a llamar cuando llega la sesión.
    if (asistenciasLoaded || !sesion?.equipo_id) return
    try {
      const response = await sesionesApi.getAsistencias(sesionId)
      const map = new Map<string, { presente: boolean; motivo?: MotivoAusencia; notas?: string; tipo_participacion: TipoParticipacion[] }>()
      const extraPlayers: Jugador[] = []
      for (const a of response.data) {
        const tp = (a.tipo_participacion as TipoParticipacion[] | undefined) || []
        map.set(a.jugador_id, {
          presente: a.presente,
          motivo: a.motivo_ausencia as MotivoAusencia | undefined,
          notas: a.notas,
          tipo_participacion: a.presente && tp.length === 0 ? ['sesion'] : tp,
        })
        // Collect invitados/cross-team players from DB join data (not relying on jugadores closure)
        if (a.jugador && (a.jugador.es_invitado || (sesion?.equipo_id && a.jugador.equipo_id !== sesion.equipo_id))) {
          extraPlayers.push({
            ...a.jugador,
            es_invitado: a.jugador.es_invitado ?? true,
          } as unknown as Jugador)
        }
      }
      // Merge invitados/cross-team players into jugadores (dedup with functional update)
      if (extraPlayers.length > 0) {
        setJugadores((prev) => {
          const ids = new Set(prev.map((j) => j.id))
          const toAdd = extraPlayers.filter((j) => !ids.has(j.id))
          return toAdd.length > 0 ? [...prev, ...toAdd] : prev
        })
      }
      // NOTE: jugadores aún no cargados aquí; se rellenan huecos al tener plantilla
      // según disponibilidad operativa (fuera/individual/grupo).
      setAsistencias(map)
      if (map.size > 0) setAsistenciaSavedOnce(true)
      setAsistenciasLoaded(true)
    } catch (err) {
      console.error('Error loading asistencias:', err)
    }
  }

  // ============ Entrenamientos al Margen ============
  const loadMargen = async (force = false) => {
    if (margenLoaded && !force) return
    try {
      const data = await entrenamientosMargenApi.listBySesion(sesionId)
      const map = new Map<string, EntrenamientoMargen>()
      for (const ent of data) {
        map.set(ent.jugador_id, ent)
      }
      setMargenMap(map)
      setMargenLoaded(true)
    } catch (err) {
      console.error('Error loading margen:', err)
    }
  }

  const reloadMargen = async () => {
    setMargenLoaded(false)
    await loadMargen(true)
  }

  // ============ Field update with autosave ============
  const updateField = (field: string, value: any) => {
    setSesion((prev) => prev ? { ...prev, [field]: value } : prev)
    autoSave({ [field]: value } as SesionUpdateData)
  }

  const saveCampograma = (next: CampogramaEstimado) => {
    setSesion((prev) => {
      if (!prev) return prev
      const fase_notas = {
        ...(prev.fase_notas || {}),
        [CAMPOGRAMA_ESTIMADO_KEY]: serializeCampograma(next),
      }
      autoSave({ fase_notas })
      return { ...prev, fase_notas }
    })
  }

  /** Aplica varios campos en un solo autosave (evita que keywords pise objetivo). */
  const updateFields = (patch: Record<string, any>) => {
    setSesion((prev) => prev ? { ...prev, ...patch } : prev)
    autoSave(patch as SesionUpdateData)
  }

  // ============ Estado ============
  const handleUpdateEstado = async (nuevoEstado: EstadoSesion) => {
    try {
      const fase_notas = nuevoEstado === 'borrador' ? undefined : clearCreacion(sesion?.fase_notas)
      await sesionesApi.update(sesionId, {
        estado: nuevoEstado,
        ...(fase_notas ? { fase_notas } : {}),
      } as SesionUpdateData)
      setSesion((prev) => prev ? { ...prev, estado: nuevoEstado, ...(fase_notas ? { fase_notas } : {}) } : prev)
      mutate((key: string) => typeof key === 'string' && key.includes('/sesiones'))
    } catch (err) {
      console.error('Error updating estado:', err)
    }
  }

  // ============ Delete ============
  const handleDelete = async () => {
    if (!confirm('Estas seguro de que quieres eliminar esta sesion?')) return
    setDeleting(true)
    try {
      await sesionesApi.delete(sesionId)
      mutate((key: string) => typeof key === 'string' && key.includes('/sesiones'))
      router.push('/sesiones')
    } catch (err: any) {
      toast.error(err.message || 'Error al eliminar')
      setDeleting(false)
    }
  }

  // ============ PDF ============
  const handlePreviewPdf = async (variant: 'reducido' | 'extendido' = 'reducido') => {
    setPreviewingPdf(true)
    try {
      await flushAutoSave()
      await sesionesApi.previewPdf(sesionId, variant, { fecha: sesion?.fecha })
    } catch (err) {
      toast.error('Error al generar vista previa del PDF')
    } finally {
      setPreviewingPdf(false)
    }
  }

  const handleGeneratePdf = async (variant: 'reducido' | 'extendido' = 'reducido') => {
    setGeneratingPdf(true)
    try {
      await flushAutoSave()
      await sesionesApi.generatePdf(sesionId, variant, { fecha: sesion?.fecha })
      toast.success('PDF descargado')
    } catch (err) {
      toast.error('Error al descargar PDF')
    } finally {
      setGeneratingPdf(false)
    }
  }

  // ============ Tareas management ============
  const tareasByFase = sesion?.tareas?.reduce((acc, st) => {
    const fase = st.fase_sesion || 'sin_fase'
    if (!acc[fase]) acc[fase] = []
    acc[fase].push(st)
    return acc
  }, {} as Record<string, SesionTarea[]>) || {}

  const allTareas = sesion?.tareas || []
  const allTareasRef = useRef(allTareas)
  allTareasRef.current = allTareas

  const bloquesResueltos = useMemo(
    () => resolveEstructura(sesion?.estructura_fases, allTareas),
    [sesion?.estructura_fases, allTareas]
  )

  const faseOrderFromEstructura = useMemo((): FaseSesion[] => {
    return bloquesResueltos
      .map((b) => faseSesionFromBloque(b))
      .filter((f): f is FaseSesion => f !== null)
  }, [bloquesResueltos])

  useEffect(() => {
    if (!sesion || legacyEstructuraMigrated.current) return
    if (sesion.estructura_fases && sesion.estructura_fases.length > 0) {
      legacyEstructuraMigrated.current = true
      return
    }
    const derived = resolveEstructura(null, sesion.tareas)
    if (derived.length > 0) {
      legacyEstructuraMigrated.current = true
      updateField('estructura_fases', derived)
    }
  }, [sesion?.id, sesion?.estructura_fases, sesion?.tareas])

  const handleEstructuraChange = useCallback(
    (bloques: SesionBloque[]) => {
      setSesion((prev) => (prev ? { ...prev, estructura_fases: bloques } : prev))
      updateField('estructura_fases', bloques)
    },
    [updateField]
  )

  const saveBatchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const saveTareasBatch = async (newTareas: SesionTarea[], quitarTareaIds: string[] = []) => {
    setSavingTareas(true)
    try {
      const batch = newTareas.map((t, i) => ({
        tarea_id: t.tarea_id,
        orden: i + 1,
        fase_sesion: t.fase_sesion || 'desarrollo_1',
        duracion_override: t.duracion_override ?? undefined,
        minutos_efectivos: t.minutos_efectivos ?? undefined,
        notas: t.notas || undefined,
        responsable: t.responsable || undefined,
        jugadores_margen: t.jugadores_margen || [],
      }))
      const updated = await sesionesApi.batchUpdateTareas(sesionId, batch, quitarTareaIds)
      setSesion(updated)
      mutate(
        (key: string) => typeof key === 'string' && (key.includes('/carga') || key.includes('/rpe'))
      )
    } catch (err: any) {
      console.error('Error saving tareas:', err)
      toast.error(err?.message || 'No se pudieron guardar las tareas')
      // Recargar desde servidor para no dejar estado fantasma
      try {
        const fresh = await sesionesApi.get(sesionId)
        setSesion(fresh)
      } catch {}
    } finally {
      setSavingTareas(false)
    }
  }

  const debouncedSaveTareasBatch = useCallback((tareas: SesionTarea[]) => {
    if (saveBatchTimerRef.current) clearTimeout(saveBatchTimerRef.current)
    saveBatchTimerRef.current = setTimeout(() => saveTareasBatch(tareas), 600)
  }, [sesionId])

  const handleAddTarea = async (tarea: Tarea, fase: FaseSesion) => {
    const existingInFase = tareasByFase[fase] || []
    const newSesionTarea: SesionTarea = {
      id: `temp-${Date.now()}`,
      sesion_id: sesionId,
      tarea_id: tarea.id,
      orden: existingInFase.length + 1,
      fase_sesion: fase,
      created_at: new Date().toISOString(),
      tarea,
    }
    const newAll = [...allTareas, newSesionTarea]
    setSesion((prev) => prev ? { ...prev, tareas: newAll } : prev)
    setTaskPickerOpen(false)
    await saveTareasBatch(newAll)
  }

  const handleRemoveTarea = async (tareaToRemove: SesionTarea) => {
    const newAll = allTareas.filter((t) => t.id !== tareaToRemove.id)
    setSesion((prev) => prev ? { ...prev, tareas: newAll } : prev)
    await saveTareasBatch(newAll, [tareaToRemove.tarea_id])
  }

  const handleMoveTarea = async (
    tareaToMove: SesionTarea,
    direction: 'up' | 'down',
    bloqueOrder: FaseSesion[] = faseOrderFromEstructura
  ) => {
    const fase = tareaToMove.fase_sesion
    const faseTareas = [...(tareasByFase[fase] || [])]
    const idx = faseTareas.findIndex((t) => t.id === tareaToMove.id)
    if (idx < 0) return
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1
    if (swapIdx < 0 || swapIdx >= faseTareas.length) return

    ;[faseTareas[idx], faseTareas[swapIdx]] = [faseTareas[swapIdx], faseTareas[idx]]

    const newAll: SesionTarea[] = []
    const used = new Set<string>()
    for (const f of bloqueOrder) {
      const list = f === fase ? faseTareas : (tareasByFase[f] || [])
      newAll.push(...list)
      list.forEach((t) => used.add(t.id))
    }
    for (const t of allTareas) {
      if (!used.has(t.id)) newAll.push(t)
    }
    setSesion((prev) => (prev ? { ...prev, tareas: newAll } : prev))
    await saveTareasBatch(newAll)
  }

  const handleUpdateTareaDuration = (tareaId: string, duration: number) => {
    const newAll = allTareasRef.current.map((t) =>
      t.id === tareaId ? { ...t, duracion_override: duration } : t
    )
    allTareasRef.current = newAll
    setSesion((prev) => prev ? { ...prev, tareas: newAll } : prev)
  }

  const handleCommitTareaDuration = (_tareaId?: string) => {
    saveTareasBatch(allTareasRef.current)
  }

  const handleUpdateTareaEfectivos = (tareaId: string, minutos: number | null) => {
    const newAll = allTareasRef.current.map((t) =>
      t.id === tareaId ? { ...t, minutos_efectivos: minutos } : t
    )
    allTareasRef.current = newAll
    setSesion((prev) => (prev ? { ...prev, tareas: newAll } : prev))
  }

  const handleToggleMargenJugador = (tareaId: string, jugadorId: string) => {
    const newAll = allTareasRef.current.map((t) => {
      if (t.id !== tareaId) return t
      const current = t.jugadores_margen || []
      const next = current.includes(jugadorId)
        ? current.filter((id) => id !== jugadorId)
        : [...current, jugadorId]
      return { ...t, jugadores_margen: next }
    })
    allTareasRef.current = newAll
    setSesion((prev) => (prev ? { ...prev, tareas: newAll } : prev))
    debouncedSaveTareasBatch(newAll)
  }

  const handleCommitTareaEfectivos = async (tareaId: string) => {
    const t = allTareasRef.current.find((x) => x.id === tareaId)
    if (!t) return
    try {
      const updated = await sesionesApi.updateTarea(sesionId, tareaId, {
        minutos_efectivos: t.minutos_efectivos ?? null,
      })
      setSesion(updated)
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo guardar el tiempo efectivo')
    }
  }

  const handleUpdateTareaNotas = (tareaId: string, notas: string) => {
    const newAll = allTareas.map((t) =>
      t.id === tareaId ? { ...t, notas } : t
    )
    setSesion((prev) => prev ? { ...prev, tareas: newAll } : prev)
  }

  const handleUpdateTareaResponsable = (tareaId: string, responsable: string) => {
    const newAll = allTareas.map((t) =>
      t.id === tareaId ? { ...t, responsable } : t
    )
    setSesion((prev) => prev ? { ...prev, tareas: newAll } : prev)
  }

  const staffOptions = useMemo(() => {
    const names = new Set<string>()
    sesion?.staff_asistentes?.forEach(s => s.nombre && names.add(s.nombre))
    allTareas.forEach(t => t.responsable && names.add(t.responsable))
    return Array.from(names).sort()
  }, [sesion?.staff_asistentes, allTareas])

  // ============ Per-task formation ============
  const openFormacionDialog = (stId: string) => {
    loadJugadores()
    loadAsistencias()
    setFormacionDialogStId(stId)
  }

  const formacionDialogTarea = useMemo(
    () => sesion?.tareas?.find((t) => t.id === formacionDialogStId) || null,
    [sesion?.tareas, formacionDialogStId]
  )

  const disponiblesIds = useMemo(() => {
    const ids: string[] = []
    asistencias.forEach((a, jid) => {
      if (a.presente && (a.tipo_participacion || []).includes('sesion')) ids.push(jid)
    })
    for (const inv of invitadosExternos) ids.push(inv.id)
    return ids
  }, [asistencias, invitadosExternos])

  const handleFormacionChange = (stId: string, formacion: FormacionEquipos | null) => {
    setSesion((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        tareas: prev.tareas?.map((t) =>
          t.id === stId ? { ...t, formacion_equipos: formacion } : t
        ),
      }
    })
  }

  const handleCopyFormacion = (st: SesionTarea) => {
    if (!st.formacion_equipos) return
    setCopiedFormacion({
      formacion: structuredClone(st.formacion_equipos),
      taskName: st.tarea?.titulo || 'tarea',
    })
    toast.success('Equipos copiados')
  }

  const handlePasteFormacion = async (stId: string) => {
    if (!copiedFormacion) return
    try {
      const pasted = { ...copiedFormacion.formacion, auto_generado: false }
      await sesionesApi.guardarFormacion(sesionId, stId, pasted)
      handleFormacionChange(stId, pasted)
      toast.success('Equipos pegados')
    } catch (err) {
      toast.error('Error al pegar equipos')
    }
  }

  // ============ Task editing (inline — no modal) ============
  const handleInlineSaveEdit = useCallback(async (stId: string, form: Record<string, any>) => {
    const realSt = sesion?.tareas?.find(t => t.id === stId)
    if (!realSt) return
    if (realSt.id.startsWith('temp-')) {
      toast.error('La tarea aún se está guardando, espera un momento')
      return
    }
    try {
      const wasMadre = !realSt.tarea?.tarea_origen_id
      const result = await sesionesApi.duplicarYEditarTarea(sesionId, realSt.id, form)
      const updated = result.tareas || result.tarea
      setSesion((prev) => {
        if (!prev) return prev
        return {
          ...prev,
          tareas: prev.tareas?.map((t) =>
            t.id === realSt.id
              ? { ...t, tarea_id: result.tarea_id, tarea: updated }
              : t
          ),
        }
      })
      if (wasMadre && updated?.tarea_origen_id) {
        toast.success('Variante creada en la biblioteca. La madre no se ha tocado.')
      } else {
        toast.success('Cambios guardados')
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error al guardar cambios')
      throw err
    }
  }, [sesion, sesionId])

  const handleInlineAiEdit = useCallback(async (stId: string, instruction: string) => {
    const realSt = sesion?.tareas?.find(t => t.id === stId)
    if (!realSt) return
    if (realSt.id.startsWith('temp-')) {
      toast.error('La tarea aún se está guardando, espera un momento')
      return
    }
    try {
      const result = await sesionesApi.aiEditTarea(sesionId, realSt.id, instruction)
      setSesion((prev) => {
        if (!prev) return prev
        return {
          ...prev,
          tareas: prev.tareas?.map((t) =>
            t.id === realSt.id
              ? { ...t, tarea_id: result.tarea_id, tarea: result.tareas || result.tarea }
              : t
          ),
        }
      })
      const updated = result.tareas || result.tarea
      const wasMadre = !realSt.tarea?.tarea_origen_id
      if (wasMadre && updated?.tarea_origen_id) {
        toast.success('Variante creada con IA. La madre no se ha tocado.')
      } else {
        toast.success('Tarea editada con IA')
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error al editar con IA')
      throw err
    }
  }, [sesion, sesionId])

  // ============ Task picker ============
  // La ficha completa llega de "Crea tu ejercicio" (TareaCreatorFullscreen)
  const handleCreateTask = async (data: TareaCreatorData) => {
    const updated = await sesionesApi.createTareaInSesion(sesionId, {
      ...data,
      fase_sesion: taskPickerFase,
      desarrollo: data.desarrollo || data.descripcion || undefined,
      descripcion: data.desarrollo || data.descripcion || undefined,
      reglas: data.reglas || undefined,
      variantes: variantesFromReglas(data.reglas),
      anotaciones: data.anotaciones || undefined,
      tipo_variante: data.tipo_variante || 'original',
      tarea_origen_id: data.tarea_origen_id || undefined,
      modalidad: data.modalidad,
      objetivos_tacticos: data.objetivos_tacticos,
      objetivos_tecnicos: data.objetivos_tecnicos,
      orientaciones_fisicas: data.orientaciones_fisicas,
      etiquetas_fisicas: data.etiquetas_fisicas,
      principio_tactico: data.principio_tactico,
      subprincipio_tactico: data.subprincipio_tactico,
      complejidad: data.complejidad || undefined,
    })
    setSesion(updated)
    setCreatorOpen(false)
  }

  const handleAiCreateTask = async (prompt: string) => {
    if (!prompt.trim()) return
    setAiCreating(true)
    try {
      const updated = await sesionesApi.aiCreateTareaInSesion(sesionId, {
        prompt,
        fase_sesion: taskPickerFase,
      })
      setSesion(updated)
      setTaskPickerOpen(false)
    } catch (err: any) {
      console.error('Error AI creating task:', err)
      toast.error(err?.message || 'Error al generar tarea con IA')
    } finally {
      setAiCreating(false)
    }
  }

  // ============ Asistencia ============
  const loadCargaData = async () => {
    if (!sesion?.equipo_id || cargaMap.size > 0) return
    try {
      const res = await cargaApi.getEquipo(sesion.equipo_id)
      const map = new Map<string, CargaJugador>()
      for (const p of res.data) map.set(p.jugador_id, p)
      setCargaMap(map)
    } catch {}
  }

  const handlePhaseChange = (next: SesionPhase) => {
    phaseTouchedRef.current = true
    setPhase(next)
    if (next === 'convocatoria' || next === 'diseno' || next === 'cierre') {
      loadJugadores()
      loadAsistencias()
      loadCargaData()
      loadMargen()
    }
  }

  useEffect(() => {
    if (phaseAppliedRef.current || phaseTouchedRef.current || !sesion) return
    phaseAppliedRef.current = true
    const requested = searchParams.get('fase')
    const paso = sesion.estado === 'borrador' ? readCreacionPaso(sesion.fase_notas) : null
    if (requested) setPhase(normalizeSesionPhase(requested))
    else if (paso) setPhase(pasoToPhase(paso))
  }, [sesion, searchParams])

  // Abrir en convocatoria: precargar plantilla / asistencia
  useEffect(() => {
    if (!sesionId) return
    loadJugadores()
    loadAsistencias()
    loadCargaData()
    loadMargen()
    // Repite cuando llega la sesión: sin equipo_id, loadJugadores no hace nada y la
    // convocatoria abierta por enlace se quedaba en "Cargando jugadores…".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sesionId, sesion?.equipo_id])

  // Red de seguridad: quien tiene fila de asistencia siempre se ve en la convocatoria. Si por la
  // razón que sea falta su ficha en pantalla, se pide y se añade (una vez por jugador).
  const fichasRecuperadasRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (!asistenciasLoaded || !jugadoresLoadedRef.current) return
    const known = new Set(jugadores.map((j) => j.id))
    const faltan = Array.from(asistencias.keys()).filter(
      (id) => !known.has(id) && !fichasRecuperadasRef.current.has(id)
    )
    if (faltan.length === 0) return
    faltan.forEach((id) => fichasRecuperadasRef.current.add(id))
    void Promise.all(faltan.map((id) => jugadoresApi.get(id).catch(() => null))).then((fichas) => {
      const nuevas = fichas.filter((f): f is NonNullable<typeof f> => !!f) as unknown as Jugador[]
      if (nuevas.length === 0) return
      setJugadores((prev) => {
        const ids = new Set(prev.map((j) => j.id))
        const toAdd = nuevas.filter((j) => !ids.has(j.id))
        return toAdd.length > 0 ? [...prev, ...toAdd] : prev
      })
    })
  }, [asistenciasLoaded, asistencias, jugadores])

  // Rellenar solo plantilla sin fila de asistencia. El filial se añade a mano.
  useEffect(() => {
    if (!asistenciasLoaded || jugadores.length === 0) return
    setAsistencias((prev) => {
      let changed = false
      const next = new Map(prev)
      for (const j of jugadores) {
        if (next.has(j.id)) continue
        if (!isPlantilla(j)) continue
        const suggestion = suggestAttendanceFromDisponibilidad(j)
        next.set(j.id, {
          presente: suggestion.presente,
          motivo: suggestion.motivo_ausencia,
          tipo_participacion: suggestion.tipo_participacion as TipoParticipacion[],
        })
        changed = true
      }
      return changed ? next : prev
    })
  }, [asistenciasLoaded, jugadores])

  const toggleAsistencia = (jugadorId: string) => {
    const jugador = jugadores.find((j) => j.id === jugadorId)
    setAsistencias((prev) => {
      const next = new Map(prev)
      const current = next.get(jugadorId)
      if (current) {
        const willBePresent = !current.presente
        if (willBePresent && jugador) {
          const suggestion = suggestAttendanceFromDisponibilidad(jugador)
          next.set(jugadorId, {
            ...current,
            presente: true,
            motivo: undefined,
            tipo_participacion: (suggestion.tipo_participacion.length
              ? suggestion.tipo_participacion
              : ['sesion']) as TipoParticipacion[],
          })
        } else if (willBePresent) {
          next.set(jugadorId, {
            ...current,
            presente: true,
            motivo: undefined,
            tipo_participacion: ['sesion'],
          })
        } else {
          const suggestion = jugador ? suggestAttendanceFromDisponibilidad(jugador) : null
          next.set(jugadorId, {
            ...current,
            presente: false,
            motivo: suggestion?.motivo_ausencia || current.motivo || 'otro',
            tipo_participacion: [],
          })
        }
      } else {
        const suggestion = jugador
          ? suggestAttendanceFromDisponibilidad(jugador)
          : { presente: true, tipo_participacion: ['sesion'] as const }
        next.set(jugadorId, {
          presente: suggestion.presente,
          motivo: 'motivo_ausencia' in suggestion ? suggestion.motivo_ausencia : undefined,
          tipo_participacion: suggestion.tipo_participacion as TipoParticipacion[],
        })
      }
      return next
    })
  }

  const toggleTipoParticipacion = (jugadorId: string, tipo: TipoParticipacion) => {
    setAsistencias((prev) => {
      const next = new Map(prev)
      const current = next.get(jugadorId)
      if (!current) return next
      const tipos = current.tipo_participacion || []
      const has = tipos.includes(tipo)
      let updated: TipoParticipacion[]
      if (has) {
        updated = tipos.filter((t) => t !== tipo)
      } else if (tipo === 'presente') {
        // "Presente" is exclusive — remove sesion/fisio/margen
        updated = ['presente']
      } else {
        // Selecting sesion/fisio/margen removes "presente"
        updated = [...tipos.filter((t) => t !== 'presente'), tipo]
      }
      next.set(jugadorId, { ...current, tipo_participacion: updated })
      return next
    })
  }

  const setMotivoAusencia = (jugadorId: string, motivo: MotivoAusencia) => {
    setAsistencias((prev) => {
      const next = new Map(prev)
      const current = next.get(jugadorId) || { presente: false, tipo_participacion: [] as TipoParticipacion[] }
      next.set(jugadorId, { ...current, motivo })
      return next
    })
  }

  const saveAsistencias = async () => {
    setSavingAsistencias(true)
    try {
      const explicitIds = new Set(
        Array.from(asistencias.keys()).filter((id) => {
          const j = jugadores.find((p) => p.id === id)
          return j && !isPlantilla(j)
        })
      )
      const { inSession } = splitSesionAsistenciaRoster(jugadores, explicitIds)
      const list = inSession.map((j) => {
        const a = asistencias.get(j.id)
        if (a) {
          const presente = a.presente
          return {
            jugador_id: j.id,
            presente,
            motivo_ausencia: !presente ? a.motivo : undefined,
            notas: a.notas,
            tipo_participacion: presente
              ? (a.tipo_participacion?.length ? a.tipo_participacion : ['sesion'])
              : [],
          }
        }
        const suggestion = suggestAttendanceFromDisponibilidad(j)
        return {
          jugador_id: j.id,
          presente: suggestion.presente,
          motivo_ausencia: suggestion.presente ? undefined : suggestion.motivo_ausencia,
          tipo_participacion: suggestion.presente
            ? (suggestion.tipo_participacion.length ? suggestion.tipo_participacion : ['sesion'])
            : [],
        }
      })
      await sesionesApi.saveAsistenciasBatch(sesionId, list)
      setAsistenciaSavedOnce(true)
      toast.success('Convocatoria guardada')
    } catch (err) {
      console.error('Error saving asistencias:', err)
      toast.error('No se pudo guardar la convocatoria')
    } finally {
      setSavingAsistencias(false)
    }
  }

  // ============ Invitados ============
  const handleAddCrossTeamPlayer = async (jugadorId: string, desdeBase?: BaseJugadorItem) => {
    setAddingInvitado(true)
    try {
      // Check if already in local list — just make visible
      const existing = jugadores.find((j) => j.id === jugadorId)
      if (existing) {
        // Already in local state, just ensure asistencia exists
        setAsistencias((prev) => {
          const next = new Map(prev)
          if (!next.has(jugadorId)) {
            next.set(jugadorId, { presente: true, tipo_participacion: ['sesion'] })
          }
          return next
        })
        return
      }

      try {
        await sesionesApi.addCrossTeamPlayer(sesionId, jugadorId)
      } catch (err: any) {
        // If "already in session" error, just add to local state
        if (err?.message?.includes('ya esta en la sesion')) {
          // Player has a DB record but wasn't in local state — add them
        } else {
          throw err
        }
      }

      // Add to local jugadores list. Si no está en la lista de la organización (base del club),
      // la ficha llega por /jugadores/{id} (llamamiento aceptado o modo heredado) o, en último
      // caso, con los datos mínimos de la base del club.
      const orgJug =
        orgJugadores.find((j) => j.id === jugadorId) ??
        (await jugadoresApi.get(jugadorId).catch(() => null)) ??
        (desdeBase
          ? {
              id: desdeBase.id,
              nombre: desdeBase.nombre ?? '',
              apellidos: desdeBase.apellidos ?? '',
              apodo: desdeBase.apodo ?? undefined,
              foto_url: desdeBase.foto_url ?? undefined,
              dorsal: desdeBase.dorsal ?? undefined,
              posicion_principal: desdeBase.posicion_principal ?? undefined,
              tipo_jugador: desdeBase.tipo_jugador,
              es_invitado: desdeBase.tipo_jugador !== 'plantilla',
              equipo_id: desdeBase.equipo.id,
              equipos: { nombre: desdeBase.equipo.nombre, categoria: desdeBase.equipo.categoria },
            }
          : null)
      if (orgJug) {
        setJugadores((prev) => [...prev, orgJug as unknown as Jugador])
        setAsistencias((prev) => {
          const next = new Map(prev)
          next.set(jugadorId, { presente: true, tipo_participacion: ['sesion'] })
          return next
        })
      }
    } catch (err: any) {
      console.error('Error adding cross-team player:', err)
      toast.error(err?.message || 'Error al anadir jugador')
    } finally {
      setAddingInvitado(false)
    }
  }

  const handleQuickAddGuest = async () => {
    if (!quickAddForm.posicion) {
      toast.error('Elige la posición del invitado')
      return
    }
    const datos = prepararInvitado(quickAddForm.nombre, quickAddForm.posicion)
    if (!datos.ok) {
      toast.error(datos.error)
      return
    }
    setAddingInvitado(true)
    try {
      const creado = await sesionesApi.quickAddGuest(sesionId, { nombre: datos.nombre, posicion: datos.posicion })
      setInvitadosExternos((prev) => conInvitado(prev, creado))
      setQuickAddDialogOpen(false)
      setQuickAddForm({ nombre: '', posicion: '' })
    } catch (err: any) {
      console.error('Error adding guest:', err)
      toast.error(err?.message || 'No se pudo añadir el invitado')
    } finally {
      setAddingInvitado(false)
    }
  }

  const handleQuitarInvitado = async (invitadoId: string) => {
    setQuitandoInvitado(invitadoId)
    try {
      await sesionesApi.removeGuest(sesionId, invitadoId)
      setInvitadosExternos((prev) => sinInvitado(prev, invitadoId))
    } catch (err: any) {
      console.error('Error removing guest:', err)
      toast.error(err?.message || 'No se pudo quitar el invitado')
    } finally {
      setQuitandoInvitado(null)
    }
  }

  const handleAddFilialToSession = (jugador: Jugador) => {
    setAsistencias((prev) => {
      const next = new Map(prev)
      if (!next.has(jugador.id)) {
        next.set(jugador.id, { presente: true, tipo_participacion: ['sesion'] })
      }
      return next
    })
    void sesionesApi.upsertAsistenciaJugador(sesionId, {
      jugador_id: jugador.id,
      presente: true,
      tipo_participacion: ['sesion'],
    }).catch((err) => {
      console.error('Error adding filial:', err)
      toast.error('No se pudo añadir al filial')
    })
  }

  const handleRemoveFromSession = (jugadorId: string) => {
    const jugador = jugadores.find((j) => j.id === jugadorId)
    const asistenciaPrevia = asistencias.get(jugadorId)
    // De otro equipo (Base del club): aunque sea «plantilla» de su equipo, aquí solo está por la
    // convocatoria; al quitarlo debe salir de la lista (si no, se queda en pantalla como si la X no hiciera nada).
    const esDeOtroEquipo = !!jugador && !!sesion?.equipo_id && !!jugador.equipo_id && jugador.equipo_id !== sesion.equipo_id
    const salenDeLaLista = !!jugador && (esDeOtroEquipo || (!isFilial(jugador) && !isPlantilla(jugador)))
    setAsistencias((prev) => {
      const next = new Map(prev)
      next.delete(jugadorId)
      return next
    })
    if (jugador && salenDeLaLista) {
      setJugadores((prev) => prev.filter((j) => j.id !== jugadorId))
    }
    void sesionesApi.deleteAsistenciaJugador(sesionId, jugadorId).catch((err) => {
      console.error('Error removing player:', err)
      // El servidor no lo quitó: se devuelve a la pantalla tal y como estaba.
      if (jugador && salenDeLaLista) {
        setJugadores((prev) => (prev.some((j) => j.id === jugadorId) ? prev : [...prev, jugador]))
      }
      if (asistenciaPrevia) setAsistencias((prev) => new Map(prev).set(jugadorId, asistenciaPrevia))
      toast.error('No se pudo quitar al jugador')
    })
  }

  const handleRemoveAllFilial = () => {
    const filialIds = jugadores.filter((j) => isFilial(j)).map((j) => j.id)
    setAsistencias((prev) => {
      const next = new Map(prev)
      filialIds.forEach((id) => next.delete(id))
      return next
    })
    void sesionesApi.deleteAsistenciasFilial(sesionId).catch((err) => {
      console.error('Error removing filial:', err)
      toast.error('No se pudo quitar el filial')
    })
  }

  const explicitAsistenciaIds = useMemo(() => {
    const ids = new Set<string>()
    asistencias.forEach((_a, id) => {
      const j = jugadores.find((p) => p.id === id)
      if (j && !isPlantilla(j)) ids.add(id)
    })
    return ids
  }, [asistencias, jugadores])

  const { inSession: jugadoresEnConvocatoria, filialDisponibles } = useMemo(
    () => splitSesionAsistenciaRoster(jugadores, explicitAsistenciaIds),
    [jugadores, explicitAsistenciaIds]
  )

  // Base del club bajo los jugadores: otros equipos, se llama o se añade directo si ya hay llamamiento aceptado.
  const excluirEnBase = new Set(jugadoresEnConvocatoria.map((j) => j.id))
  const desplegableBaseClub =
    sesion?.equipo_id && sesion?.fecha ? (
      <BaseClubDesplegable
        modo="anadir"
        equipoId={sesion.equipo_id}
        fecha={sesion.fecha}
        sesionId={sesionId}
        excluir={excluirEnBase}
        ocupado={addingInvitado}
        onElegir={(j) => handleAddCrossTeamPlayer(j.id, j)}
      />
    ) : null

  const presentesCount = jugadoresEnConvocatoria.filter((j) => {
    const a = asistencias.get(j.id)
    return a?.presente ?? isPlantilla(j)
  }).length

  const enSesionCount = jugadoresEnConvocatoria.filter((j) => {
    const a = asistencias.get(j.id)
    if (!(a?.presente ?? isPlantilla(j))) return false
    const tipos = a?.tipo_participacion || ['sesion']
    return tipos.includes('sesion')
  }).length

  const jugadoresParciales = useMemo(() => {
    return jugadoresEnConvocatoria.flatMap((j) => {
      const a = asistencias.get(j.id)
      if (!a?.presente || !isPartialParticipation(a.tipo_participacion)) return []
      const nombre = (j.apodo || j.nombre || '').trim()
      return [{ id: j.id, nombre: nombre || 'Jugador' }]
    })
  }, [jugadoresEnConvocatoria, asistencias])

  // ============ Derived ============
  const completedBloques = bloquesResueltos.filter((b) => {
    if (b.tipo === 'videoanalisis') {
      return !!(b.notas?.trim() || (b.duracion_objetivo && b.duracion_objetivo > 0))
    }
    if (isPartidoCondicionado(b)) {
      const p = b.partido
      return !!(
        p?.objetivo?.trim() ||
        p?.normas?.trim() ||
        duracionBloquePartido(b) > 0 ||
        Object.keys(p?.equipo_peto || {}).length > 0
      )
    }
    return (tareasByFase[b.tipo]?.length || 0) > 0
  })
  const minutosPartido = bloquesResueltos.reduce((sum, b) => sum + duracionBloquePartido(b), 0)
  const tiempos = tiemposSesion(allTareas, minutosPartido)
  const totalDuration = tiempos.reloj
  const totalEfectivo = tiempos.efectivo

  // ============ Render ============
  if (loading) {
    return <DetailPageSkeleton />
  }

  if (error || !sesion) {
    return (
      <div className="max-w-4xl mx-auto">
        <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-6 text-center">
          <AlertCircle className="h-12 w-12 text-destructive mx-auto mb-4" />
          <h2 className="text-lg font-semibold mb-2">Error</h2>
          <p className="text-destructive mb-4">{error || 'Sesion no encontrada'}</p>
          <Button variant="outline" asChild>
            <Link href="/sesiones"><ArrowLeft className="h-4 w-4 mr-2" />Volver a sesiones</Link>
          </Button>
        </div>
      </div>
    )
  }

  const estadoConfig = ESTADO_CONFIG[sesion.estado] || ESTADO_CONFIG.borrador
  const creacionPaso = sesion.estado === 'borrador' ? readCreacionPaso(sesion.fase_notas) : null

  // Group jugadores by position for asistencia (filial solo si se añadió a mano)
  const jugadoresVisibles = jugadoresEnConvocatoria
  const jugadoresByPosition = jugadoresVisibles.reduce((acc, j) => {
    const pos = j.posicion_principal || 'Otro'
    if (!acc[pos]) acc[pos] = []
    acc[pos].push(j)
    return acc
  }, {} as Record<string, Jugador[]>)

  // Los invitados de la sesión van en su grupo de posición, junto al resto de jugadores.
  const invitadosPorPos = invitadosExternos.reduce((acc, i) => {
    const pos = i.posicion && POSITION_ORDER[i.posicion] !== undefined ? i.posicion : 'Otro'
    if (!acc[pos]) acc[pos] = []
    acc[pos].push(i)
    return acc
  }, {} as Record<string, InvitadoExterno[]>)
  const sortedPositions = Array.from(new Set(Object.keys(jugadoresByPosition).concat(Object.keys(invitadosPorPos)))).sort(
    (a, b) => (POSITION_ORDER[a] ?? 99) - (POSITION_ORDER[b] ?? 99)
  )
  // Los invitados siempre vienen: cuentan como convocados y en la sesión.
  const nInvitados = invitadosExternos.length

  return (
    <div className="max-w-5xl mx-auto animate-fade-in min-w-0 max-md:pb-16 [html[data-appearance=cal]_&]:max-w-6xl [[data-banda=plegada]_&]:max-w-none">
      {/* Header */}
      <nav className="flex items-center gap-1 text-sm text-muted-foreground mb-3 min-w-0 overflow-x-auto">
        <Link href="/sesiones" className="hover:text-foreground transition-colors shrink-0">Sesiones</Link>
        <ChevronRight className="h-3 w-3 shrink-0" />
        <span className="text-foreground font-medium truncate">{sesion.titulo}</span>
      </nav>
      <PorAspecto
        cal={
          <SesionCabeceraCal
            sesion={sesion}
            matchDays={MATCH_DAYS}
            minutos={totalDuration || sesion.duracion_total || 0}
            minutosEfectivos={totalEfectivo}
            tareas={allTareas.length + bloquesResueltos.filter((b) => b.tipo === 'partido_condicionado').length}
            jugadores={enSesionCount + nInvitados}
            autoSaving={autoSaving}
            previewingPdf={previewingPdf}
            generatingPdf={generatingPdf}
            deleting={deleting}
            onField={updateField}
            onEstado={handleUpdateEstado}
            onPreviewPdf={() => handlePreviewPdf('reducido')}
            onPdf={() => handleGeneratePdf('reducido')}
            onDelete={handleDelete}
          />
        }
        resto={
      <div className="flex items-start justify-between mb-6 gap-3 max-lg:flex-col">
        <div className="flex items-start gap-4 min-w-0 flex-1">
          <div className="flex-1 min-w-0">
            {/* Editable title */}
            <div className="flex items-center gap-3 mb-2 flex-wrap">
              <input
                className="text-2xl font-bold bg-transparent border-b border-transparent hover:border-muted-foreground/30 focus:border-primary focus:outline-none transition-colors py-0.5 w-full min-w-0 max-lg:text-xl lg:w-auto lg:min-w-[200px]"
                value={sesion.titulo}
                onChange={(e) => updateField('titulo', e.target.value)}
              />
              {/* Match day — always editable, even in pretemporada */}
              <select
                className={`text-xs font-bold px-2.5 py-1 rounded border-0 cursor-pointer ${MATCH_DAY_COLORS[sesion.match_day] || 'bg-muted'}`}
                value={sesion.match_day}
                onChange={(e) => updateField('match_day', e.target.value)}
                title="Match day"
              >
                {MATCH_DAYS.map((md) => (
                  <option key={md} value={md}>{md}</option>
                ))}
              </select>
              {(sesion.es_pretemporada || sesion.contexto_periodo === 'pretemporada' || sesion.contexto_periodo === 'transicion') && (
                <select
                  className={`text-xs font-bold px-2.5 py-1 rounded border-0 cursor-pointer ${MATCH_DAY_COLORS[sesion.dia_carga || ''] || 'bg-amber-50 text-amber-900'}`}
                  value={sesion.dia_carga || ''}
                  onChange={(e) => updateField('dia_carga', e.target.value)}
                  title="Día de carga (pretemporada)"
                >
                  <option value="">Día de carga…</option>
                  {DIAS_CARGA.map((d) => (
                    <option key={d.codigo} value={d.codigo}>
                      {d.codigo} — {d.nombre}
                    </option>
                  ))}
                </select>
              )}
              {sesion.numero_sesion ? (
                <span className="text-xs font-medium px-2 py-1 rounded bg-muted text-muted-foreground">
                  Sesión {sesion.numero_sesion}
                </span>
              ) : null}
              {(sesion.es_pretemporada || sesion.contexto_periodo === 'pretemporada') ? (
                <span className="text-xs font-medium px-2 py-1 rounded bg-amber-50 text-amber-900 border border-amber-200">
                  Pretemporada
                </span>
              ) : sesion.contexto_periodo === 'transicion' ? (
                <span className="text-xs font-medium px-2 py-1 rounded bg-slate-100 text-slate-700">
                  Transición
                </span>
              ) : null}
              {/* Estado dropdown */}
              <select
                className={`text-xs font-medium px-2 py-1 rounded border cursor-pointer ${estadoConfig.color}`}
                value={sesion.estado}
                onChange={(e) => handleUpdateEstado(e.target.value as EstadoSesion)}
              >
                <option value="borrador">Borrador</option>
                <option value="planificada">Planificada</option>
                <option value="completada">Completada</option>
                <option value="cancelada">Cancelada</option>
              </select>
              {autoSaving && (
                <span className="text-xs text-muted-foreground flex items-center gap-1">
                  <Loader2 className="h-3 w-3 animate-spin" /> Guardando...
                </span>
              )}
            </div>
            <div className="flex items-center gap-4 text-sm text-muted-foreground flex-wrap">
              <span className="flex items-center gap-1">
                <Calendar className="h-4 w-4" />
                <input
                  type="date"
                  className="bg-transparent border-none outline-none cursor-pointer"
                  value={sesion.fecha}
                  onChange={(e) => updateField('fecha', e.target.value)}
                />
              </span>
              <span className="flex items-center gap-1">
                <Clock className="h-4 w-4" />
                <input
                  type="time"
                  className="bg-transparent border-none outline-none cursor-pointer w-24"
                  value={sesion.hora || ''}
                  onChange={(e) => updateField('hora', e.target.value || null)}
                  placeholder="--:--"
                />
              </span>
              <span className="flex items-center gap-1 text-xs">
                {totalDuration || sesion.duracion_total || 0} min
                {totalEfectivo !== (totalDuration || sesion.duracion_total || 0)
                  ? ` · ${totalEfectivo} efect.`
                  : ''}
              </span>
              <span className="flex items-center gap-1">
                <Users className="h-4 w-4" />
                {allTareas.length} tareas
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button variant="outline" size="icon" onClick={() => handlePreviewPdf('reducido')} disabled={previewingPdf} title="Vista previa PDF reducido">
            {previewingPdf ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
          </Button>
          <Button variant="outline" size="icon" onClick={() => handleGeneratePdf('reducido')} disabled={generatingPdf} title="Descargar PDF reducido">
            {generatingPdf ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          </Button>
          <Button variant="outline" size="icon" onClick={handleDelete} disabled={deleting} className="text-destructive hover:bg-destructive/10" title="Eliminar">
            {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          </Button>
        </div>
      </div>
        }
      />

      <SesionMaterialMinimo
        className="mb-4"
        materialPorTarea={allTareas.map((st) => st.tarea?.material)}
      />

      {creacionPaso ? (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <p className="font-medium">Creación sin terminar</p>
          <p className="mt-0.5">
            Te quedaste en {PASO_LABEL[creacionPaso]}. Sigue desde aquí: lo que cambies se guarda solo.
          </p>
          <Link
            href={continuarWizardHref(sesion.id, sesion.fase_notas)}
            className="mt-2 inline-block font-medium underline"
          >
            Volver al asistente
          </Link>
        </div>
      ) : null}

      {/* Phase timeline */}
      <div className="mb-6 space-y-3">
        <SesionPhaseNav
          value={phase}
          onChange={handlePhaseChange}
          done={{
            definir: !!(sesion.objetivo_principal && sesion.fecha && (sesion.fases_juego?.length || sesion.match_day)),
            convocatoria: asistenciaSavedOnce,
            diseno: bloquesResueltos.length > 0 && (allTareas.length > 0 || completedBloques.length > 0),
            cierre: sesion.estado === 'planificada' || sesion.estado === 'completada',
          }}
        />
        <div className="flex items-center gap-3 min-w-0 flex-wrap">
          <div className="flex-1 flex gap-1 min-w-0">
            {bloquesResueltos.map((bloque) => {
              const filled =
                bloque.tipo === 'videoanalisis'
                  ? !!(bloque.notas?.trim() || (bloque.duracion_objetivo && bloque.duracion_objetivo > 0))
                  : isPartidoCondicionado(bloque)
                    ? !!(
                        bloque.partido?.objetivo?.trim() ||
                        duracionBloquePartido(bloque) > 0 ||
                        Object.keys(bloque.partido?.equipo_peto || {}).length > 0
                      )
                    : (tareasByFase[bloque.tipo]?.length || 0) > 0
              return (
                <div
                  key={bloque.id}
                  className={`h-1.5 flex-1 rounded-full transition-colors ${filled ? 'bg-primary' : 'bg-muted'}`}
                  title={`${bloque.label}: ${filled ? 'Con contenido' : 'Vacío'}`}
                />
              )
            })}
          </div>
          <span className="text-xs text-muted-foreground shrink-0 tabular-nums">
            {completedBloques.length}/{bloquesResueltos.length || 0} bloques · {totalDuration || sesion.duracion_total || 0} min
            {totalEfectivo !== (totalDuration || sesion.duracion_total || 0) ? ` · ${totalEfectivo} efect.` : ''}
          </span>
        </div>
        {sesion.microciclo_id && (
          <Link
            href={`/microciclos/${sesion.microciclo_id}`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-lg px-2.5 py-1 hover:bg-sky-100"
          >
            Ver en Sala del Lunes / microciclo
            <ChevronRight className="h-3 w-3" />
          </Link>
        )}
      </div>

      {/* ==================== FASE: DEFINIR ==================== */}
      {phase === 'definir' && (
        <div className="space-y-4 animate-fade-in">
          <div id="definir-pasos" className="tira-chips scroll-mt-16 md:hidden" role="tablist" aria-label="Partes de Definir">
            {(['Qué y cuándo', 'Contenido', 'Objetivos'] as const).map((t, i) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={pasoDefinir === i + 1}
                onClick={() => setPasoDefinir((i + 1) as 1 | 2 | 3)}
                className={`inline-flex h-11 items-center gap-2 rounded-[var(--radius)] border px-4 text-sm font-semibold ${
                  pasoDefinir === i + 1 ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card'
                }`}
              >
                <span className="tabular-nums opacity-70">{i + 1}</span>
                {t}
              </button>
            ))}
          </div>
          <SesionDefinirForm
            pasoMovil={pasoDefinir}
            value={{
              titulo: sesion.titulo || '',
              fecha: sesion.fecha || '',
              hora: sesion.hora || '',
              lugar: sesion.lugar || '',
              match_day: sesion.match_day || 'MD-3',
              dia_carga: sesion.dia_carga || '',
              contexto_periodo: sesion.contexto_periodo || (sesion.es_pretemporada ? 'pretemporada' : 'competicion'),
              es_pretemporada: !!sesion.es_pretemporada,
              numero_sesion: sesion.numero_sesion ?? null,
              rival: sesion.rival || '',
              rival_id: undefined,
              competicion: sesion.competicion || 'liga',
              partido_id: sesion.partido_id || null,
              fases_juego: sesion.fases_juego || (sesion.fase_juego_principal ? [sesion.fase_juego_principal] : []),
              subfases: sesion.subfases || [],
              abp_config: sesion.abp_config || null,
              contenidos_tecnicos_of: sesion.contenidos_tecnicos_of || sesion.contenidos_ofensivos || [],
              contenidos_tecnicos_def: sesion.contenidos_tecnicos_def || sesion.contenidos_defensivos || [],
              objetivo_principal: sesion.objetivo_principal || '',
              keywords: sesion.keywords || [],
              objetivo_fisico: sesion.objetivo_fisico || '',
              objetivo_psicologico: sesion.objetivo_psicologico || '',
            }}
            rivalLocked={!!sesion.partido_id && !sesion.es_pretemporada}
            linkedMicrociclo={
              microLinked
                ? {
                    id: microLinked.id,
                    fecha_inicio: microLinked.fecha_inicio,
                    fecha_fin: microLinked.fecha_fin,
                    tipo: tipoDesdePlan(microLinked.plan_ct),
                    rival_id: microLinked.rival_id || null,
                    rival_nombre:
                      microLinked.rivales?.nombre ||
                      microLinked.partidos?.rival?.nombre ||
                      null,
                  }
                : sesion.microciclo_id
                  ? {
                      id: sesion.microciclo_id,
                      fecha_inicio: sesion.fecha,
                      fecha_fin: sesion.fecha,
                      tipo: sesion.es_pretemporada ? 'pretemporada' : sesion.contexto_periodo,
                    }
                  : null
            }
            onChange={(patch) => {
              const next: Record<string, any> = { ...patch }
              delete next.rival_id
              if ('contenidos_tecnicos_of' in patch) {
                next.contenidos_ofensivos = patch.contenidos_tecnicos_of
              }
              if ('contenidos_tecnicos_def' in patch) {
                next.contenidos_defensivos = patch.contenidos_tecnicos_def
              }
              updateFields(next)
            }}
          />
          <div className="flex justify-end max-md:hidden">
            <Button onClick={() => handlePhaseChange('convocatoria')}>
              Ir a Convocatoria
              <ChevronRight className="h-4 w-4 ml-1" />
            </Button>
          </div>
          <div className="md:hidden">
            <div className="acciones-fijas">
              {pasoDefinir > 1 && (
                <Button type="button" variant="outline" data-compacto onClick={() => setPasoDefinir((pasoDefinir - 1) as 1 | 2)}>
                  Atrás
                </Button>
              )}
              <Button
                type="button"
                onClick={() => {
                  if (pasoDefinir < 3) setPasoDefinir((pasoDefinir + 1) as 2 | 3)
                  else handlePhaseChange('convocatoria')
                  requestAnimationFrame(() => document.getElementById('definir-pasos')?.scrollIntoView({ block: 'start' }))
                }}
              >
                {pasoDefinir === 1 ? 'Siguiente: Contenido' : pasoDefinir === 2 ? 'Siguiente: Objetivos' : 'Ir a Convocatoria'}
                <ChevronRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== FASE: DISENO (tareas + material) ==================== */}
      {phase === 'diseno' && sesion && (
        <div className="space-y-4 animate-fade-in">
          <SesionBloquesPanel
            sesion={sesion}
            savingTareas={savingTareas}
            staffOptions={staffOptions}
            formacionDialogStId={formacionDialogStId}
            jugadores={[
              ...jugadoresEnConvocatoria.filter((j) => {
                const a = asistencias.get(j.id)
                if (!(a?.presente ?? isPlantilla(j))) return false
                const tipos = a?.tipo_participacion || ['sesion']
                return tipos.includes('sesion')
              }),
              // Los invitados de la sesión cuentan como un jugador más en las tareas.
              ...invitadosExternos.flatMap((i) => {
                const j = jugadoresMap.get(i.id)
                return j ? [j] : []
              }),
            ]}
            onOpenTaskPicker={(fase) => {
              setTaskPickerFase(fase)
              setTaskPickerOpen(true)
            }}
            onEstructuraChange={handleEstructuraChange}
            onMoveTarea={handleMoveTarea}
            onRemoveTarea={handleRemoveTarea}
            onDurationChange={handleUpdateTareaDuration}
            onDurationCommit={handleCommitTareaDuration}
            onEfectivosChange={handleUpdateTareaEfectivos}
            onEfectivosCommit={handleCommitTareaEfectivos}
            onResponsableChange={handleUpdateTareaResponsable}
            onResponsableBlur={() => debouncedSaveTareasBatch(allTareas)}
            onNotasChange={handleUpdateTareaNotas}
            onNotasBlur={() => debouncedSaveTareasBatch(allTareas)}
            onToggleFormacion={openFormacionDialog}
            onSaveEdit={handleInlineSaveEdit}
            onAiEdit={handleInlineAiEdit}
            jugadoresParciales={jugadoresParciales}
            onToggleMargenJugador={handleToggleMargenJugador}
          />

          {/* Resumen trabajo al margen (linkeado desde convocatoria) */}
          {margenMap.size > 0 && (
            <button
              type="button"
              onClick={() => {
                setConvocatoriaTab('margen')
                handlePhaseChange('convocatoria')
              }}
              className="mt-4 w-full rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-left hover:bg-amber-50 transition-colors"
            >
              <p className="text-sm font-semibold text-amber-900">
                Trabajo al margen · {margenMap.size} jugador{margenMap.size === 1 ? '' : 'es'}
              </p>
              <p className="text-xs text-amber-800/80 mt-0.5">
                {Array.from(margenMap.values()).reduce((n, e) => n + (e.tareas?.length || 0), 0)} ejercicios asignados · En cada tarea marcas quién estuvo en margen y en sesión · Abrir pestaña en convocatoria
              </p>
            </button>
          )}

          {/* ABP opcional: solo aparece si la sesión declara ABP (abp_config) o ya tiene jugadas */}
          {sesion?.equipo_id && (
            <ABPSessionLink sesionId={sesionId} equipoId={sesion.equipo_id} abpConfig={sesion.abp_config} />
          )}

          {/* GK Training Section */}
          {sesion?.equipo_id && (
            <div className="mt-6">
              <GKTrainingSection
                sesionId={sesionId}
                equipoId={sesion.equipo_id}
                matchDay={sesion.match_day}
                intensidadObjetivo={sesion.intensidad_objetivo}
                isEditable={true}
              />
            </div>
          )}

          <div className="acciones-fijas md:justify-between pt-2">
            <Button type="button" variant="outline" data-compacto onClick={() => handlePhaseChange('convocatoria')}>
              <span className="md:hidden">Atrás</span>
              <span className="max-md:hidden">Volver a Convocatoria</span>
            </Button>
            <Button type="button" onClick={() => handlePhaseChange('cierre')}>
              Siguiente: Cierre
              <ChevronRight className="h-4 w-4 ml-1" />
            </Button>
          </div>
        </div>
      )}

      {/* ==================== FASE: CONVOCATORIA ==================== */}
      {phase === 'convocatoria' && (
        <div className="space-y-4 animate-fade-in max-md:space-y-2">
          <div
            className="sticky top-[calc(3rem+env(safe-area-inset-top))] z-20 -mx-4 flex items-center gap-x-3 gap-y-0.5 overflow-hidden border-y border-border bg-card px-4 py-2 text-sm tabular-nums md:hidden"
            role="status"
          >
            <span className="font-semibold">{presentesCount + nInvitados} convocados</span>
            <span className="text-muted-foreground">·</span>
            <span className={jugadoresEnConvocatoria.length - presentesCount > 0 ? 'font-semibold text-destructive' : 'text-muted-foreground'}>
              {jugadoresEnConvocatoria.length - presentesCount} ausentes
            </span>
            <span className="text-muted-foreground">·</span>
            <span className="truncate text-muted-foreground">
              {enSesionCount + nInvitados} en sesión{margenMap.size > 0 ? ` · ${margenMap.size} margen` : ''}
            </span>
          </div>
          <Card>
            <CardHeader className="max-md:p-3">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <CardTitle className="flex items-center gap-2 max-md:hidden">
                  <Users className="h-5 w-5" />
                  Convocatoria
                </CardTitle>
                <div className="flex items-center gap-3 max-md:w-full">
                  <div className="flex items-center gap-3 text-sm max-md:hidden">
                    <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-blue-50 border border-blue-200 [html[data-appearance=cal]_&]:rounded-none [html[data-appearance=cal]_&]:bg-transparent [html[data-appearance=cal]_&]:border-0 [html[data-appearance=cal]_&]:px-0">
                      <div className="w-2 h-2 rounded-full bg-blue-500 [html[data-appearance=cal]_&]:hidden" />
                      <span className="font-semibold text-blue-700 [html[data-appearance=cal]_&]:text-foreground [html[data-appearance=cal]_&]:tabular-nums">{enSesionCount + nInvitados}</span>
                      <span className="text-blue-600 text-xs [html[data-appearance=cal]_&]:text-muted-foreground">en sesión</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <UserCheck className="h-4 w-4 text-green-600 [html[data-appearance=cal]_&]:text-muted-foreground" />
                      <span className="font-medium">{presentesCount + nInvitados}</span>
                      <span className="text-muted-foreground">/</span>
                      <span className="font-medium">{jugadoresEnConvocatoria.length + nInvitados}</span>
                      <span className="text-muted-foreground">presentes</span>
                    </div>
                    {margenMap.size > 0 && (
                      <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-amber-50 border border-amber-200 [html[data-appearance=cal]_&]:rounded-none [html[data-appearance=cal]_&]:bg-transparent [html[data-appearance=cal]_&]:border-0 [html[data-appearance=cal]_&]:px-0">
                        <span className="font-semibold text-amber-800 [html[data-appearance=cal]_&]:text-foreground [html[data-appearance=cal]_&]:tabular-nums">{margenMap.size}</span>
                        <span className="text-amber-700 text-xs [html[data-appearance=cal]_&]:text-muted-foreground">al margen</span>
                      </div>
                    )}
                  </div>
                  {convocatoriaTab === 'asistencia' && (
                    <>
                    <MostrarFilialToggle onHide={handleRemoveAllFilial} className="max-md:min-h-11 max-md:w-full" />
                    <Button onClick={saveAsistencias} disabled={savingAsistencias} size="sm" className="max-md:hidden">
                      {savingAsistencias ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}
                      Guardar
                    </Button>
                    </>
                  )}
                </div>
              </div>
              <div className="flex gap-1 mt-3 border-b max-md:overflow-x-auto max-md:[scrollbar-width:none]">
                <button
                  type="button"
                  onClick={() => setConvocatoriaTab('asistencia')}
                  className={`px-3 py-2 text-sm font-medium border-b-2 transition-colors shrink-0 whitespace-nowrap max-md:min-h-11 ${
                    convocatoriaTab === 'asistencia'
                      ? 'border-primary text-primary'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Asistencia
                </button>
                <button
                  type="button"
                  onClick={() => setConvocatoriaTab('margen')}
                  className={`px-3 py-2 text-sm font-medium border-b-2 transition-colors shrink-0 whitespace-nowrap max-md:min-h-11 ${
                    convocatoriaTab === 'margen'
                      ? 'border-amber-500 text-amber-800 [html[data-appearance=cal]_&]:border-primary [html[data-appearance=cal]_&]:text-foreground'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Trabajo al margen
                  {margenMap.size > 0 && (
                    <span className="ml-1.5 inline-flex items-center justify-center min-w-[1.25rem] h-5 px-1 rounded-full bg-amber-100 text-amber-800 text-[10px] font-semibold [html[data-appearance=cal]_&]:rounded-none [html[data-appearance=cal]_&]:bg-sunken [html[data-appearance=cal]_&]:text-foreground [html[data-appearance=cal]_&]:tabular-nums">
                      {margenMap.size}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setConvocatoriaTab('campograma')}
                  className={`px-3 py-2 text-sm font-medium border-b-2 transition-colors shrink-0 whitespace-nowrap max-md:min-h-11 ${
                    convocatoriaTab === 'campograma'
                      ? 'border-primary text-primary'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Campograma estimado
                </button>
              </div>
            </CardHeader>
            <CardContent className="max-md:p-3 max-md:pt-0">
              {convocatoriaTab === 'margen' ? (
                <MargenPanel
                  sesionId={sesionId}
                  equipoId={sesion?.equipo_id}
                  players={jugadoresVisibles.flatMap((jugador) => {
                    const asistencia = asistencias.get(jugador.id)
                    const suggestion = !asistencia ? suggestAttendanceFromDisponibilidad(jugador) : null
                    const presente = asistencia?.presente ?? suggestion?.presente ?? true
                    const tipos = asistencia?.tipo_participacion
                      || (suggestion?.tipo_participacion as TipoParticipacion[] | undefined)
                      || (presente ? ['sesion'] : [])
                    if (!presente || !(tipos.includes('margen') || tipos.includes('fisio'))) return []
                    const tipoLabel = [
                      tipos.includes('margen') ? 'Margen' : null,
                      tipos.includes('fisio') ? 'Fisio' : null,
                    ].filter(Boolean).join(' · ')
                    return [{ jugador, tipoLabel }]
                  })}
                  margenMap={margenMap}
                  onReload={reloadMargen}
                />
              ) : convocatoriaTab === 'campograma' ? (
                <CampogramaEstimadoPanel
                  value={parseCampograma(sesion.fase_notas?.[CAMPOGRAMA_ESTIMADO_KEY])}
                  jugadores={jugadoresVisibles.flatMap((jugador) => {
                    const asistencia = asistencias.get(jugador.id)
                    const suggestion = !asistencia ? suggestAttendanceFromDisponibilidad(jugador) : null
                    const presente = asistencia?.presente ?? suggestion?.presente ?? true
                    const tipos = asistencia?.tipo_participacion
                      || (suggestion?.tipo_participacion as TipoParticipacion[] | undefined)
                      || (presente ? ['sesion'] : [])
                    if (!presente || !tipos.includes('sesion')) return []
                    return [jugador]
                  })}
                  onChange={saveCampograma}
                />
              ) : jugadores.length === 0 ? (
                <div className="text-center py-8">
                  <Users className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
                  <p className="text-muted-foreground">Cargando jugadores...</p>
                </div>
              ) : (
                <PorAspecto
                  cal={
                    <ConvocatoriaSesionCal
                      grupos={sortedPositions.map((pos) => ({ pos, jugadores: jugadoresByPosition[pos] ?? [] }))}
                      invitadosPorPos={invitadosPorPos}
                      asistencias={asistencias}
                      cargaMap={cargaMap}
                      margenMap={margenMap}
                      motivos={MOTIVOS_AUSENCIA}
                      equipoId={sesion?.equipo_id}
                      filialDisponibles={filialDisponibles}
                      onToggle={toggleAsistencia}
                      onToggleTipo={toggleTipoParticipacion}
                      onMotivo={setMotivoAusencia}
                      onRemove={handleRemoveFromSession}
                      onOpenMargen={() => setConvocatoriaTab('margen')}
                      onAddFilial={handleAddFilialToSession}
                      baseClub={desplegableBaseClub}
                      onManual={() => setQuickAddDialogOpen(true)}
                      invitadosExternos={invitadosExternos}
                      quitandoInvitado={quitandoInvitado}
                      onQuitarInvitado={handleQuitarInvitado}
                      procedenciaDe={procedenciaDe}
                    />
                  }
                  resto={
                <div className="space-y-6">
                  {sortedPositions.map((pos) => (
                    <div key={pos}>
                      <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">{pos}</h4>
                      <div className="space-y-1">
                        {(jugadoresByPosition[pos] ?? []).map((jugador) => {
                          const asistencia = asistencias.get(jugador.id)
                          const suggestion = !asistencia ? suggestAttendanceFromDisponibilidad(jugador) : null
                          const presente = asistencia?.presente ?? suggestion?.presente ?? true
                          const tipos = asistencia?.tipo_participacion
                            || (suggestion?.tipo_participacion as TipoParticipacion[] | undefined)
                            || (presente ? ['sesion'] : [])

                          const isMargen = presente && (tipos.includes('margen') || tipos.includes('fisio'))
                          const hasMargenWorkout = margenMap.has(jugador.id)
                          const margenWorkout = margenMap.get(jugador.id)

                          return (
                            <div key={jugador.id}>
                            <div
                              className={`flex items-center justify-between py-2 px-3 rounded-lg transition-colors ${
                                presente ? 'bg-green-50/50' : 'bg-red-50/50'
                              }`}
                            >
                              <div className="flex items-center gap-3">
                                <PlayerAvatar player={jugador} size="sm" preferDorsalFallback />
                                <div>
                                  <p className="text-sm font-medium flex items-center gap-1.5">
                                    {jugador.nombre} {jugador.apellidos}
                                    {resolveTipoJugador(jugador) === 'invitado' && (
                                      <Badge variant="outline" className="text-[10px] border-amber-300 text-amber-700 bg-amber-50">
                                        Invitado
                                      </Badge>
                                    )}
                                    {isFilial(jugador) && (
                                      <Badge variant="outline" className="text-[10px] border-blue-300 text-blue-700 bg-blue-50">
                                        Filial
                                      </Badge>
                                    )}
                                    <PlayerStatusBadges estado={jugador.estado} disponibilidad={jugador.disponibilidad} />
                                  </p>
                                  {/* Carga / wellness / tarjetas badges */}
                                  {(() => {
                                    const c = cargaMap.get(jugador.id)
                                    if (!c) return null
                                    const nivelColors: Record<string, string> = {
                                      critico: 'bg-red-500', alto: 'bg-orange-500', optimo: 'bg-green-500', bajo: 'bg-blue-400',
                                    }
                                    const wellnessColor = (c.wellness_valor ?? 99) >= 20 ? 'text-green-600' : (c.wellness_valor ?? 99) >= 15 ? 'text-amber-600' : 'text-red-600'
                                    return (
                                      <div className="flex items-center gap-2 mt-0.5">
                                        {/* Carga nivel */}
                                        <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                                          <span className={`w-1.5 h-1.5 rounded-full ${nivelColors[c.nivel_carga] || 'bg-gray-400'}`} />
                                          {c.carga_aguda.toFixed(0)} UA
                                        </span>
                                        {/* Wellness */}
                                        {c.wellness_valor != null && (
                                          <span className={`text-[10px] font-medium ${wellnessColor}`}>
                                            W:{c.wellness_valor}
                                          </span>
                                        )}
                                        {/* Tarjetas */}
                                        {c.tarjetas_amarillas > 0 && c.tarjetas_amarillas < 4 && (
                                          <span className="text-[10px] font-medium text-yellow-600">
                                            {c.tarjetas_amarillas}TA
                                          </span>
                                        )}
                                        {c.tarjetas_amarillas >= 4 && (
                                          <span className="flex items-center gap-0.5 text-[10px] font-bold text-orange-600 bg-orange-50 px-1 rounded">
                                            <AlertTriangle className="h-2.5 w-2.5" />
                                            {c.tarjetas_amarillas}TA
                                          </span>
                                        )}
                                        {c.tarjetas_rojas > 0 && (
                                          <span className="text-[10px] font-bold text-red-600 bg-red-50 px-1 rounded">
                                            {c.tarjetas_rojas}TR
                                          </span>
                                        )}
                                      </div>
                                    )
                                  })()}
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                {presente && (
                                  <div className="flex items-center gap-1">
                                    {([
                                      { key: 'sesion' as TipoParticipacion, label: 'Sesion', activeClass: 'bg-blue-100 text-blue-700 border-blue-300' },
                                      { key: 'fisio' as TipoParticipacion, label: 'Fisio', activeClass: 'bg-purple-100 text-purple-700 border-purple-300' },
                                      { key: 'margen' as TipoParticipacion, label: 'Margen', activeClass: 'bg-amber-100 text-amber-700 border-amber-300' },
                                      { key: 'presente' as TipoParticipacion, label: 'Presente', activeClass: 'bg-gray-200 text-gray-700 border-gray-400' },
                                    ] as const).map((chip) => (
                                      <button
                                        key={chip.key}
                                        onClick={() => toggleTipoParticipacion(jugador.id, chip.key)}
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium border transition-colors ${
                                          tipos.includes(chip.key)
                                            ? chip.activeClass
                                            : 'bg-muted/50 text-muted-foreground border-transparent hover:border-muted-foreground/30'
                                        }`}
                                      >
                                        {chip.label}
                                      </button>
                                    ))}
                                  </div>
                                )}
                                {!presente && (
                                  <select
                                    className="text-xs border rounded px-2 py-1 bg-background"
                                    value={asistencia?.motivo || ''}
                                    onChange={(e) => setMotivoAusencia(jugador.id, e.target.value as MotivoAusencia)}
                                  >
                                    <option value="">Motivo...</option>
                                    {MOTIVOS_AUSENCIA.map((m) => (
                                      <option key={m.value} value={m.value}>{m.label}</option>
                                    ))}
                                    {asistencia?.motivo === 'sancion' ? (
                                      <option value="sancion">Sanción</option>
                                    ) : null}
                                  </select>
                                )}
                                <Switch
                                  checked={presente}
                                  onCheckedChange={() => toggleAsistencia(jugador.id)}
                                />
                                {(isFilial(jugador) || resolveTipoJugador(jugador) === 'invitado' || (sesion?.equipo_id && jugador.equipo_id && jugador.equipo_id !== sesion.equipo_id)) && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveFromSession(jugador.id)}
                                    className="p-1 rounded hover:bg-red-100 text-muted-foreground hover:text-red-600 transition-colors"
                                    title="Quitar de la sesión"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Margen — resumen; edición completa en pestaña */}
                            {isMargen && (
                              <div className="ml-3 mr-3 mb-1">
                                <button
                                  type="button"
                                  onClick={() => setConvocatoriaTab('margen')}
                                  className="w-full py-1.5 px-3 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100 transition-colors flex items-center justify-between gap-2"
                                >
                                  <span className="flex items-center gap-1.5">
                                    <Plus className="h-3 w-3" />
                                    {hasMargenWorkout
                                      ? (margenWorkout?.objetivo || 'Trabajo al margen')
                                      : 'Asignar trabajo al margen'}
                                  </span>
                                  <span className="text-amber-600">
                                    {hasMargenWorkout
                                      ? `${margenWorkout?.tareas?.length || 0} ejercicios →`
                                      : 'Abrir pestaña →'}
                                  </span>
                                </button>
                              </div>
                            )}
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  ))}

                  {/* Filial: disponibles para añadir, nunca automáticos */}
                  {filialDisponibles.length > 0 && (
                    <div className="border-t pt-4 mt-4">
                      <h4 className="text-sm font-semibold mb-1 flex items-center gap-2">
                        <Plus className="h-4 w-4" />
                        Pruebas y juveniles del equipo ({filialDisponibles.length})
                      </h4>
                      <p className="text-xs text-muted-foreground mb-3">
                        No entran solos. Toca uno para meterlo en la convocatoria.
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {filialDisponibles.map((j) => (
                          <button
                            key={j.id}
                            type="button"
                            className="flex items-center gap-3 p-3 rounded-lg border border-dashed border-blue-300/70 hover:border-blue-500 hover:bg-blue-50/70 transition-colors text-left"
                            onClick={() => handleAddFilialToSession(j)}
                          >
                            <PlayerAvatar player={j} size="sm" preferDorsalFallback />
                            <div className="min-w-0">
                              <p className="text-sm font-medium truncate">
                                {j.apodo || `${j.nombre} ${j.apellidos}`}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {j.posicion_principal} · {TIPO_JUGADOR_LABELS[resolveTipoJugador(j)]}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Invitados section */}
                  <InvitadosExternosLista
                    className="mt-4"
                    invitados={invitadosExternos}
                    quitando={quitandoInvitado}
                    onQuitar={handleQuitarInvitado}
                  />
                  <div className="mt-4">{desplegableBaseClub}</div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="mt-2 text-muted-foreground"
                    onClick={() => setQuickAddDialogOpen(true)}
                  >
                    <Plus className="h-4 w-4 mr-1" />
                    Añadir invitado
                  </Button>
                </div>
                  }
                />
              )}
            </CardContent>
          </Card>

          <div className="acciones-fijas md:justify-between pt-2">
            <Button type="button" variant="outline" className="max-md:hidden" onClick={() => handlePhaseChange('definir')}>
              Volver a Definir
            </Button>
            {convocatoriaTab === 'asistencia' && (
              <Button type="button" variant="outline" className="md:hidden" onClick={saveAsistencias} disabled={savingAsistencias}>
                {savingAsistencias ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}
                Guardar
              </Button>
            )}
            <Button type="button" onClick={() => handlePhaseChange('diseno')}>
              Siguiente: Diseño
              <ChevronRight className="h-4 w-4 ml-1" />
            </Button>
          </div>
        </div>
      )}

      {/* ==================== CAMPO eliminado (rediseño) — bloque oculto ==================== */}
      {false && (
        <div className="space-y-6 animate-fade-in">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="font-semibold text-slate-900">Modo campo</h3>
            <p className="text-sm text-slate-600">
              Vista operativa para dirigir la sesión. Abre la pizarra o exporta el PDF.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link href={`/pizarra?sesion=${sesionId}`}>
                  <ClipboardList className="h-4 w-4 mr-2" />
                  Abrir pizarra
                </Link>
              </Button>
              <Button variant="outline" onClick={() => handlePreviewPdf('reducido')} disabled={previewingPdf}>
                {previewingPdf ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Eye className="h-4 w-4 mr-2" />}
                Vista previa PDF reducido
              </Button>
              <Button variant="outline" onClick={() => handleGeneratePdf('reducido')} disabled={generatingPdf}>
                {generatingPdf ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Download className="h-4 w-4 mr-2" />}
                Descargar PDF reducido
              </Button>
            </div>
          </div>

          {(sesion?.tareas || []).length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h3 className="font-semibold text-slate-900">Secuencia en pista</h3>
              <ol className="space-y-2">
                {(sesion?.tareas || [])
                  .slice()
                  .sort((a, b) => (a.orden || 0) - (b.orden || 0))
                  .map((st, idx) => (
                    <li key={st.id} className="flex items-start gap-3 text-sm border-b border-slate-100 pb-2 last:border-0">
                      <span className="font-mono text-xs text-slate-400 w-6 shrink-0 pt-0.5">{idx + 1}</span>
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900">{st.tarea?.titulo || 'Tarea'}</p>
                        <p className="text-xs text-slate-500">
                          {st.duracion_override || st.tarea?.duracion_total || 0} min
                          {st.fase_sesion ? ` · ${FASE_LABELS[st.fase_sesion] || st.fase_sesion}` : ''}
                        </p>
                      </div>
                    </li>
                  ))}
              </ol>
            </div>
          )}

          <div className="flex justify-between pt-2">
            <Button type="button" variant="outline" onClick={() => handlePhaseChange('diseno')}>
              Volver a Diseño
            </Button>
            <Button type="button" onClick={() => handlePhaseChange('cierre')}>
              Siguiente: Cierre
              <ChevronRight className="h-4 w-4 ml-1" />
            </Button>
          </div>
        </div>
      )}

      {/* ==================== FASE: CIERRE ==================== */}
      {phase === 'cierre' && (
        <SesionCierrePanel
          sesionId={sesionId}
          estado={sesion.estado}
          tareas={sesion.tareas || []}
          cargaSesion={sesion.carga_sesion}
          bloques={bloquesResueltos}
          intensidadCalculada={sesion.intensidad_calculada || sesion.intensidad_objetivo}
          shareToken={sesion.share_token}
          shareUrl={sesion.share_token ? `${typeof window !== 'undefined' ? window.location.origin : ''}/share/sesiones/${sesion.share_token}` : null}
          onCerrarPlanificacion={async () => {
            const updated = await sesionesApi.cerrarPlanificacion(sesionId)
            const fase_notas = clearCreacion(updated.fase_notas || sesion.fase_notas)
            const saved = await sesionesApi.update(sesionId, { fase_notas })
            setSesion(saved)
            mutate(`/api/v1/sesiones/${sesionId}`)
          }}
          onEnableShare={async () => {
            const updated = await sesionesApi.enableShare(sesionId)
            setSesion(updated)
          }}
          onPreviewPdf={handlePreviewPdf}
          onDownloadPdf={handleGeneratePdf}
        />
      )}

      {/* Footer */}
      <div className="mt-8 flex justify-between items-center max-md:hidden">
        <Button variant="ghost" asChild>
          <Link href="/sesiones"><ArrowLeft className="h-4 w-4 mr-2" />Volver a sesiones</Link>
        </Button>
        <Button asChild>
          <Link href="/sesiones/nueva"><Plus className="h-4 w-4 mr-2" />Nueva sesión</Link>
        </Button>
      </div>

      <FormacionEquiposDialog
        open={!!formacionDialogStId}
        onOpenChange={(open) => { if (!open) setFormacionDialogStId(null) }}
        sesionId={sesionId}
        sesionTarea={formacionDialogTarea}
        jugadoresMap={jugadoresMap}
        disponiblesIds={disponiblesIds}
        onFormacionChange={handleFormacionChange}
        onCopy={formacionDialogTarea ? () => handleCopyFormacion(formacionDialogTarea) : undefined}
        onPaste={formacionDialogStId ? () => handlePasteFormacion(formacionDialogStId) : undefined}
        hasCopied={!!copiedFormacion}
        copiedFrom={copiedFormacion?.taskName}
      />

      <TaskPickerDialog
        open={taskPickerOpen}
        onOpenChange={setTaskPickerOpen}
        faseLabel={FASE_LABELS[taskPickerFase] || taskPickerFase}
        onAdd={(tarea) => handleAddTarea(tarea, taskPickerFase)}
        onCreateManual={() => {
          setCreatorFromMother(null)
          setCreatorOpen(true)
        }}
        onCreateVariante={(madre) => {
          setTaskPickerOpen(false)
          setCreatorFromMother(madre)
          setCreatorOpen(true)
        }}
        onAiCreate={handleAiCreateTask}
        aiCreating={aiCreating}
      />

      {/* ==================== QUICK-ADD GUEST DIALOG ==================== */}
      <Dialog open={quickAddDialogOpen} onOpenChange={setQuickAddDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Añadir invitado</DialogTitle>
            <DialogDescription>
              Solo un nombre dentro de esta sesión. No se guarda ficha, carga ni historial: si viene a otra sesión, se vuelve a añadir.
            </DialogDescription>
          </DialogHeader>

          <form
            id="form-invitado-externo"
            className="space-y-4 py-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (!addingInvitado) void handleQuickAddGuest()
            }}
          >
            <div>
              <label htmlFor="invitado-nombre" className="text-sm font-medium mb-1 block">Nombre *</label>
              <Input
                id="invitado-nombre"
                value={quickAddForm.nombre}
                maxLength={80}
                autoFocus
                onChange={(e) => setQuickAddForm((f) => ({ ...f, nombre: e.target.value }))}
                placeholder="Nombre del invitado"
              />
            </div>
            <div>
              <label htmlFor="invitado-posicion" className="text-sm font-medium mb-1 block">Posición *</label>
              <select
                id="invitado-posicion"
                value={quickAddForm.posicion}
                onChange={(e) => setQuickAddForm((f) => ({ ...f, posicion: e.target.value }))}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm"
              >
                <option value="">Elige una posición</option>
                {Object.entries(POSICIONES).map(([codigo, meta]) => (
                  <option key={codigo} value={codigo}>{codigo} · {meta.nombre}</option>
                ))}
              </select>
            </div>
          </form>

          <DialogFooter>
            <Button variant="outline" onClick={() => setQuickAddDialogOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              form="form-invitado-externo"
              disabled={addingInvitado || !quickAddForm.nombre.trim() || !quickAddForm.posicion}
            >
              {addingInvitado ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Plus className="h-4 w-4 mr-1" />}
              Añadir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* "Crea tu ejercicio" — creador de tarea a pantalla completa */}
      <TareaCreatorFullscreen
        open={creatorOpen}
        onClose={() => {
          setCreatorOpen(false)
          setCreatorFromMother(null)
        }}
        onSubmit={async (data) => {
          await handleCreateTask(data)
          setCreatorFromMother(null)
        }}
        onClonar={() => {
          setCreatorOpen(false)
          setCreatorFromMother(null)
          setTaskPickerOpen(true)
        }}
        numJugadoresDefault={Array.from(asistencias.values()).filter((a) => a.presente).length || 16}
        faseLabel={FASE_LABELS[taskPickerFase] || taskPickerFase}
        initialFromMother={
          creatorFromMother ? madreToCreatorPrefill(creatorFromMother) : undefined
        }
        title={creatorFromMother ? 'Crear variante' : undefined}
      />

    </div>
  )
}

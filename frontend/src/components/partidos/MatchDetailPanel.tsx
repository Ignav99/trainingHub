'use client'

import { useState, useEffect, useMemo, useRef } from 'react'
import {
  Users,
  Plus,
  Loader2,
  Check,
  X,
  Trophy,
  Calendar,
  UserPlus,
  Shirt,
  Goal,
  FileText,
  Upload,
  Save,
  Swords,
  MapPin,
  Trash2,
  BarChart3,
  Pencil,
  Clock,
  ClipboardList,
  Star,
  Lightbulb,
  ImageDown,
  Watch,
  ChevronDown,
} from 'lucide-react'
import Link from 'next/link'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { TeamCrest } from '@/components/ui/team-crest'
import { Localia } from '@/components/ui/localia'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { useEquipoStore } from '@/stores/equipoStore'
import { convocatoriasApi, CreateConvocatoriaData } from '@/lib/api/convocatorias'
import { estadisticasPartidoApi, EstadisticaPartidoUpdateData } from '@/lib/api/estadisticasPartido'
import { partidosApi, rivalesApi } from '@/lib/api/partidos'
import { jugadoresApi, Jugador, posicionZonaClasses } from '@/lib/api/jugadores'
import { PlayerAvatar } from '@/components/player/PlayerAvatar'
import { FORMATIONS } from '@/lib/formations'
import { SlotPlayerSelect } from '@/components/sesion/SlotPlayerSelect'
import { isPortero, jugadorZona, type SlotPlayer } from '@/lib/slotPlayerGroups'
import { cn, formatDate } from '@/lib/utils'
import { baseDesdeJugador } from '@/components/llamamientos/OtrosEquiposPicker'
import { etiquetaPartido as etiquetaDelPartido } from '@/lib/etiquetaPartido'
import { BaseClubDesplegable } from '@/components/llamamientos/BaseClubDesplegable'
import type { BaseJugadorItem } from '@/lib/llamamientos'
import { cleanEstadioNombre, partidoLugarArbitro, splitCampoArbitro } from '@/lib/convocatoriaCartel'
import {
  isConvocableAmistoso,
  isConvocableOficial,
  isOperativamenteConvocable,
  isPlantilla,
  isFilial,
  resolveTipoJugador,
  TIPO_JUGADOR_LABELS,
  TIPO_JUGADOR_COLORS,
} from '@/lib/jugadorTipo'
import { mutate } from 'swr'
import dynamic from 'next/dynamic'
import { PlayerStatusBadges } from '@/components/player/PlayerStatusBadges'
import type { Convocatoria, Partido, EstadisticaPartido, GolDetalle, FaltaPosicion, Rival } from '@/types'
import { GoalDetailEditor } from './GoalDetailEditor'
import { FoulMapEditor } from './FoulMapEditor'
import { AnotacionesImportDialog } from './AnotacionesImportDialog'
import { PartidoCabeceraCal } from './PartidoCabeceraCal'
import { PorAspecto } from '@/components/appearance/PorAspecto'
import { ConvocatoriaCartelDialog } from './ConvocatoriaCartelDialog'
import type { AnotacionesPlan, PlayerStatRow } from '@/lib/partidoAnotacionesJson'
import { periodReportFromNotasPre, parseNotasPre, informeFromSnapshot, hasAnotadorLiveData, resolveGolDetalleNames, remapFormationSlots } from '@/lib/anotador'
import { hydrateLineup, kickoffTitularidadSync, lineupStatUpdates, mergeLineupIntoNotasPre, savedLineupMatches, shouldPersistLineup } from '@/lib/lineupPersistence'

const PartidoPlanTab = dynamic(() => import('./PartidoPlanTab').then(m => ({ default: m.PartidoPlanTab })), {
  loading: () => <div className="animate-pulse space-y-4 p-4"><div className="h-8 bg-muted rounded w-1/3" /><div className="h-32 bg-muted rounded" /><div className="h-32 bg-muted rounded" /></div>
})

const PartidoPlanRivalTab = dynamic(() => import('./PartidoPlanRivalTab').then(m => ({ default: m.PartidoPlanRivalTab })), {
  loading: () => <div className="animate-pulse space-y-4 p-4"><div className="h-8 bg-muted rounded w-1/3" /><div className="h-32 bg-muted rounded" /></div>
})

const RevisionLibrary = dynamic(() => import('@/components/revision/RevisionLibrary').then(m => ({ default: m.RevisionLibrary })), {
  loading: () => <div className="animate-pulse h-24 bg-muted rounded" />
})

// ============ Constants ============

const RESULTADO_LABELS: Record<string, { label: string; color: string }> = {
  victoria: { label: 'Victoria', color: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  empate: { label: 'Empate', color: 'bg-amber-100 text-amber-800 border-amber-300' },
  derrota: { label: 'Derrota', color: 'bg-red-100 text-red-800 border-red-300' },
}

const ZONA_ORDER: Record<string, number> = { porteria: 0, defensa: 1, mediocampo: 2, ataque: 3 }

const CONVOCAR_ZONAS: { key: 'porteria' | 'defensa' | 'mediocampo' | 'ataque'; label: string }[] = [
  { key: 'porteria', label: 'Porteros' },
  { key: 'defensa', label: 'Defensas' },
  { key: 'mediocampo', label: 'Centrocampistas' },
  { key: 'ataque', label: 'Delanteros' },
]

const TEAM_STAT_FIELDS = [
  { key: 'tiros_a_puerta', label: 'Tiros a puerta' },
  { key: 'ocasiones_gol', label: 'Ocasiones de gol' },
  { key: 'saques_esquina', label: 'Saques de esquina' },
  { key: 'penaltis', label: 'Penaltis' },
  { key: 'fueras_juego', label: 'Fueras de juego' },
  { key: 'faltas_cometidas', label: 'Faltas cometidas' },
  { key: 'tarjetas_amarillas', label: 'T. Amarillas' },
  { key: 'tarjetas_rojas', label: 'T. Rojas' },
  { key: 'balones_perdidos', label: 'Balones perdidos' },
  { key: 'balones_recuperados', label: 'Balones recuperados' },
] as const

// ============ Helpers ============

function getPositionColor(pos: string): string {
  return posicionZonaClasses(pos)
}

function getPlayerData(conv: Convocatoria) {
  return conv.jugador || conv.jugadores || null
}

function getPlayerDisplayName(conv: Convocatoria) {
  const p = getPlayerData(conv)
  if (!p) return `#${conv.dorsal || '?'}`
  return p.apodo || p.apellidos || p.nombre || `#${conv.dorsal || '?'}`
}

function getPlayerFullName(conv: Convocatoria) {
  const p = getPlayerData(conv)
  if (!p) return 'Jugador'
  return `${p.nombre || ''} ${p.apellidos || ''}`.trim() || 'Jugador'
}

// ============ Props ============

interface MatchDetailPanelProps {
  selectedPartido: Partido | null
  convocados: Convocatoria[]
  loadingConv: boolean
  estadisticasData: EstadisticaPartido | undefined
  tabParam: string
  onSetTab: (tab: string) => void
  onDeleteSuccess: () => void
}

// ============ Component ============

export function MatchDetailPanel({
  selectedPartido,
  convocados,
  loadingConv,
  estadisticasData,
  tabParam,
  onSetTab,
  onDeleteSuccess,
}: MatchDetailPanelProps) {
  const { equipoActivo } = useEquipoStore()

  // ---- Convocatoria state ----
  const [showAdd, setShowAdd] = useState(false)
  const [showVaciar, setShowVaciar] = useState(false)
  const [vaciando, setVaciando] = useState(false)
  const [jugadores, setJugadores] = useState<Jugador[]>([])
  const [loadingJug, setLoadingJug] = useState(false)
  const [selected, setSelected] = useState<Record<string, { titular: boolean; dorsal?: number; posicion?: string }>>({})
  const [saving, setSaving] = useState(false)
  const [showCartel, setShowCartel] = useState(false)
  /** Zonas plegadas en la hoja de convocar (solo móvil). */
  const [zonasPlegadas, setZonasPlegadas] = useState<Record<string, boolean>>({})
  const toggleZona = (key: string) => setZonasPlegadas((prev) => ({ ...prev, [key]: !prev[key] }))

  // Formation builder state
  const [selectedFormation, setSelectedFormation] = useState<string | null>(null)
  const [slotAssignments, setSlotAssignments] = useState<Record<string, string>>({})
  const [openLineupSlot, setOpenLineupSlot] = useState<string | null>(null)
  const [savingLineup, setSavingLineup] = useState(false)
  const lineupDirtyRef = useRef(false)

  // ---- Informe state ----
  const [showResult, setShowResult] = useState(false)
  const [resultForm, setResultForm] = useState({ goles_favor: 0, goles_contra: 0, notas_post: '' })
  const [savingResult, setSavingResult] = useState(false)
  const [generatingInforme, setGeneratingInforme] = useState(false)
  const [showDelete, setShowDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  // ---- Edit partido state ----
  const [showEdit, setShowEdit] = useState(false)
  const [editForm, setEditForm] = useState({
    rival_id: '',
    fecha: '',
    hora: '',
    localia: 'local' as 'local' | 'visitante' | 'neutral',
    competicion: 'liga' as 'liga' | 'copa' | 'amistoso' | 'torneo' | 'otro',
    jornada: '',
    ubicacion: '',
    arbitro: '',
  })
  const [savingEdit, setSavingEdit] = useState(false)
  const [rivalesEdit, setRivalesEdit] = useState<Rival[]>([])
  const [loadingRivalesEdit, setLoadingRivalesEdit] = useState(false)

  // Team stats local state (for post-partido tab)
  const [teamStats, setTeamStats] = useState<Record<string, number>>({})
  const [reflexionEntrenador, setReflexionEntrenador] = useState('')
  const reflexionRef = useRef<HTMLTextAreaElement>(null)
  const [playerStats, setPlayerStats] = useState<Record<string, PlayerStatRow>>({})
  /** Media colaborativa + mi nota por convocatoria */
  const [rendimientoByConv, setRendimientoByConv] = useState<Record<string, { media: number | null; num: number; miNota: number | null }>>({})
  const [savingRendimientoId, setSavingRendimientoId] = useState<string | null>(null)
  const [savingInforme, setSavingInforme] = useState(false)
  const [informeInitialized, setInformeInitialized] = useState<string | null>(null)
  const [showAnotacionesImport, setShowAnotacionesImport] = useState(false)

  // Goal detail + foul map state
  const [golesDetalleFavor, setGolesDetalleFavor] = useState<GolDetalle[]>([])
  const [golesDetalleContra, setGolesDetalleContra] = useState<GolDetalle[]>([])
  const [faltasMapaCometidas, setFaltasMapaCometidas] = useState<FaltaPosicion[]>([])
  const [faltasMapaRecibidas, setFaltasMapaRecibidas] = useState<FaltaPosicion[]>([])


  const selectedId = selectedPartido?.id || null

  // Initialize informe data from fetched stats + convocados + acta del anotador
  useEffect(() => {
    if (!selectedId) return
    const statsKey = estadisticasData === undefined ? 'pending' : 'ready'
    const readyKey = `${selectedId}:${convocados.length}:${statsKey}`
    if (informeInitialized === readyKey) return
    if (loadingConv) return

    const parsed = parseNotasPre(selectedPartido?.notas_pre)
    const nameOf = (id?: string) => {
      if (!id) return ''
      const c = convocados.find((x) => x.id === id)
      return c ? getPlayerDisplayName(c) : ''
    }
    const fromAnotador = parsed.anotador && hasAnotadorLiveData(parsed.anotador)
      ? informeFromSnapshot(parsed.anotador, convocados.map((c) => c.id), nameOf)
      : null

    const stats: Record<string, number> = {}
    for (const field of TEAM_STAT_FIELDS) {
      stats[field.key] = fromAnotador?.teamStats[field.key]
        ?? (estadisticasData as any)?.[field.key]
        ?? 0
      stats[`rival_${field.key}`] = fromAnotador?.teamStats[`rival_${field.key}`]
        ?? (estadisticasData as any)?.[`rival_${field.key}`]
        ?? 0
    }
    setTeamStats(stats)
    setReflexionEntrenador(estadisticasData?.reflexion_entrenador || '')
    setGolesDetalleFavor(
      resolveGolDetalleNames(
        (fromAnotador?.goles.favor.length
          ? fromAnotador.goles.favor
          : estadisticasData?.goles_detalle_favor) || [],
        nameOf,
      ),
    )
    setGolesDetalleContra(
      resolveGolDetalleNames(
        (fromAnotador?.goles.contra.length
          ? fromAnotador.goles.contra
          : estadisticasData?.goles_detalle_contra) || [],
        nameOf,
      ),
    )
    setFaltasMapaCometidas(
      (fromAnotador?.foulMap.cometidas.length ? fromAnotador.foulMap.cometidas : estadisticasData?.faltas_mapa_cometidas) || [],
    )
    setFaltasMapaRecibidas(
      (fromAnotador?.foulMap.recibidas.length ? fromAnotador.foulMap.recibidas : estadisticasData?.faltas_mapa_recibidas) || [],
    )

    if (convocados.length > 0) {
      const ps: Record<string, PlayerStatRow> = {}
      const rend: Record<string, { media: number | null; num: number; miNota: number | null }> = {}
      for (const c of convocados) {
        const row = fromAnotador?.playerRows[c.id]
        ps[c.id] = {
          minutos_jugados: Math.max(c.minutos_jugados || 0, row?.minutos_jugados || 0),
          goles: Math.max(c.goles || 0, row?.goles || 0),
          asistencias: Math.max(c.asistencias || 0, row?.asistencias || 0),
          tarjeta_amarilla: Boolean(c.tarjeta_amarilla || row?.tarjeta_amarilla),
          tarjeta_roja: Boolean(c.tarjeta_roja || row?.tarjeta_roja),
          rpe: c.rpe ?? row?.rpe ?? null,
        }
        rend[c.id] = {
          media: c.rendimiento_media ?? null,
          num: c.rendimiento_num_notas ?? 0,
          miNota: c.mi_nota_rendimiento ?? null,
        }
      }
      setPlayerStats(ps)
      setRendimientoByConv(rend)
    }

    setInformeInitialized(readyKey)
  }, [selectedId, estadisticasData, convocados, loadingConv, selectedPartido?.notas_pre]) // eslint-disable-line react-hooks/exhaustive-deps

  // Reset informe init when match changes
  useEffect(() => {
    setInformeInitialized(null)
  }, [selectedId])

  const lineupSourceKey = useMemo(() => {
    const titulares = convocados
      .filter((c) => c.titular)
      .map((c) => `${c.id}:${c.posicion_asignada || ''}`)
      .sort()
      .join('|')
    const notas = typeof selectedPartido?.notas_pre === 'string'
      ? selectedPartido.notas_pre
      : selectedPartido?.notas_pre != null
        ? JSON.stringify(selectedPartido.notas_pre)
        : ''
    return `${selectedPartido?.id || ''}::${notas}::${loadingConv ? '1' : '0'}::${titulares}`
  }, [selectedPartido?.id, selectedPartido?.notas_pre, convocados, loadingConv])

  useEffect(() => {
    lineupDirtyRef.current = false
  }, [selectedId])

  // Restore the saved XI from notas_pre and/or titular flags. Wait for convocados
  // when the list row has no JSON yet, so a reload does not flash an empty pitch.
  useEffect(() => {
    if (!selectedPartido) {
      setSelectedFormation(null)
      setSlotAssignments({})
      return
    }
    if (lineupDirtyRef.current) return
    if (!selectedPartido.notas_pre && loadingConv) return
    const next = hydrateLineup({
      notasPre: selectedPartido.notas_pre,
      convocados,
    })
    setSelectedFormation(next.formation)
    setSlotAssignments(next.slots)
  }, [lineupSourceKey, selectedPartido, convocados, loadingConv])

  // Partidos pitados con el anotador antes de guardar el saque dejaron el once
  // final en `titular`; la ficha del jugador cuenta ese campo.
  const titularSyncTried = useRef(new Set<string>())
  useEffect(() => {
    if (!selectedPartido || loadingConv || convocados.length === 0) return
    if (titularSyncTried.current.has(lineupSourceKey)) return
    titularSyncTried.current.add(lineupSourceKey)
    const updates = kickoffTitularidadSync({ notasPre: selectedPartido.notas_pre, convocados })
    if (updates.length === 0) return
    convocatoriasApi.batchUpdateStats(updates)
      .then(() => mutate((key: string) => typeof key === 'string' && key.includes('/convocatorias')))
      .catch(() => {})
  }, [lineupSourceKey, selectedPartido, convocados, loadingConv])

  const activeFormation = FORMATIONS.find((f) => f.name === selectedFormation) || null
  const assignedConvIds = new Set(Object.values(slotAssignments))
  const suplentes = convocados.filter((c) => !assignedConvIds.has(c.id))

  const sortJugadoresByPosition = (list: Jugador[]) => {
    return [...list].sort((a, b) => {
      const zA = ZONA_ORDER[jugadorZona(a)] ?? 99
      const zB = ZONA_ORDER[jugadorZona(b)] ?? 99
      if (zA !== zB) return zA - zB
      return (a.dorsal || 99) - (b.dorsal || 99)
    })
  }

  // ============ Handlers: Convocatoria ============

  // El equipo del partido manda sobre el equipo activo del menú (un admin puede no tener uno).
  const equipoPartidoId = selectedPartido?.equipo_id ?? equipoActivo?.id

  const openAddDialog = () => {
    if (!equipoPartidoId) return
    setShowAdd(true)
    setSelected({})
    setLoadingJug(true)
    jugadoresApi
      .list({ organizacion_completa: true })
      .then((res) => setJugadores(res?.data || []))
      .catch(console.error)
      .finally(() => setLoadingJug(false))
  }

  const esAmistoso = selectedPartido?.competicion === 'amistoso'

  const ownJugadores = useMemo(
    () =>
      sortJugadoresByPosition(
        jugadores.filter((j) => {
          if (j.equipo_id !== equipoPartidoId) return false
          if (!isPlantilla(j)) return false
          if (isPortero(j) && isOperativamenteConvocable(j)) return true
          return esAmistoso ? isConvocableAmistoso(j) : isConvocableOficial(j)
        })
      ),
    [jugadores, equipoPartidoId, esAmistoso] // eslint-disable-line react-hooks/exhaustive-deps
  )
  const filialJugadores = useMemo(
    () =>
      sortJugadoresByPosition(
        // Solo los del propio equipo: los de otros equipos entran por la Base del club (llamamiento).
        jugadores.filter((j) => j.equipo_id === equipoPartidoId && isFilial(j) && isOperativamenteConvocable(j))
      ),
    [jugadores, equipoPartidoId] // eslint-disable-line react-hooks/exhaustive-deps
  )
  const extraplantillaJugadores = useMemo(
    () =>
      sortJugadoresByPosition(
        jugadores.filter((j) => {
          if (j.equipo_id !== equipoPartidoId) return false
          if (isPlantilla(j) || isFilial(j)) return false
          return esAmistoso
            ? isConvocableAmistoso(j, { incluirInvitados: true })
            : false
        })
      ),
    [jugadores, equipoPartidoId, esAmistoso] // eslint-disable-line react-hooks/exhaustive-deps
  )
  const crossTeamJugadores = useMemo(
    () =>
      sortJugadoresByPosition(
        jugadores.filter((j) => j.equipo_id !== equipoPartidoId && (isPlantilla(j) || isFilial(j)) && isOperativamenteConvocable(j))
      ),
    [jugadores, equipoPartidoId] // eslint-disable-line react-hooks/exhaustive-deps
  )

  // Selector de otros equipos del club (llamamientos). Mismo criterio que antes para quien
  // está en la lista de la organización (plantilla operativamente convocable); el resto
  // (no legible sin llamamiento) se ofrece si es plantilla y está disponible.
  const etiquetaPartido = etiquetaDelPartido(selectedPartido)
  const otrosEquipos = useMemo(() => {
    const visibles = new Map<string, Jugador>()
    for (const j of jugadores) visibles.set(j.id, j)
    // En vez de ocultarlos, los que no se pueden convocar salen aparte con el motivo.
    const motivoBloqueo = (b: BaseJugadorItem): string | null => {
      const j = visibles.get(b.id)
      const disponible = j ? isOperativamenteConvocable(j) : b.disponible
      if (!disponible) return 'No está disponible ahora (lesión, sanción o baja).'
      // Todo jugador asociado a un equipo se puede convocar; solo lo limitan la disponibilidad y las normas del club.
      return null
    }
    const excluir = new Set<string>([
      ...convocados.map((c) => c.jugador_id),
      ...ownJugadores.map((j) => j.id),
      ...filialJugadores.map((j) => j.id),
      ...extraplantillaJugadores.map((j) => j.id),
    ])
    const respaldo = jugadores.map((j) => baseDesdeJugador(j))
    return { motivoBloqueo, excluir, respaldo }
  }, [jugadores, convocados, ownJugadores, filialJugadores, extraplantillaJugadores])
  const seleccionadosIds = useMemo(() => new Set(Object.keys(selected)), [selected])

  const togglePlayer = (jugador: Jugador) => {
    if (!isOperativamenteConvocable(jugador)) return
    setSelected((prev) => {
      const copy = { ...prev }
      if (copy[jugador.id]) delete copy[jugador.id]
      else copy[jugador.id] = { titular: false, dorsal: jugador.dorsal || undefined, posicion: jugador.posicion_principal }
      return copy
    })
  }

  const handleBatchCreate = async () => {
    if (!selectedPartido) return
    const entries = Object.entries(selected)
    if (entries.length === 0) return
    setSaving(true)
    try {
      const batch: CreateConvocatoriaData[] = entries.map(([jugadorId, info]) => ({
        partido_id: selectedPartido.id,
        jugador_id: jugadorId,
        titular: info.titular,
        dorsal: info.dorsal,
        posicion_asignada: info.posicion,
      }))
      await convocatoriasApi.createBatch(batch)
      setShowAdd(false)
      mutate((key: string) => typeof key === 'string' && key.includes('/convocatorias'))
    } catch (err: any) {
      toast.error(err.message || 'Error al crear convocatoria')
    } finally {
      setSaving(false)
    }
  }

  const handleRemoveConvocado = async (convId: string) => {
    const conv = convocados.find((c) => c.id === convId)
    const claveConv = selectedPartido ? `/convocatorias/partido/${selectedPartido.id}` : null
    lineupDirtyRef.current = true
    setSlotAssignments((prev) => {
      const copy = { ...prev }
      for (const [slotId, cId] of Object.entries(copy)) {
        if (cId === convId) delete copy[slotId]
      }
      return copy
    })
    // Sale de la lista al instante; el servidor lo confirma después (y si falla, vuelve).
    if (claveConv) {
      await mutate(
        claveConv,
        (cur: { data?: Convocatoria[]; total?: number } | undefined) =>
          cur?.data ? { ...cur, data: cur.data.filter((c) => c.id !== convId), total: Math.max(0, (cur.total ?? cur.data.length) - 1) } : cur,
        { revalidate: false },
      )
    }
    try {
      await convocatoriasApi.delete(convId)
      if (conv) {
        toast(`${conv ? getPlayerDisplayName(conv) : 'Jugador'} quitado de la convocatoria`, {
          action: {
            label: 'Deshacer',
            onClick: async () => {
              try {
                await convocatoriasApi.create({
                  partido_id: conv.partido_id,
                  jugador_id: conv.jugador_id,
                  titular: !!conv.titular,
                  dorsal: conv.dorsal ?? undefined,
                  posicion_asignada: conv.posicion_asignada ?? undefined,
                })
              } catch {
                toast.error('No se pudo deshacer')
              }
              if (claveConv) mutate(claveConv)
            },
          },
        })
      }
    } catch (err: any) {
      console.error(err)
      toast.error(err?.message || 'No se pudo quitar de la convocatoria')
    } finally {
      mutate((key: string) => typeof key === 'string' && key.includes('/convocatorias'))
    }
  }

  const handleVaciarConvocatoria = async () => {
    if (!selectedPartido) return
    setVaciando(true)
    try {
      await convocatoriasApi.clearPartido(selectedPartido.id)
      setSlotAssignments({})
      setShowVaciar(false)
      toast.success('Convocatoria vaciada')
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo vaciar la convocatoria')
    } finally {
      setVaciando(false)
      mutate((key: string) => typeof key === 'string' && key.includes('/convocatorias'))
    }
  }

  const handleAssignToSlot = (slotId: string, convId: string) => {
    lineupDirtyRef.current = true
    setSlotAssignments((prev) => {
      const copy = { ...prev }
      if (!convId) {
        delete copy[slotId]
        return copy
      }
      for (const [id, cId] of Object.entries(copy)) {
        if (cId === convId) delete copy[id]
      }
      copy[slotId] = convId
      return copy
    })
  }

  const handleRemoveFromSlot = (slotId: string) => {
    lineupDirtyRef.current = true
    setSlotAssignments((prev) => {
      const copy = { ...prev }
      delete copy[slotId]
      return copy
    })
    setOpenLineupSlot(null)
  }

  const handleSaveLineup = async () => {
    if (!selectedPartido || !activeFormation) return
    setSavingLineup(true)
    try {
      let latestNotas = selectedPartido.notas_pre
      try {
        const latest = await partidosApi.get(selectedPartido.id)
        latestNotas = latest.notas_pre ?? latestNotas
      } catch {
        // Keep the in-memory JSON if the detail fetch fails.
      }
      const existing = parseNotasPre(latestNotas)
      if (!shouldPersistLineup(slotAssignments, existing.formacion_slots)) {
        toast.error('El 11 titular no se ha vaciado. Asigna los puestos o recarga para recuperar el guardado.')
        return
      }

      // Lista fresca del servidor: la de pantalla puede traer convocados que ya no existen (quitados o
      // vaciados desde otra pestaña) y eso hacía fallar el guardado con "convocatoria no encontrada".
      let vigentes = convocados
      let asignaciones = slotAssignments
      try {
        const fresca = (await mutate(`/convocatorias/partido/${selectedPartido.id}`)) as { data?: Convocatoria[] } | undefined
        if (fresca?.data) {
          vigentes = fresca.data
          const ids = new Set(vigentes.map((c) => c.id))
          asignaciones = Object.fromEntries(Object.entries(slotAssignments).filter(([, convId]) => ids.has(convId)))
          if (Object.keys(asignaciones).length !== Object.keys(slotAssignments).length) setSlotAssignments(asignaciones)
        }
      } catch {
        // Sin red para refrescar: se guarda con lo que hay y el servidor ya ignora los que faltan.
      }

      const saveTimeout = { timeout: 90_000 }
      await convocatoriasApi.batchUpdateStats(
        lineupStatUpdates(vigentes, activeFormation.slots, asignaciones),
        saveTimeout,
      )

      const merged = mergeLineupIntoNotasPre(latestNotas, selectedFormation, asignaciones)
      await partidosApi.update(selectedPartido.id, { notas_pre: merged }, saveTimeout)
      lineupDirtyRef.current = false
      toast.success('Alineacion guardada')
      mutate((key: string) => typeof key === 'string' && (key.includes('/convocatorias') || key.includes('/partidos')))
    } catch (err) {
      console.error('Error saving lineup:', err)
      try {
        const latest = await partidosApi.get(selectedPartido.id)
        if (savedLineupMatches(slotAssignments, latest.notas_pre)) {
          lineupDirtyRef.current = false
          toast.success('Alineacion guardada')
          mutate((key: string) => typeof key === 'string' && (key.includes('/convocatorias') || key.includes('/partidos')))
          return
        }
      } catch {
        // The check failed too; show the original error.
      }
      const reason = err instanceof Error && err.name !== 'AbortError' ? err.message : ''
      toast.error(
        reason
          ? `No se ha podido guardar la alineacion. ${reason}`
          : 'No se ha podido guardar la alineacion. Recarga: el once puede haberse guardado igualmente.',
      )
    } finally {
      setSavingLineup(false)
    }
  }

  const lineupPlayers: SlotPlayer[] = useMemo(
    () =>
      convocados.map((conv) => {
        const p = getPlayerData(conv)
        const full = jugadores.find((j) => j.id === conv.jugador_id)
        return {
          id: conv.id,
          nombre: p?.nombre || '',
          apellidos: p?.apellidos || '',
          apodo: p?.apodo,
          dorsal: conv.dorsal || p?.dorsal,
          posicion_principal: p?.posicion_principal,
          posiciones_secundarias: p?.posiciones_secundarias || full?.posiciones_secundarias,
          es_portero: Boolean(p?.es_portero ?? full?.es_portero) || isPortero({ posicion_principal: p?.posicion_principal }),
        }
      }),
    [convocados, jugadores]
  )

  // ============ Handlers: Post-partido ============

  const handleSaveResult = async () => {
    if (!selectedId) return
    setSavingResult(true)
    try {
      await partidosApi.registrarResultado(selectedId, resultForm.goles_favor, resultForm.goles_contra, resultForm.notas_post || undefined)
      mutate((key: string) => typeof key === 'string' && key.includes('/partidos'))
      setShowResult(false)
    } catch (err: any) {
      toast.error(err.message || 'Error al registrar resultado')
    } finally {
      setSavingResult(false)
    }
  }

  const handleGenerarInforme = async () => {
    if (!selectedId) return
    setGeneratingInforme(true)
    try {
      const result = await partidosApi.generarInforme(selectedId)
      if (result.informe_url) {
        window.open(result.informe_url, '_blank')
        mutate((key: string) => typeof key === 'string' && key.includes('/partidos'))
      }
    } catch (err: any) {
      toast.error(err.message || 'Error al generar el informe')
    } finally {
      setGeneratingInforme(false)
    }
  }

  const handleDeletePartido = async () => {
    if (!selectedId) return
    setDeleting(true)
    try {
      await partidosApi.delete(selectedId)
      mutate((key: string) => typeof key === 'string' && key.includes('/partidos'))
      mutate((key: string) => typeof key === 'string' && key.includes('/calendario'))
      toast.success('Partido eliminado')
      setShowDelete(false)
      onDeleteSuccess()
    } catch (err) {
      console.error(err)
      toast.error('Error al eliminar el partido')
    } finally {
      setDeleting(false)
    }
  }

  const handleOpenEdit = async () => {
    if (!selectedPartido) return
    setEditForm({
      rival_id: (selectedPartido as any).rival_id || (selectedPartido as any).rival?.id || '',
      fecha: selectedPartido.fecha ? selectedPartido.fecha.split('T')[0] : '',
      hora: selectedPartido.hora || '',
      localia: selectedPartido.localia as 'local' | 'visitante' | 'neutral' || 'local',
      competicion: selectedPartido.competicion as 'liga' | 'copa' | 'amistoso' | 'torneo' | 'otro' || 'liga',
      jornada: selectedPartido.jornada ? String(selectedPartido.jornada) : '',
      ubicacion: cleanEstadioNombre(selectedPartido.ubicacion),
      arbitro:
        (selectedPartido.arbitro || '').trim() ||
        splitCampoArbitro(selectedPartido.ubicacion).arbitro,
    })
    setShowEdit(true)
    if (rivalesEdit.length === 0) {
      setLoadingRivalesEdit(true)
      try {
        const res = await rivalesApi.list({
          equipo_id: equipoActivo?.id,
          limit: 100,
        })
        setRivalesEdit(res.data)
      } catch (err) {
        console.error(err)
      } finally {
        setLoadingRivalesEdit(false)
      }
    }
  }

  const handleEditPartido = async () => {
    if (!selectedId) return
    setSavingEdit(true)
    try {
      await partidosApi.update(selectedId, {
        rival_id: editForm.rival_id,
        fecha: editForm.fecha,
        hora: editForm.hora || undefined,
        localia: editForm.localia,
        competicion: editForm.competicion,
        jornada: editForm.jornada ? parseInt(editForm.jornada) : undefined,
        ubicacion: cleanEstadioNombre(editForm.ubicacion) || undefined,
        arbitro:
          editForm.arbitro.trim() ||
          splitCampoArbitro(editForm.ubicacion).arbitro ||
          null,
      })
      mutate((key: string) => typeof key === 'string' && key.includes('/partidos'))
      setShowEdit(false)
      toast.success('Partido actualizado')
    } catch (err) {
      console.error(err)
      toast.error('Error al actualizar el partido')
    } finally {
      setSavingEdit(false)
    }
  }

  const handleSaveInforme = async () => {
    if (!selectedId) return
    setSavingInforme(true)
    try {
      // 1. Save team stats + goal details + foul maps + reflexión
      const liveReflexion = reflexionRef.current?.value ?? reflexionEntrenador
      if (liveReflexion !== reflexionEntrenador) {
        setReflexionEntrenador(liveReflexion)
      }
      const statsPayload: EstadisticaPartidoUpdateData = {
        reflexion_entrenador: liveReflexion,
        goles_detalle_favor: golesDetalleFavor,
        goles_detalle_contra: golesDetalleContra,
        faltas_mapa_cometidas: faltasMapaCometidas,
        faltas_mapa_recibidas: faltasMapaRecibidas,
      }
      for (const field of TEAM_STAT_FIELDS) {
        (statsPayload as any)[field.key] = teamStats[field.key] || 0;
        (statsPayload as any)[`rival_${field.key}`] = teamStats[`rival_${field.key}`] || 0
      }
      await estadisticasPartidoApi.upsert(selectedId, statsPayload)

      // 2. Batch update player stats
      const updates = Object.entries(playerStats).map(([convId, stats]) => ({
        id: convId,
        ...stats,
      }))
      if (updates.length > 0) {
        await convocatoriasApi.batchUpdateStats(updates)
      }

      // Revalidate + allow re-init from fresh SWR data
      mutate((key: string) => typeof key === 'string' && (key.includes('/estadisticas-partido') || key.includes('/convocatorias') || key.includes('/microciclos')))
      setInformeInitialized(null)
      toast.success('Informe guardado')
    } catch (err: any) {
      toast.error(err.message || 'Error al guardar informe')
    } finally {
      setSavingInforme(false)
    }
  }

  const handleApplyAnotaciones = async (plan: AnotacionesPlan) => {
    if (!selectedId) throw new Error('No hay partido seleccionado')
    if (plan.score?.apply) {
      await partidosApi.registrarResultado(selectedId, plan.score.gf, plan.score.gc)
    }
    setTeamStats(plan.teamStats)
    setPlayerStats((prev) => {
      const next = { ...plan.playerStats }
      for (const id of Object.keys(next)) {
        next[id] = { ...next[id], rpe: next[id].rpe ?? prev[id]?.rpe ?? null }
      }
      return next
    })
    setGolesDetalleFavor(plan.golesFavor)
    setGolesDetalleContra(plan.golesContra)
    setReflexionEntrenador(plan.reflexion)

    const statsPayload: EstadisticaPartidoUpdateData = {
      reflexion_entrenador: plan.reflexion,
      goles_detalle_favor: plan.golesFavor,
      goles_detalle_contra: plan.golesContra,
      faltas_mapa_cometidas: faltasMapaCometidas,
      faltas_mapa_recibidas: faltasMapaRecibidas,
    }
    for (const field of TEAM_STAT_FIELDS) {
      (statsPayload as any)[field.key] = plan.teamStats[field.key] || 0;
      (statsPayload as any)[`rival_${field.key}`] = plan.teamStats[`rival_${field.key}`] || 0
    }
    await estadisticasPartidoApi.upsert(selectedId, statsPayload)

    const updates = Object.entries(plan.playerStats).map(([convId, stats]) => ({
      id: convId,
      ...stats,
    }))
    if (updates.length > 0) {
      await convocatoriasApi.batchUpdateStats(updates)
    }

    mutate((key: string) => typeof key === 'string' && (
      key.includes('/estadisticas-partido')
      || key.includes('/convocatorias')
      || key.includes('/partidos')
      || key.includes('/microciclos')
    ))
    setInformeInitialized(null)
    toast.success('Anotaciones aplicadas al informe')
  }

  const handleRendimientoChange = async (convId: string, raw: string) => {
    const trimmed = raw.trim()
    if (trimmed === '') {
      setSavingRendimientoId(convId)
      try {
        const res = await convocatoriasApi.deleteRendimiento(convId)
        setRendimientoByConv((prev) => ({
          ...prev,
          [convId]: {
            media: res.rendimiento_media ?? null,
            num: res.rendimiento_num_notas ?? 0,
            miNota: null,
          },
        }))
      } catch (err: any) {
        toast.error(err.message || 'Error al quitar nota')
      } finally {
        setSavingRendimientoId(null)
      }
      return
    }
    const nota = Number(trimmed.replace(',', '.'))
    if (Number.isNaN(nota) || nota < 1 || nota > 10) {
      toast.error('La nota debe estar entre 1 y 10')
      return
    }
    setSavingRendimientoId(convId)
    try {
      const res = await convocatoriasApi.upsertRendimiento(convId, nota)
      setRendimientoByConv((prev) => ({
        ...prev,
        [convId]: {
          media: res.rendimiento_media ?? null,
          num: res.rendimiento_num_notas ?? 0,
          miNota: res.mi_nota ?? nota,
        },
      }))
    } catch (err: any) {
      toast.error(err.message || 'Error al guardar nota')
    } finally {
      setSavingRendimientoId(null)
    }
  }

  // ============ Render ============

  if (!selectedPartido) {
    return (
      <PorAspecto
        cal={
          <p className="cal-linea bg-card p-4 text-sm text-muted-foreground">
            Selecciona un partido de la lista para gestionarlo.
          </p>
        }
        resto={
          <Card>
            <CardContent className="py-16 text-center">
              <Swords className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
              <h3 className="text-lg font-medium mb-1">Selecciona un partido</h3>
              <p className="text-sm text-muted-foreground">
                Elige un partido de la lista para gestionar
              </p>
            </CardContent>
          </Card>
        }
      />
    )
  }

  return (
    <div className="animate-fade-in">
      <PorAspecto
        cal={
          <PartidoCabeceraCal
            partido={selectedPartido}
            esAmistoso={esAmistoso}
            onEdit={handleOpenEdit}
            onDelete={() => setShowDelete(true)}
          />
        }
        resto={
          <>
      <div className="mb-4 flex items-start justify-between gap-2 flex-wrap min-w-0">
        <div className="min-w-0">
          <h2 className="text-lg font-bold flex items-center gap-2">
            {selectedPartido.rival?.escudo_url && (
              <TeamCrest src={selectedPartido.rival.escudo_url} name={(selectedPartido as any).rival?.nombre || 'Rival'} size="sm" />
            )}
            <Localia valor={selectedPartido.localia} />
            {(selectedPartido as any).rival?.nombre || 'Rival'}
          </h2>
          <p className="text-sm text-muted-foreground">
            {formatDate(selectedPartido.fecha)}
            {selectedPartido.competicion && ` · ${selectedPartido.competicion}`}
            {selectedPartido.jornada && ` · J${selectedPartido.jornada}`}
          </p>
          {esAmistoso && (
            <p className="text-xs text-muted-foreground mt-1">
              No cuenta para resultados ni estadísticas de competición. Sí se pueden consultar minutos y lo ocurrido.
            </p>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button asChild>
            <Link href={`/anotador/${selectedPartido.id}`} className="inline-flex items-center">
              <Watch className="h-4 w-4 mr-2" />
              <span className="max-lg:hidden">Anotar en campo</span>
              <span className="lg:hidden">Anotar</span>
            </Link>
          </Button>
          <Button variant="outline" size="icon" onClick={handleOpenEdit}>
            <Pencil className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="icon" onClick={() => setShowDelete(true)} className="text-destructive">
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

          </>
        }
      />

      <Tabs value={tabParam} onValueChange={onSetTab}>
        <PorAspecto
          cal={
            <TabsList className="mb-4 w-full justify-start max-md:mb-3">
              <TabsTrigger value="informe-rival" className="min-h-10 max-md:px-2.5"><span className="max-md:hidden">Informe rival</span><span className="md:hidden">Rival</span></TabsTrigger>
              <TabsTrigger value="plan-partido" className="min-h-10 max-md:px-2.5"><span className="max-md:hidden">Plan de partido</span><span className="md:hidden">Plan</span></TabsTrigger>
              <TabsTrigger value="convocatoria" className="min-h-10 max-md:px-2.5">Convocatoria</TabsTrigger>
              <TabsTrigger value="informe-partido" className="min-h-10 max-md:px-2.5"><span className="max-md:hidden">Informe del partido</span><span className="md:hidden">Informe</span></TabsTrigger>
            </TabsList>
          }
          resto={
        <TabsList className="mb-4 w-full max-lg:justify-start">
          <TabsTrigger value="informe-rival" className="gap-1.5">
            <FileText className="h-4 w-4" />
            <span className="max-md:hidden">Informe Rival</span><span className="md:hidden">Rival</span>
          </TabsTrigger>
          <TabsTrigger value="plan-partido" className="gap-1.5">
            <ClipboardList className="h-4 w-4" />
            <span className="max-md:hidden">Plan de Partido</span><span className="md:hidden">Plan</span>
          </TabsTrigger>
          <TabsTrigger value="convocatoria" className="gap-1.5">
            <Users className="h-4 w-4" />
            Convocatoria
          </TabsTrigger>
          <TabsTrigger value="informe-partido" className="gap-1.5">
            <BarChart3 className="h-4 w-4" />
            <span className="max-md:hidden">Informe del partido</span><span className="md:hidden">Informe</span>
          </TabsTrigger>
        </TabsList>
          }
        />

        {/* ==================== TAB: INFORME RIVAL ==================== */}
        <TabsContent value="informe-rival" className="space-y-6">
          <PartidoPlanRivalTab
            key={selectedPartido.id}
            partido={selectedPartido}
            equipoId={equipoActivo?.id}
          />
        </TabsContent>

        {/* ==================== TAB: PLAN DE PARTIDO ==================== */}
        <TabsContent value="plan-partido" className="space-y-6">
          {equipoActivo?.id && (
            <PartidoPlanTab
              key={selectedPartido.id}
              partido={selectedPartido}
              equipoId={equipoActivo.id}
            />
          )}
        </TabsContent>

        {/* ==================== TAB: CONVOCATORIA ==================== */}
        <TabsContent value="convocatoria" className={cn('space-y-4', convocados.length > 0 && activeFormation && 'max-md:pb-20')}>
          {/* Móvil y tablet: cuántos hay convocados y cuántos en el once */}
          {!loadingConv && convocados.length > 0 && (
            <p className="text-sm tabular-nums text-muted-foreground lg:hidden" aria-live="polite">
              <span className="font-semibold text-foreground">{convocados.length}</span> convocados ·{' '}
              <span className="font-semibold text-foreground">{convocados.filter((c) => assignedConvIds.has(c.id)).length}</span> en el once
            </p>
          )}
          {/* Actions bar */}
          <div className="flex items-center gap-2 flex-wrap">
            <Button onClick={openAddDialog} size="sm" className="max-md:h-11 max-md:flex-1">
              <UserPlus className="h-4 w-4 mr-2" />
              Convocar
            </Button>
            {convocados.length > 0 && (
              <Button variant="outline" size="sm" asChild className="max-md:hidden">
                <Link href={`/anotador/${selectedPartido.id}`}>
                  <Watch className="h-4 w-4 mr-1" />
                  Anotar en campo
                </Link>
              </Button>
            )}
            {convocados.length > 0 && (
              <Button variant="outline" size="sm" onClick={() => setShowCartel(true)} className="max-md:h-11 max-md:flex-1">
                <ImageDown className="h-4 w-4 mr-1" />
                Cartel
              </Button>
            )}
            {convocados.length > 0 && (
              <Button variant="ghost" size="sm" className="ml-auto text-destructive hover:text-destructive" onClick={() => setShowVaciar(true)}>
                <Trash2 className="h-4 w-4 mr-1" />
                Vaciar convocatoria
              </Button>
            )}
          </div>
          {/* Para quién se convoca: evita convocar sobre el partido equivocado */}
          <p className="text-sm text-muted-foreground">
            Convocatoria de <span className="font-semibold text-foreground">{etiquetaPartido}</span>
          </p>

          {loadingConv ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => <Skeleton key={i} className="h-12 rounded-lg" />)}
            </div>
          ) : convocados.length === 0 ? (
            <PorAspecto
              cal={
                <div className="cal-linea bg-card flex flex-wrap items-center justify-between gap-3 p-4">
                  <p className="text-sm">
                    <span className="font-semibold text-foreground">Sin convocados.</span>{' '}
                    <span className="text-muted-foreground">Añade jugadores a la convocatoria.</span>
                  </p>
                  <Button onClick={openAddDialog} size="sm" className="min-h-10">
                    <Plus className="h-4 w-4 mr-2" />
                    Convocar jugadores
                  </Button>
                </div>
              }
              resto={
                <Card>
                  <CardContent className="py-12 text-center">
                    <UserPlus className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
                    <h3 className="font-medium mb-1">Sin convocados</h3>
                    <p className="text-sm text-muted-foreground mb-4">Anade jugadores a la convocatoria</p>
                    <Button onClick={openAddDialog} size="sm">
                      <Plus className="h-4 w-4 mr-2" />
                      Convocar jugadores
                    </Button>
                  </CardContent>
                </Card>
              }
            />
          ) : (
            <div className="space-y-4">
              {/* Formation selector */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Shirt className="h-4 w-4 text-primary" />
                    Alineacion
                    {selectedFormation && (
                      <Badge className="bg-primary/10 text-primary text-[10px] [html[data-appearance=cal]_&]:rounded-none [html[data-appearance=cal]_&]:bg-transparent [html[data-appearance=cal]_&]:text-foreground [html[data-appearance=cal]_&]:border [html[data-appearance=cal]_&]:border-line">{selectedFormation}</Badge>
                    )}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 overflow-visible">
                  <div className="flex flex-wrap gap-1.5 max-md:-mx-1 max-md:flex-nowrap max-md:snap-x max-md:overflow-x-auto max-md:overscroll-x-contain max-md:px-1 max-md:[scrollbar-width:none] max-md:[&::-webkit-scrollbar]:hidden">
                    {FORMATIONS.map((f) => (
                      <button
                        key={f.name}
                        onClick={() => {
                          if (selectedFormation === f.name) return
                          lineupDirtyRef.current = true
                          const prev = FORMATIONS.find((x) => x.name === selectedFormation)
                          setSelectedFormation(f.name)
                          setSlotAssignments(prev
                            ? remapFormationSlots(slotAssignments, prev.slots, f.slots)
                            : {})
                          setOpenLineupSlot(null)
                        }}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors max-md:min-h-11 max-md:shrink-0 max-md:snap-start max-md:px-3.5 max-md:text-sm [html[data-appearance=cal]_&]:rounded-none [html[data-appearance=cal]_&]:border-[1.5px] [html[data-appearance=cal]_&]:active:scale-[.97] ${
                          selectedFormation === f.name
                            ? 'bg-primary text-primary-foreground [html[data-appearance=cal]_&]:border-primary'
                            : 'bg-muted hover:bg-muted/80 text-muted-foreground [html[data-appearance=cal]_&]:bg-card [html[data-appearance=cal]_&]:border-line [html[data-appearance=cal]_&]:hover:bg-sunken [html[data-appearance=cal]_&]:hover:text-foreground'
                        }`}
                      >
                        {f.name}
                      </button>
                    ))}
                  </div>

                  {/* Main layout: pitch + suplentes sidebar */}
                  {activeFormation ? (
                    <div className="flex flex-col items-start gap-4 lg:flex-row">
                      <div className="w-full max-w-[520px] shrink-0 max-lg:mx-auto">
                        <div className="relative overflow-visible" style={{ aspectRatio: '68/105' }}>
                          <div className="absolute inset-0 bg-emerald-600/90 rounded-xl overflow-hidden [html[data-appearance=cal]_&]:rounded-none [html[data-appearance=cal]_&]:bg-sunken [html[data-appearance=cal]_&]:border-[1.5px] [html[data-appearance=cal]_&]:border-line">
                            <div className="absolute inset-[6%]">
                              <div className="absolute inset-0 border-2 border-white/30 rounded" />
                              <div className="absolute top-1/2 left-0 right-0 border-t-2 border-white/30 [html[data-appearance=cal]_&]:border-line" />
                              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[28%] aspect-square border-2 border-white/30 rounded-full" />
                              <div className="absolute top-0 left-1/2 -translate-x-1/2 w-2/3 h-[18%] border-2 border-t-0 border-white/30 [html[data-appearance=cal]_&]:border-line" />
                              <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-2/3 h-[18%] border-2 border-b-0 border-white/30 [html[data-appearance=cal]_&]:border-line" />
                            </div>
                          </div>
                          {activeFormation.slots.map((slot) => {
                            const convId = slotAssignments[slot.id]
                            const conv = convId ? convocados.find((c) => c.id === convId) : null
                            const dropUp = Number.parseFloat(slot.top) >= 60
                            const isOpen = openLineupSlot === slot.id
                            return (
                              <div
                                key={slot.id}
                                className={`absolute -translate-x-1/2 -translate-y-1/2 text-center ${isOpen ? 'z-30' : 'z-10'}`}
                                style={{ top: slot.top, left: slot.left }}
                              >
                                <div className="relative group">
                                <SlotPlayerSelect
                                  slotLabel={slot.label}
                                  selectedId={convId || ''}
                                  jugadores={lineupPlayers}
                                  takenIds={assignedConvIds}
                                  dropUp={dropUp}
                                  open={isOpen}
                                  onToggle={() => setOpenLineupSlot((cur) => (cur === slot.id ? null : slot.id))}
                                  onClose={() => setOpenLineupSlot(null)}
                                  onSelect={(id) => handleAssignToSlot(slot.id, id)}
                                  trigger={
                                    conv ? (
                                      <span className="flex flex-col items-center">
                                        <span className="relative">
                                          <PlayerAvatar
                                            player={{
                                              ...(getPlayerData(conv) || {}),
                                              dorsal: conv.dorsal || getPlayerData(conv)?.dorsal,
                                              posicion_principal:
                                                getPlayerData(conv)?.posicion_principal || slot.position,
                                            }}
                                            size="lg"
                                            preferDorsalFallback
                                            className={`shadow-md ring-2 [html[data-appearance=cal]_&]:shadow-none ${isOpen ? 'ring-yellow-300' : 'ring-white/40 [html[data-appearance=cal]_&]:ring-line'}`}
                                          />
                                          {(conv.dorsal || getPlayerData(conv)?.dorsal) != null && (
                                            <span className="absolute -bottom-1 left-1/2 z-10 -translate-x-1/2 rounded bg-black/80 px-1.5 py-0.5 text-xs font-bold leading-none text-white [html[data-appearance=cal]_&]:rounded-full [html[data-appearance=cal]_&]:border-[1.5px] [html[data-appearance=cal]_&]:border-line [html[data-appearance=cal]_&]:bg-card [html[data-appearance=cal]_&]:text-foreground">
                                              {conv.dorsal || getPlayerData(conv)?.dorsal}
                                            </span>
                                          )}
                                        </span>
                                        <span className="mt-2 block max-w-[120px] truncate text-sm font-semibold max-md:max-w-[5.25rem] max-md:text-xs text-white drop-shadow [html[data-appearance=cal]_&]:text-foreground [html[data-appearance=cal]_&]:drop-shadow-none">
                                          {getPlayerDisplayName(conv)}
                                        </span>
                                      </span>
                                    ) : (
                                      <span className="flex flex-col items-center">
                                        <span className={`flex h-12 w-12 items-center justify-center rounded-full border-2 border-dashed transition-colors ${
                                          isOpen
                                            ? 'border-yellow-300 bg-white/25 ring-2 ring-yellow-300 [html[data-appearance=cal]_&]:bg-transparent'
                                            : 'border-white/50 hover:border-white hover:bg-white/10 [html[data-appearance=cal]_&]:border-line [html[data-appearance=cal]_&]:hover:border-foreground [html[data-appearance=cal]_&]:hover:bg-card'
                                        }`}>
                                          <Plus className={`h-5 w-5 ${isOpen ? 'text-yellow-200 [html[data-appearance=cal]_&]:text-foreground' : 'text-white/70 [html[data-appearance=cal]_&]:text-muted-foreground'}`} />
                                        </span>
                                        <span className="mt-2 block text-sm font-medium text-white/80 [html[data-appearance=cal]_&]:text-muted-foreground">
                                          {slot.label}
                                        </span>
                                      </span>
                                    )
                                  }
                                />
                                {conv ? (
                                  <button
                                    type="button"
                                    className="absolute -top-2 -right-2 z-40 flex h-6 w-6 items-center justify-center rounded-full shadow-sm before:absolute before:-inset-2 before:content-['']"
                                    style={{ backgroundColor: 'hsl(var(--destructive))', color: '#fff' }}
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      handleRemoveFromSlot(slot.id)
                                    }}
                                    title="Quitar del once (sigue convocado)"
                                    aria-label="Quitar del once; sigue convocado"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                ) : null}
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </div>

                      <div className="min-w-0 flex-1">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1.5 [html[data-appearance=cal]_&]:normal-case [html[data-appearance=cal]_&]:tracking-normal">
                          <Shirt className="h-3.5 w-3.5" />
                          Banquillo ({suplentes.length})
                        </h4>
                        <p className="text-[10px] text-muted-foreground mb-2">
                          Pulsa una posición en el campo para elegir. Primero los habituales, luego la misma línea.
                        </p>
                        <div className="space-y-1.5">
                          {suplentes.map((conv) => {
                            const player = getPlayerData(conv)
                            const pos = player?.posicion_principal || conv.posicion_asignada || ''
                            const posColor = getPositionColor(pos)
                            return (
                              <div
                                key={conv.id}
                                className="flex items-center gap-2 p-1.5 max-md:py-0.5 rounded-lg group hover:bg-muted/50 [html[data-appearance=cal]_&]:rounded-none [html[data-appearance=cal]_&]:hover:bg-sunken"
                              >
                                <PlayerAvatar
                                  player={{
                                    ...(player || {}),
                                    dorsal: conv.dorsal || player?.dorsal,
                                    posicion_principal: pos || player?.posicion_principal,
                                  }}
                                  size="sm"
                                  preferDorsalFallback
                                />
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-medium truncate flex items-center gap-1">
                                    {getPlayerDisplayName(conv)}
                                    {(() => { const fullJ = jugadores.find((j) => j.id === conv.jugador_id); return fullJ ? <PlayerStatusBadges estado={fullJ.estado} disponibilidad={fullJ.disponibilidad} /> : null })()}
                                  </p>
                                </div>
                                <Badge className={`text-[8px] border-0 ${posColor} [html[data-appearance=cal]_&]:rounded-none [html[data-appearance=cal]_&]:bg-transparent [html[data-appearance=cal]_&]:text-muted-foreground`}>{pos || '-'}</Badge>
                                <button
                                  onClick={() => handleRemoveConvocado(conv.id)}
                                  title="Quitar de la convocatoria"
                                  aria-label={`Quitar a ${getPlayerDisplayName(conv)} de la convocatoria`}
                                  className="flex h-10 w-10 flex-none items-center justify-center rounded hover:bg-destructive/10 [html[data-appearance=cal]_&]:rounded-none"
                                  style={{ color: 'hsl(var(--destructive))' }}
                                >
                                  <X className="h-4 w-4" />
                                </button>
                              </div>
                            )
                          })}
                          {suplentes.length === 0 && (
                            <p className="text-xs text-muted-foreground text-center py-2">Once completo</p>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground text-center py-4">
                      Selecciona una formacion para construir tu alineacion
                    </p>
                  )}

                  {activeFormation && (
                    <div className="acciones-fijas">
                      <Button onClick={handleSaveLineup} disabled={savingLineup} className="w-full max-md:h-11" size="sm">
                        {savingLineup ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
                        Guardar alineación
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </TabsContent>

        {/* ==================== TAB: INFORME DEL PARTIDO ==================== */}
        <TabsContent value="informe-partido" className="space-y-4">
          {/* Result card */}
          {(() => {
            const resInfo = selectedPartido.resultado ? RESULTADO_LABELS[selectedPartido.resultado] : null
            const venue = partidoLugarArbitro(selectedPartido)
            return (
              <Card className={`card-hover ${resInfo ? `border-2 ${resInfo.color.split(' ')[0].replace('bg-', 'border-')}` : ''}`}>
                <CardContent className="p-6">
                  <div className="text-center space-y-3">
                    <div className="flex items-center justify-center gap-2">
                      <Badge variant="outline">{selectedPartido.competicion}</Badge>
                      {selectedPartido.jornada && <span className="text-sm text-muted-foreground">Jornada {selectedPartido.jornada}</span>}
                    </div>
                    <div className="flex items-center justify-center gap-6">
                      <div className="text-right flex-1">
                        <p className="text-lg font-bold">{equipoActivo?.nombre || 'Mi equipo'}</p>
                        <p className="text-xs text-muted-foreground uppercase">
                          {selectedPartido.localia === 'local' ? 'Local' : 'Visitante'}
                        </p>
                      </div>
                      {selectedPartido.resultado ? (
                        <div className="text-center px-4">
                          <p className="text-4xl font-black">{selectedPartido.goles_favor} - {selectedPartido.goles_contra}</p>
                          <Badge className={resInfo?.color || ''}>{resInfo?.label}</Badge>
                        </div>
                      ) : (
                        <div className="text-center px-4">
                          <Button onClick={() => setShowResult(true)} size="sm">
                            <Trophy className="h-4 w-4 mr-2" />
                            Registrar resultado
                          </Button>
                        </div>
                      )}
                      <div className="text-left flex-1">
                        <div className="flex items-center gap-2">
                          {selectedPartido.rival?.escudo_url && (
                            <TeamCrest src={selectedPartido.rival.escudo_url} name={selectedPartido.rival?.nombre || 'Rival'} size="md" />
                          )}
                          <div>
                            <p className="text-lg font-bold">{selectedPartido.rival?.nombre || 'Rival'}</p>
                            <p className="text-xs text-muted-foreground uppercase">
                              {selectedPartido.localia === 'local' ? 'Visitante' : 'Local'}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-center gap-4 text-sm text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        {formatDate(selectedPartido.fecha)}
                      </span>
                      {selectedPartido.hora && <span>{selectedPartido.hora}h</span>}
                      {venue.lugar ? (
                        <span className="flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" />
                          {venue.lugar}
                        </span>
                      ) : null}
                      {venue.arbitro ? (
                        <span>Árbitro: {venue.arbitro}</span>
                      ) : null}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )
          })()}

          {/* Team stats */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-primary" />
                Estadisticas de equipo
              </CardTitle>
            </CardHeader>
            <CardContent>
              {(() => {
                const report = periodReportFromNotasPre(selectedPartido.notas_pre)
                const showHalves = Boolean(report && (report.score1.gf + report.score1.gc + report.score2.gf + report.score2.gc > 0
                  || report.rows.some((r) => r.p1us + r.p1rival + r.p2us + r.p2rival > 0)))
                return (
                  <div className="overflow-x-auto">
                    {showHalves && report && (
                      <div className="grid grid-cols-3 gap-2 text-center text-sm mb-3">
                        <div className="rounded-lg bg-muted/50 py-2">
                          <p className="text-[10px] uppercase text-muted-foreground">1ª</p>
                          <p className="font-mono text-lg font-semibold">{report.score1.gf}–{report.score1.gc}</p>
                        </div>
                        <div className="rounded-lg bg-muted/50 py-2">
                          <p className="text-[10px] uppercase text-muted-foreground">2ª</p>
                          <p className="font-mono text-lg font-semibold">{report.score2.gf}–{report.score2.gc}</p>
                        </div>
                        <div className="rounded-lg bg-primary/10 py-2">
                          <p className="text-[10px] uppercase text-muted-foreground">Total</p>
                          <p className="font-mono text-lg font-semibold">{report.total.gf}–{report.total.gc}</p>
                        </div>
                      </div>
                    )}
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-center">
                          <th className="px-3 pb-2 text-left font-medium">Estadistica</th>
                          {showHalves && (
                            <>
                              <th className="px-2 pb-2 font-medium text-muted-foreground">1ª</th>
                              <th className="px-2 pb-2 font-medium text-muted-foreground">2ª</th>
                            </>
                          )}
                          <th className="px-3 pb-2 font-medium text-primary">{equipoActivo?.nombre || 'Nosotros'}</th>
                          {showHalves && (
                            <>
                              <th className="px-2 pb-2 font-medium text-muted-foreground">1ª</th>
                              <th className="px-2 pb-2 font-medium text-muted-foreground">2ª</th>
                            </>
                          )}
                          <th className="px-3 pb-2 font-medium text-destructive">{selectedPartido.rival?.nombre || 'Rival'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {TEAM_STAT_FIELDS.map((field) => {
                          const half = report?.rows.find((r) => r.key === field.key)
                          return (
                            <tr key={field.key} className="border-b last:border-0 row-hover">
                              <td className="px-3 py-2 text-muted-foreground">{field.label}</td>
                              {showHalves && (
                                <>
                                  <td className="px-2 py-2 text-center font-mono text-xs text-muted-foreground">{half?.p1us ?? 0}</td>
                                  <td className="px-2 py-2 text-center font-mono text-xs text-muted-foreground">{half?.p2us ?? 0}</td>
                                </>
                              )}
                              <td className="px-3 py-2 text-center">
                                <Input
                                  type="number"
                                  min={0}
                                  className="w-16 mx-auto text-center h-8 text-sm"
                                  value={teamStats[field.key] || 0}
                                  onChange={(e) => setTeamStats((prev) => ({ ...prev, [field.key]: parseInt(e.target.value) || 0 }))}
                                />
                              </td>
                              {showHalves && (
                                <>
                                  <td className="px-2 py-2 text-center font-mono text-xs text-muted-foreground">{half?.p1rival ?? 0}</td>
                                  <td className="px-2 py-2 text-center font-mono text-xs text-muted-foreground">{half?.p2rival ?? 0}</td>
                                </>
                              )}
                              <td className="px-3 py-2 text-center">
                                <Input
                                  type="number"
                                  min={0}
                                  className="w-16 mx-auto text-center h-8 text-sm"
                                  value={teamStats[`rival_${field.key}`] || 0}
                                  onChange={(e) => setTeamStats((prev) => ({ ...prev, [`rival_${field.key}`]: parseInt(e.target.value) || 0 }))}
                                />
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )
              })()}
            </CardContent>
          </Card>

          {/* Player stats (inline editable) */}
          {convocados.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Users className="h-4 w-4 text-primary" />
                  Rendimiento jugadores
                </CardTitle>
                <p className="text-[11px] text-muted-foreground font-normal">
                  Minutos, goles, asistencias y tarjetas salen del anotador: el once titular acumula hasta el cambio o hasta el final (90′ o lo que dure). El RPE se rellena aquí al final del partido.
                </p>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left">
                        <th className="px-4 pb-2 font-medium">#</th>
                        <th className="px-2 pb-2 font-medium">Jugador</th>
                        <th className="px-2 pb-2 font-medium text-center">Pos</th>
                        <th className="px-2 pb-2 font-medium text-center">Min</th>
                        <th className="px-2 pb-2 font-medium text-center"><Goal className="h-3.5 w-3.5 mx-auto" /></th>
                        <th className="px-2 pb-2 font-medium text-center">Ast</th>
                        <th className="px-1 pb-2 font-medium text-center"><div className="w-3.5 h-4.5 rounded-sm bg-yellow-400 mx-auto" /></th>
                        <th className="px-1 pb-2 font-medium text-center"><div className="w-3.5 h-4.5 rounded-sm bg-red-500 mx-auto" /></th>
                        <th className="px-2 pb-2 font-medium text-center" title="RPE 1-10 post-partido">
                          RPE
                        </th>
                        <th className="px-2 pb-2 font-medium text-center" title="Nota colaborativa CT">
                          <span className="inline-flex items-center gap-0.5"><Star className="h-3.5 w-3.5 text-amber-500" /> Rend.</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {convocados.map((conv) => {
                        const player = getPlayerData(conv)
                        const pos = conv.posicion_asignada || player?.posicion_principal || ''
                        const posColor = getPositionColor(pos)
                        const ps = playerStats[conv.id] || { minutos_jugados: 0, goles: 0, asistencias: 0, tarjeta_amarilla: false, tarjeta_roja: false, rpe: null }
                        const rend = rendimientoByConv[conv.id] || { media: null, num: 0, miNota: null }
                        const participated = (ps.minutos_jugados || 0) > 0
                        const updatePS = (field: string, value: any) => {
                          setPlayerStats((prev) => ({ ...prev, [conv.id]: { ...ps, [field]: value } }))
                        }
                        return (
                          <tr key={conv.id} className="border-b last:border-0 row-hover">
                            <td className="px-4 py-2">
                              <PlayerAvatar
                                player={{
                                  ...(player || {}),
                                  dorsal: conv.dorsal || player?.dorsal,
                                  posicion_principal: pos || player?.posicion_principal,
                                }}
                                size="sm"
                                preferDorsalFallback
                              />
                            </td>
                            <td className="px-2 py-2">
                              <p className="font-medium text-sm">{player?.apodo || getPlayerFullName(conv)}</p>
                            </td>
                            <td className="px-2 py-2 text-center">
                              <Badge className={`text-[9px] border-0 ${posColor}`}>{pos || '\u2014'}</Badge>
                            </td>
                            <td className="px-2 py-2 text-center">
                              <Input type="number" min={0} max={120} className="w-14 mx-auto text-center h-7 text-xs" value={ps.minutos_jugados} onChange={(e) => updatePS('minutos_jugados', parseInt(e.target.value) || 0)} />
                            </td>
                            <td className="px-2 py-2 text-center">
                              <Input type="number" min={0} className="w-12 mx-auto text-center h-7 text-xs" value={ps.goles} onChange={(e) => updatePS('goles', parseInt(e.target.value) || 0)} />
                            </td>
                            <td className="px-2 py-2 text-center">
                              <Input type="number" min={0} className="w-12 mx-auto text-center h-7 text-xs" value={ps.asistencias} onChange={(e) => updatePS('asistencias', parseInt(e.target.value) || 0)} />
                            </td>
                            <td className="px-1 py-2 text-center">
                              <button
                                onClick={() => updatePS('tarjeta_amarilla', !ps.tarjeta_amarilla)}
                                className={`w-5 h-6 rounded-sm mx-auto transition-all ${ps.tarjeta_amarilla ? 'bg-yellow-400 shadow-md scale-110' : 'bg-yellow-400/20 hover:bg-yellow-400/40'}`}
                              />
                            </td>
                            <td className="px-1 py-2 text-center">
                              <button
                                onClick={() => updatePS('tarjeta_roja', !ps.tarjeta_roja)}
                                className={`w-5 h-6 rounded-sm mx-auto transition-all ${ps.tarjeta_roja ? 'bg-red-500 shadow-md scale-110' : 'bg-red-500/20 hover:bg-red-500/40'}`}
                              />
                            </td>
                            <td className="px-2 py-2 text-center">
                              {participated ? (
                                <select
                                  className="h-9 min-w-[3.25rem] mx-auto rounded-md border bg-background text-center text-sm font-semibold"
                                  value={ps.rpe ?? ''}
                                  onChange={(e) => {
                                    const v = e.target.value
                                    updatePS('rpe', v === '' ? null : parseInt(v, 10))
                                  }}
                                  aria-label={`RPE de ${player?.apodo || getPlayerFullName(conv)}`}
                                >
                                  <option value="">—</option>
                                  {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                                    <option key={n} value={n}>{n}</option>
                                  ))}
                                </select>
                              ) : (
                                <span className="text-[10px] text-muted-foreground">—</span>
                              )}
                            </td>
                            <td className="px-2 py-2 text-center">
                              {participated ? (
                                <div className="flex flex-col items-center gap-0.5 min-w-[52px]">
                                  <Input
                                    type="number"
                                    min={1}
                                    max={10}
                                    step={0.5}
                                    disabled={savingRendimientoId === conv.id}
                                    className="w-14 mx-auto text-center h-7 text-xs font-semibold"
                                    placeholder="—"
                                    defaultValue={rend.miNota ?? ''}
                                    key={`${conv.id}-${rend.miNota ?? 'empty'}`}
                                    onBlur={(e) => handleRendimientoChange(conv.id, e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                                    }}
                                    title="Tu nota (1-10). Se promedia con el resto del staff."
                                  />
                                  {rend.media != null ? (
                                    <span className="text-[9px] text-muted-foreground tabular-nums">
                                      μ {rend.media}{rend.num > 1 ? ` · ${rend.num}` : ''}
                                    </span>
                                  ) : (
                                    <span className="text-[9px] text-muted-foreground/60">tu nota</span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-[10px] text-muted-foreground">—</span>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Goal detail editors */}
          {(selectedPartido.resultado || golesDetalleFavor.length > 0 || golesDetalleContra.length > 0) && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Goal className="h-4 w-4 text-primary" />
                  Detalle de goles
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                <GoalDetailEditor
                  label="Goles a favor"
                  goals={golesDetalleFavor}
                  onChange={setGolesDetalleFavor}
                  expectedCount={selectedPartido.goles_favor || 0}
                  color="emerald"
                  players={convocados.map((c) => ({ id: c.id, name: getPlayerDisplayName(c) }))}
                  showAssist
                />
                <div className="border-t" />
                <GoalDetailEditor
                  label="Goles en contra"
                  goals={golesDetalleContra}
                  onChange={setGolesDetalleContra}
                  expectedCount={selectedPartido.goles_contra || 0}
                  color="red"
                  showAssist={false}
                />
              </CardContent>
            </Card>
          )}

          {/* Foul map */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <MapPin className="h-4 w-4 text-primary" />
                Mapa de faltas
              </CardTitle>
            </CardHeader>
            <CardContent>
              <FoulMapEditor
                cometidas={faltasMapaCometidas}
                recibidas={faltasMapaRecibidas}
                onCometidasChange={setFaltasMapaCometidas}
                onRecibidasChange={setFaltasMapaRecibidas}
              />
            </CardContent>
          </Card>

          {/* Reflexión entrenador → siguiente Sala del Lunes */}
          <Card className="border-amber-200 bg-amber-50/30">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <Lightbulb className="h-4 w-4 text-amber-600" />
                Reflexión del entrenador
                <Badge variant="outline" className="text-[10px] font-normal ml-1">1º / 2º entrenador</Badge>
              </CardTitle>
              <p className="text-[11px] text-muted-foreground font-normal">
                Enfoque en mejora. Aparecerá como recordatorio en la <strong>Sala del Lunes</strong> del siguiente microciclo.
              </p>
            </CardHeader>
            <CardContent>
              <Textarea
                ref={reflexionRef}
                value={reflexionEntrenador}
                onChange={(e) => setReflexionEntrenador(e.target.value)}
                placeholder="Ej.: Fallamos en las segundas jugadas tras córner en contra. Trabajar ABP defensivo y reacción tras pérdida esta semana…"
                rows={4}
                className="resize-none bg-background"
              />
            </CardContent>
          </Card>

          {/* Save + Actions */}
          <div className="flex items-center gap-2 flex-wrap">
            <Button asChild>
              <Link href={`/anotador/${selectedPartido.id}`}>
                <Watch className="h-4 w-4 mr-2" />
                Anotar en campo
              </Link>
            </Button>
            <Button onClick={handleSaveInforme} disabled={savingInforme}>
              {savingInforme ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
              Guardar informe
            </Button>
            <Button variant="outline" onClick={() => setShowAnotacionesImport(true)}>
              <Upload className="h-4 w-4 mr-2" />
              Importar anotaciones
            </Button>
            <Button variant="outline" onClick={handleGenerarInforme} disabled={generatingInforme}>
              {generatingInforme ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <FileText className="h-4 w-4 mr-2" />}
              Generar PDF
            </Button>
            {selectedPartido.resultado && (
              <Button variant="outline" size="sm" onClick={() => setShowResult(true)}>
                <Trophy className="h-4 w-4 mr-1" />
                Editar resultado
              </Button>
            )}
            <Button variant="outline" size="icon" onClick={handleOpenEdit} className="ml-auto">
              <Pencil className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="icon" onClick={() => setShowDelete(true)} className="text-destructive">
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>

          {/* Legacy Links */}
          {(selectedPartido.video_url || selectedPartido.informe_url) && (
            <div className="flex gap-2 flex-wrap">
              {selectedPartido.video_url && (
                <Button variant="outline" size="sm" asChild>
                  <a href={selectedPartido.video_url} target="_blank" rel="noopener noreferrer">
                    <FileText className="h-4 w-4 mr-1" /> Video
                  </a>
                </Button>
              )}
              {selectedPartido.informe_url && (
                <Button variant="outline" size="sm" asChild>
                  <a href={selectedPartido.informe_url} target="_blank" rel="noopener noreferrer">
                    <FileText className="h-4 w-4 mr-1" /> Informe
                  </a>
                </Button>
              )}
            </div>
          )}

          {equipoActivo?.id && (
            <RevisionLibrary
              equipoId={equipoActivo.id}
              ambito="partido_post"
              partidoId={selectedPartido.id}
            />
          )}
        </TabsContent>
      </Tabs>

      {/* ==================== DIALOGS ==================== */}

      {/* Vaciar convocatoria */}
      <Dialog open={showVaciar} onOpenChange={setShowVaciar}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>¿Vaciar la convocatoria?</DialogTitle>
            <DialogDescription>
              Se quitarán los {convocados.length} convocados de <span className="font-semibold text-foreground">{etiquetaPartido}</span>. No afecta a otros partidos.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowVaciar(false)}>Cancelar</Button>
            <Button variant="destructive" onClick={handleVaciarConvocatoria} disabled={vaciando}>
              {vaciando ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
              Vaciar convocatoria
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add players dialog — móvil: hoja alta, zonas plegables y pie fijo con el recuento */}
      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent className="sm:max-w-lg max-h-[80vh] overflow-hidden flex flex-col max-sm:h-[92dvh] max-sm:max-h-[92dvh] max-sm:overflow-hidden max-sm:gap-0 max-sm:p-0">
          <DialogHeader className="max-sm:border-b max-sm:border-border max-sm:px-4 max-sm:pb-3 max-sm:pt-6 max-sm:pr-14 max-sm:text-left">
            <DialogTitle>Convocar jugadores</DialogTitle>
            <DialogDescription>
              Para <span className="font-semibold text-foreground">{etiquetaPartido}</span>
              <span className="sm:hidden"> · Marca a los convocados y pulsa «Titular» en los del once.</span>
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto -mx-6 px-6 max-sm:mx-0 max-sm:overscroll-contain max-sm:px-3">
            {selectedPartido && equipoPartidoId && (
              <div className="pb-3">
                <BaseClubDesplegable
                  modo="seleccionar"
                  equipoId={equipoPartidoId}
                  fecha={selectedPartido.fecha}
                  partidoId={selectedPartido.id}
                  excluir={otrosEquipos.excluir}
                  motivoBloqueo={otrosEquipos.motivoBloqueo}
                  respaldo={otrosEquipos.respaldo}
                  seleccionados={seleccionadosIds}
                  ocupado={saving}
                  onElegir={(j) =>
                    setSelected((prev) => {
                      const copy = { ...prev }
                      if (copy[j.id]) delete copy[j.id]
                      else copy[j.id] = { titular: false, dorsal: j.dorsal ?? undefined, posicion: j.posicion_principal ?? undefined }
                      return copy
                    })
                  }
                  extraSeleccionado={(j) => (
                    <button
                      type="button"
                      aria-pressed={!!selected[j.id]?.titular}
                      onClick={() => setSelected((prev) => (prev[j.id] ? { ...prev, [j.id]: { ...prev[j.id], titular: !prev[j.id].titular } } : prev))}
                      className={cn(
                        'h-8 flex-none rounded-[2px] border px-2 text-xs font-semibold max-sm:h-11 max-sm:px-3',
                        selected[j.id]?.titular ? 'border-primary bg-primary text-primary-foreground' : 'border-input text-muted-foreground'
                      )}
                    >
                      {selected[j.id]?.titular ? 'Titular' : 'Suplente'}
                    </button>
                  )}
                />
              </div>
            )}
            {loadingJug ? (
              <div className="space-y-2 py-4">
                {[1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-10 rounded max-sm:h-14" />)}
              </div>
            ) : (
              <div className="space-y-1 py-2">
                {CONVOCAR_ZONAS.map((zona) => {
                  const list = ownJugadores.filter(
                    (j) => jugadorZona(j) === zona.key && !convocados.some((c) => c.jugador_id === j.id)
                  )
                  if (list.length === 0) return null
                  const plegada = !!zonasPlegadas[zona.key]
                  return (
                    <div key={zona.key}>
                      <ConvocarZoneHeader label={zona.label} />
                      <ConvocarZonaMovil
                        label={zona.label}
                        total={list.length}
                        marcados={list.filter((j) => selected[j.id]).length}
                        plegada={plegada}
                        onToggle={() => toggleZona(zona.key)}
                      />
                      <div className={cn('space-y-1', plegada && 'max-sm:hidden')}>
                        {list.map((jugador) => (
                          <PlayerSelectRow
                            key={jugador.id}
                            jugador={jugador}
                            selected={selected}
                            onToggle={togglePlayer}
                            onToggleTitular={(id) => setSelected((prev) => ({ ...prev, [id]: { ...prev[id], titular: !prev[id].titular } }))}
                          />
                        ))}
                      </div>
                    </div>
                  )
                })}
                {filialJugadores.filter((j) => !convocados.some((c) => c.jugador_id === j.id)).length > 0 && (() => {
                  const list = filialJugadores.filter((j) => !convocados.some((c) => c.jugador_id === j.id))
                  const plegada = !!zonasPlegadas.filial
                  return (
                    <>
                      <div className="flex items-center gap-2 pt-3 pb-1 max-sm:hidden">
                        <div className="h-px flex-1 bg-border" />
                        <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider">
                          Pruebas y juveniles del equipo
                        </span>
                        <div className="h-px flex-1 bg-border" />
                      </div>
                      <ConvocarZonaMovil
                        label="Pruebas y juveniles"
                        total={list.length}
                        marcados={list.filter((j) => selected[j.id]).length}
                        plegada={plegada}
                        onToggle={() => toggleZona('filial')}
                      />
                      <div className={cn('space-y-1', plegada && 'max-sm:hidden')}>
                        {list.map((jugador) => (
                          <PlayerSelectRow
                            key={jugador.id}
                            jugador={jugador}
                            selected={selected}
                            onToggle={togglePlayer}
                            onToggleTitular={(id) => setSelected((prev) => ({ ...prev, [id]: { ...prev[id], titular: !prev[id].titular } }))}
                            tipoLabel={TIPO_JUGADOR_LABELS[resolveTipoJugador(jugador)]}
                            crossTeam={jugador.equipo_id !== equipoPartidoId}
                          />
                        ))}
                      </div>
                    </>
                  )
                })()}
                {extraplantillaJugadores.filter((j) => !convocados.some((c) => c.jugador_id === j.id)).length > 0 && (() => {
                  const list = extraplantillaJugadores.filter((j) => !convocados.some((c) => c.jugador_id === j.id))
                  const plegada = !!zonasPlegadas.extra
                  return (
                    <>
                      <div className="flex items-center gap-2 pt-3 pb-1 max-sm:hidden">
                        <div className="h-px flex-1 bg-border" />
                        <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider">
                          Pruebas / invitados
                        </span>
                        <div className="h-px flex-1 bg-border" />
                      </div>
                      <ConvocarZonaMovil
                        label="Pruebas / invitados"
                        total={list.length}
                        marcados={list.filter((j) => selected[j.id]).length}
                        plegada={plegada}
                        onToggle={() => toggleZona('extra')}
                      />
                      <div className={cn('space-y-1', plegada && 'max-sm:hidden')}>
                        {list.map((jugador) => (
                          <PlayerSelectRow
                            key={jugador.id}
                            jugador={jugador}
                            selected={selected}
                            onToggle={togglePlayer}
                            onToggleTitular={(id) => setSelected((prev) => ({ ...prev, [id]: { ...prev[id], titular: !prev[id].titular } }))}
                            tipoLabel={TIPO_JUGADOR_LABELS[resolveTipoJugador(jugador)]}
                          />
                        ))}
                      </div>
                    </>
                  )
                })()}
              </div>
            )}
          </div>
          <DialogFooter className="border-t pt-4 max-sm:bg-card max-sm:px-4 max-sm:pt-3 max-sm:pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            {(() => {
              const nSel = Object.keys(selected).length
              const nTit = Object.values(selected).filter((s) => s.titular).length
              return (
                <div className="flex items-center justify-between w-full max-sm:flex-col max-sm:items-stretch max-sm:gap-2">
                  <span className="text-sm text-muted-foreground max-sm:hidden">
                    {nSel} seleccionados
                    {nTit > 0 && ` (${nTit} titulares)`}
                  </span>
                  <p className="text-sm tabular-nums text-muted-foreground sm:hidden" aria-live="polite">
                    <span className="font-semibold text-foreground">{nSel + convocados.length}</span> convocados ·{' '}
                    <span className="font-semibold text-foreground">{nTit + convocados.filter((c) => c.titular).length}</span> titulares
                    {convocados.length > 0 && <span> · {nSel} nuevos</span>}
                  </p>
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={() => setShowAdd(false)} className="max-sm:h-11">Cancelar</Button>
                    <Button onClick={handleBatchCreate} disabled={saving || nSel === 0} className="max-sm:h-11 max-sm:flex-1">
                      {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                      Convocar ({nSel})
                    </Button>
                  </div>
                </div>
              )
            })()}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Result dialog */}
      <Dialog open={showResult} onOpenChange={setShowResult}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Registrar resultado</DialogTitle>
            <DialogDescription>
              {selectedPartido ? (
                <span className="inline-flex items-center gap-1.5">
                  <Localia valor={selectedPartido.localia} />
                  {selectedPartido.rival?.nombre}
                </span>
              ) : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Goles a favor</Label>
                <Input type="number" min={0} value={resultForm.goles_favor} onChange={(e) => setResultForm({ ...resultForm, goles_favor: parseInt(e.target.value) || 0 })} />
              </div>
              <div className="space-y-2">
                <Label>Goles en contra</Label>
                <Input type="number" min={0} value={resultForm.goles_contra} onChange={(e) => setResultForm({ ...resultForm, goles_contra: parseInt(e.target.value) || 0 })} />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Notas post-partido</Label>
              <Textarea placeholder="Observaciones del partido..." rows={3} value={resultForm.notas_post} onChange={(e) => setResultForm({ ...resultForm, notas_post: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowResult(false)}>Cancelar</Button>
            <Button onClick={handleSaveResult} disabled={savingResult}>
              {savingResult ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
              Guardar resultado
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit partido dialog */}
      <Dialog open={showEdit} onOpenChange={setShowEdit}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Editar partido</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {/* Rival */}
            <div className="space-y-1">
              <Label>Rival</Label>
              {loadingRivalesEdit ? (
                <div className="flex items-center gap-2 text-muted-foreground text-sm"><Loader2 className="h-4 w-4 animate-spin" /> Cargando...</div>
              ) : (
                <select
                  value={editForm.rival_id}
                  onChange={(e) => setEditForm({ ...editForm, rival_id: e.target.value })}
                  className="w-full px-3 py-2 border rounded-md text-sm bg-background"
                >
                  <option value="">Seleccionar rival...</option>
                  {rivalesEdit.map((r) => (
                    <option key={r.id} value={r.id}>{r.nombre}</option>
                  ))}
                </select>
              )}
            </div>
            {/* Fecha y Hora */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label><Calendar className="h-3.5 w-3.5 inline mr-1" />Fecha</Label>
                <Input type="date" value={editForm.fecha} onChange={(e) => setEditForm({ ...editForm, fecha: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label><Clock className="h-3.5 w-3.5 inline mr-1" />Hora</Label>
                <Input type="time" value={editForm.hora} onChange={(e) => setEditForm({ ...editForm, hora: e.target.value })} />
              </div>
            </div>
            {/* Localía y Competición */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Localía</Label>
                <select
                  value={editForm.localia}
                  onChange={(e) => setEditForm({ ...editForm, localia: e.target.value as 'local' | 'visitante' | 'neutral' })}
                  className="w-full px-3 py-2 border rounded-md text-sm bg-background"
                >
                  <option value="local">Local</option>
                  <option value="visitante">Visitante</option>
                  <option value="neutral">Campo neutral</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label>Competición</Label>
                <select
                  value={editForm.competicion}
                  onChange={(e) => setEditForm({ ...editForm, competicion: e.target.value as 'liga' | 'copa' | 'amistoso' | 'torneo' | 'otro' })}
                  className="w-full px-3 py-2 border rounded-md text-sm bg-background"
                >
                  <option value="liga">Liga</option>
                  <option value="copa">Copa</option>
                  <option value="amistoso">Amistoso</option>
                  <option value="torneo">Torneo</option>
                  <option value="otro">Otro</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Jornada</Label>
                <Input type="number" min="1" value={editForm.jornada} onChange={(e) => setEditForm({ ...editForm, jornada: e.target.value })} placeholder="Ej: 15" />
              </div>
              <div className="space-y-1">
                <Label><MapPin className="h-3.5 w-3.5 inline mr-1" />Estadio</Label>
                <Input type="text" value={editForm.ubicacion} onChange={(e) => setEditForm({ ...editForm, ubicacion: e.target.value })} placeholder="Ej: Estadio Municipal" />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Árbitro</Label>
              <Input
                type="text"
                value={editForm.arbitro}
                onChange={(e) => setEditForm({ ...editForm, arbitro: e.target.value })}
                placeholder="Ej: Pérez García, Juan"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEdit(false)}>Cancelar</Button>
            <Button onClick={handleEditPartido} disabled={savingEdit}>
              {savingEdit ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
              Guardar cambios
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete dialog */}
      <Dialog open={showDelete} onOpenChange={setShowDelete}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Eliminar partido</DialogTitle>
            <DialogDescription>Esta accion no se puede deshacer.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDelete(false)}>Cancelar</Button>
            <Button variant="destructive" onClick={handleDeletePartido} disabled={deleting}>
              {deleting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
              Eliminar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {selectedPartido && (
        <ConvocatoriaCartelDialog
          open={showCartel}
          onOpenChange={setShowCartel}
          partido={selectedPartido}
          convocados={convocados}
        />
      )}

      <AnotacionesImportDialog
        open={showAnotacionesImport}
        onOpenChange={setShowAnotacionesImport}
        convocados={convocados}
        localia={selectedPartido.localia}
        equipoNombre={equipoActivo?.nombre}
        rivalNombre={selectedPartido.rival?.nombre}
        existing={{
          hasResultado: Boolean(selectedPartido.resultado),
          goles_favor: selectedPartido.goles_favor ?? null,
          goles_contra: selectedPartido.goles_contra ?? null,
          teamStats,
          playerStats,
          golesFavor: golesDetalleFavor,
          golesContra: golesDetalleContra,
          reflexion: reflexionEntrenador,
        }}
        onApply={handleApplyAnotaciones}
      />
    </div>
  )
}

// ============ Player Select Row (Add Dialog) ============

/** Cabecera de zona plegable en la hoja de convocar (solo móvil): fija arriba al desplazar. */
function ConvocarZonaMovil({
  label,
  total,
  marcados,
  plegada,
  onToggle,
}: {
  label: string
  total: number
  marcados: number
  plegada: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!plegada}
      className="sticky top-0 z-10 -mx-3 flex min-h-11 w-[calc(100%+1.5rem)] items-center justify-between gap-2 border-b border-border bg-background px-4 text-left sm:hidden"
    >
      <span className="cal-rotulo text-muted-foreground">{label}</span>
      <span className="flex items-center gap-2 text-xs tabular-nums text-muted-foreground">
        <span className={marcados > 0 ? 'font-semibold text-foreground' : undefined}>
          {marcados}/{total}
        </span>
        <ChevronDown aria-hidden="true" className={cn('h-4 w-4 transition-transform', plegada && '-rotate-90')} />
      </span>
    </button>
  )
}

function ConvocarZoneHeader({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 pt-3 pb-1 first:pt-0 max-sm:hidden">
      <div className="h-px flex-1 bg-border" />
      <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider">
        {label}
      </span>
      <div className="h-px flex-1 bg-border" />
    </div>
  )
}

function PlayerSelectRow({
  jugador,
  selected,
  onToggle,
  onToggleTitular,
  crossTeam,
  tipoLabel,
}: {
  jugador: Jugador
  selected: Record<string, { titular: boolean; dorsal?: number; posicion?: string }>
  onToggle: (j: Jugador) => void
  onToggleTitular: (id: string) => void
  crossTeam?: boolean
  tipoLabel?: string
}) {
  const isSelected = !!selected[jugador.id]
  const info = selected[jugador.id]
  const posColor = getPositionColor(jugador.posicion_principal)
  const isDisabled = !isOperativamenteConvocable(jugador)
  const tipoColor = TIPO_JUGADOR_COLORS[resolveTipoJugador(jugador)]

  return (
    <div
      className={`flex items-center gap-3 p-2 rounded-lg transition-colors max-sm:min-h-14 max-sm:border max-sm:px-2.5 ${isDisabled ? 'opacity-50' : 'max-sm:cursor-pointer max-sm:active:bg-sunken'} ${isSelected ? 'bg-primary/5 border border-primary/20 max-sm:border-primary/40' : 'hover:bg-muted/50 max-sm:border-transparent'}`}
      title={isDisabled ? `No disponible: ${jugador.disponibilidad || jugador.estado}` : undefined}
      onClick={() => {
        // Móvil: toda la fila marca o desmarca (la casilla sola es pequeña para el pulgar)
        if (!isDisabled && typeof window !== 'undefined' && window.innerWidth < 640) onToggle(jugador)
      }}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={isSelected}
        aria-label={`Convocar a ${jugador.nombre} ${jugador.apellidos}`}
        onClick={(e) => {
          e.stopPropagation()
          onToggle(jugador)
        }}
        disabled={isDisabled}
        className={`w-6 h-6 max-sm:h-7 max-sm:w-7 rounded border flex items-center justify-center shrink-0 transition-colors ${isDisabled ? 'cursor-not-allowed opacity-50' : ''} ${isSelected ? 'bg-primary border-primary text-primary-foreground' : 'border-muted-foreground/30 max-sm:border-[1.5px] max-sm:border-muted-foreground/50'}`}
      >
        {isSelected && <Check className="h-3.5 w-3.5 max-sm:h-4 max-sm:w-4" />}
      </button>
      <PlayerAvatar player={jugador} size="sm" preferDorsalFallback />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 max-sm:flex-wrap max-sm:gap-x-1.5 max-sm:gap-y-0.5">
          <span className="text-sm font-medium truncate max-sm:w-full max-sm:text-[15px]">{jugador.apodo || `${jugador.nombre} ${jugador.apellidos}`}</span>
          <Badge className={`text-[9px] border-0 max-sm:text-[11px] ${posColor}`}>{jugador.posicion_principal}</Badge>
          <PlayerStatusBadges estado={jugador.estado} disponibilidad={jugador.disponibilidad} />
          {tipoLabel && (
            <Badge className={`text-[9px] border-0 ${tipoColor}`}>
              {tipoLabel}
            </Badge>
          )}
          {crossTeam && (jugador as any).equipos && (
            <Badge variant="outline" className="text-[9px] border-dashed">{(jugador as any).equipos.nombre}</Badge>
          )}
        </div>
        {jugador.apodo && (
          <p className="text-[10px] text-muted-foreground">{jugador.nombre} {jugador.apellidos}</p>
        )}
      </div>
      {isSelected && (
        <button
          type="button"
          aria-pressed={!!info?.titular}
          onClick={(e) => {
            e.stopPropagation()
            onToggleTitular(jugador.id)
          }}
          className={`text-[10px] px-2 py-0.5 rounded-full border font-medium transition-colors max-sm:min-h-11 max-sm:shrink-0 max-sm:px-3 max-sm:text-xs max-sm:font-semibold ${info?.titular ? 'bg-primary text-primary-foreground border-primary' : 'border-muted-foreground/30 text-muted-foreground'}`}
        >
          {info?.titular ? 'Titular' : 'Suplente'}
        </button>
      )}
    </div>
  )
}

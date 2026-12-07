'use client'

import { useState, useEffect, useRef, useMemo } from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { Settings2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { TeamCrest } from '@/components/ui/team-crest'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { microciclosApi } from '@/lib/api/microciclos'
import { createLatestWrite } from '@/lib/latestWrite'
import { planForScreen, rememberPlan } from '@/lib/microcicloPlanMemory'
import { rivalesApi, partidosApi } from '@/lib/api/partidos'
import { inferPlanTramo, unwrapPlanTramos } from '@/lib/planPartidoTramos'
import { apiKey } from '@/lib/swr'
import { toast } from 'sonner'
import type {
  CargaEquipoResponse,
  FaseTemporada,
  Jugador,
  ModoPartidoMicrociclo,
  PlanCT,
  PlanPartidoData,
  RivalScoutData,
  TipoMicrociclo,
  VistaCompletaMicrociclo,
} from '@/types'

import { MorfocicloGrid } from './MorfocicloGrid'
import { AvisosSemana } from './AvisosSemana'
import { PartidoSemanaResumen } from './PartidoSemanaResumen'
import { DisponibilidadSemana } from './DisponibilidadSemana'
import { CargaSanciones } from './CargaSanciones'
import {
  defaultPlanForFase,
  isPretemporada,
  microcicloHasLinkedMatch,
  microcicloLinkedRival,
  resolveModoPartido,
  showRivalPlanBlocks,
  useMorfocicloCalendario,
} from '@/lib/microcicloModo'
import { diaEntrena, diasDeLaSemana, hrefNuevaSesion, sesionDelDia } from '@/lib/microcicloDias'
import { derivarAvisos } from '@/lib/microcicloAvisos'
import { estadoPlanPartido, puntosClaveInforme, rachaRival } from '@/lib/microcicloPartido'
import { jugadoresAtencion, resumenDisponibilidad } from '@/lib/microcicloAtencion'
import { anadirIdeaClave, planParaGuardarSala } from '@/lib/microcicloSalaPlan'
import { PartidosSemana } from '@/components/microciclos/PartidosSemana'
import { extrasResueltos, partidosSugeridos, rivalDe, type PartidoSemana } from '@/lib/partidosSemana'

// ============ Constants ============

const TIPO_MICROCICLO_OPTIONS: { value: TipoMicrociclo; label: string }[] = [
  { value: 'pretemporada', label: 'Pretemporada' },
  { value: 'competicion', label: 'Competición' },
  { value: 'carga', label: 'Carga' },
  { value: 'choque', label: 'Choque' },
  { value: 'aproximacion', label: 'Aproximación' },
  { value: 'recuperacion', label: 'Recuperación' },
]

const MODO_PARTIDO_OPTIONS: { value: ModoPartidoMicrociclo; label: string }[] = [
  { value: 'none', label: 'Solo sesiones (sin partido)' },
  { value: 'amistoso_interno', label: 'Amistoso / entreno interno' },
  { value: 'amistoso_externo', label: 'Amistoso externo (rival opcional)' },
  { value: 'oficial', label: 'Partido oficial' },
]

const CAMPO =
  'rounded-[var(--radius)] border-[1.5px] border-line bg-card text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring'

// ============ Helpers ============

function formatDateShort(dateStr: string) {
  return new Date(dateStr + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })
}

// ============ Save status indicator ============

type SaveStatus = 'idle' | 'pending' | 'saved' | 'error'

function SaveIndicator({ status }: { status: SaveStatus }) {
  if (status === 'idle') return null
  const configs = {
    pending: { dot: 'bg-warning animate-pulse', text: 'Guardando…' },
    saved: { dot: 'bg-success', text: 'Guardado' },
    error: { dot: 'bg-destructive', text: 'Error al guardar' },
  } as const
  const cfg = configs[status]
  return (
    <div className="flex items-center gap-1.5 text-xs text-muted-foreground" role="status">
      <span className={`h-2 w-2 shrink-0 rounded-full ${cfg.dot}`} />
      <span>{cfg.text}</span>
    </div>
  )
}

// ============ Main component ============

interface SalaLunesProps {
  microcicloId: string
  data: VistaCompletaMicrociclo
  jugadores: Jugador[]
  onOpenEdit?: () => void
  /** Título de la semana (p. ej. "Microciclo 12"). */
  titulo?: string
  estadoLabel?: string
  /** Botones de la cabecera (exportar, editar, eliminar). */
  acciones?: React.ReactNode
}

type RivalDocs = {
  rivalId: string
  scout: Partial<RivalScoutData> | null
  plan: Partial<PlanPartidoData> | null
}

export function SalaLunes({ microcicloId, data, jugadores, onOpenEdit, titulo, estadoLabel, acciones }: SalaLunesProps) {
  const initialPlanRef = useRef<PlanCT | null>(null)
  if (initialPlanRef.current === null) {
    initialPlanRef.current = planForScreen(microcicloId, data.microciclo.updated_at, data.microciclo.plan_ct)
  }
  const [planCT, setPlanCT] = useState<PlanCT>(initialPlanRef.current)
  const lastSentRef = useRef(JSON.stringify(initialPlanRef.current))
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle')
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const armedRef = useRef(false)
  const skipSaveRef = useRef(false)
  const dirtyRef = useRef(false)
  const mountedRef = useRef(true)
  const unloadRef = useRef(false)
  const planRef = useRef(planCT)
  planRef.current = planCT

  const micro = data.microciclo
  const rangeLabel = `${formatDateShort(micro.fecha_inicio.slice(0, 10))} – ${formatDateShort(micro.fecha_fin.slice(0, 10))}`

  // Solo se guarda lo que esta pantalla edita: el informe del rival, el plan de
  // partido, el once o la nutrición viven en sus pantallas y el servidor los conserva.
  const saverRef = useRef<ReturnType<typeof createLatestWrite<PlanCT>> | null>(null)
  if (!saverRef.current) {
    saverRef.current = createLatestWrite(async (plan) => {
      const saved = await microciclosApi.patchPlanCT(microcicloId, planParaGuardarSala(plan), { keepalive: unloadRef.current })
      rememberPlan(microcicloId, saved.updated_at, saved.plan_ct ?? plan)
    })
  }

  const persistPlan = () => {
    const snapshot = planRef.current
    return saverRef.current!.submit(snapshot).then(() => {
      lastSentRef.current = JSON.stringify(snapshot)
      if (planRef.current !== snapshot) return
      dirtyRef.current = false
      if (!mountedRef.current) return
      setSaveStatus('saved')
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current)
      idleTimerRef.current = setTimeout(() => {
        if (mountedRef.current) setSaveStatus('idle')
      }, 2000)
    }).catch((err: any) => {
      if (!mountedRef.current) return
      setSaveStatus('error')
      toast.error(err?.message || 'Error al guardar el microciclo')
      console.error('Error guardando plan_ct:', err)
    })
  }

  // Lo que ya está en el servidor entra si nadie está escribiendo. Si no,
  // la vista se quedaba con la copia de la primera carga y el olfato no salía.
  useEffect(() => {
    if (dirtyRef.current) return
    const next = planForScreen(microcicloId, data.microciclo.updated_at, data.microciclo.plan_ct)
    if (JSON.stringify(next) === JSON.stringify(planRef.current)) return
    lastSentRef.current = JSON.stringify(next)
    skipSaveRef.current = true
    setPlanCT(next)
  }, [microcicloId, data.microciclo.updated_at, data.microciclo.plan_ct])

  // Auto-save. Al salir se manda ya, sin esperar al temporizador.
  useEffect(() => {
    const skipped = skipSaveRef.current
    if (skipped) skipSaveRef.current = false
    if (!armedRef.current) {
      armedRef.current = true
      return
    }
    if (skipped) return
    if (JSON.stringify(planCT) === lastSentRef.current) {
      dirtyRef.current = false
      return
    }
    dirtyRef.current = true
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current)
    setSaveStatus('pending')
    saveTimerRef.current = setTimeout(() => {
      void persistPlan()
    }, 400)
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    }
  }, [planCT])

  useEffect(() => {
    mountedRef.current = true
    const flushNow = (closing: boolean) => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
      if (!dirtyRef.current && !saverRef.current?.pending()) return
      unloadRef.current = closing
      const pending = dirtyRef.current
        ? saverRef.current?.submit(planRef.current)
        : saverRef.current?.flush()
      void pending?.finally(() => {
        unloadRef.current = false
      })
    }
    const onHide = () => flushNow(true)
    window.addEventListener('pagehide', onHide)
    return () => {
      mountedRef.current = false
      window.removeEventListener('pagehide', onHide)
      flushNow(false)
    }
  }, [microcicloId])

  const updatePlanCT = (patch: Partial<PlanCT>) => {
    dirtyRef.current = true
    setPlanCT((prev) => ({ ...prev, ...patch }))
  }

  // ============ Modo de la semana ============
  const pretemporada = isPretemporada(planCT)
  const modoPartido = resolveModoPartido(planCT)
  const linkedRival = microcicloLinkedRival(micro)
  const hasLinkedMatch = microcicloHasLinkedMatch(micro)
  const conPlanRival = showRivalPlanBlocks(planCT, hasLinkedMatch)
  const extraIds = planCT.partidos_extra ?? []
  // Con dos partidos en la semana el morfociclo por MD pierde sentido: se trabaja por días de la semana.
  const morfocicloCalendario = useMorfocicloCalendario(planCT) || extraIds.length > 0

  // ============ Partidos de la semana (principal + adicionales) ============
  const { data: partidosEquipo } = useSWR<{ data: PartidoSemana[] }>(
    micro.equipo_id ? apiKey('/partidos', { equipo_id: micro.equipo_id, orden: 'fecha', direccion: 'asc', limit: 50 }, ['equipo_id']) : null,
  )
  const extras = extrasResueltos(extraIds, [...((data.partidos_extra ?? []) as unknown as PartidoSemana[]), ...(partidosEquipo?.data ?? [])])
  const sugeridos = partidosSugeridos(partidosEquipo?.data ?? [], {
    inicio: micro.fecha_inicio,
    fin: micro.fecha_fin,
    principalId: micro.partido_id,
    extraIds,
  })

  // ============ Informe rival y plan (solo lectura) ============
  const [rivalDocs, setRivalDocs] = useState<RivalDocs | null>(null)
  useEffect(() => {
    const rivalId = micro.rival_id
    if (!rivalId || !conPlanRival) return
    let cancelled = false
    Promise.all([
      rivalesApi.getScoutManual(rivalId).catch(() => null),
      rivalesApi.getPlanPartidoManual(rivalId).catch(() => null),
      micro.equipo_id
        ? partidosApi
            .list({ equipo_id: micro.equipo_id, rival_id: rivalId, limit: 50, orden: 'fecha', direccion: 'asc' })
            .catch(() => ({ data: [] }))
        : Promise.resolve({ data: [] }),
    ]).then(([scout, planStore, partidos]) => {
      if (cancelled) return
      const tramo = inferPlanTramo(partidos.data || [], micro.partidos?.fecha)
      const store = unwrapPlanTramos(planStore)
      setRivalDocs({ rivalId, scout: scout ?? null, plan: store[tramo] ?? null })
    })
    return () => {
      cancelled = true
    }
  }, [micro.rival_id, micro.equipo_id, micro.partidos?.fecha, conPlanRival])

  const docs = rivalDocs && rivalDocs.rivalId === micro.rival_id ? rivalDocs : null
  const cargandoRival = conPlanRival && !!micro.rival_id && !docs
  // El informe vive en el perfil del rival; el plan, en el partido (copia de la
  // semana). Se usa el que tenga contenido.
  const scoutLocal = planCT.rival_scout ?? null
  const scoutPersistente = docs?.scout ?? null
  const scout = puntosClaveInforme(scoutPersistente).tieneContenido ? scoutPersistente : scoutLocal
  const planLocal = planCT.plan_partido ?? null
  const plan = estadoPlanPartido(planLocal) !== 'vacio' ? planLocal : docs?.plan ?? planLocal
  const informeConContenido = !conPlanRival || !micro.rival_id
    ? false
    : cargandoRival
      ? null
      : puntosClaveInforme(scout).tieneContenido
  const estadoPlan = conPlanRival && !cargandoRival ? estadoPlanPartido(plan) : null
  const racha = rachaRival(micro.partidos?.pre_match_intel, linkedRival?.nombre)

  // ============ Cargas ============
  const { data: cargaData, isLoading: cargandoCargas } = useSWR<CargaEquipoResponse>(
    micro.equipo_id ? apiKey('/carga/equipo/' + micro.equipo_id) : null,
  )
  const fotos = useMemo(() => {
    const m = new Map<string, string>()
    for (const j of jugadores) if (j.foto_url) m.set(j.id, j.foto_url)
    return m
  }, [jugadores])

  const disponibilidad = resumenDisponibilidad({
    plantilla: data.plantilla,
    jugadores,
    fechaInicio: micro.fecha_inicio,
    fechaFin: micro.fecha_fin,
  })
  const atencion = jugadoresAtencion({
    cargas: cargaData?.data ?? [],
    sancionados: data.plantilla.jugadores_sancionados || [],
    apercibidos: data.plantilla.jugadores_apercibidos || [],
    fotos,
  })

  // ============ Días ============
  const slots = diasDeLaSemana({
    modo: morfocicloCalendario ? 'calendario' : 'md',
    fechaInicio: micro.fecha_inicio,
    fechaFin: micro.fecha_fin,
    fechaPartido: hasLinkedMatch ? micro.partidos?.fecha : null,
    partidos: [
      ...(hasLinkedMatch && micro.partidos?.fecha && micro.partido_id
        ? [{ fecha: micro.partidos.fecha, texto: `vs ${linkedRival?.nombre_corto || linkedRival?.nombre || 'Rival'}`, href: `/partidos?match=${micro.partido_id}` }]
        : []),
      ...extras.map((p) => ({ fecha: p.fecha, texto: `vs ${rivalDe(p)}`, href: `/partidos?match=${p.id}` })),
    ],
  })
  const sesiones = data.sesiones.map((s) => ({ id: s.id, titulo: s.titulo, match_day: s.match_day, fecha: s.fecha }))
  const diaDe = (key: string) =>
    morfocicloCalendario
      ? planCT.dias_calendario?.[key as keyof NonNullable<PlanCT['dias_calendario']>]
      : planCT.dias?.[key as keyof NonNullable<PlanCT['dias']>]

  const avisos = derivarAvisos({
    partidoId: micro.partido_id,
    esperaPartido: modoPartido === 'oficial',
    partidoVinculado: hasLinkedMatch,
    conPlanRival,
    informeConContenido,
    estadoPlan,
    dias: slots
      .filter((s) => s.editable)
      .map((s) => {
        const dia = diaDe(s.key)
        return {
          key: s.key,
          etiqueta: s.etiqueta,
          entrena: diaEntrena(dia),
          conObjetivo: Boolean(dia?.objetivo_dia?.trim()),
          conSesion: Boolean(sesionDelDia(s, sesiones)),
          hrefSesion: hrefNuevaSesion(microcicloId, s),
        }
      }),
    vuelvenEstaSemana: disponibilidad.vuelvenEstaSemana,
    apercibidos: disponibilidad.apercibidos,
    sancionados: disponibilidad.sancionados,
    reflexion: data.reflexion_partido_anterior ?? null,
  })

  // ============ Cabecera ============
  const [nuevaIdea, setNuevaIdea] = useState('')
  const [ideaAbierta, setIdeaAbierta] = useState(false)
  const [ajustes, setAjustes] = useState(false)
  const ideas = planCT.objetivos_semana ?? []
  const rivalNombre = linkedRival?.nombre_corto || linkedRival?.nombre || ''
  const partidoHref = micro.partido_id ? `/partidos?match=${micro.partido_id}` : undefined
  const localiaTexto = micro.partidos?.localia === 'local' ? 'Local' : micro.partidos?.localia === 'visitante' ? 'Visitante' : ''
  const partidoFecha = micro.partidos?.fecha ? formatDateShort(micro.partidos.fecha.slice(0, 10)) : ''

  const anadirIdea = () => {
    const next = anadirIdeaClave(ideas, nuevaIdea)
    if (next !== ideas) updatePlanCT({ objetivos_semana: next })
    setNuevaIdea('')
  }

  const handleTipoChange = (v: TipoMicrociclo) => {
    if (v === 'pretemporada') {
      updatePlanCT({ ...defaultPlanForFase('pretemporada'), tipo_microciclo: 'pretemporada' })
    } else {
      updatePlanCT({
        tipo_microciclo: v,
        fase_temporada: pretemporada ? 'competicion' : planCT.fase_temporada ?? 'competicion',
        modo_partido: v === 'competicion' ? 'oficial' : planCT.modo_partido ?? 'oficial',
        auto_link_partido: true,
      })
    }
  }

  const sinPartidoTexto = pretemporada
    ? 'Pretemporada: semana solo de sesiones.'
    : modoPartido === 'none'
      ? 'Semana sin partido.'
      : 'Sin partido vinculado esta semana.'

  return (
    <div className="min-w-0 space-y-6">
      {/* ============ Cabecera ============ */}
      <section aria-label="Cabecera de la semana" className="cal-linea min-w-0 space-y-3 bg-card p-4">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-xl font-bold leading-tight">{titulo || 'Microciclo'}</h1>
            <span className="text-sm tabular-nums text-muted-foreground">{rangeLabel}</span>
            {estadoLabel && <span className="text-sm text-muted-foreground">· {estadoLabel}</span>}
            {hasLinkedMatch && rivalNombre ? (
              <Link
                href={partidoHref ?? '#'}
                onClick={(e) => {
                  if (!partidoHref && onOpenEdit) {
                    e.preventDefault()
                    onOpenEdit()
                  }
                }}
                className="inline-flex min-h-9 min-w-0 items-center gap-2 rounded-[var(--radius)] border-[1.5px] border-line px-2 text-sm transition-colors duration-rapido hover:border-foreground"
              >
                <TeamCrest src={linkedRival?.escudo_url} name={rivalNombre} size="sm" />
                <span className="truncate font-semibold">vs {rivalNombre}</span>
                {(partidoFecha || localiaTexto) && (
                  <span className="truncate text-xs text-muted-foreground">
                    {[partidoFecha, localiaTexto].filter(Boolean).join(' · ')}
                  </span>
                )}
              </Link>
            ) : (
              <span className="text-sm text-muted-foreground">{sinPartidoTexto}</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SaveIndicator status={saveStatus} />
            {acciones}
            <Button variant="outline" size="sm" className="gap-1" onClick={() => setAjustes(true)}>
              <Settings2 className="h-4 w-4" strokeWidth={1.5} />
              Ajustes
            </Button>
          </div>
        </div>

        <PartidosSemana
          principal={hasLinkedMatch && micro.partidos ? ({ ...(micro.partidos as unknown as PartidoSemana), id: micro.partido_id ?? '' }) : null}
          extras={extras}
          extraIds={extraIds}
          sugeridos={sugeridos}
          onChange={(ids) => updatePlanCT({ partidos_extra: ids })}
        />

        <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
          <div className="min-w-0 space-y-1.5">
            <p className="cal-rotulo text-muted-foreground">Objetivos de la semana</p>
            {ideas.length > 0 && (
              <ul className="space-y-1.5">
                {ideas.map((idea, i) => (
                  <li
                    key={`${idea}-${i}`}
                    className="flex min-h-11 items-start gap-2 rounded-[var(--radius)] border-[1.5px] border-foreground px-2.5 py-1.5 text-sm"
                  >
                    <span className="min-w-0 flex-1 break-words leading-snug">{idea}</span>
                    <button
                      type="button"
                      aria-label={`Quitar el objetivo ${idea}`}
                      onClick={() => updatePlanCT({ objetivos_semana: ideas.filter((_, idx) => idx !== i) })}
                      className="objetivo-44 -my-1.5 -mr-2 text-muted-foreground hover:text-destructive"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <input
              type="text"
              value={nuevaIdea}
              onChange={(e) => setNuevaIdea(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  anadirIdea()
                }
              }}
              onBlur={() => nuevaIdea.trim() && anadirIdea()}
              placeholder={ideas.length ? 'Añadir otro objetivo y Enter' : 'Añade un objetivo y Enter'}
              aria-label="Añadir objetivo de la semana"
              className={`${CAMPO} h-10 w-full px-2.5 text-sm`}
            />
          </div>
          <div className="min-w-0 space-y-1.5">
            <label htmlFor="olfato-ct" className="cal-rotulo block text-muted-foreground">Olfato del cuerpo técnico</label>
            <textarea
              id="olfato-ct"
              rows={4}
              value={planCT.olfato_ct ?? ''}
              onChange={(e) => updatePlanCT({ olfato_ct: e.target.value })}
              placeholder="La sensación del cuerpo técnico sobre la semana: el grupo, el rival, qué vigilar"
              className={`${CAMPO} block w-full resize-y px-2.5 py-2 text-sm leading-snug`}
            />
          </div>
        </div>
      </section>

      {/* ============ Avisos ============ */}
      <AvisosSemana avisos={avisos} onEditarPartido={onOpenEdit} />

      {/* ============ Días ============ */}
      <MorfocicloGrid
        mode={morfocicloCalendario ? 'calendario' : 'md'}
        slots={slots}
        dias={planCT.dias ?? {}}
        diasCalendario={planCT.dias_calendario ?? {}}
        onChange={(d) => updatePlanCT({ dias: d })}
        onChangeCalendario={(d) => updatePlanCT({ dias_calendario: d })}
        sesiones={sesiones}
        microcicloId={microcicloId}
        partidoTexto={rivalNombre ? `vs ${rivalNombre}${localiaTexto ? ` · ${localiaTexto}` : ''}` : 'Partido'}
        partidoHref={partidoHref}
      />

      {/* ============ Partido | Disponibilidad | Carga ============ */}
      <div className="grid min-w-0 grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <PartidoSemanaResumen
          rival={linkedRival}
          partido={micro.partidos}
          partidoId={micro.partido_id}
          racha={racha}
          scout={scout}
          plan={plan}
          estadoPlan={estadoPlan}
          conPlanRival={conPlanRival}
          cargando={cargandoRival}
          sinPartidoTexto={sinPartidoTexto}
          onVincular={onOpenEdit}
        />
        <DisponibilidadSemana resumen={disponibilidad} />
        <CargaSanciones filas={atencion} cargando={cargandoCargas} />
      </div>

      {/* ============ Ajustes de la semana ============ */}
      <Dialog open={ajustes} onOpenChange={setAjustes}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Ajustes de la semana</DialogTitle>
            <DialogDescription>Tipo de microciclo y relación con el partido.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <label className="block space-y-1.5 text-sm">
              <span className="font-medium">Tipo de microciclo</span>
              <select
                value={planCT.tipo_microciclo ?? ''}
                onChange={(e) => handleTipoChange(e.target.value as TipoMicrociclo)}
                className={`${CAMPO} h-10 w-full px-2`}
              >
                <option value="" disabled>Sin definir</option>
                {TIPO_MICROCICLO_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1.5 text-sm">
              <span className="font-medium">Partido</span>
              <select
                value={modoPartido}
                onChange={(e) => {
                  const v = e.target.value as ModoPartidoMicrociclo
                  updatePlanCT({
                    modo_partido: v,
                    auto_link_partido: v === 'oficial',
                    fase_temporada: (v === 'none' || pretemporada
                      ? 'pretemporada'
                      : planCT.fase_temporada ?? 'competicion') as FaseTemporada,
                  })
                }}
                className={`${CAMPO} h-10 w-full px-2`}
              >
                {MODO_PARTIDO_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </label>
          </div>
          <DialogFooter>
            {onOpenEdit && (
              <Button variant="outline" onClick={() => { setAjustes(false); onOpenEdit() }}>
                Cambiar partido
              </Button>
            )}
            <Button onClick={() => setAjustes(false)}>Hecho</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

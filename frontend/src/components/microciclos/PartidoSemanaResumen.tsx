'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ChevronDown, Link2 } from 'lucide-react'
import { TeamCrest } from '@/components/ui/team-crest'
import { SerieResultados } from '@/components/competicion/MarcaResultado'
import { cn } from '@/lib/utils'
import {
  ESTADO_PLAN_LABEL,
  puntosClaveInforme,
  resumenPlanLineas,
  type EstadoPlanPartido,
  type LetraRacha,
} from '@/lib/microcicloPartido'
import type { Partido, PlanPartidoData, Rival, RivalScoutData } from '@/types'

interface Props {
  rival?: Rival
  partido?: Partido | null
  partidoId?: string | null
  racha: LetraRacha[]
  scout: Partial<RivalScoutData> | null
  plan: Partial<PlanPartidoData> | null
  estadoPlan: EstadoPlanPartido | null
  /** El modo de la semana usa informe y plan. */
  conPlanRival: boolean
  cargando: boolean
  /** Texto si no hay partido (pretemporada, solo sesiones…). */
  sinPartidoTexto: string
  onVincular?: () => void
}

function fechaPartido(p?: Partido | null): string {
  if (!p?.fecha) return ''
  const d = new Date(`${p.fecha.slice(0, 10)}T12:00:00`)
  const f = d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })
  return p.hora ? `${f} · ${p.hora.slice(0, 5)}` : f
}

function localia(p?: Partido | null): string {
  if (!p?.localia) return ''
  return p.localia === 'local' ? 'Local' : p.localia === 'visitante' ? 'Visitante' : 'Neutral'
}

const BOTON =
  'inline-flex h-9 items-center justify-center rounded-[var(--radius)] border-[1.5px] border-line px-3 text-xs font-medium text-foreground transition-colors duration-rapido hover:border-foreground hover:bg-sunken focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring'

/** Tarjeta resumen del partido de la semana. Sin editores: enlaza a la vista del partido. */
export function PartidoSemanaResumen({
  rival,
  partido,
  partidoId,
  racha,
  scout,
  plan,
  estadoPlan,
  conPlanRival,
  cargando,
  sinPartidoTexto,
  onVincular,
}: Props) {
  const [abierto, setAbierto] = useState(false)
  const nombre = rival?.nombre_corto || rival?.nombre || ''

  if (!nombre && !partido) {
    return (
      <section aria-labelledby="partido-semana" className="cal-linea flex min-w-0 flex-col gap-3 bg-card p-4">
        <h2 id="partido-semana" className="cal-rotulo text-muted-foreground">Partido de la semana</h2>
        <p className="text-sm text-muted-foreground">{sinPartidoTexto}</p>
        {onVincular && (
          <button type="button" onClick={onVincular} className={cn(BOTON, 'gap-1.5 self-start')}>
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            Vincular partido
          </button>
        )}
      </section>
    )
  }

  const puntos = puntosClaveInforme(scout)
  const base = partidoId ? `/partidos?match=${partidoId}` : null
  const meta = [fechaPartido(partido), localia(partido), partido?.competicion].filter(Boolean).join(' · ')

  return (
    <section aria-labelledby="partido-semana" className="cal-linea flex min-w-0 flex-col gap-3 bg-card p-4">
      <h2 id="partido-semana" className="cal-rotulo text-muted-foreground">Partido de la semana</h2>

      <div className="flex min-w-0 items-center gap-3">
        <TeamCrest src={rival?.escudo_url} name={nombre || 'Rival'} size="md" />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{nombre || 'Rival por definir'}</p>
          {meta && <p className="truncate text-xs text-muted-foreground">{meta}</p>}
        </div>
      </div>

      <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 text-xs">
        <dt className="text-muted-foreground">Racha</dt>
        <dd>{racha.length ? <SerieResultados serie={racha} className="h-5 text-[11px]" /> : '—'}</dd>
        {conPlanRival && (
          <>
            <dt className="text-muted-foreground">Informe</dt>
            <dd className="min-w-0">
              {cargando ? '…' : puntos.tieneContenido ? (
                <ul className="space-y-0.5">
                  {puntos.sistema && <li className="truncate">Sistema {puntos.sistema}</li>}
                  {puntos.fortalezas.map((f) => (
                    <li key={`f-${f}`} className="truncate" title={f}>
                      <span aria-label="Fortaleza" className="font-semibold">+ </span>{f}
                    </li>
                  ))}
                  {puntos.debilidades.map((d) => (
                    <li key={`d-${d}`} className="truncate" title={d}>
                      <span aria-label="Debilidad" className="font-semibold">− </span>{d}
                    </li>
                  ))}
                </ul>
              ) : (
                <span className="text-destructive">Sin informe</span>
              )}
            </dd>
            <dt className="text-muted-foreground">Plan</dt>
            <dd className={cn(estadoPlan === 'vacio' && 'text-destructive', estadoPlan === 'listo' && 'font-semibold')}>
              {cargando || !estadoPlan ? '…' : ESTADO_PLAN_LABEL[estadoPlan]}
            </dd>
          </>
        )}
      </dl>

      {conPlanRival && (
        <div className="mt-auto flex flex-wrap gap-2">
          {base ? (
            <>
              <Link href={`${base}&tab=informe-rival`} className={BOTON}>Ver informe</Link>
              <Link href={`${base}&tab=plan-partido`} className={BOTON}>Ver plan</Link>
            </>
          ) : (
            onVincular && (
              <button type="button" onClick={onVincular} className={BOTON}>Vincular partido</button>
            )
          )}
          <button
            type="button"
            aria-expanded={abierto}
            onClick={() => setAbierto((v) => !v)}
            className={cn(BOTON, 'gap-1 border-transparent')}
          >
            Ver resumen
            <ChevronDown className={cn('h-3.5 w-3.5 transition-transform duration-base', abierto && 'rotate-180')} aria-hidden="true" />
          </button>
        </div>
      )}

      {conPlanRival && abierto && <ResumenLectura scout={scout} plan={plan} />}
    </section>
  )
}

function ResumenLectura({ scout, plan }: { scout: Partial<RivalScoutData> | null; plan: Partial<PlanPartidoData> | null }) {
  const p = puntosClaveInforme(scout, 4)
  const lineas = resumenPlanLineas(plan)
  const estilo = scout?.estrategia?.actitud_estilo || scout?.anotaciones || ''
  return (
    <div className="space-y-3 border-t-[1.5px] border-line pt-3 text-xs">
      <div className="space-y-1">
        <p className="font-semibold">Informe del rival</p>
        {!p.tieneContenido && !estilo ? (
          <p className="text-muted-foreground">Sin informe.</p>
        ) : (
          <ul className="space-y-0.5">
            {p.sistema && <li>Sistema {p.sistema}</li>}
            {estilo && <li className="line-clamp-2">{estilo}</li>}
            {p.fortalezas.map((f) => <li key={`rf-${f}`}>+ {f}</li>)}
            {p.debilidades.map((d) => <li key={`rd-${d}`}>− {d}</li>)}
          </ul>
        )}
      </div>
      <div className="space-y-1">
        <p className="font-semibold">Plan de partido</p>
        {lineas.length === 0 ? (
          <p className="text-muted-foreground">Sin plan.</p>
        ) : (
          <ul className="space-y-0.5">
            {lineas.map((l) => (
              <li key={l.fase}>
                <span className="text-muted-foreground">{l.fase}: </span>
                {l.texto}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

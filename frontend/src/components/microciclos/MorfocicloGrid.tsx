'use client'

import Link from 'next/link'
import { Plus, X } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { METODOLOGIAS_EJERCICIO } from '@/lib/metodologiaEjercicios'
import {
  TIPOS_TRABAJO_FIJOS,
  TIPO_TRABAJO_EXTRA,
  alternarTipo,
  conCampos,
  conEntrena,
  diaEntrena,
  hrefNuevaSesion,
  sesionDelDia,
  tiposDelDia,
  type DiaSemanaSlot,
  type SesionLigera,
} from '@/lib/microcicloDias'
import type { DiaCalendarioKey, DiaMorfociclo, MatchDay } from '@/types'

interface MorfocicloGridProps {
  mode?: 'md' | 'calendario'
  slots: DiaSemanaSlot[]
  dias: Partial<Record<MatchDay, DiaMorfociclo>>
  diasCalendario?: Partial<Record<DiaCalendarioKey, DiaMorfociclo>>
  onChange: (dias: Partial<Record<MatchDay, DiaMorfociclo>>) => void
  onChangeCalendario?: (dias: Partial<Record<DiaCalendarioKey, DiaMorfociclo>>) => void
  sesiones?: SesionLigera[]
  microcicloId: string
  /** Texto del día de partido (rival, localía). */
  partidoTexto?: string
  partidoHref?: string
}

function fechaCorta(iso: string | null, conDiaSemana: boolean): string {
  if (!iso) return ''
  const d = new Date(`${iso}T12:00:00`)
  return d.toLocaleDateString('es-ES', conDiaSemana ? { weekday: 'short', day: 'numeric' } : { day: 'numeric', month: 'short' })
}

const CHIP =
  'inline-flex h-7 min-w-0 items-center justify-center rounded-[var(--radius)] border-[1.5px] px-1 text-[11px] max-md:h-11 max-md:text-sm transition-colors duration-rapido focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring'

function DiaCompacto({
  slot,
  dia,
  sesion,
  microcicloId,
  onUpdate,
}: {
  slot: DiaSemanaSlot
  dia: DiaMorfociclo | undefined
  sesion?: SesionLigera
  microcicloId: string
  onUpdate: (dia: DiaMorfociclo) => void
}) {
  const entrena = diaEntrena(dia)
  const tipos = tiposDelDia(dia)
  const conCognitivo = tipos.includes('cognitivo')
  const fecha = fechaCorta(slot.fecha, slot.modo === 'md')

  return (
    <article
      id={`dia-${slot.key}`}
      aria-label={`${slot.etiqueta} ${fecha}`}
      className={cn(
        'cal-linea flex min-w-0 scroll-mt-24 flex-col gap-2 bg-card p-3',
        slot.esPartido && 'border-foreground',
      )}
    >
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold tabular-nums leading-tight">{slot.etiqueta}</p>
          <p className="truncate text-xs text-muted-foreground">
            {fecha}
            {slot.esPartido ? ' · partido' : ''}
          </p>
        </div>
        <label className="flex shrink-0 items-center gap-1.5 text-[11px] text-muted-foreground max-md:min-h-11 max-md:min-w-11 max-md:justify-end" title="Entrena">
          <span className="sr-only">Entrena</span>
          <Switch
            checked={entrena}
            onCheckedChange={(v) => onUpdate(conEntrena(dia, v))}
            aria-label={`Entrena ${slot.etiqueta}`}
          />
        </label>
      </header>

      {(slot.partidos ?? []).length > 0 && (
        <div className="flex flex-col gap-1">
          {(slot.partidos ?? []).map((pt, i) =>
            pt.href ? (
              <Link key={i} href={pt.href} className="block rounded-[var(--radius)] border-[1.5px] border-foreground bg-sunken px-1.5 py-1 text-[11px] font-semibold leading-tight break-words hover:bg-card">
                ⚽ {pt.texto}
              </Link>
            ) : (
              <span key={i} className="block rounded-[var(--radius)] border-[1.5px] border-foreground bg-sunken px-1.5 py-1 text-[11px] font-semibold leading-tight break-words">⚽ {pt.texto}</span>
            ),
          )}
        </div>
      )}

      {entrena ? (
        <div className="flex flex-1 flex-col gap-2">
          <div className="grid grid-cols-2 gap-1 max-md:grid-cols-3 max-md:gap-2" role="group" aria-label="Tipo de trabajo">
            {TIPOS_TRABAJO_FIJOS.map((t) => {
              const on = tipos.includes(t.value)
              return (
                <button
                  key={t.value}
                  type="button"
                  aria-pressed={on}
                  title={t.label}
                  onClick={() => onUpdate(alternarTipo(dia, t.value))}
                  className={cn(
                    CHIP,
                    on
                      ? 'border-foreground bg-sunken font-semibold text-foreground'
                      : 'border-line text-muted-foreground hover:border-foreground hover:text-foreground',
                  )}
                >
                  <span className="truncate">{t.label}</span>
                </button>
              )
            })}
            {conCognitivo ? (
              <button
                type="button"
                aria-pressed
                title="Quitar cognitivo"
                onClick={() => onUpdate(alternarTipo(dia, 'cognitivo'))}
                className={cn(CHIP, 'col-span-2 max-md:col-span-2 gap-1 border-foreground bg-sunken font-semibold text-foreground')}
              >
                {TIPO_TRABAJO_EXTRA.label}
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                title="Añadir cognitivo"
                onClick={() => onUpdate(alternarTipo(dia, 'cognitivo'))}
                className={cn(CHIP, 'col-span-2 h-6 max-md:h-11 gap-1 border-dashed border-line text-muted-foreground hover:text-foreground')}
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                {TIPO_TRABAJO_EXTRA.label}
              </button>
            )}
          </div>

          <select
            value={dia?.metodologia ?? ''}
            onChange={(e) => onUpdate(conCampos(dia, { metodologia: e.target.value || undefined }))}
            aria-label={`Metodología ${slot.etiqueta}`}
            className="h-8 max-md:h-11 max-md:text-base w-full min-w-0 rounded-[var(--radius)] border-[1.5px] border-line bg-card px-1.5 text-xs text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
          >
            <option value="">Metodología…</option>
            {METODOLOGIAS_EJERCICIO.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
            {dia?.metodologia && !METODOLOGIAS_EJERCICIO.some((m) => m.value === dia.metodologia) && (
              <option value={dia.metodologia}>{dia.metodologia}</option>
            )}
          </select>

          <input
            type="text"
            value={dia?.objetivo_dia ?? ''}
            onChange={(e) => onUpdate(conCampos(dia, { objetivo_dia: e.target.value }))}
            placeholder="Objetivo del día"
            aria-label={`Objetivo ${slot.etiqueta}`}
            title={dia?.objetivo_dia || undefined}
            className="h-8 max-md:h-11 max-md:text-base w-full min-w-0 rounded-[var(--radius)] border-[1.5px] border-line bg-card px-2 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
          />

          <div className="mt-auto">
            {sesion ? (
              <Link
                href={`/sesiones/${sesion.id}`}
                title={sesion.titulo}
                className="flex items-center truncate text-xs font-medium text-foreground underline underline-offset-2 hover:no-underline max-md:min-h-11 max-md:text-sm"
              >
                {sesion.titulo || 'Sesión'}
              </Link>
            ) : (
              <Link
                href={hrefNuevaSesion(microcicloId, slot)}
                className="flex h-7 max-md:h-11 max-md:text-sm items-center justify-center gap-1 rounded-[var(--radius)] border-[1.5px] border-dashed border-line text-xs text-muted-foreground transition-colors duration-rapido hover:border-foreground hover:text-foreground"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                Sesión
              </Link>
            )}
          </div>
        </div>
      ) : (
        <p className="flex flex-1 items-center justify-center py-2 text-xs text-muted-foreground">Descanso</p>
      )}
    </article>
  )
}

function DiaPartido({ slot, texto, href }: { slot: DiaSemanaSlot; texto?: string; href?: string }) {
  const contenido = (
    <>
      <p className="text-sm font-semibold leading-tight">MD <span className="font-normal text-muted-foreground max-md:ml-1 md:hidden">· {fechaCorta(slot.fecha, true)}</span></p>
      <p className="text-xs text-muted-foreground max-md:hidden">{fechaCorta(slot.fecha, true)}</p>
      <p className="mt-2 line-clamp-3 text-sm font-semibold text-foreground max-md:mt-1">{texto || 'Partido'}</p>
    </>
  )
  const clase =
    'cal-linea flex min-w-0 flex-col border-foreground bg-sunken p-3 transition-colors duration-rapido'
  return href ? (
    <Link id="dia-MD" href={href} className={cn(clase, 'hover:bg-card')}>{contenido}</Link>
  ) : (
    <div id="dia-MD" className={clase}>{contenido}</div>
  )
}

/** Franja de días de la semana: entrena, tipo, metodología, objetivo y sesión. */
export function MorfocicloGrid({
  mode = 'md',
  slots,
  dias,
  diasCalendario = {},
  onChange,
  onChangeCalendario,
  sesiones = [],
  microcicloId,
  partidoTexto,
  partidoHref,
}: MorfocicloGridProps) {
  const cols = slots.length >= 7 ? 'lg:grid-cols-7' : 'lg:grid-cols-6'
  return (
    <section aria-label="Días de la semana" className="min-w-0">
      <div className={cn('grid grid-cols-1 gap-3 sm:grid-cols-3', cols)}>
        {slots.map((slot) => {
          if (!slot.editable) {
            return <DiaPartido key={slot.key} slot={slot} texto={partidoTexto} href={partidoHref} />
          }
          if (mode === 'calendario') {
            const key = slot.key as DiaCalendarioKey
            return (
              <DiaCompacto
                key={key}
                slot={slot}
                dia={diasCalendario[key]}
                sesion={sesionDelDia(slot, sesiones)}
                microcicloId={microcicloId}
                onUpdate={(d) => onChangeCalendario?.({ ...diasCalendario, [key]: d })}
              />
            )
          }
          const md = slot.key as MatchDay
          return (
            <DiaCompacto
              key={md}
              slot={slot}
              dia={dias[md]}
              sesion={sesionDelDia(slot, sesiones)}
              microcicloId={microcicloId}
              onUpdate={(d) => onChange({ ...dias, [md]: d })}
            />
          )
        })}
      </div>
    </section>
  )
}

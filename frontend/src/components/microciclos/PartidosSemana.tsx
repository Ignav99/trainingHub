'use client'

import Link from 'next/link'
import { Plus, X } from 'lucide-react'
import { TeamCrest } from '@/components/ui/team-crest'
import { conId, rivalDe, sinId, type PartidoSemana } from '@/lib/partidosSemana'

interface Props {
  /** Partido principal ya enlazado (se cambia desde Ajustes). */
  principal?: PartidoSemana | null
  extras: PartidoSemana[]
  extraIds: string[]
  /** Partidos del equipo en estas fechas que aún no están vinculados. */
  sugeridos: PartidoSemana[]
  onChange: (ids: string[]) => void
}

function etiqueta(p: PartidoSemana): string {
  const d = new Date(`${String(p.fecha).slice(0, 10)}T12:00:00`)
  const f = d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' }).replace(/\./g, '')
  return `${f}${p.hora ? ` ${String(p.hora).slice(0, 5)}` : ''}`
}

function Chip({ p, principal, onQuitar }: { p: PartidoSemana; principal?: boolean; onQuitar?: () => void }) {
  const r = p.rival ?? p.rivales
  return (
    <span className="inline-flex min-h-9 max-w-full items-center gap-2 rounded-[var(--radius)] border-[1.5px] border-foreground px-2 text-sm">
      <TeamCrest src={r?.escudo_url} name={rivalDe(p)} size="sm" />
      <Link href={`/partidos?match=${p.id}`} className="min-w-0 truncate font-semibold hover:underline">
        vs {rivalDe(p)}
      </Link>
      <span className="whitespace-nowrap text-xs text-muted-foreground">{etiqueta(p)}</span>
      {principal && <span className="cal-rotulo text-muted-foreground">principal</span>}
      {onQuitar && (
        <button
          type="button"
          onClick={onQuitar}
          aria-label={`Quitar el partido contra ${rivalDe(p)} de esta semana`}
          className="objetivo-44 -mr-2 text-muted-foreground hover:text-destructive"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </span>
  )
}

/** Partidos de la semana: el principal y los que se vinculan además (p. ej. miércoles y domingo). */
export function PartidosSemana({ principal, extras, extraIds, sugeridos, onChange }: Props) {
  return (
    <div className="min-w-0 space-y-1.5" data-testid="partidos-semana">
      <p className="cal-rotulo text-muted-foreground">Partidos de la semana</p>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {principal && <Chip p={principal} principal />}
        {extras.map((p) => (
          <Chip key={p.id} p={p} onQuitar={() => onChange(sinId(extraIds, p.id))} />
        ))}
        {sugeridos.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onChange(conId(extraIds, p.id))}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius)] border-[1.5px] border-dashed border-line px-2 text-sm text-muted-foreground transition-colors duration-rapido hover:border-foreground hover:text-foreground"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Añadir vs {rivalDe(p)} · {etiqueta(p)}
          </button>
        ))}
        {sugeridos.length === 0 && (
          <Link
            href="/partidos/nuevo"
            className="inline-flex min-h-9 items-center gap-1.5 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            ¿Otro partido esta semana? Créalo en Partidos y aparecerá aquí
          </Link>
        )}
      </div>
    </div>
  )
}

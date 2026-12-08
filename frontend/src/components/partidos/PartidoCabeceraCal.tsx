'use client'

import Link from 'next/link'
import { Pencil, Trash2, Watch } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Localia } from '@/components/ui/localia'
import { TeamCrest } from '@/components/ui/team-crest'
import type { Partido } from '@/types'

interface PartidoCabeceraCalProps {
  partido: Partido
  esAmistoso?: boolean
  onEdit: () => void
  onDelete: () => void
}

/** Cabecera del partido elegido en Cal: datos a la izquierda, acciones a la derecha. */
export function PartidoCabeceraCal({ partido, esAmistoso, onEdit, onDelete }: PartidoCabeceraCalProps) {
  const rival = (partido as Partido & { rival?: { nombre?: string; escudo_url?: string | null } }).rival
  const nombre = rival?.nombre || 'Rival'
  const fecha = new Date(partido.fecha).toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  const fechaCorta = new Date(partido.fecha)
    .toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })
    .replace(/[,.]/g, '')
  const jugado = partido.goles_favor != null && partido.goles_contra != null
  const rotulo = [partido.competicion, partido.jornada ? `Jornada ${partido.jornada}` : null].filter(Boolean).join(' · ')

  return (
    <section className="cal-linea bg-card mb-4 max-md:mb-3 grid grid-cols-1 lg:grid-cols-carriles" aria-label="Partido">
      <div className="min-w-0 p-4 max-md:px-3 max-md:pb-3 max-md:pt-3 sm:p-5 lg:col-span-3">
        {rotulo && <p className="cal-rotulo text-muted-foreground">{rotulo}</p>}
        <div className="mt-2 flex items-center justify-between gap-4 max-md:mt-1 max-md:gap-3">
          <h2 className="cal-titulo flex min-w-0 items-center gap-2 text-2xl text-foreground max-md:text-xl sm:text-3xl">
            {rival?.escudo_url && <TeamCrest src={rival.escudo_url} name={nombre} size="md" />}
            <span className="min-w-0 truncate">{nombre}</span>
            <Localia valor={partido.localia} conTexto className="text-sm font-semibold max-md:hidden" />
          </h2>
          {jugado && (
            <p className="cal-titulo flex-none text-3xl tabular-nums text-foreground sm:text-4xl" aria-label="Marcador">
              {partido.goles_favor}-{partido.goles_contra}
            </p>
          )}
        </div>
        <p className="mt-2 text-sm tabular-nums text-foreground max-md:mt-1 max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-2">
          <span className="first-letter:uppercase max-md:hidden">{fecha}</span>
          <span className="first-letter:uppercase md:hidden">{fechaCorta}</span>
          {partido.hora && <span><span className="max-md:hidden">, </span>{partido.hora.slice(0, 5)}</span>}
          <Localia valor={partido.localia} conTexto className="text-sm font-semibold md:hidden" />
        </p>
        {esAmistoso && (
          <p className="mt-2 text-xs text-muted-foreground">
            No cuenta para resultados ni estadísticas de competición. Sí se pueden consultar minutos y lo ocurrido.
          </p>
        )}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-border p-4 max-md:flex-nowrap max-md:p-3 sm:p-5 lg:col-span-2 lg:justify-end lg:border-l lg:border-t-0">
        <Button asChild className="min-h-10 max-md:h-11 max-md:flex-1">
          <Link href={`/anotador/${partido.id}`} className="inline-flex items-center">
            <Watch className="mr-2 h-4 w-4" />
            Anotar en campo
          </Link>
        </Button>
        <Button variant="outline" size="icon" className="h-10 w-10 max-md:h-11 max-md:w-11 flex-none" onClick={onEdit} aria-label="Editar partido">
          <Pencil className="h-4 w-4" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          className="h-10 w-10 flex-none text-destructive max-md:h-11 max-md:w-11"
          onClick={onDelete}
          aria-label="Borrar partido"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </section>
  )
}

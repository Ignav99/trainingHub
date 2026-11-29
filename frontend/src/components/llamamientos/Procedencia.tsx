'use client'

import { TeamCrest } from '@/components/ui/team-crest'
import { useClubStore } from '@/stores/clubStore'
import { cn } from '@/lib/utils'

interface Props {
  equipo: { nombre: string | null; categoria?: string | null } | null | undefined
  className?: string
}

/** Todos los equipos comparten el escudo del club: se pinta ese escudo y el nombre del equipo. */
export function Procedencia({ equipo, className }: Props) {
  const logo = useClubStore((s) => s.theme.logoUrl)
  const nombre = equipo?.nombre || 'Otro equipo'
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1 text-xs text-muted-foreground', className)} title={`Procede de ${nombre}`}>
      {logo ? <TeamCrest src={logo} name={nombre} size="sm" className="h-4 w-4 rounded-none" /> : null}
      <span className="truncate">{nombre}</span>
    </span>
  )
}

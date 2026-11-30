'use client'

import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { InvitadoExterno } from '@/types'

interface Props {
  invitados: InvitadoExterno[]
  /** Id del invitado que se está quitando (deshabilita su botón). */
  quitando?: string | null
  onQuitar: (id: string) => void
  className?: string
}

/**
 * Invitados externos de la sesión: solo un nombre, sin ficha ni enlace. Insignia rectangular
 * "Invitado" (Cal) y botón para quitarlo. No cuentan como jugadores del club.
 */
export function InvitadosExternosLista({ invitados, quitando = null, onQuitar, className }: Props) {
  if (invitados.length === 0) return null
  return (
    <section aria-label="Invitados de la sesión" className={className}>
      <h4 className="cal-rotulo mb-1 border-b-[1.5px] border-line pb-1 text-muted-foreground">
        Invitados ({invitados.length})
      </h4>
      <ul className="divide-y divide-border">
        {invitados.map((i) => (
          <li key={i.id} className="flex min-h-[44px] flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
            <div className="min-w-0 flex-1 basis-40">
              <p className="truncate text-sm font-semibold leading-tight">{i.nombre}</p>
              {i.posicion ? <p className="cal-rotulo truncate text-xs text-muted-foreground">{i.posicion}</p> : null}
            </div>
            <span className="inline-flex flex-none items-center rounded-none border-[1.5px] border-line px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Invitado
            </span>
            <button
              type="button"
              onClick={() => onQuitar(i.id)}
              disabled={quitando === i.id}
              title="Quitar invitado"
              className={cn(
                'inline-flex h-8 w-8 flex-none items-center justify-center rounded-[var(--radius)] text-muted-foreground transition-colors duration-rapido',
                'hover:bg-sunken hover:text-destructive focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50'
              )}
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">Quitar a {i.nombre} de la sesión</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

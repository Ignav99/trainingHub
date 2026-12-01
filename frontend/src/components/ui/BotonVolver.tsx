'use client'

import { useRouter } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { decidirVolver } from '@/lib/volver'

interface Props {
  /** Destino si no hay historial propio al que volver. */
  href?: string
  /** Texto breve junto a la flecha, p. ej. "Plantilla". */
  etiqueta?: string
  className?: string
}

/** Flecha de volver, discreta: retrocede si venimos del sitio; si no, va a `href`. */
export function BotonVolver({ href = '/plantilla', etiqueta, className }: Props) {
  const router = useRouter()

  const volver = () => {
    const decision = decidirVolver({
      referrer: document.referrer,
      origen: window.location.origin,
      longitudHistorial: window.history.length,
    })
    if (decision === 'atras') router.back()
    else router.push(href)
  }

  return (
    <button
      type="button"
      onClick={volver}
      aria-label="Volver"
      className={`-ml-2 inline-flex min-h-11 items-center gap-1 rounded-[var(--radius)] px-2 text-sm text-muted-foreground transition-colors hover:bg-sunken hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary lg:min-h-9 ${className ?? ''}`}
    >
      <ChevronLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
      {etiqueta && <span>{etiqueta}</span>}
    </button>
  )
}

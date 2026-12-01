'use client'

import { useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, AlertCircle, Info, Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { avisosVisibles, type Aviso } from '@/lib/microcicloAvisos'

const TONO = {
  alerta: { icon: AlertTriangle, clase: 'border-destructive text-destructive', nombre: 'Alerta' },
  aviso: { icon: AlertCircle, clase: 'border-warning text-foreground', nombre: 'Aviso' },
  info: { icon: Info, clase: 'border-line text-foreground', nombre: 'Info' },
} as const

const PIEZA =
  'inline-flex h-9 min-w-0 max-w-full items-center gap-1.5 rounded-[var(--radius)] border-[1.5px] bg-card px-2.5 text-xs font-medium transition-colors duration-rapido hover:bg-sunken focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring'

function PiezaAviso({ aviso, onEditarPartido }: { aviso: Aviso; onEditarPartido?: () => void }) {
  const t = TONO[aviso.tono]
  const Icon = t.icon
  const contenido = (
    <>
      <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-label={t.nombre} />
      <span className="shrink-0">{aviso.texto}</span>
      {aviso.detalle && <span className="min-w-0 truncate font-normal text-muted-foreground">: {aviso.detalle}</span>}
    </>
  )
  const clase = cn(PIEZA, t.clase, aviso.detalle && 'sm:max-w-[32rem]')
  if (aviso.href) {
    return (
      <Link href={aviso.href} className={clase} title={aviso.detalle || aviso.texto}>
        {contenido}
      </Link>
    )
  }
  if (aviso.accion === 'editar_partido' && onEditarPartido) {
    return (
      <button type="button" onClick={onEditarPartido} className={clase}>
        {contenido}
      </button>
    )
  }
  return <span className={clase}>{contenido}</span>
}

/** Franja de avisos de la semana: máximo cuatro a la vista y el resto tras +N. */
export function AvisosSemana({ avisos, onEditarPartido }: { avisos: Aviso[]; onEditarPartido?: () => void }) {
  const [todos, setTodos] = useState(false)
  if (avisos.length === 0) {
    return (
      <p className="flex h-9 items-center gap-1.5 text-xs text-muted-foreground">
        <Check className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
        Sin avisos esta semana.
      </p>
    )
  }
  const { visibles, ocultos } = avisosVisibles(avisos)
  const lista = todos ? avisos : visibles
  return (
    <ul aria-label="Avisos de la semana" className="flex min-w-0 flex-wrap gap-2">
      {lista.map((a) => (
        <li key={a.id} className="min-w-0 max-w-full">
          <PiezaAviso aviso={a} onEditarPartido={onEditarPartido} />
        </li>
      ))}
      {ocultos.length > 0 && (
        <li>
          <button
            type="button"
            aria-expanded={todos}
            onClick={() => setTodos((v) => !v)}
            className={cn(PIEZA, 'border-line text-foreground')}
          >
            {todos ? 'Menos' : `+${ocultos.length}`}
          </button>
        </li>
      )}
    </ul>
  )
}

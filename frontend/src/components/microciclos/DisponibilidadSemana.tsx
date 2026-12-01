'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Ficha } from '@/components/ui/ficha'
import { cn } from '@/lib/utils'
import { FASE_VUELTA_LABEL, type FilaBaja, type ResumenDisponibilidad } from '@/lib/microcicloAtencion'

const MAX_FILAS = 6

function fechaCorta(iso: string | null): string {
  if (!iso) return ''
  return new Date(`${iso}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })
}

function Contador({ valor, rotulo, alerta }: { valor: number; rotulo: string; alerta?: boolean }) {
  return (
    <div className="min-w-0">
      <p className={cn('text-xl font-bold tabular-nums leading-none', alerta && valor > 0 && 'text-destructive')}>{valor}</p>
      <p className="mt-1 truncate text-[11px] text-muted-foreground">{rotulo}</p>
    </div>
  )
}

function Fila({ j, otro }: { j: FilaBaja; otro?: boolean }) {
  const nombre = `${j.nombre} ${j.apellidos}`.trim()
  const detalle = otro
    ? j.motivo
    : [j.fase ? FASE_VUELTA_LABEL[j.fase] : j.motivo || 'Lesión', j.vuelta ? `vuelve ${fechaCorta(j.vuelta)}` : 'sin fecha']
        .filter(Boolean)
        .join(' · ')
  return (
    <li>
      <Link href={`/plantilla/${j.id}`} className="flex min-h-10 items-center gap-2.5 py-1 hover:bg-sunken">
        <Ficha size="sm" dorsal={j.dorsal ?? undefined} fotoUrl={j.foto_url} estado={otro ? 'duda' : 'baja'} label={nombre} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">{nombre || 'Jugador'}</span>
          <span className={cn('block truncate text-xs text-muted-foreground', j.vuelveEstaSemana && 'font-semibold text-foreground')}>
            {detalle}
          </span>
        </span>
      </Link>
    </li>
  )
}

/** Disponibilidad compacta: contadores + bajas con vuelta estimada + otros no disponibles. */
export function DisponibilidadSemana({ resumen }: { resumen: ResumenDisponibilidad }) {
  const [todos, setTodos] = useState(false)
  const filas = resumen.lesionados.map((j) => ({ j, otro: false })).concat(resumen.otros.map((j) => ({ j, otro: true })))
  const visibles = todos ? filas : filas.slice(0, MAX_FILAS)

  return (
    <section id="disponibilidad" aria-labelledby="disp-titulo" className="cal-linea flex min-w-0 scroll-mt-24 flex-col gap-3 bg-card p-4">
      <h2 id="disp-titulo" className="cal-rotulo text-muted-foreground">Disponibilidad</h2>
      <div className="grid grid-cols-4 gap-2">
        <Contador valor={resumen.disponibles} rotulo="Disponibles" />
        <Contador valor={resumen.enTratamiento} rotulo="Tratamiento" alerta />
        <Contador valor={resumen.apercibidos} rotulo="Apercibidos" />
        <Contador valor={resumen.sancionados} rotulo="Sancionados" alerta />
      </div>
      {filas.length === 0 ? (
        <p className="text-xs text-muted-foreground">Toda la plantilla disponible.</p>
      ) : (
        <ul className="divide-y divide-border">
          {visibles.map(({ j, otro }) => <Fila key={j.id} j={j} otro={otro} />)}
        </ul>
      )}
      {filas.length > MAX_FILAS && (
        <button
          type="button"
          onClick={() => setTodos((v) => !v)}
          className="self-start text-xs font-medium underline underline-offset-2 hover:no-underline"
        >
          {todos ? 'Ver menos' : `Ver todos (${filas.length})`}
        </button>
      )}
    </section>
  )
}

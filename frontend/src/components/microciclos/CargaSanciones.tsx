'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Ficha, type FichaEstado } from '@/components/ui/ficha'
import { cn } from '@/lib/utils'
import { MOTIVO_ATENCION_LABEL, type FilaAtencion } from '@/lib/microcicloAtencion'

const MAX_FILAS = 6

function estadoFicha(f: FilaAtencion): FichaEstado {
  const tipos = f.motivos.map((m) => m.tipo)
  if (tipos.includes('sancionado')) return 'sancionado'
  if (tipos.includes('apercibido')) return 'duda'
  return 'disponible'
}

/** Solo quien merece atención: carga crítica o alta, sancionados y apercibidos. */
export function CargaSanciones({ filas, cargando }: { filas: FilaAtencion[]; cargando: boolean }) {
  const [todos, setTodos] = useState(false)
  const visibles = todos ? filas : filas.slice(0, MAX_FILAS)
  return (
    <section id="carga-sanciones" aria-labelledby="carga-titulo" className="cal-linea flex min-w-0 scroll-mt-24 flex-col gap-3 bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 id="carga-titulo" className="cal-rotulo text-muted-foreground">Carga y sanciones</h2>
        <Link href="/rpe" className="text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground">
          Ver cargas
        </Link>
      </div>
      {filas.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {cargando ? 'Cargando…' : 'Nadie con carga alta, sancionado ni apercibido.'}
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {visibles.map((f) => {
            const nombre = `${f.nombre} ${f.apellidos}`.trim() || 'Jugador'
            return (
              <li key={f.id}>
                <Link href={`/plantilla/${f.id}`} className="flex min-h-10 items-center gap-2.5 py-1 hover:bg-sunken">
                  <Ficha size="sm" dorsal={f.dorsal ?? undefined} fotoUrl={f.foto_url} estado={estadoFicha(f)} label={nombre} />
                  <span className="min-w-0 flex-1 truncate text-sm">{nombre}</span>
                  <span className="flex shrink-0 flex-col items-end text-xs">
                    {f.motivos.map((m) => (
                      <span
                        key={m.tipo}
                        className={cn(
                          'tabular-nums',
                          (m.tipo === 'carga_critica' || m.tipo === 'sancionado') && 'font-semibold text-destructive',
                          m.tipo === 'carga_alta' && 'font-semibold text-warning',
                        )}
                      >
                        {MOTIVO_ATENCION_LABEL[m.tipo]}
                        {m.detalle ? ` · ${m.detalle}` : ''}
                      </span>
                    ))}
                  </span>
                </Link>
              </li>
            )
          })}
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

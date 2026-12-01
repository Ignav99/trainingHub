'use client'

import { Anchor, Eye, EyeOff, LayoutList, MessageSquare, MessageSquarePlus, MessagesSquare } from 'lucide-react'
import { cn } from '@/lib/utils'
import { usePinsStore } from '@/stores/pinsStore'
import { usePinsHub } from '@/stores/pinsHubStore'
import { useStaffPanel } from '@/stores/staffPanelStore'
import { hace, nombreVisible, textoPlano } from '@/components/tablero/tablero-utils'

const FILA =
  'flex h-12 w-full items-center gap-2.5 px-4 text-left text-sm transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none lg:h-10'

/**
 * Acciones de comentarios de la página (antes el menú del botón PinsFab), para la pestaña «Esta página» del hub.
 * `alElegir` cierra el panel del hub cuando la acción necesita ver la página.
 */
export function MenuPaginaPins({ alElegir }: { alElegir: () => void }) {
  const { hilos, pinsDisponibles, hayPines } = usePinsHub()
  const modo = usePinsStore((s) => s.modo)
  const ocultos = usePinsStore((s) => s.ocultos)

  return (
    <div role="menu" aria-label="Comentarios de esta página" className="flex-1 overflow-y-auto">
      <button
        type="button"
        role="menuitem"
        className={FILA}
        onClick={() => {
          alElegir()
          usePinsStore.getState().comentar()
        }}
      >
        <MessageSquarePlus className="h-4 w-4" strokeWidth={1.5} />
        <span className="flex-1">Comentar en esta página</span>
        <kbd className="text-xs text-muted-foreground">c</kbd>
      </button>
      {pinsDisponibles && (
        <button
          type="button"
          role="menuitem"
          className={FILA}
          onClick={() => {
            alElegir()
            usePinsStore.getState().colocar()
          }}
        >
          <Anchor className="h-4 w-4" strokeWidth={1.5} />
          <span className="flex-1">Anclar en un punto</span>
        </button>
      )}
      {pinsDisponibles && hayPines && (
        <>
          <button
            type="button"
            role="menuitem"
            className={FILA}
            onClick={() => {
              usePinsStore.getState().alternarVerTodos()
              alElegir()
            }}
          >
            <MessageSquare className="h-4 w-4" strokeWidth={1.5} />
            <span className="flex-1">{modo === 'viendo' ? 'Ver solo marcadores' : 'Ver todos en la página'}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className={FILA}
            onClick={() => {
              usePinsStore.getState().alternarOcultos()
              alElegir()
            }}
          >
            {ocultos ? <Eye className="h-4 w-4" strokeWidth={1.5} /> : <EyeOff className="h-4 w-4" strokeWidth={1.5} />}
            <span className="flex-1">{ocultos ? 'Mostrar marcadores' : 'Ocultar marcadores'}</span>
          </button>
        </>
      )}
      <button
        type="button"
        role="menuitem"
        className={FILA}
        onClick={() => {
          alElegir()
          useStaffPanel.getState().abrir('tablero')
        }}
      >
        <MessagesSquare className="h-4 w-4" strokeWidth={1.5} />
        <span className="flex-1">Abrir tablero</span>
      </button>

      <p className="flex items-center gap-2.5 border-t-[1.5px] border-line px-4 pb-1 pt-3 text-xs font-semibold text-muted-foreground">
        <LayoutList className="h-4 w-4" strokeWidth={1.5} />
        Comentarios de esta página ({hilos.length})
      </p>
      <ul>
        {hilos.length === 0 && <li className="px-4 py-3 text-xs text-muted-foreground">Todavía no hay comentarios aquí.</li>}
        {hilos.map((h) => {
          const resuelto = h.estado === 'resuelta'
          return (
            <li key={h.id}>
              <button
                type="button"
                onClick={() => {
                  alElegir()
                  usePinsStore.getState().abrir(h.id)
                }}
                className="flex h-12 w-full items-center gap-2 px-4 text-left text-xs hover:bg-muted focus-visible:bg-muted focus-visible:outline-none lg:h-10"
              >
                <span className={cn('min-w-0 flex-1 truncate', resuelto && 'text-muted-foreground line-through')}>
                  {nombreVisible(h.autor).split(' ')[0]}: {textoPlano(h.contenido)}
                </span>
                {h.respuestas_count > 0 && <span className="shrink-0 tabular-nums text-muted-foreground">{h.respuestas_count}</span>}
                <span className="shrink-0 text-muted-foreground">{hace(h.created_at)}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

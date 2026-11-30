'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { MessagesSquare, X } from 'lucide-react'
import { cifraBadge } from '@/lib/comunicacion'
import {
  TAM_BOTON,
  acotarArrastre,
  aPixeles,
  esClic,
  posicionGuardada,
  resolverSuelta,
  totalInsignia,
  type PosicionHub,
  type Viewport,
} from '@/lib/hubPosicion'
import { cn } from '@/lib/utils'
import { useHub } from '@/stores/hubStore'
import type { PestanaHub } from '@/lib/hubNavegacion'
import { PanelLlamamientos } from './PanelLlamamientos'
import { PanelMensajes } from './PanelMensajes'
import { useHayLlamamientos, useHayMensajes, useHubVisible, useTieneCanalClub } from './useHub'

const CLAVE_POSICION = 'hub-posicion'
/** Alto de la bottom-nav (bottom-20 = 5rem) en móvil. */
const BOTTOM_NAV = 80
const MUELLE = 'transform 380ms cubic-bezier(0.34, 1.56, 0.64, 1)'

function leerPosicion(): PosicionHub {
  try {
    return posicionGuardada(window.localStorage.getItem(CLAVE_POSICION))
  } catch {
    return posicionGuardada(null)
  }
}

function guardarPosicion(p: PosicionHub) {
  try {
    window.localStorage.setItem(CLAVE_POSICION, JSON.stringify(p))
  } catch {
    // sin almacenamiento: la posición vale solo para esta visita
  }
}

function viewport(): Viewport {
  const movil = window.innerWidth < 1024
  return { ancho: window.innerWidth, alto: window.innerHeight, superior: 0, inferior: movil ? BOTTOM_NAV : 0 }
}

function sinMovimiento(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function BotonFlotante() {
  const abrir = useHub((s) => s.abrir)
  const mensajes = useHayMensajes()
  const llamamientos = useHayLlamamientos()
  const canal = useTieneCanalClub()
  const total = totalInsignia(mensajes, llamamientos)

  const [posicion, setPosicion] = useState<PosicionHub | null>(null)
  const [vp, setVp] = useState<Viewport | null>(null)
  const [arrastre, setArrastre] = useState<{ x: number; y: number } | null>(null)
  const gesto = useRef<{ x0: number; y0: number; bx: number; by: number; movido: boolean } | null>(null)

  useEffect(() => {
    setPosicion(leerPosicion())
    setVp(viewport())
    const alCambiar = () => setVp(viewport())
    window.addEventListener('resize', alCambiar)
    return () => window.removeEventListener('resize', alCambiar)
  }, [])

  const abrirPanel = useCallback(() => abrir(canal ? 'mensajes' : 'llamamientos'), [abrir, canal])

  if (!posicion || !vp) return null
  const reposo = aPixeles(posicion, vp)
  const { x, y } = arrastre ?? reposo

  return (
    <button
      type="button"
      onPointerDown={(e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return
        e.currentTarget.setPointerCapture(e.pointerId)
        gesto.current = { x0: e.clientX, y0: e.clientY, bx: reposo.x, by: reposo.y, movido: false }
      }}
      onPointerMove={(e) => {
        const g = gesto.current
        if (!g) return
        const dx = e.clientX - g.x0
        const dy = e.clientY - g.y0
        if (!g.movido && esClic(dx, dy)) return
        g.movido = true
        setArrastre(acotarArrastre(g.bx + dx, g.by + dy, vp))
      }}
      onPointerUp={(e) => {
        const g = gesto.current
        gesto.current = null
        if (!g) return
        if (!g.movido) {
          abrirPanel()
          return
        }
        const destino = resolverSuelta(g.bx + (e.clientX - g.x0), g.by + (e.clientY - g.y0), vp)
        guardarPosicion(destino)
        setPosicion(destino)
        setArrastre(null)
      }}
      onPointerCancel={() => {
        gesto.current = null
        setArrastre(null)
      }}
      onClick={(e) => {
        // Con ratón o dedo abre onPointerUp; aquí solo el teclado (Intro o Espacio, detail 0).
        if (e.detail === 0) abrirPanel()
      }}
      aria-label={total > 0 ? `Mensajes y llamamientos: ${total} pendientes` : 'Mensajes y llamamientos'}
      title="Mensajes y llamamientos"
      style={{
        position: 'fixed',
        left: 0,
        top: 0,
        width: TAM_BOTON,
        height: TAM_BOTON,
        transform: `translate(${x}px, ${y}px)`,
        transition: arrastre || sinMovimiento() ? 'none' : MUELLE,
        touchAction: 'none',
      }}
      className={cn(
        'z-[45] flex select-none items-center justify-center border border-foreground/40 bg-card text-foreground',
        'rounded-lg shadow-[0_4px_14px_hsl(var(--foreground)/0.22)] [html[data-appearance=cal]_&]:rounded-[2px]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        arrastre ? 'cursor-grabbing' : 'cursor-grab',
      )}
    >
      <MessagesSquare className="h-6 w-6" aria-hidden />
      {total > 0 && (
        <span className="absolute -right-1.5 -top-1.5 min-w-[20px] rounded-[2px] bg-destructive px-1.5 text-center text-[11px] font-bold leading-5 tabular-nums text-destructive-foreground">
          {cifraBadge(total)}
        </span>
      )}
    </button>
  )
}

function Panel() {
  const { abierto, tab, setTab, cerrar } = useHub()
  const canal = useTieneCanalClub()
  const llamamientos = useHayLlamamientos()
  const mensajes = useHayMensajes()
  const [montado, setMontado] = useState(false)
  const cierre = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (abierto) setMontado(true)
  }, [abierto])

  useEffect(() => {
    if (!abierto) return
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      // Un diálogo (respuesta, hilo) abierto encima se cierra primero.
      if (document.querySelector('[role="dialog"][data-state="open"]')) return
      cerrar()
    }
    document.addEventListener('keydown', esc)
    cierre.current?.focus()
    return () => document.removeEventListener('keydown', esc)
  }, [abierto, cerrar])

  if (!montado) return null

  const pestanas: Array<{ id: PestanaHub; label: string; n: number }> = []
  if (canal) pestanas.push({ id: 'mensajes', label: 'Mensajes', n: mensajes })
  pestanas.push({ id: 'llamamientos', label: 'Llamamientos', n: llamamientos })
  const activa: PestanaHub = pestanas.some((p) => p.id === tab) ? tab : pestanas[0].id

  return (
    <div className={cn('fixed inset-0 z-[46]', !abierto && 'pointer-events-none')} aria-hidden={!abierto}>
      <button
        type="button"
        tabIndex={-1}
        aria-label="Cerrar comunicación"
        onClick={cerrar}
        className={cn(
          'absolute inset-0 bg-black/20 transition-opacity duration-200 motion-reduce:transition-none lg:bg-black/5',
          abierto ? 'opacity-100' : 'opacity-0',
        )}
      />
      <aside
        role="dialog"
        aria-label="Comunicación del club"
        className={cn(
          'absolute inset-y-0 right-0 flex w-full flex-col border-l bg-background transition-transform duration-200 ease-out motion-reduce:transition-none sm:w-[440px]',
          abierto ? 'translate-x-0' : 'translate-x-full',
        )}
      >
        <header className="border-b">
          <div className="flex items-center justify-between gap-2 px-4 pb-1 pt-3">
            <p className="text-sm font-semibold leading-tight">Comunicación</p>
            <button
              ref={cierre}
              type="button"
              onClick={cerrar}
              className="flex h-10 w-10 items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Cerrar"
              title="Cerrar (Esc)"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div role="tablist" className="flex gap-1 px-3">
            {pestanas.map((p) => (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={activa === p.id}
                onClick={() => setTab(p.id)}
                className={cn(
                  'flex min-h-11 items-center gap-2 border-b-2 px-3 text-sm',
                  activa === p.id ? 'border-primary font-semibold text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {p.label}
                {p.n > 0 && (
                  <span className="rounded-[2px] bg-destructive px-1.5 text-[11px] font-bold tabular-nums text-destructive-foreground">
                    {cifraBadge(p.n)}
                  </span>
                )}
              </button>
            ))}
          </div>
        </header>
        {/* Con el panel cerrado no se monta nada: solo corren los contadores del botón. */}
        {abierto && (activa === 'mensajes' ? <PanelMensajes /> : <PanelLlamamientos />)}
      </aside>
    </div>
  )
}

/** Botón flotante arrastrable y panel derecho con Mensajes y Llamamientos. Jugador y tutor no lo ven. */
export function CentroComunicacion() {
  const visible = useHubVisible()
  const abierto = useHub((s) => s.abierto)
  if (!visible) return null
  return (
    <>
      {!abierto && <BotonFlotante />}
      <Panel />
    </>
  )
}

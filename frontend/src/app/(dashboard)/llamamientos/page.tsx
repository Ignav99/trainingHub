'use client'

import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuthStore } from '@/stores/authStore'
import { useBandejaLlamamientos } from '@/lib/hooks/useLlamamientos'
import {
  esDirectivaResolutora,
  localizar,
  ordenarBandeja,
  pendientesDeResponder,
  type AccionLlamamiento,
  type LadoBandeja,
  type Llamamiento,
} from '@/lib/llamamientos'
import { isClubAdminRole } from '@/lib/roles'
import { cn } from '@/lib/utils'
import { BandejaFila } from '@/components/llamamientos/BandejaFila'
import { RespuestaDialog } from '@/components/llamamientos/RespuestaDialog'
import { HiloLlamamientoDialog } from '@/components/llamamientos/HiloLlamamientoDialog'
import { textoErrorLlamamiento } from '@/components/llamamientos/avisos'

const VACIO: Record<LadoBandeja, string> = {
  recibidos: 'Nadie ha pedido a tus jugadores.',
  enviados: 'No has pedido jugadores de otros equipos.',
  club: 'No hay llamamientos en el club.',
}

function Bandeja() {
  const params = useSearchParams()
  const idEnlace = params.get('id')
  const abrirHilo = params.get('hilo') === '1'
  const rol = useAuthStore((s) => s.user?.rol)
  const directiva = isClubAdminRole(rol)
  const directivaResolutora = esDirectivaResolutora(rol)
  const { data, error, isLoading, mutate } = useBandejaLlamamientos()
  const [lado, setLado] = useState<LadoBandeja>(directiva ? 'club' : 'recibidos')
  const [respuesta, setRespuesta] = useState<{ accion: AccionLlamamiento; llamamiento: Llamamiento } | null>(null)
  const [hilo, setHilo] = useState<Llamamiento | null>(null)
  const hiloAbiertoPara = useRef<string | null>(null)

  // Enlace de la notificación: abre la pestaña donde está y lo marca.
  useEffect(() => {
    if (!idEnlace || !data) return
    const sitio = localizar(data, idEnlace)
    if (!sitio) return
    setLado(sitio.lado)
    // El hilo se abre una sola vez por enlace: los refrescos de la bandeja no lo reabren al cerrarlo.
    if (abrirHilo && hiloAbiertoPara.current !== idEnlace) {
      hiloAbiertoPara.current = idEnlace
      setHilo(sitio.llamamiento)
    }
    requestAnimationFrame(() => document.getElementById(`llamamiento-${idEnlace}`)?.scrollIntoView({ block: 'center' }))
  }, [idEnlace, data, abrirHilo])

  const pestañas = useMemo(() => {
    const base: Array<{ id: LadoBandeja; label: string; n?: number }> = [
      { id: 'recibidos', label: 'Recibidos', n: data ? pendientesDeResponder({ ...data, club: [] }) : undefined },
      { id: 'enviados', label: 'Enviados' },
    ]
    if (directiva || (data?.club.length ?? 0) > 0) base.push({ id: 'club', label: 'Todo el club', n: data ? pendientesDeResponder({ ...data, recibidos: [] }) : undefined })
    return base
  }, [data, directiva])

  const lista = data ? ordenarBandeja(data[lado]) : []

  return (
    <div className="mx-auto max-w-4xl space-y-4 [[data-banda=plegada]_&]:max-w-none">
      <header>
        <h1 className="cal-titulo text-2xl text-foreground">Llamamientos</h1>
        <p className="text-sm text-muted-foreground">Jugadores que se piden entre equipos del club. Todo queda fechado.</p>
      </header>

      <nav className="flex gap-1 border-b border-border" aria-label="Bandeja">
        {pestañas.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={lado === p.id}
            onClick={() => setLado(p.id)}
            className={cn(
              'flex min-h-11 items-center gap-2 border-b-2 px-3 text-sm',
              lado === p.id ? 'border-primary font-semibold text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {p.label}
            {p.n ? (
              <span className="rounded-[2px] bg-destructive px-1.5 text-[11px] font-bold tabular-nums text-destructive-foreground">{p.n}</span>
            ) : null}
          </button>
        ))}
      </nav>

      {isLoading && !data ? (
        <div className="cal-linea space-y-px bg-card" aria-busy="true">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-none" />
          ))}
        </div>
      ) : error && !data ? (
        <div role="alert" className="cal-linea space-y-3 bg-card p-6 text-sm">
          <p>{textoErrorLlamamiento(error)}</p>
          <Button variant="outline" className="min-h-10" onClick={() => mutate()}>Reintentar</Button>
        </div>
      ) : lista.length === 0 ? (
        <p className="cal-linea bg-card p-6 text-sm text-muted-foreground">{VACIO[lado]}</p>
      ) : (
        <ul className="cal-linea bg-card">
          {lista.map((l) => (
            <BandejaFila
              key={l.id}
              llamamiento={l}
              lado={lado}
              destacado={l.id === idEnlace}
              directivaResolutora={directivaResolutora}
              onAccion={(accion, llamamiento) => setRespuesta({ accion, llamamiento })}
              onConversacion={setHilo}
            />
          ))}
        </ul>
      )}

      <RespuestaDialog accion={respuesta?.accion ?? null} llamamiento={respuesta?.llamamiento ?? null} onCerrar={() => setRespuesta(null)} />
      <HiloLlamamientoDialog llamamiento={hilo} onCerrar={() => setHilo(null)} />
    </div>
  )
}

export default function LlamamientosPage() {
  return (
    <Suspense fallback={null}>
      <Bandeja />
    </Suspense>
  )
}

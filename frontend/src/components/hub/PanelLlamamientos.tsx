'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuthStore } from '@/stores/authStore'
import { useHub } from '@/stores/hubStore'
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

/** Bandeja de llamamientos dentro del hub. Los diálogos (z-50) quedan por encima del panel. */
export function PanelLlamamientos() {
  const idEnlace = useHub((s) => s.llamamientoId)
  const abrirHilo = useHub((s) => s.abrirHilo)
  const consumirHilo = useHub((s) => s.consumirHilo)
  const rol = useAuthStore((s) => s.user?.rol)
  const directiva = isClubAdminRole(rol)
  const directivaResolutora = esDirectivaResolutora(rol)
  const { data, error, isLoading, mutate } = useBandejaLlamamientos()
  const [lado, setLado] = useState<LadoBandeja>(directiva ? 'club' : 'recibidos')
  const [respuesta, setRespuesta] = useState<{ accion: AccionLlamamiento; llamamiento: Llamamiento } | null>(null)
  const [hilo, setHilo] = useState<Llamamiento | null>(null)
  const localizadoPara = useRef<string | null>(null)

  // Enlace (notificación o página antigua): abre la pestaña donde está, lo marca y lo enseña una sola vez.
  useEffect(() => {
    if (!idEnlace || !data || localizadoPara.current === idEnlace) return
    const sitio = localizar(data, idEnlace)
    if (!sitio) return
    localizadoPara.current = idEnlace
    setLado(sitio.lado)
    if (abrirHilo) {
      setHilo(sitio.llamamiento)
      consumirHilo()
    }
    requestAnimationFrame(() => document.getElementById(`llamamiento-${idEnlace}`)?.scrollIntoView({ block: 'center' }))
  }, [idEnlace, data, abrirHilo, consumirHilo])

  const pestanas = useMemo(() => {
    const base: Array<{ id: LadoBandeja; label: string; n?: number }> = [
      { id: 'recibidos', label: 'Recibidos', n: data ? pendientesDeResponder({ ...data, club: [] }) : undefined },
      { id: 'enviados', label: 'Enviados' },
    ]
    if (directiva || (data?.club.length ?? 0) > 0) {
      base.push({ id: 'club', label: 'Todo el club', n: data ? pendientesDeResponder({ ...data, recibidos: [] }) : undefined })
    }
    return base
  }, [data, directiva])

  const lista = data ? ordenarBandeja(data[lado]) : []

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border pr-3">
        <nav className="flex min-w-0 gap-1 overflow-x-auto px-1" aria-label="Bandeja">
          {pestanas.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={lado === p.id}
              onClick={() => setLado(p.id)}
              className={cn(
                'flex min-h-11 flex-none items-center gap-2 border-b-2 px-3 text-sm',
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
        <Link
          href="/base-club"
          onClick={() => useHub.getState().cerrar()}
          className="flex min-h-11 flex-none items-center text-xs font-semibold text-primary underline-offset-2 hover:underline"
        >
          Pedir jugador
        </Link>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {isLoading && !data ? (
          <div className="space-y-px" aria-busy="true">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full rounded-none" />
            ))}
          </div>
        ) : error && !data ? (
          <div role="alert" className="space-y-3 p-4 text-sm">
            <p>{textoErrorLlamamiento(error)}</p>
            <Button variant="outline" className="min-h-11" onClick={() => mutate()}>Reintentar</Button>
          </div>
        ) : lista.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">{VACIO[lado]}</p>
        ) : (
          <ul>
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
      </div>

      <RespuestaDialog accion={respuesta?.accion ?? null} llamamiento={respuesta?.llamamiento ?? null} onCerrar={() => setRespuesta(null)} />
      <HiloLlamamientoDialog llamamiento={hilo} onCerrar={() => setHilo(null)} />
    </div>
  )
}

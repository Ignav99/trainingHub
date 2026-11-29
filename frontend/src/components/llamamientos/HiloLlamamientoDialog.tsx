'use client'

import { useEffect } from 'react'
import useSWR from 'swr'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { VistaConversacion } from '@/components/comunicacion/VistaConversacion'
import { avisarErrorCanal, textoErrorCanal } from '@/components/comunicacion/avisos'
import { claveHiloLlamamiento } from '@/lib/api/comunicacion'
import { llamamientosApi } from '@/lib/api/llamamientos'
import { nombreJugador, type Llamamiento } from '@/lib/llamamientos'
import type { DetalleConversacion } from '@/lib/comunicacion'

interface Props {
  llamamiento: Llamamiento | null
  onCerrar: () => void
}

/** Comunicación previa entre quien pide y el equipo de origen. Solo la ven las partes y la directiva. */
export function HiloLlamamientoDialog({ llamamiento, onCerrar }: Props) {
  const id = llamamiento?.id ?? null
  const { data, error } = useSWR<DetalleConversacion>(
    id ? claveHiloLlamamiento(id) : null,
    () => llamamientosApi.abrirConversacion(id as string),
    { revalidateOnFocus: false, shouldRetryOnError: false },
  )
  // 503 (canal sin activar), 403 (no eres parte) y 404: aviso en español además del texto del panel.
  useEffect(() => {
    if (error) avisarErrorCanal(error)
  }, [error])
  const jugador = llamamiento?.jugador ?? null
  return (
    <Dialog open={!!llamamiento} onOpenChange={(abierto) => !abierto && onCerrar()}>
      <DialogContent className="flex h-[min(42rem,90dvh)] max-w-2xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border px-4 py-3 text-left">
          <DialogTitle>Conversación del llamamiento</DialogTitle>
          <DialogDescription>
            {jugador ? nombreJugador(jugador) : 'Jugador'} · {llamamiento?.equipo_origen?.nombre ?? 'Equipo de origen'} →{' '}
            {llamamiento?.equipo_destino?.nombre ?? 'Equipo que llama'}. Solo lo ven las partes y la directiva.
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-1">
          {data ? (
            <VistaConversacion conversacionId={data.id} compacto />
          ) : error ? (
            <p role="alert" className="m-auto p-6 text-sm">
              {textoErrorCanal(error)}
            </p>
          ) : (
            <div className="w-full space-y-3 p-4" aria-busy="true">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-3/4" />
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

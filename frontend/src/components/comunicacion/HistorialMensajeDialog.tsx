'use client'

import useSWR from 'swr'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { claveHistorial } from '@/lib/api/comunicacion'
import { fechaHoraCanal, nombreCompleto, textoPlano, type HistorialMensaje, type MensajeCanal } from '@/lib/comunicacion'
import { textoErrorCanal } from './avisos'

interface Props {
  conversacionId: string
  mensaje: MensajeCanal | null
  onCerrar: () => void
}

export function HistorialMensajeDialog({ conversacionId, mensaje, onCerrar }: Props) {
  const { data, error } = useSWR<HistorialMensaje>(mensaje ? claveHistorial(conversacionId, mensaje.id) : null, {
    revalidateOnFocus: false,
    keepPreviousData: false,
  })
  return (
    <Dialog open={!!mensaje} onOpenChange={(abierto) => !abierto && onCerrar()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Versiones del mensaje</DialogTitle>
          <DialogDescription>Cada cambio queda guardado con su fecha y su autor.</DialogDescription>
        </DialogHeader>
        {error ? (
          <p role="alert" className="text-sm">
            {textoErrorCanal(error)}
          </p>
        ) : !data ? (
          <Skeleton className="h-24 w-full" />
        ) : (
          <ol className="max-h-[60dvh] space-y-3 overflow-y-auto text-sm">
            <li className="border-l-2 border-primary pl-3">
              <p className="text-xs font-semibold text-foreground">{data.borrado ? 'Texto antes de eliminarlo' : 'Versión actual'}</p>
              <p className="whitespace-pre-wrap break-words">
                {data.contenido_actual !== null ? textoPlano(data.contenido_actual) : 'Solo la directiva ve el texto de un mensaje eliminado.'}
              </p>
            </li>
            {data.versiones
              .slice()
              .reverse()
              .map((v, i) => (
                <li key={i} className="border-l-2 border-border pl-3">
                  <p className="text-xs tabular-nums text-muted-foreground">
                    Antes de {fechaHoraCanal(v.editado_en)} · cambió {nombreCompleto(v.editado_por)}
                  </p>
                  <p className="whitespace-pre-wrap break-words text-muted-foreground">{textoPlano(v.contenido ?? '')}</p>
                </li>
              ))}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  )
}

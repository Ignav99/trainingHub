'use client'

import { ArrowRight, MessageSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PlayerAvatar } from '@/components/player/PlayerAvatar'
import {
  TIPO_TEXTO,
  accionesDisponibles,
  etiquetaAccion,
  nombreJugador,
  rangoFechas,
  type AccionLlamamiento,
  type LadoBandeja,
  type Llamamiento,
} from '@/lib/llamamientos'
import { cn } from '@/lib/utils'
import { EstadoLlamamiento } from './EstadoLlamamiento'
import { Procedencia } from './Procedencia'

interface Props {
  llamamiento: Llamamiento
  lado: LadoBandeja
  destacado: boolean
  directivaResolutora: boolean
  onAccion: (accion: AccionLlamamiento, llamamiento: Llamamiento) => void
  /** Abre la conversación previa entre las partes. */
  onConversacion?: (llamamiento: Llamamiento) => void
}

export function BandejaFila({ llamamiento: l, lado, destacado, directivaResolutora, onAccion, onConversacion }: Props) {
  const acciones = accionesDisponibles(l, lado, { directivaResolutora })
  const jugador = l.jugador ?? { id: l.jugador_id, nombre: null, apellidos: null, foto_url: null }
  return (
    <li
      id={`llamamiento-${l.id}`}
      className={cn('flex flex-col gap-2 border-b border-border px-3 py-3 sm:flex-row sm:items-center', destacado && 'bg-sunken')}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <PlayerAvatar player={jugador} size="md" />
        <div className="min-w-0 space-y-0.5">
          <p className="truncate font-semibold">{nombreJugador(jugador)}</p>
          <p className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
            <Procedencia equipo={l.equipo_origen} />
            <ArrowRight className="h-3 w-3 flex-none" aria-label="hacia" />
            <span className="truncate">{l.equipo_destino?.nombre ?? 'Otro equipo'}</span>
          </p>
          <p className="text-xs tabular-nums text-muted-foreground">
            {TIPO_TEXTO[l.tipo]} · {rangoFechas(l.fecha_desde, l.fecha_hasta)}
          </p>
          {l.motivo && <p className="text-xs text-muted-foreground">«{l.motivo}»</p>}
          {l.respuesta_motivo && <p className="text-xs text-foreground">Respuesta: «{l.respuesta_motivo}»</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        <EstadoLlamamiento estado={l.estado} className="text-sm" />
        {onConversacion && (
          <Button size="sm" variant="ghost" className="min-h-11 md:min-h-10" onClick={() => onConversacion(l)}>
            <MessageSquare className="mr-1 h-4 w-4" aria-hidden />
            Conversación
          </Button>
        )}
        {acciones.map((a) => (
          <Button
            key={a}
            size="sm"
            variant={a === 'aceptar' ? 'default' : 'outline'}
            className="min-h-11 md:min-h-10"
            onClick={() => onAccion(a, l)}
          >
            {etiquetaAccion(a, lado, l.estado)}
          </Button>
        ))}
      </div>
    </li>
  )
}

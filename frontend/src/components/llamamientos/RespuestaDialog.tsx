'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { responderLlamamiento } from '@/lib/hooks/useLlamamientos'
import { MAX_MOTIVO, nombreJugador, rangoFechas, type AccionLlamamiento, type Llamamiento } from '@/lib/llamamientos'
import { avisarErrorLlamamiento } from './avisos'

const TITULO: Record<AccionLlamamiento, string> = {
  aceptar: 'Aceptar llamamiento',
  rechazar: 'Rechazar llamamiento',
  cancelar: 'Cancelar llamamiento',
}
const HECHO: Record<AccionLlamamiento, string> = {
  aceptar: 'Llamamiento aceptado',
  rechazar: 'Llamamiento rechazado',
  cancelar: 'Llamamiento cancelado',
}
const PISTA: Record<AccionLlamamiento, string> = {
  aceptar: 'Ej.: viene con el grupo, sin carga extra',
  rechazar: 'Ej.: tiene examen, lo necesitamos el sábado',
  cancelar: 'Ej.: ya no hace falta',
}

interface Props {
  accion: AccionLlamamiento | null
  llamamiento: Llamamiento | null
  onCerrar: () => void
}

export function RespuestaDialog({ accion, llamamiento, onCerrar }: Props) {
  const [motivo, setMotivo] = useState('')
  useEffect(() => setMotivo(''), [accion, llamamiento?.id])
  const abierto = !!accion && !!llamamiento

  const confirmar = async () => {
    if (!accion || !llamamiento) return
    const id = llamamiento.id
    const nota = motivo.trim() || undefined
    onCerrar() // la bandeja ya pinta el cambio (optimista)
    try {
      await responderLlamamiento(accion, id, nota)
      toast.success(HECHO[accion])
    } catch (err) {
      avisarErrorLlamamiento(err)
    }
  }

  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{accion ? TITULO[accion] : ''}</DialogTitle>
          {llamamiento && (
            <DialogDescription>
              {nombreJugador(llamamiento.jugador)} · {llamamiento.equipo_destino?.nombre ?? 'Otro equipo'} ·{' '}
              <span className="tabular-nums">{rangoFechas(llamamiento.fecha_desde, llamamiento.fecha_hasta)}</span>
            </DialogDescription>
          )}
        </DialogHeader>
        <label className="block text-sm">
          <span className="cal-rotulo text-muted-foreground">Nota para el otro mister (opcional)</span>
          <textarea
            className="mt-1 min-h-20 w-full rounded-md border border-input bg-card px-3 py-2 text-sm"
            maxLength={MAX_MOTIVO}
            placeholder={accion ? PISTA[accion] : ''}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
        </label>
        <DialogFooter className="gap-2">
          <Button variant="outline" className="min-h-10" onClick={onCerrar}>Volver</Button>
          <Button variant={accion === 'aceptar' ? 'default' : 'destructive'} className="min-h-10" onClick={confirmar}>
            {accion ? TITULO[accion].split(' ')[0] : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

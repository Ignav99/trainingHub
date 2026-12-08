'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { mutate } from 'swr'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { rpeApi } from '@/lib/api/rpe'
import type { Jugador } from '@/lib/api/jugadores'

interface ManualRPEDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  jugadores: Jugador[]
}

export function ManualRPEDialog({ open, onOpenChange, jugadores }: ManualRPEDialogProps) {
  const [selectedJugador, setSelectedJugador] = useState('')
  const [fecha, setFecha] = useState(new Date().toISOString().split('T')[0])
  const [titulo, setTitulo] = useState('')
  const [rpe, setRpe] = useState(5)
  const [duracion, setDuracion] = useState(60)
  const [saving, setSaving] = useState(false)

  const carga = rpe * duracion

  const handleSave = async () => {
    if (!selectedJugador || !titulo.trim()) return
    setSaving(true)
    try {
      await rpeApi.create({
        jugador_id: selectedJugador,
        fecha,
        rpe,
        duracion_percibida: duracion,
        tipo: 'manual',
        titulo: titulo.trim(),
      })
      toast.success('RPE manual registrado')
      onOpenChange(false)
      setSelectedJugador('')
      setTitulo('')
      setRpe(5)
      setDuracion(60)
      mutate((key: string) => typeof key === 'string' && (key.includes('/rpe') || key.includes('/carga')))
    } catch (err: any) {
      toast.error(err.message || 'Error al registrar RPE')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Registrar RPE Manual</DialogTitle>
          <DialogDescription>
            Registra esfuerzo percibido de actividades externas (no vinculadas a sesion)
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Jugador *</Label>
            <select
              className="w-full rounded-md border bg-background px-3 py-2 text-sm max-md:h-12 max-md:text-base"
              value={selectedJugador}
              onChange={(e) => setSelectedJugador(e.target.value)}
            >
              <option value="">Seleccionar...</option>
              {jugadores.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.dorsal ? `${j.dorsal}. ` : ''}{j.nombre} {j.apellidos}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Fecha</Label>
              <Input
                type="date"
                className="max-md:h-12 max-md:text-base"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>Duracion (min)</Label>
              <Input
                type="number"
                inputMode="numeric"
                className="max-md:h-12 max-md:text-base"
                min={1}
                value={duracion}
                onChange={(e) => setDuracion(parseInt(e.target.value) || 0)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Actividad *</Label>
            <Input
              className="max-md:h-12 max-md:text-base"
              placeholder="Ej: Partido amistoso, Entrenamiento individual..."
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label>RPE (1-10): <span className="font-bold text-lg">{rpe}</span></Label>
            <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label="RPE">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={rpe === n}
                  onClick={() => setRpe(n)}
                  className={`h-12 rounded-md border text-lg font-semibold tabular-nums ${rpe === n ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background'}`}
                >
                  {n}
                </button>
              ))}
            </div>
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>Muy facil</span>
              <span>Moderado</span>
              <span>Maximo</span>
            </div>
          </div>

          <div className="rounded-lg bg-muted/50 p-3 text-center">
            <p className="text-xs text-muted-foreground">Carga estimada</p>
            <p className="text-2xl font-bold">{carga} <span className="text-sm font-normal text-muted-foreground">UA</span></p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" className="max-md:h-12" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button className="max-md:h-12" onClick={handleSave} disabled={saving || !selectedJugador || !titulo.trim()}>
            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Registrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

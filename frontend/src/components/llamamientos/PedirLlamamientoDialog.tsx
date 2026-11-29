'use client'

import { useEffect, useMemo, useState } from 'react'
import useSWR from 'swr'
import { Loader2, Send } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Localia } from '@/components/ui/localia'
import { PlayerAvatar } from '@/components/player/PlayerAvatar'
import { apiKey } from '@/lib/swr'
import { isClubAdminRole, isSuperadminRole } from '@/lib/roles'
import { useAuthStore } from '@/stores/authStore'
import { useEquipoStore } from '@/stores/equipoStore'
import type { ClubEquipo } from '@/lib/api/clubAdmin'
import type { PaginatedResponse, Partido, Sesion } from '@/types'
import { pedirLlamamiento } from '@/lib/hooks/useLlamamientos'
import {
  MAX_MOTIVO,
  TIPO_TEXTO,
  fechaCorta,
  hoyISO,
  nombreJugador,
  payloadPeticion,
  validarPeticion,
  type FormPeticion,
  type JugadorPedible,
  type TipoLlamamiento,
} from '@/lib/llamamientos'
import { cn } from '@/lib/utils'
import { avisarErrorLlamamiento } from './avisos'
import { Procedencia } from './Procedencia'

interface Props {
  abierto: boolean
  onCerrar: () => void
  jugador: JugadorPedible | null
  tipoInicial?: TipoLlamamiento
  sesionIdInicial?: string
  partidoIdInicial?: string
}

const campo = 'min-h-10 w-full rounded-md border border-input bg-card px-3 text-sm'
const TIPOS: TipoLlamamiento[] = ['sesion', 'partido', 'periodo']

export function PedirLlamamientoDialog({ abierto, onCerrar, jugador, tipoInicial = 'sesion', sesionIdInicial = '', partidoIdInicial = '' }: Props) {
  const hoy = hoyISO()
  const rol = useAuthStore((s) => s.user?.rol)
  const esClub = isClubAdminRole(rol) || isSuperadminRole(rol)
  const equipoActivoId = useEquipoStore((s) => s.equipoActivo?.id)
  const [destinoClub, setDestinoClub] = useState('')
  const [form, setForm] = useState<FormPeticion>({
    tipo: tipoInicial, sesionId: sesionIdInicial, partidoId: partidoIdInicial, fechaDesde: hoy, fechaHasta: hoy, motivo: '',
  })
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    if (!abierto) return
    setForm({ tipo: tipoInicial, sesionId: sesionIdInicial, partidoId: partidoIdInicial, fechaDesde: hoy, fechaHasta: hoy, motivo: '' })
    setError(null)
    setDestinoClub('')
  }, [abierto, tipoInicial, sesionIdInicial, partidoIdInicial, hoy])

  const { data: equiposClub } = useSWR<ClubEquipo[]>(abierto && esClub ? '/club/equipos' : null)
  const destino = esClub ? destinoClub : equipoActivoId ?? ''

  const { data: sesionesResp } = useSWR<PaginatedResponse<Sesion>>(
    abierto && destino && form.tipo === 'sesion' ? apiKey('/sesiones', { equipo_id: destino, fecha_desde: hoy, limit: 30 }) : null,
  )
  const { data: partidosResp } = useSWR<PaginatedResponse<Partido>>(
    abierto && destino && form.tipo === 'partido'
      ? apiKey('/partidos', { equipo_id: destino, solo_pendientes: true, orden: 'fecha', direccion: 'asc', limit: 20 })
      : null,
  )

  const sesiones = useMemo(
    () => (sesionesResp?.data ?? []).filter((s) => s.fecha.slice(0, 10) >= hoy).sort((a, b) => a.fecha.localeCompare(b.fecha)),
    [sesionesResp, hoy],
  )
  const partidos = useMemo(
    () => (partidosResp?.data ?? []).filter((p) => p.fecha.slice(0, 10) >= hoy).sort((a, b) => a.fecha.localeCompare(b.fecha)),
    [partidosResp, hoy],
  )
  const destinosClub = (equiposClub ?? []).filter((e) => e.activo && e.id !== jugador?.equipo.id)

  const set = <K extends keyof FormPeticion>(k: K, v: FormPeticion[K]) => setForm((f) => ({ ...f, [k]: v }))

  const enviar = async () => {
    if (!jugador) return
    if (!destino) {
      setError('Elige el equipo que lo llama.')
      return
    }
    const fallo = validarPeticion(form, hoy)
    if (fallo) {
      setError(fallo)
      return
    }
    setEnviando(true)
    try {
      await pedirLlamamiento(payloadPeticion(form, jugador.id, destino))
      toast.success(`Petición enviada a ${jugador.equipo.nombre ?? 'su equipo'}`)
      onCerrar()
    } catch (err) {
      avisarErrorLlamamiento(err)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Pedir jugador</DialogTitle>
          <DialogDescription>Su mister confirma después de hablarlo con vosotros.</DialogDescription>
        </DialogHeader>

        {jugador && (
          <div className="flex items-center gap-3">
            <PlayerAvatar player={jugador} size="md" preferDorsalFallback />
            <div className="min-w-0">
              <p className="truncate font-semibold">{nombreJugador(jugador)}</p>
              <Procedencia equipo={jugador.equipo} />
            </div>
          </div>
        )}

        {esClub && (
          <label className="block text-sm">
            <span className="cal-rotulo text-muted-foreground">Equipo que lo llama</span>
            <select className={cn(campo, 'mt-1')} value={destinoClub} onChange={(e) => setDestinoClub(e.target.value)}>
              <option value="">Elige equipo</option>
              {destinosClub.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                  {e.categoria ? ` · ${e.categoria}` : ''}
                </option>
              ))}
            </select>
          </label>
        )}

        <div role="group" aria-label="Para qué" className="flex gap-1 border-b border-border">
          {TIPOS.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={form.tipo === t}
              onClick={() => set('tipo', t)}
              className={cn(
                'min-h-10 border-b-2 px-3 text-sm',
                form.tipo === t ? 'border-primary font-semibold text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {TIPO_TEXTO[t]}
            </button>
          ))}
        </div>

        {form.tipo === 'sesion' && (
          <label className="block text-sm">
            <span className="cal-rotulo text-muted-foreground">Entreno</span>
            <select className={cn(campo, 'mt-1')} value={form.sesionId} onChange={(e) => set('sesionId', e.target.value)}>
              <option value="">{sesiones.length ? 'Elige entreno' : 'No hay entrenos próximos'}</option>
              {sesiones.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.match_day} · {fechaCorta(s.fecha)} · {s.titulo}
                </option>
              ))}
            </select>
          </label>
        )}

        {form.tipo === 'partido' && (
          <div className="space-y-1 text-sm">
            <span className="cal-rotulo text-muted-foreground">Partido</span>
            {partidos.length === 0 ? (
              <p className="text-muted-foreground">No hay partidos próximos.</p>
            ) : (
              <ul className="cal-linea divide-y divide-border bg-card">
                {partidos.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      aria-pressed={form.partidoId === p.id}
                      onClick={() => set('partidoId', p.id)}
                      className={cn('flex min-h-11 w-full items-center gap-2 px-3 text-left', form.partidoId === p.id && 'bg-sunken font-semibold')}
                    >
                      <Localia valor={p.localia} />
                      <span className="flex-1 truncate">{p.rival?.nombre ?? 'Rival'}</span>
                      <span className="tabular-nums text-muted-foreground">{fechaCorta(p.fecha)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {form.tipo === 'periodo' && (
          <div className="grid grid-cols-2 gap-2 text-sm">
            <label>
              <span className="cal-rotulo text-muted-foreground">Desde</span>
              <input type="date" min={hoy} className={cn(campo, 'mt-1')} value={form.fechaDesde} onChange={(e) => set('fechaDesde', e.target.value)} />
            </label>
            <label>
              <span className="cal-rotulo text-muted-foreground">Hasta</span>
              <input type="date" min={form.fechaDesde || hoy} className={cn(campo, 'mt-1')} value={form.fechaHasta} onChange={(e) => set('fechaHasta', e.target.value)} />
            </label>
          </div>
        )}

        <label className="block text-sm">
          <span className="cal-rotulo text-muted-foreground">Motivo (opcional)</span>
          <textarea
            className="mt-1 min-h-20 w-full rounded-md border border-input bg-card px-3 py-2 text-sm"
            maxLength={MAX_MOTIVO}
            placeholder="Ej.: nos falta un MC para el MD-1"
            value={form.motivo}
            onChange={(e) => set('motivo', e.target.value)}
          />
        </label>

        {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}

        <DialogFooter className="gap-2">
          <Button variant="outline" className="min-h-10" onClick={onCerrar}>Cancelar</Button>
          <Button className="min-h-10" onClick={enviar} disabled={enviando || !jugador}>
            {enviando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="mr-2 h-4 w-4" aria-hidden="true" />}
            Pedir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

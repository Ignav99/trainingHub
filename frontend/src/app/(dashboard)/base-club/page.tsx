'use client'

import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { BotonVolver } from '@/components/ui/BotonVolver'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuthStore } from '@/stores/authStore'
import { useEquipoStore } from '@/stores/equipoStore'
import { useClubStore } from '@/stores/clubStore'
import { isClubAdminRole, isSuperadminRole } from '@/lib/roles'
import { useBaseClub } from '@/lib/hooks/useLlamamientos'
import {
  FILTROS_VACIOS,
  equiposDeBase,
  filtrarBaseClub,
  posicionesDeBase,
  type BaseJugadorItem,
  type FiltroLlamamiento,
  type FiltrosBaseClub,
} from '@/lib/llamamientos'
import { BaseClubTabla } from '@/components/llamamientos/BaseClubTabla'
import { PedirLlamamientoDialog } from '@/components/llamamientos/PedirLlamamientoDialog'
import { textoErrorLlamamiento } from '@/components/llamamientos/avisos'

const PASO = 60
const campo = 'min-h-11 min-w-0 rounded-md border border-input bg-card px-3 text-base md:min-h-10 md:text-sm'

export default function BaseClubPage() {
  const rol = useAuthStore((s) => s.user?.rol)
  const esClub = isClubAdminRole(rol) || isSuperadminRole(rol)
  const equipoActivo = useEquipoStore((s) => s.equipoActivo?.id)
  const equipoActivoId = esClub ? undefined : equipoActivo
  const obligatorios = useClubStore((s) => s.organizacion?.config?.llamamientos_obligatorios === true)
  const { data, error, isLoading, mutate } = useBaseClub()
  const [filtros, setFiltros] = useState<FiltrosBaseClub>(FILTROS_VACIOS)
  const [visibles, setVisibles] = useState(PASO)
  const [pidiendo, setPidiendo] = useState<BaseJugadorItem | null>(null)

  const todos = data ?? []
  const equipos = useMemo(() => equiposDeBase(todos), [todos])
  const posiciones = useMemo(() => posicionesDeBase(todos), [todos])
  const filtrados = useMemo(() => filtrarBaseClub(todos, filtros), [todos, filtros])
  const set = <K extends keyof FiltrosBaseClub>(k: K, v: FiltrosBaseClub[K]) => {
    setFiltros((f) => ({ ...f, [k]: v }))
    setVisibles(PASO)
  }
  const hayFiltros = JSON.stringify(filtros) !== JSON.stringify(FILTROS_VACIOS)

  return (
    <div className="mx-auto max-w-6xl space-y-6 [[data-banda=plegada]_&]:max-w-none">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <BotonVolver href="/plantilla" etiqueta="Plantilla" className="mb-1" />
          <h1 className="cal-titulo text-xl text-foreground md:text-2xl">Base del club</h1>
          <p className="text-sm text-muted-foreground">Todos los jugadores del club. Pide a su mister los que necesites.</p>
        </div>
        {data && (
          <p className="text-sm tabular-nums text-muted-foreground">
            {filtrados.length} de {todos.length} jugadores
          </p>
        )}
      </header>

      <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center md:gap-3">
        <label className="relative col-span-2 min-w-0 md:min-w-[12rem] md:flex-1">
          <span className="sr-only">Buscar jugador</span>
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            className={`${campo} w-full pl-9`}
            placeholder="Buscar por nombre o apodo"
            value={filtros.texto}
            onChange={(e) => set('texto', e.target.value)}
          />
        </label>
        <select aria-label="Equipo" className={`${campo} col-span-2 md:col-span-1`} value={filtros.equipoId} onChange={(e) => set('equipoId', e.target.value)}>
          <option value="">Todos los equipos</option>
          {equipos.map((e) => (
            <option key={e.id} value={e.id}>{e.nombre}</option>
          ))}
        </select>
        <select aria-label="Posición" className={campo} value={filtros.posicion} onChange={(e) => set('posicion', e.target.value)}>
          <option value="">Posición</option>
          {posiciones.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
        <select
          aria-label="Llamamiento"
          className={campo}
          value={filtros.llamamiento}
          onChange={(e) => set('llamamiento', e.target.value as FiltroLlamamiento)}
        >
          <option value="">Llamamiento</option>
          <option value="sin">Sin pedir</option>
          <option value="pendiente">Esperando confirmación</option>
          <option value="aceptado">Aceptados</option>
        </select>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="h-5 w-5" checked={filtros.soloDisponibles} onChange={(e) => set('soloDisponibles', e.target.checked)} />
          Solo disponibles
        </label>
        {hayFiltros && (
          <Button variant="ghost" className="min-h-11" onClick={() => { setFiltros(FILTROS_VACIOS); setVisibles(PASO) }}>
            Limpiar
          </Button>
        )}
      </div>

      {isLoading && !data ? (
        <div className="cal-linea space-y-px bg-card" aria-busy="true">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-11 w-full rounded-none" />
          ))}
        </div>
      ) : error && !data ? (
        <div role="alert" className="cal-linea space-y-3 bg-card p-6 text-sm">
          <p>{textoErrorLlamamiento(error)}</p>
          <Button variant="outline" className="min-h-11" onClick={() => mutate()}>Reintentar</Button>
        </div>
      ) : filtrados.length === 0 ? (
        <p className="cal-linea bg-card p-6 text-sm text-muted-foreground">
          {todos.length === 0 ? 'El club todavía no tiene jugadores.' : 'Nadie coincide con esos filtros.'}
        </p>
      ) : (
        <>
          <BaseClubTabla
            jugadores={filtrados.slice(0, visibles)}
            equipoActivoId={equipoActivoId}
            fichaLibre={esClub || !obligatorios}
            onPedir={setPidiendo}
          />
          {filtrados.length > visibles && (
            <div className="flex justify-center">
              <Button variant="outline" className="min-h-11" onClick={() => setVisibles((v) => v + PASO)}>
                Ver {Math.min(PASO, filtrados.length - visibles)} más
              </Button>
            </div>
          )}
        </>
      )}

      <PedirLlamamientoDialog abierto={!!pidiendo} onCerrar={() => setPidiendo(null)} jugador={pidiendo} tipoInicial="sesion" />
    </div>
  )
}

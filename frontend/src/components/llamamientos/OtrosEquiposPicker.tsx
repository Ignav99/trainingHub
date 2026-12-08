'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { Check, Plus, Search, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tirita } from '@/components/ui/tirita'
import { PlayerAvatar } from '@/components/player/PlayerAvatar'
import { useClubStore } from '@/stores/clubStore'
import { useBandejaLlamamientos, useBaseClub } from '@/lib/hooks/useLlamamientos'
import {
  clasificarOtrosEquipos,
  nombreJugador,
  normalizarTexto,
  rangoFechas,
  type BaseJugadorItem,
  type GrupoOtroEquipo,
  type OtroEquipoClasificado,
} from '@/lib/llamamientos'
import { cn } from '@/lib/utils'
import { EstadoLlamamiento } from './EstadoLlamamiento'
import { PedirLlamamientoDialog } from './PedirLlamamientoDialog'
import { Procedencia } from './Procedencia'
import { textoErrorLlamamiento } from './avisos'

interface Props {
  /** anadir: un clic añade (sesión). seleccionar: marca para el lote (partido). */
  modo: 'anadir' | 'seleccionar'
  equipoId: string
  fecha: string
  sesionId?: string
  partidoId?: string
  excluir: ReadonlySet<string>
  seleccionados?: ReadonlySet<string>
  ocupado?: boolean
  /** Filtro extra de quién se ofrece (p. ej. solo convocables en partido). */
  admite?: (jugador: BaseJugadorItem) => boolean
  /** Motivo por el que NO se le puede convocar aquí. Se le muestra aparte, con el motivo, en vez de ocultarlo. */
  motivoBloqueo?: (jugador: BaseJugadorItem) => string | null
  /** Lista de reserva si la base del club no responde (la lista de la organización de siempre). */
  respaldo?: BaseJugadorItem[]
  /** Control extra en la fila de un jugador ya marcado (modo seleccionar), p. ej. titular. */
  extraSeleccionado?: (jugador: BaseJugadorItem) => ReactNode
  onElegir: (jugador: BaseJugadorItem) => void
}

/** Jugador de la lista de la organización (`/jugadores?organizacion_completa`) con la forma de la base del club. */
export function baseDesdeJugador(j: {
  id: string
  nombre?: string | null
  apellidos?: string | null
  apodo?: string | null
  foto_url?: string | null
  dorsal?: number | null
  posicion_principal?: string | null
  tipo_jugador?: string | null
  es_invitado?: boolean | null
  estado?: string | null
  disponibilidad?: string | null
  equipo_id?: string | null
  equipos?: { nombre?: string | null; categoria?: string | null } | null
}): BaseJugadorItem {
  return {
    id: j.id,
    nombre: j.nombre ?? null,
    apellidos: j.apellidos ?? null,
    apodo: j.apodo ?? null,
    foto_url: j.foto_url ?? null,
    dorsal: j.dorsal ?? null,
    posicion_principal: j.posicion_principal ?? null,
    anio_nacimiento: null,
    tipo_jugador: j.tipo_jugador || (j.es_invitado ? 'invitado' : 'plantilla'),
    disponible: (j.estado || 'activo') === 'activo' && (j.disponibilidad || 'pleno') === 'pleno',
    equipo: { id: j.equipo_id ?? '', nombre: j.equipos?.nombre ?? null, categoria: j.equipos?.categoria ?? null },
    es_de_mi_equipo: false,
    llamamiento: null,
  }
}

const TITULO: Record<GrupoOtroEquipo, string> = {
  convocable: 'Se pueden convocar',
  pendiente: 'Esperando confirmación',
  pedir: 'Sin llamamiento',
}

const ORDEN: GrupoOtroEquipo[] = ['convocable', 'pendiente', 'pedir']

export function OtrosEquiposPicker({
  modo,
  equipoId,
  fecha,
  sesionId,
  partidoId,
  excluir,
  seleccionados,
  ocupado,
  admite,
  motivoBloqueo,
  respaldo,
  extraSeleccionado,
  onElegir,
}: Props) {
  const obligatorios = useClubStore((s) => s.organizacion?.config?.llamamientos_obligatorios === true)
  const base = useBaseClub()
  const bandeja = useBandejaLlamamientos()
  const [texto, setTexto] = useState('')
  const [pidiendo, setPidiendo] = useState<BaseJugadorItem | null>(null)

  const usaRespaldo = !base.data && !!base.error && !!respaldo && respaldo.length > 0
  const fuente = base.data ?? (usaRespaldo ? respaldo : undefined)

  const { grupos, bloqueados } = useMemo(() => {
    const q = normalizarTexto(texto)
    const items = (fuente ?? []).filter(
      (j) =>
        (!admite || admite(j)) &&
        (!q || normalizarTexto(`${j.nombre ?? ''} ${j.apellidos ?? ''} ${j.apodo ?? ''}`).includes(q)),
    )
    const bloqueados: { jugador: BaseJugadorItem; motivo: string }[] = []
    const libres = motivoBloqueo
      ? items.filter((j) => {
          const motivo = motivoBloqueo(j)
          if (!motivo) return true
          if (j.equipo.id !== equipoId && !excluir.has(j.id)) bloqueados.push({ jugador: j, motivo })
          return false
        })
      : items
    return {
      grupos: clasificarOtrosEquipos(libres, bandeja.data?.enviados ?? [], { equipoId, fecha, sesionId, partidoId, obligatorios, excluir }),
      bloqueados,
    }
  }, [fuente, admite, motivoBloqueo, bandeja.data, texto, equipoId, fecha, sesionId, partidoId, obligatorios, excluir])

  const total = grupos.convocable.length + grupos.pendiente.length + grupos.pedir.length + bloqueados.length

  return (
    <div className="space-y-3">
      <label className="relative block">
        <span className="sr-only">Buscar jugador de otro equipo</span>
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input
          className="min-h-11 w-full rounded-md border border-input bg-card pl-9 pr-3 text-base md:min-h-10 md:text-sm"
          placeholder="Buscar por nombre"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
      </label>

      {base.isLoading && !fuente ? (
        <div className="space-y-px" aria-busy="true">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-11 w-full rounded-none" />)}
        </div>
      ) : base.error && !fuente ? (
        <p role="alert" className="text-sm">{textoErrorLlamamiento(base.error)}</p>
      ) : total === 0 ? (
        <p className="py-4 text-sm text-muted-foreground">No hay jugadores de otros equipos con ese nombre.</p>
      ) : (
        ORDEN.map((g) =>
          grupos[g].length === 0 ? null : (
            <section key={g} aria-label={TITULO[g]}>
              <h5 className="cal-rotulo py-1 text-muted-foreground">{TITULO[g]}</h5>
              <ul className="border-t border-border">
                {grupos[g].map((c) => (
                  <Fila
                    key={c.jugador.id}
                    c={c}
                    modo={modo}
                    seleccionado={seleccionados?.has(c.jugador.id) ?? false}
                    ocupado={!!ocupado}
                    extra={extraSeleccionado}
                    onElegir={onElegir}
                    onPedir={() => setPidiendo(c.jugador)}
                  />
                ))}
              </ul>
            </section>
          ),
        )
      )}

      {bloqueados.length > 0 && (
        <section aria-label="No se pueden convocar">
          <h5 className="cal-rotulo py-1 text-muted-foreground">No se pueden convocar</h5>
          <ul className="border-t border-border">
            {bloqueados.map(({ jugador: j, motivo }) => (
              <li key={j.id} className="flex min-h-11 items-center gap-3 border-b border-border px-1 py-1.5 opacity-80">
                <PlayerAvatar player={j} size="sm" preferDorsalFallback />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{nombreJugador(j)}</p>
                  <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    <span>{j.posicion_principal ?? '–'}</span>
                    <Procedencia equipo={j.equipo} />
                  </p>
                  <p className="text-xs text-warning">{motivo}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <PedirLlamamientoDialog
        abierto={!!pidiendo}
        onCerrar={() => setPidiendo(null)}
        jugador={pidiendo}
        tipoInicial={sesionId ? 'sesion' : partidoId ? 'partido' : 'periodo'}
        sesionIdInicial={sesionId}
        partidoIdInicial={partidoId}
      />
    </div>
  )
}

function Fila({
  c,
  modo,
  seleccionado,
  ocupado,
  extra,
  onElegir,
  onPedir,
}: {
  c: OtroEquipoClasificado
  modo: Props['modo']
  seleccionado: boolean
  ocupado: boolean
  extra: Props['extraSeleccionado']
  onElegir: Props['onElegir']
  onPedir: () => void
}) {
  const j = c.jugador
  return (
    <li className={cn('flex min-h-14 items-center gap-3 border-b border-border px-1 py-1.5 md:min-h-11', seleccionado && 'bg-sunken')}>
      <PlayerAvatar player={j} size="sm" preferDorsalFallback />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1 text-sm font-medium">
          <span className="truncate">{nombreJugador(j)}</span>
          {!j.disponible && (
            <span className="text-warning" title="No disponible">
              <Tirita />
              <span className="sr-only">No disponible</span>
            </span>
          )}
        </p>
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span>{j.posicion_principal ?? '–'}</span>
          <Procedencia equipo={j.equipo} />
          {c.llamamiento && <span className="tabular-nums">{rangoFechas(c.llamamiento.fecha_desde, c.llamamiento.fecha_hasta)}</span>}
          {c.grupo === 'convocable' && c.llamamiento?.estado === 'pendiente' && <span>pedido, sin respuesta</span>}
        </p>
      </div>
      {c.grupo === 'convocable' && modo === 'anadir' && (
        <Button size="sm" variant="outline" className="min-h-11 md:min-h-10" disabled={ocupado} onClick={() => onElegir(j)}>
          <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
          Añadir
        </Button>
      )}
      {c.grupo === 'convocable' && modo === 'seleccionar' && (
        <>
          {seleccionado && extra ? extra(j) : null}
          <button
            type="button"
            aria-pressed={seleccionado}
            aria-label={seleccionado ? `Quitar a ${nombreJugador(j)}` : `Convocar a ${nombreJugador(j)}`}
            disabled={ocupado}
            onClick={() => onElegir(j)}
            className={cn(
              'flex h-11 w-11 flex-none items-center justify-center rounded-[2px] border disabled:opacity-50',
              seleccionado ? 'border-primary bg-primary text-primary-foreground' : 'border-input',
            )}
          >
            {seleccionado && <Check className="h-4 w-4" aria-hidden="true" />}
          </button>
        </>
      )}
      {c.grupo === 'pendiente' && <EstadoLlamamiento estado="pendiente" className="text-xs" />}
      {c.grupo === 'pedir' && (
        <Button size="sm" variant="outline" className="min-h-11 md:min-h-10" onClick={onPedir}>
          <Send className="mr-1 h-4 w-4" aria-hidden="true" />
          Pedir
        </Button>
      )}
    </li>
  )
}

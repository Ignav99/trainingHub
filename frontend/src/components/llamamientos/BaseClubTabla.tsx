'use client'

import Link from 'next/link'
import { Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tirita } from '@/components/ui/tirita'
import { PlayerAvatar } from '@/components/player/PlayerAvatar'
import { accionBase, nombreJugador, rangoFechas, type BaseJugadorItem } from '@/lib/llamamientos'
import { EstadoLlamamiento } from './EstadoLlamamiento'
import { Procedencia } from './Procedencia'

interface Props {
  jugadores: BaseJugadorItem[]
  equipoActivoId: string | undefined
  /** Directiva o club sin llamamientos obligatorios: la ficha se abre siempre. */
  fichaLibre: boolean
  onPedir: (jugador: BaseJugadorItem) => void
}

function Disponibilidad({ disponible }: { disponible: boolean }) {
  if (disponible) return null
  return (
    <span className="inline-flex items-center text-warning" title="No disponible: lesión, tratamiento u otra baja">
      <Tirita />
      <span className="sr-only">No disponible</span>
    </span>
  )
}

function Accion({ j, equipoActivoId, onPedir }: { j: BaseJugadorItem; equipoActivoId: string | undefined; onPedir: Props['onPedir'] }) {
  const a = accionBase(j, equipoActivoId)
  if (a === 'propio') return <span className="text-xs text-muted-foreground">Tu equipo</span>
  if (a === 'llamado' || a === 'pedido') {
    return (
      <span className="flex flex-col items-end">
        <EstadoLlamamiento estado={a === 'llamado' ? 'aceptado' : 'pendiente'} className="text-xs" />
        {j.llamamiento && <span className="text-[11px] tabular-nums text-muted-foreground">{rangoFechas(j.llamamiento.fecha_desde, j.llamamiento.fecha_hasta)}</span>}
      </span>
    )
  }
  return (
    <Button size="sm" variant="outline" className="min-h-11 md:min-h-10" onClick={() => onPedir(j)} aria-label={`Pedir a ${nombreJugador(j)}`}>
      <Send className="mr-1.5 h-4 w-4" aria-hidden="true" />
      <span className="md:hidden">Pedir</span>
      <span className="hidden md:inline">Pedir para…</span>
    </Button>
  )
}

function Nombre({ j, abre }: { j: BaseJugadorItem; abre: boolean }) {
  const texto = nombreJugador(j)
  return abre ? (
    <Link href={`/plantilla/${j.id}`} className="truncate font-semibold hover:underline max-md:flex max-md:min-h-11 max-md:items-center">{texto}</Link>
  ) : (
    <span className="truncate font-semibold">{texto}</span>
  )
}

export function BaseClubTabla({ jugadores, equipoActivoId, fichaLibre, onPedir }: Props) {
  const abre = (j: BaseJugadorItem) => {
    const a = accionBase(j, equipoActivoId)
    return fichaLibre || a === 'propio' || a === 'llamado'
  }
  const cab = 'h-10 px-3 text-xs font-semibold text-muted-foreground [font-stretch:75%]'

  return (
    <>
      {/* Escritorio: tabla de filas de 44 px */}
      <div className="cal-linea hidden bg-card md:block">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className={`${cab} text-left`}>Jugador</th>
              <th scope="col" className={`${cab} text-left`}>Pos.</th>
              <th scope="col" className={`${cab} text-right`}>Año</th>
              <th scope="col" className={`${cab} text-left`}>Equipo</th>
              <th scope="col" className={`${cab} w-px text-right`}>Llamamiento</th>
            </tr>
          </thead>
          <tbody>
            {jugadores.map((j) => (
              <tr key={j.id} className="h-11 border-b border-border last:border-b-0">
                <td className="px-3">
                  <span className="flex min-w-0 items-center gap-2">
                    <PlayerAvatar player={j} size="sm" preferDorsalFallback />
                    <Nombre j={j} abre={abre(j)} />
                    <Disponibilidad disponible={j.disponible} />
                  </span>
                </td>
                <td className="px-3">{j.posicion_principal ?? '–'}</td>
                <td className="px-3 text-right tabular-nums">{j.anio_nacimiento ?? '–'}</td>
                <td className="px-3"><Procedencia equipo={j.equipo} className="text-sm" /></td>
                <td className="whitespace-nowrap px-3 text-right">
                  <Accion j={j} equipoActivoId={equipoActivoId} onPedir={onPedir} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Móvil: lista sin scroll horizontal */}
      <ul className="cal-linea bg-card md:hidden">
        {jugadores.map((j) => (
          <li key={j.id} className="flex min-h-16 items-center gap-3 border-b border-border px-3 py-2 last:border-b-0">
            <PlayerAvatar player={j} size="md" preferDorsalFallback />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1"><Nombre j={j} abre={abre(j)} /><Disponibilidad disponible={j.disponible} /></p>
              <p className="flex items-center gap-2 text-xs text-muted-foreground max-md:-mt-2 max-md:pb-1">
                <span>{j.posicion_principal ?? '–'}</span>
                <Procedencia equipo={j.equipo} />
              </p>
            </div>
            <Accion j={j} equipoActivoId={equipoActivoId} onPedir={onPedir} />
          </li>
        ))}
      </ul>
    </>
  )
}

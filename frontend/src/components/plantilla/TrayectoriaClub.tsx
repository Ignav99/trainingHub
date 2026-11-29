'use client'

import useSWR from 'swr'
import { ArrowLeftRight, ClipboardList, Users } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { Tirita } from '@/components/ui/tirita'
import { Procedencia } from '@/components/llamamientos/Procedencia'
import { EstadoLlamamiento } from '@/components/llamamientos/EstadoLlamamiento'
import { ApiError } from '@/lib/api/client'
import { fechaLarga, lineaTiempo, type EventoTrayectoria, type HistorialClub } from '@/lib/controlClub'

const SIN_ALTA = 'Sin alta'

function Icono({ evento }: { evento: EventoTrayectoria }) {
  // Color solo para la alerta: un registro médico abierto. Lo ya cerrado es historia.
  if (evento.tipo === 'lesion') {
    return <Tirita className={evento.detalle === SIN_ALTA ? 'text-destructive' : 'text-muted-foreground'} />
  }
  const clase = 'h-4 w-4 flex-none text-muted-foreground'
  if (evento.tipo === 'llamamiento') return <ArrowLeftRight className={clase} aria-hidden="true" />
  if (evento.tipo === 'valoracion') return <ClipboardList className={clase} aria-hidden="true" />
  return <Users className={clase} aria-hidden="true" />
}

function textoError(err: unknown): string {
  const status = err instanceof ApiError ? err.statusCode : undefined
  if (err instanceof ApiError && err.sinRespuesta) return 'Sin conexión. Inténtalo cuando vuelva la red.'
  if (status === 403) return 'No tienes acceso a la trayectoria de este jugador.'
  if (status === 404) return 'No se encontró la trayectoria: puede que el jugador ya no esté en el club.'
  if (status === 502 || status === 503 || status === 504) {
    return 'La trayectoria no está disponible ahora mismo. Inténtalo en unos segundos.'
  }
  return 'No se pudo cargar la trayectoria.'
}

export function TrayectoriaClub({ jugadorId }: { jugadorId: string }) {
  const { data, error, isLoading } = useSWR<HistorialClub>(`/jugadores/${jugadorId}/historial-club`)
  const cab = 'h-9 px-2 text-xs font-semibold text-muted-foreground [font-stretch:75%]'

  if (isLoading && !data) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Cargando trayectoria">
        <Skeleton className="h-40 w-full rounded-none" />
        <Skeleton className="h-56 w-full rounded-none" />
      </div>
    )
  }
  if (error && !data) {
    return (
      <p role="alert" className="cal-linea bg-card p-6 text-sm text-muted-foreground">
        {textoError(error)}
      </p>
    )
  }
  if (!data) return null
  const eventos = lineaTiempo(data)

  return (
    <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-2">
      <section className="cal-linea min-w-0 bg-card" aria-labelledby="tray-equipos">
        <h3 id="tray-equipos" className="cal-rotulo px-4 pt-4 text-muted-foreground">Equipos por temporada</h3>
        {data.pertenencias.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">Sin equipos registrados por temporada.</p>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className={`${cab} text-left`}>Temporada</th>
                  <th scope="col" className={`${cab} text-left`}>Equipo</th>
                  <th scope="col" className={`${cab} text-right`}>Dorsal</th>
                  <th scope="col" className={`${cab} text-right`}>Alta – baja</th>
                </tr>
              </thead>
              <tbody>
                {data.pertenencias.map((p, i) => (
                  <tr key={`${p.equipo?.id ?? 'sin-equipo'}-${p.temporada ?? ''}-${i}`} className="h-11 border-b border-border last:border-b-0">
                    <td className="whitespace-nowrap px-2 tabular-nums">{p.temporada ?? '–'}</td>
                    <td className="max-w-[10rem] px-2"><Procedencia equipo={p.equipo} className="text-sm" /></td>
                    <td className="px-2 text-right tabular-nums">{p.dorsal ?? '–'}</td>
                    <td className="px-2 text-right text-xs tabular-nums text-muted-foreground">
                      {p.fecha_alta ? fechaLarga(p.fecha_alta) : '–'} – {p.fecha_baja ? fechaLarga(p.fecha_baja) : 'sigue'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cal-linea min-w-0 bg-card" aria-labelledby="tray-numeros">
        <h3 id="tray-numeros" className="cal-rotulo px-4 pt-4 text-muted-foreground">Números por temporada</h3>
        {data.temporadas.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">Sin partidos registrados.</p>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className={`${cab} text-left`}>Temporada</th>
                  <th scope="col" className={`${cab} text-right`}><abbr title="Convocatorias" className="no-underline">Conv.</abbr></th>
                  <th scope="col" className={`${cab} text-right`}><abbr title="Titularidades" className="no-underline">Tit.</abbr></th>
                  <th scope="col" className={`${cab} text-right`}><abbr title="Minutos" className="no-underline">Min.</abbr></th>
                  <th scope="col" className={`${cab} text-right`}><abbr title="Goles" className="no-underline">Gol</abbr></th>
                  <th scope="col" className={`${cab} text-right`}><abbr title="Asistencias" className="no-underline">Ast</abbr></th>
                </tr>
              </thead>
              <tbody>
                {data.temporadas.map((t) => (
                  <tr key={t.temporada} className="h-11 border-b border-border tabular-nums last:border-b-0">
                    <td className="whitespace-nowrap px-2">{t.temporada}</td>
                    <td className="px-2 text-right">{t.convocatorias}</td>
                    <td className="px-2 text-right">{t.titularidades}</td>
                    <td className="px-2 text-right">{t.minutos}</td>
                    <td className="px-2 text-right">{t.goles}</td>
                    <td className="px-2 text-right">{t.asistencias}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cal-linea min-w-0 bg-card lg:col-span-2" aria-labelledby="tray-tiempo">
        <h3 id="tray-tiempo" className="cal-rotulo px-4 pt-4 text-muted-foreground">Línea de tiempo</h3>
        {eventos.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">Sin movimientos registrados.</p>
        ) : (
          <ol className="mt-2">
            {eventos.map((e, i) => (
              <li
                key={`${e.tipo}-${e.fecha}-${i}`}
                className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-4 py-2 last:border-b-0"
              >
                <time dateTime={e.fecha.slice(0, 10)} className="w-24 flex-none text-xs tabular-nums text-muted-foreground">
                  {fechaLarga(e.fecha)}
                </time>
                <Icono evento={e} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{e.titulo}</span>
                  {e.detalle && <span className="block text-xs text-muted-foreground">{e.detalle}</span>}
                </span>
                {e.estadoLlamamiento && <EstadoLlamamiento estado={e.estadoLlamamiento} className="text-xs" />}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}

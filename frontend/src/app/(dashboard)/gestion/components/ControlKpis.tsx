'use client'

import Link from 'next/link'
import useSWR from 'swr'
import { ArrowLeftRight, HeartPulse, UserX } from 'lucide-react'
import { KpiFranja } from '@/components/estadisticas/KpiFranja'
import { Skeleton } from '@/components/ui/skeleton'
import { Tirita } from '@/components/ui/tirita'
import { ApiError } from '@/lib/api/client'
import type { ControlClub } from '@/lib/controlClub'

export function ControlKpis() {
  const { data, error, isLoading } = useSWR<ControlClub>('/club/control', { revalidateOnFocus: true })
  if (isLoading && !data) return <Skeleton className="h-24 w-full rounded-none" aria-busy="true" />
  if (!data) {
    if (!error) return null
    const status = error instanceof ApiError ? error.statusCode : undefined
    const mensaje =
      status === 403
        ? 'No tienes permiso para ver el control del club.'
        : status === 503 || status === 502 || status === 504
          ? 'El control del club no está disponible ahora mismo. Inténtalo en unos segundos.'
          : 'No se pudo cargar el control del club.'
    return <p role="alert" className="cal-linea bg-card p-4 text-sm text-muted-foreground">{mensaje}</p>
  }
  const bajas = data.lesionados_por_equipo.reduce((s, e) => s + e.lesionados, 0)

  return (
    <section aria-label="Control del club" className="space-y-3">
      <KpiFranja
        gridClass="grid grid-cols-1 gap-4 sm:grid-cols-3"
        items={[
          { icon: ArrowLeftRight, value: data.llamamientos_pendientes, label: 'Llamamientos pendientes' },
          { icon: UserX, value: data.jugadores_sin_equipo_activo, label: 'Sin equipo esta temporada' },
          { icon: HeartPulse, value: bajas, label: 'Lesionados y en tratamiento' },
        ]}
      />
      <div className="flex flex-wrap gap-3 text-sm">
        {data.llamamientos_pendientes > 0 && (
          <Link href="/llamamientos" className="font-semibold text-foreground underline-offset-4 hover:underline">
            Ver llamamientos pendientes
          </Link>
        )}
        <Link href="/base-club" className="font-semibold text-foreground underline-offset-4 hover:underline">
          Base del club
        </Link>
        {data.temporada_activa && <span className="text-muted-foreground">Temporada en curso: {data.temporada_activa}</span>}
      </div>
      {data.lesionados_por_equipo.length > 0 && (
        <ul className="cal-linea bg-card" aria-label="Bajas por equipo">
          {data.lesionados_por_equipo.map((e) => (
            <li key={e.equipo_id} className="flex min-h-11 items-center gap-3 border-b border-border px-3 last:border-b-0">
              <Tirita className="text-destructive" />
              <span className="flex-1 truncate font-medium">{e.nombre ?? 'Equipo'}</span>
              {e.categoria && <span className="text-xs text-muted-foreground">{e.categoria}</span>}
              <span className="tabular-nums font-semibold">{e.lesionados}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

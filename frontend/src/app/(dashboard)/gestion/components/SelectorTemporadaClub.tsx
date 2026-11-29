'use client'

import { useEffect } from 'react'
import useSWR from 'swr'
import { useAuthStore } from '@/stores/authStore'
import { useTemporadaClub } from '@/stores/temporadaClubStore'
import { resolverTemporada, temporadaPorDefecto, valorTemporada, type ClubTemporada } from '@/lib/controlClub'

export function SelectorTemporadaClub() {
  const organizacionId = useAuthStore((s) => s.user?.organizacion_id)
  const { temporada, setTemporada } = useTemporadaClub(organizacionId)
  const { data, error } = useSWR<ClubTemporada[]>('/club/temporadas')

  useEffect(() => {
    if (!organizacionId) return
    if (temporada === null) {
      if (data) setTemporada(temporadaPorDefecto(data))
      else if (error) setTemporada('todas')
      return
    }
    // Guardado que ya no es de este club (temporada borrada, valor antiguo): vuelve al defecto.
    if (data && temporada !== 'todas' && !resolverTemporada(temporada, data).nombre) {
      setTemporada(temporadaPorDefecto(data))
    }
  }, [organizacionId, temporada, data, error, setTemporada])

  const opciones = (data ?? []).filter((t) => !!t.nombre)

  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="cal-rotulo text-muted-foreground">Temporada</span>
      <select
        className="min-h-10 rounded-md border border-input bg-card px-3 text-sm"
        value={temporada ?? 'todas'}
        onChange={(e) => setTemporada(e.target.value)}
        aria-label="Temporada del club"
      >
        <option value="todas">Todas</option>
        {opciones.map((t) => (
          <option key={valorTemporada(t)} value={valorTemporada(t)}>
            {t.nombre}
            {t.activa ? ' (en curso)' : ''}
          </option>
        ))}
      </select>
    </label>
  )
}

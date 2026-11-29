'use client'

import { useEffect } from 'react'
import useSWR from 'swr'
import { useTemporadaClub } from '@/stores/temporadaClubStore'
import type { ClubTemporada } from '@/lib/controlClub'

export function SelectorTemporadaClub() {
  const { temporada, setTemporada } = useTemporadaClub()
  const { data, error } = useSWR<ClubTemporada[]>('/club/temporadas')

  useEffect(() => {
    if (temporada !== null) return
    if (data) setTemporada(data.find((t) => t.activa && t.nombre)?.nombre ?? 'todas')
    else if (error) setTemporada('todas')
  }, [temporada, data, error, setTemporada])

  const opciones = (data ?? []).filter((t): t is ClubTemporada & { nombre: string } => !!t.nombre)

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
          <option key={t.nombre} value={t.nombre}>
            {t.nombre}
            {t.activa ? ' (en curso)' : ''}
          </option>
        ))}
      </select>
    </label>
  )
}

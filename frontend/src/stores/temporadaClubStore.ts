import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface TemporadaClubState {
  /** null = sin elegir (se toma la activa); 'todas' = sin filtro; si no, nombre normalizado ("2026/27"). */
  temporada: string | null
  setTemporada: (temporada: string) => void
}

export const useTemporadaClub = create<TemporadaClubState>()(
  persist(
    (set) => ({
      temporada: null,
      setTemporada: (temporada) => set({ temporada }),
    }),
    { name: 'kabine-temporada-club' }
  )
)

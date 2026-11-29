import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface TemporadaClubState {
  /**
   * Selección por organización: 'todas' = sin filtro; si no, id de la temporada (o su nombre en
   * clubes sin ids). Sin entrada para la organización = sin elegir (se toma la activa).
   */
  porOrganizacion: Record<string, string>
  setTemporada: (organizacionId: string, temporada: string) => void
}

export const useTemporadaClubStore = create<TemporadaClubState>()(
  persist(
    (set) => ({
      porOrganizacion: {},
      setTemporada: (organizacionId, temporada) =>
        set((s) => ({ porOrganizacion: { ...s.porOrganizacion, [organizacionId]: temporada } })),
    }),
    // v2: la v1 guardaba un nombre global, compartido entre organizaciones.
    { name: 'kabine-temporada-club-v2' }
  )
)

/** Selección de la organización indicada (null = sin elegir) y su setter. */
export function useTemporadaClub(organizacionId: string | null | undefined) {
  const porOrganizacion = useTemporadaClubStore((s) => s.porOrganizacion)
  const set = useTemporadaClubStore((s) => s.setTemporada)
  const temporada = organizacionId ? porOrganizacion[organizacionId] ?? null : null
  const setTemporada = (valor: string) => {
    if (organizacionId) set(organizacionId, valor)
  }
  return { temporada, setTemporada }
}

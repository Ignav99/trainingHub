import { create } from 'zustand'
import type { StaffHilo } from '@/types'

/**
 * Puente PinsHost → hub. PinsHost calcula los hilos de la página y los publica aquí;
 * el hub los lee para la pestaña «Esta página» y la insignia. Sin importar componentes: sin ciclos.
 */
interface PinsHubState {
  /** Hay comentarios en esta ruta para este usuario (staff, equipo activo, ruta permitida). */
  activo: boolean
  hilos: StaffHilo[]
  sinResolver: number
  pinsDisponibles: boolean
  hayPines: boolean
  /** Pulso breve al llegar desde una notificación. */
  resaltado: boolean
  publicar: (p: Omit<PinsHubState, 'publicar'>) => void
}

export const usePinsHub = create<PinsHubState>()((set) => ({
  activo: false,
  hilos: [],
  sinResolver: 0,
  pinsDisponibles: false,
  hayPines: false,
  resaltado: false,
  publicar: (p) => set(p),
}))

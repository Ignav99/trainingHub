'use client'

import { useAuthStore } from '@/stores/authStore'
import { useNoLeidos } from '@/lib/hooks/useComunicacion'
import { usePendientesLlamamientos } from '@/lib/hooks/useLlamamientos'
import { tieneCanalClub } from '@/lib/comunicacion'
import { hubVisible, type CapacidadesHub } from '@/lib/hubPestanas'
import { usePinsHub } from '@/stores/pinsHubStore'

/** Roles con club.canal: ven Mensajes y sondean el contador. */
export function useTieneCanalClub(): boolean {
  return tieneCanalClub(useAuthStore((s) => s.user?.rol))
}

/** Roles que ven la bandeja de llamamientos (todos menos jugador y tutor). */
export function useTieneLlamamientos(): boolean {
  const rol = useAuthStore((s) => s.user?.rol)
  return !!rol && rol !== 'jugador' && rol !== 'tutor'
}

/** Mensajes sin leer del canal del club y mis hilos. 0 si el canal aún no está disponible. */
export function useHayMensajes(): number {
  return useNoLeidos(useTieneCanalClub())
}

/** Llamamientos pendientes que puedo responder. */
export function useHayLlamamientos(): number {
  return usePendientesLlamamientos(useTieneLlamamientos())
}

/** Capacidades del usuario: mensajes, llamamientos y comentarios de la página actual. */
export function useCapacidadesHub(): CapacidadesHub {
  const canal = useTieneCanalClub()
  const llamamientos = useTieneLlamamientos()
  const pagina = usePinsHub((s) => s.activo)
  return { canal, llamamientos, pagina }
}

/** El hub existe si hay algo que mostrar: jugador y tutor no lo ven (salvo comentarios de página). */
export function useHubVisible(): boolean {
  const c = useCapacidadesHub()
  return hubVisible(c)
}

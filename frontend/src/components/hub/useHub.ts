'use client'

import { useAuthStore } from '@/stores/authStore'
import { useNoLeidos } from '@/lib/hooks/useComunicacion'
import { usePendientesLlamamientos } from '@/lib/hooks/useLlamamientos'
import { tieneCanalClub } from '@/lib/comunicacion'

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

/** El hub existe solo si hay algo que mostrar: jugador y tutor no lo ven. */
export function useHubVisible(): boolean {
  const canal = useTieneCanalClub()
  const llamamientos = useTieneLlamamientos()
  return canal || llamamientos
}

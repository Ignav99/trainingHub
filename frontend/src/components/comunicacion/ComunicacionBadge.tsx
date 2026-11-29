'use client'

import { useAuthStore } from '@/stores/authStore'
import { useNoLeidos } from '@/lib/hooks/useComunicacion'
import { cifraBadge } from '@/lib/comunicacion'

/** Jugador y tutor no tienen canal del club: ni entrada de menú ni sondeo del contador. */
export function useTieneCanalClub(): boolean {
  const rol = useAuthStore((s) => s.user?.rol)
  return !!rol && rol !== 'jugador' && rol !== 'tutor'
}

/** Mensajes sin leer en el canal del club y mis hilos. 0 si el canal aún no está disponible. */
export function useHayMensajes(): number {
  return useNoLeidos(useTieneCanalClub())
}

/** Rectángulo (Cal: círculo solo para personas). */
export function ComunicacionBadge({ compacto = false }: { compacto?: boolean }) {
  const n = useHayMensajes()
  if (!n) return null
  if (compacto) {
    return <span className="absolute right-1 top-1 h-2 w-2 rounded-[1px] bg-destructive" aria-label={`${n} mensajes sin leer`} />
  }
  return (
    <span
      className="ml-auto rounded-[2px] bg-destructive px-1.5 text-[11px] font-bold tabular-nums text-destructive-foreground"
      aria-label={`${n} sin leer`}
    >
      {cifraBadge(n)}
    </span>
  )
}

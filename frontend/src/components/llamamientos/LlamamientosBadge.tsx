'use client'

import { useAuthStore } from '@/stores/authStore'
import { usePendientesLlamamientos } from '@/lib/hooks/useLlamamientos'

/** Pendientes que puedo responder. Rectángulo (Cal: círculo solo para personas). */
export function useHayLlamamientos(): number {
  const rol = useAuthStore((s) => s.user?.rol)
  return usePendientesLlamamientos(!!rol && rol !== 'jugador' && rol !== 'tutor')
}

export function LlamamientosBadge({ compacto = false }: { compacto?: boolean }) {
  const n = useHayLlamamientos()
  if (!n) return null
  if (compacto) {
    return <span className="absolute right-1 top-1 h-2 w-2 rounded-[1px] bg-destructive" aria-label={`${n} llamamientos por responder`} />
  }
  return (
    <span
      className="ml-auto rounded-[2px] bg-destructive px-1.5 text-[11px] font-bold tabular-nums text-destructive-foreground"
      aria-label={`${n} por responder`}
    >
      {n}
    </span>
  )
}

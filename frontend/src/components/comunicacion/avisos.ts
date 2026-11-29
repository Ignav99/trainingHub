import { toast } from 'sonner'
import { estadoDeError } from '@/components/llamamientos/avisos'
import { mensajeErrorCanal } from '@/lib/comunicacion'

/** Texto en español para un error del canal. 503 = canal aún sin activar en el servidor. */
export function textoErrorCanal(err: unknown): string {
  const estado = estadoDeError(err)
  // estadoDeError da 0 a lo que no es HTTP ni red: el canal lo trata como error genérico.
  return mensajeErrorCanal(estado === 0 ? 500 : estado, err instanceof Error ? err.message : undefined)
}

export function avisarErrorCanal(err: unknown): void {
  toast.error(textoErrorCanal(err))
}

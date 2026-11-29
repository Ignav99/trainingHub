import { toast } from 'sonner'
import { ApiError } from '@/lib/api/client'
import { mensajeErrorLlamamiento } from '@/lib/llamamientos'

/** Estado HTTP del error (undefined = sin respuesta; 0 = error que no es de red ni HTTP). */
export function estadoDeError(err: unknown): number | undefined {
  if (err instanceof ApiError) return err.statusCode
  return 0
}

export function textoErrorLlamamiento(err: unknown): string {
  return mensajeErrorLlamamiento(estadoDeError(err), err instanceof Error ? err.message : undefined)
}

export function avisarErrorLlamamiento(err: unknown): void {
  toast.error(textoErrorLlamamiento(err))
}

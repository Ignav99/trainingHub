export type DecisionVolver = 'atras' | 'destino'

interface EntradaVolver {
  /** document.referrer tal cual. */
  referrer: string
  /** window.location.origin. */
  origen: string
  /** window.history.length. */
  longitudHistorial: number
}

/**
 * Decide si "volver" retrocede en el historial o va al destino por defecto.
 * Retrocede solo si venimos de una página del propio sitio; una pestaña nueva
 * o un enlace externo no deben sacar al usuario de la aplicación.
 */
export function decidirVolver({ referrer, origen, longitudHistorial }: EntradaVolver): DecisionVolver {
  if (longitudHistorial <= 1) return 'destino'
  if (!referrer || !origen) return 'destino'
  try {
    return new URL(referrer).origin === origen ? 'atras' : 'destino'
  } catch {
    return 'destino'
  }
}

/** Una sesión que se cierra de crear a menos de este tiempo de empezar nace ya planificada. */
export const HORAS_PLANIFICADA_AUTO = 48

/**
 * Estado con el que queda una sesión al terminar el asistente de creación.
 * Dentro de las 48 h previas a su hora: «planificada» (casi siempre se olvidaba cambiar la
 * etiqueta). Más lejos, o ya pasada: no se toca (sigue «borrador»). Sin hora se asume 00:00.
 */
export function estadoAlCrear(
  fecha: string | null | undefined,
  hora: string | null | undefined,
  ahora: Date = new Date(),
): 'planificada' | null {
  if (!fecha) return null
  const m = /^(\d{1,2}):(\d{2})/.exec((hora || '').trim())
  const [y, mes, d] = fecha.slice(0, 10).split('-').map(Number)
  if (!y || !mes || !d) return null
  const inicio = new Date(y, mes - 1, d, m ? Number(m[1]) : 0, m ? Number(m[2]) : 0)
  const horas = (inicio.getTime() - ahora.getTime()) / 3_600_000
  return horas >= 0 && horas <= HORAS_PLANIFICADA_AUTO ? 'planificada' : null
}

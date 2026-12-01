/**
 * Metodología principal de un día del microciclo.
 * Lista corta y fácil de editar: añade, quita o reordena aquí.
 * El valor se guarda tal cual en `plan_ct.dias[md].metodologia`.
 */
export const METODOLOGIAS_EJERCICIO = [
  { value: 'juego_posicion', label: 'Juego de posición' },
  { value: 'rondos', label: 'Rondos' },
  { value: 'juegos_reducidos', label: 'Juegos reducidos' },
  { value: 'situaciones_partido', label: 'Situaciones de partido' },
  { value: 'fuerza', label: 'Fuerza' },
  { value: 'circuito_analitico', label: 'Circuito / analítico' },
  { value: 'abp', label: 'ABP' },
  { value: 'integrado', label: 'Integrado' },
] as const

export type MetodologiaEjercicio = (typeof METODOLOGIAS_EJERCICIO)[number]['value']

/** Texto visible; si el valor ya no está en la lista se muestra tal cual. */
export function metodologiaLabel(value?: string | null): string {
  if (!value) return ''
  const found = METODOLOGIAS_EJERCICIO.find((m) => m.value === value)
  return found ? found.label : value
}

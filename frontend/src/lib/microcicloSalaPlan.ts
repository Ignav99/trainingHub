import type { PlanCT } from '@/types'

/**
 * Claves de plan_ct que edita la pantalla del microciclo. El resto
 * (informe rival, plan de partido, once, nutrición, observaciones…) no se
 * envía: el servidor (merge_plan_ct) las conserva tal cual.
 */
export const CLAVES_SALA = [
  'tipo_microciclo',
  'fase_temporada',
  'modo_partido',
  'auto_link_partido',
  'objetivos_semana',
  'olfato_ct',
  'dias',
  'dias_calendario',
  'partidos_extra',
] as const

export function planParaGuardarSala(plan: PlanCT): PlanCT {
  const out: Record<string, unknown> = {}
  const src = plan as Record<string, unknown>
  for (const k of CLAVES_SALA) {
    if (src[k] !== undefined) out[k] = src[k]
  }
  return out as PlanCT
}

/** Los objetivos de la semana no tienen límite: se añaden tantos como haga falta. */
export function anadirIdeaClave(ideas: string[], texto: string): string[] {
  const t = texto.trim()
  if (!t) return ideas
  if (ideas.some((i) => i.trim().toLowerCase() === t.toLowerCase())) return ideas
  return ideas.concat(t)
}

/** Varios partidos en un microciclo: cuáles se pueden añadir y cómo se marcan en los días. */

export interface PartidoSemana {
  id: string
  fecha: string
  hora?: string | null
  localia?: string | null
  competicion?: string | null
  rival?: { nombre?: string | null; nombre_corto?: string | null; escudo_url?: string | null } | null
  rivales?: { nombre?: string | null; nombre_corto?: string | null; escudo_url?: string | null } | null
}

export function rivalDe(p: PartidoSemana): string {
  const r = p.rival ?? p.rivales
  return r?.nombre_corto || r?.nombre || 'Rival'
}

const dia = (iso?: string | null) => String(iso ?? '').slice(0, 10)

/** Partidos del equipo dentro de la semana que aún no están vinculados (ni como principal ni como extra). */
export function partidosSugeridos(
  todos: PartidoSemana[],
  semana: { inicio: string; fin: string; principalId?: string | null; extraIds: string[] },
): PartidoSemana[] {
  const ini = dia(semana.inicio)
  const fin = dia(semana.fin)
  return todos
    .filter((p) => {
      const f = dia(p.fecha)
      return f >= ini && f <= fin && p.id !== semana.principalId && !semana.extraIds.includes(p.id)
    })
    .sort((a, b) => dia(a.fecha).localeCompare(dia(b.fecha)))
}

/** Los extra en el orden de la semana; los ids que ya no existen se descartan. */
export function extrasResueltos(extraIds: string[], conocidos: PartidoSemana[]): PartidoSemana[] {
  const porId = new Map(conocidos.map((p) => [p.id, p] as const))
  return extraIds
    .map((id) => porId.get(id))
    .filter((p): p is PartidoSemana => !!p)
    .sort((a, b) => dia(a.fecha).localeCompare(dia(b.fecha)))
}

export function sinId(ids: string[], id: string): string[] {
  return ids.filter((i) => i !== id)
}

export function conId(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids : ids.concat(id)
}

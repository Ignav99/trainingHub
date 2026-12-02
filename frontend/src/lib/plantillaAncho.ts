/**
 * Qué columnas de la tabla de plantilla caben en el ancho disponible.
 * La tabla nunca debe tener scroll horizontal: si falta sitio se quitan las columnas menos
 * importantes (por el final de ORDEN_DE_BAJA) y las acciones quedan siempre a la vista.
 */

export type ColumnaOpcional =
  | 'edad' | 'min' | 'minp' | 'ts' | 'gol' | 'ast' | 'racha' | 'rinde' | 'perfil' | 'well' | 'carga'

/** Ancho aproximado (px) de cada columna opcional, con su relleno. */
export const ANCHO_COLUMNA: Record<ColumnaOpcional, number> = {
  edad: 44, min: 48, minp: 48, ts: 56, gol: 40, ast: 40, racha: 96, rinde: 64, perfil: 64, well: 44, carga: 72,
}

/** Jugador (con la posición junto a la foto), estado y acciones: siempre visibles. */
export const ANCHO_FIJO = 300

/** La primera es la primera que se quita. */
export const ORDEN_DE_BAJA: ColumnaOpcional[] = [
  'perfil', 'minp', 'ts', 'well', 'rinde', 'racha', 'min', 'edad', 'ast', 'gol', 'carga',
]

export type ColumnasVisibles = Record<ColumnaOpcional, boolean>

export function columnasVisibles(anchoDisponible: number): ColumnasVisibles {
  const visibles = {} as ColumnasVisibles
  const todas = Object.keys(ANCHO_COLUMNA) as ColumnaOpcional[]
  todas.forEach((c) => { visibles[c] = true })
  let total = ANCHO_FIJO + todas.reduce((s, c) => s + ANCHO_COLUMNA[c], 0)
  for (let i = 0; i < ORDEN_DE_BAJA.length && total > anchoDisponible; i++) {
    const c = ORDEN_DE_BAJA[i]
    visibles[c] = false
    total -= ANCHO_COLUMNA[c]
  }
  return visibles
}

export function totalColumnas(v: ColumnasVisibles): number {
  return 3 + (Object.keys(v) as ColumnaOpcional[]).filter((c) => v[c]).length
}

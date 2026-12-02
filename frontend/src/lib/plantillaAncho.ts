/**
 * Qué columnas de la tabla de plantilla caben en el ancho disponible.
 * La tabla nunca debe tener scroll horizontal: si falta sitio se quitan las columnas menos
 * importantes (por el final de ORDEN_DE_BAJA) y las acciones quedan siempre a la vista.
 */

export type ColumnaOpcional =
  | 'edad' | 'min' | 'minp' | 'ts' | 'gol' | 'ast' | 'racha' | 'rinde' | 'perfil' | 'well' | 'carga'

/** Ancho aproximado (px) de cada columna opcional, con su relleno. */
export const ANCHO_COLUMNA: Record<ColumnaOpcional, number> = {
  edad: 64, min: 64, minp: 72, ts: 76, gol: 56, ast: 56, racha: 124, rinde: 124, perfil: 112, well: 64, carga: 120,
}

/** Jugador, posición, estado y acciones: siempre visibles. */
export const ANCHO_FIJO = 560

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
  return 4 + (Object.keys(v) as ColumnaOpcional[]).filter((c) => v[c]).length
}

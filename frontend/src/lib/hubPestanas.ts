/**
 * Qué pestañas ofrece el hub y qué hace su botón. Lógica pura: se prueba con node --test.
 */
import type { PestanaHub } from './hubNavegacion.ts'

export interface CapacidadesHub {
  /** Mensajes del club (club.canal). */
  canal: boolean
  /** Bandeja de llamamientos (todos menos jugador y tutor). */
  llamamientos: boolean
  /** Comentarios de página (staff, ruta con comentarios, equipo activo). */
  pagina: boolean
}

/** Pestañas visibles, en orden fijo: Mensajes, Llamamientos, Esta página. */
export function pestanasVisibles(c: CapacidadesHub): PestanaHub[] {
  const r: PestanaHub[] = []
  if (c.canal) r.push('mensajes')
  if (c.llamamientos) r.push('llamamientos')
  if (c.pagina) r.push('pagina')
  return r
}

/** El hub existe si hay al menos una pestaña. */
export function hubVisible(c: CapacidadesHub): boolean {
  return pestanasVisibles(c).length > 0
}

/** Pestaña efectiva: la elegida si sigue disponible; si no, la primera. null sin pestañas. */
export function pestanaActiva(tab: PestanaHub, visibles: PestanaHub[]): PestanaHub | null {
  if (visibles.indexOf(tab) !== -1) return tab
  return visibles.length > 0 ? visibles[0] : null
}

/** Insignia del botón: mensajes sin leer + llamamientos por responder + comentarios sin resolver. */
export function insigniaTotal(mensajes: number, llamamientos: number, pagina: number): number {
  const n = (v: number) => Math.max(0, Math.floor(v) || 0)
  return n(mensajes) + n(llamamientos) + n(pagina)
}

export type AccionBoton = 'cancelar-colocando' | 'cancelar-comentando' | 'abrir'

/** Con un modo de comentarios activo, el clic lo cancela en lugar de abrir el panel. */
export function accionBoton(modo: string, comentando: boolean): AccionBoton {
  if (modo === 'colocando') return 'cancelar-colocando'
  if (comentando) return 'cancelar-comentando'
  return 'abrir'
}

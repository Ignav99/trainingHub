/**
 * Normas para convocar: tipos y lógica pura. Nivel 1 = el equipo más alto.
 * Sin React ni red: se prueba con `node --test`.
 */

export interface EquipoRegla {
  id: string
  nombre: string
  categoria: string | null
  nivel: number | null
}

export interface ReglaConvocatoria {
  origen_id: string
  destino_id: string
}

export interface ReglasConvocatoriaData {
  activas: boolean
  equipos: EquipoRegla[]
  reglas: ReglaConvocatoria[]
}

export const NIVEL_MIN = 1
export const NIVEL_MAX = 99

export interface EstadoCasilla {
  habilitada: boolean
  /** Motivo por el que está deshabilitada (para el title). */
  motivo: string | null
}

/** ¿Se puede marcar origen -> destino? Nunca se baja: nivel destino <= nivel origen. */
export function estadoCasilla(origen: EquipoRegla, destino: EquipoRegla): EstadoCasilla {
  if (origen.id === destino.id) return { habilitada: false, motivo: 'Es el mismo equipo.' }
  if (origen.nivel == null || destino.nivel == null) {
    return { habilitada: false, motivo: 'Primero define el nivel de los dos equipos.' }
  }
  if (destino.nivel > origen.nivel) {
    return { habilitada: false, motivo: 'No se puede bajar: el destino es de un nivel más bajo.' }
  }
  return { habilitada: true, motivo: null }
}

export function hayRegla(reglas: ReglaConvocatoria[], origenId: string, destinoId: string): boolean {
  return reglas.some((r) => r.origen_id === origenId && r.destino_id === destinoId)
}

/** Devuelve una copia de las reglas con la regla puesta o quitada (sin duplicar). */
export function conRegla(
  reglas: ReglaConvocatoria[],
  origenId: string,
  destinoId: string,
  permitida: boolean,
): ReglaConvocatoria[] {
  const resto = reglas.filter((r) => !(r.origen_id === origenId && r.destino_id === destinoId))
  return permitida ? resto.concat([{ origen_id: origenId, destino_id: destinoId }]) : resto
}

/** Texto del input -> nivel válido (entero 1..99), null si vacío, undefined si inválido. */
export function parseNivel(texto: string): number | null | undefined {
  const t = texto.trim()
  if (t === '') return null
  if (!/^\d+$/.test(t)) return undefined
  const n = Number(t)
  return n >= NIVEL_MIN && n <= NIVEL_MAX ? n : undefined
}

export function etiquetaEquipo(e: Pick<EquipoRegla, 'nombre' | 'categoria'>): string {
  return [e.nombre, e.categoria].filter(Boolean).join(' · ')
}

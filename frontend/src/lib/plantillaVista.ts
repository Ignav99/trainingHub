import { isPlantilla, etiquetaPrograma } from './jugadorTipo.ts'
import { posicionMeta } from './posiciones.ts'
import type { Jugador } from '../types'

/** Lo mínimo que la vista de Plantilla necesita de un jugador. */
type JugadorVista = Pick<Jugador, 'tipo_jugador' | 'es_invitado' | 'estado' | 'disponibilidad'> & { posicion_principal?: string | null }

export interface ContadoresPlantilla {
  total: number
  disponibles: number
  porZona: Record<string, number>
}

/**
 * Plantilla solo muestra jugadores de plantilla. Filial, prueba e invitados
 * siguen en la base de datos (Base del club, sesiones históricas) pero no aquí.
 */
export function soloPlantilla<T extends Pick<Jugador, 'tipo_jugador' | 'es_invitado'>>(jugadores: T[]): T[] {
  return jugadores.filter((j) => isPlantilla(j))
}

export function contadoresPlantilla(jugadores: JugadorVista[]): ContadoresPlantilla {
  const plantilla = soloPlantilla(jugadores)
  const porZona: Record<string, number> = { porteria: 0, defensa: 0, mediocampo: 0, ataque: 0 }
  let disponibles = 0
  for (const j of plantilla) {
    if (etiquetaPrograma(j) === 'disponible') disponibles += 1
    const pos = posicionMeta(j.posicion_principal)
    if (pos) porZona[pos.zona] = (porZona[pos.zona] || 0) + 1
  }
  return { total: plantilla.length, disponibles, porZona }
}

export function filtrarPorBusqueda<T extends Pick<Jugador, 'nombre' | 'apellidos' | 'apodo'>>(
  jugadores: T[],
  busqueda: string,
): T[] {
  const q = busqueda.trim().toLowerCase()
  if (!q) return jugadores
  return jugadores.filter((j) => `${j.nombre} ${j.apellidos} ${j.apodo || ''}`.toLowerCase().includes(q))
}

/**
 * Qué pasa en la caché del navegador cuando un jugador cambia de equipo.
 *
 * El cambio se pinta AL INSTANTE (antes de que responda el servidor): la ficha, la tabla de
 * ambos equipos, los contadores de Gestión → Equipos y la Base del club se corrigen con
 * `parchearTraslado`. Después se revalida contra el servidor para confirmar (y deshacer si falló).
 */
const PATRONES = [
  '/jugadores', '/club/', '/equipos', '/plantilla', '/llamamientos', '/temporadas', '/convocatorias',
]

export function claveAfectadaPorTraslado(clave: unknown): boolean {
  if (typeof clave !== 'string') return false
  return PATRONES.some((p) => clave.includes(p))
}

export interface EquipoDestino {
  id: string
  nombre: string
  categoria?: string | null
}

export interface Traslado {
  /** Jugador ya con el equipo nuevo (equipo_id y equipos). */
  jugador: { id: string; equipo_id: string; equipos?: { nombre: string; categoria?: string | null } | null } & Record<string, unknown>
  origenId: string
  destino: EquipoDestino
}

export type Parche = { tipo: 'nada' } | { tipo: 'descartar' } | { tipo: 'parche'; datos: unknown }

const NADA: Parche = { tipo: 'nada' }
type Fila = Record<string, unknown>

/** Aplica `fn` a la lista, sea un array o un `{ data: [...] }`. */
function enLista(datos: unknown, fn: (filas: Fila[]) => Fila[], total?: (antes: number, despues: number) => number): unknown {
  if (Array.isArray(datos)) return fn(datos as Fila[])
  if (datos && typeof datos === 'object' && Array.isArray((datos as { data?: unknown }).data)) {
    const o = datos as { data: Fila[]; total?: number } & Fila
    const nueva = fn(o.data)
    const out: Fila = { ...o, data: nueva }
    if (typeof o.total === 'number' && total) out.total = total(o.data.length, nueva.length)
    return out
  }
  return datos
}

function parametro(clave: string, nombre: string): string | null {
  const i = clave.indexOf('?')
  return i < 0 ? null : new URLSearchParams(clave.slice(i + 1)).get(nombre)
}

export function parchearTraslado(clave: string, datos: unknown, t: Traslado): Parche {
  const id = t.jugador.id
  const equipoNuevo = { id: t.destino.id, nombre: t.destino.nombre, categoria: t.destino.categoria ?? null }
  const ruta = clave.split('?')[0]

  if (ruta === `/jugadores/${id}`) return { tipo: 'parche', datos: t.jugador }
  if (ruta.startsWith(`/jugadores/${id}/`)) return { tipo: 'descartar' }

  // Lista de jugadores de un equipo (Plantilla) o de todo el club
  if (ruta === '/jugadores') {
    const filtro = parametro(clave, 'equipo_id')
    if (filtro === t.origenId) {
      return { tipo: 'parche', datos: enLista(datos, (f) => f.filter((j) => j.id !== id), (a, d) => d) }
    }
    if (filtro === t.destino.id) {
      return {
        tipo: 'parche',
        datos: enLista(
          datos,
          (f) => (f.some((j) => j.id === id) ? f : [t.jugador as Fila, ...f]),
          (_a, d) => d,
        ),
      }
    }
    if (filtro === null) {
      return { tipo: 'parche', datos: enLista(datos, (f) => f.map((j) => (j.id === id ? { ...j, ...t.jugador } : j))) }
    }
    return NADA
  }

  // Gestión → Equipos: contadores
  if (ruta === '/club/equipos') {
    return {
      tipo: 'parche',
      datos: enLista(datos, (f) =>
        f.map((e) => {
          const n = typeof e.num_jugadores === 'number' ? e.num_jugadores : 0
          if (e.id === t.origenId) return { ...e, num_jugadores: Math.max(0, n - 1) }
          if (e.id === t.destino.id) return { ...e, num_jugadores: n + 1 }
          return e
        }),
      ),
    }
  }
  if (ruta.startsWith('/club/equipos/') || ruta === '/club/control') return { tipo: 'descartar' }

  // Base del club (llamamientos): cada fila lleva su equipo
  if (ruta === '/club/base-jugadores') {
    return {
      tipo: 'parche',
      datos: enLista(datos, (f) => f.map((j) => (j.id === id ? { ...j, equipo: equipoNuevo } : j))),
    }
  }

  // Gestión → Jugadores del club
  if (ruta === '/club/jugadores') {
    const filtro = parametro(clave, 'equipo_id')
    if (filtro === t.origenId) {
      return { tipo: 'parche', datos: enLista(datos, (f) => f.filter((j) => j.id !== id), (a, d) => d) }
    }
    if (filtro && filtro !== t.destino.id) return NADA
    return {
      tipo: 'parche',
      datos: enLista(datos, (f) =>
        f.map((j) => (j.id === id ? { ...j, equipo_id: t.destino.id, equipos: { ...equipoNuevo } } : j)),
      ),
    }
  }

  return NADA
}

type Mutador = (
  clave: unknown,
  datos?: unknown,
  opciones?: { revalidate?: boolean },
) => Promise<unknown>

/** Pinta el traslado en toda la caché conocida, sin esperar al servidor. */
export async function aplicarTrasladoEnCache(mutate: Mutador, t: Traslado): Promise<void> {
  const claves: string[] = []
  await mutate((k: unknown) => {
    if (typeof k === 'string' && claveAfectadaPorTraslado(k)) claves.push(k)
    return false
  })
  await Promise.all(
    claves.map((k) =>
      mutate(
        k,
        (actual: unknown) => {
          const p = parchearTraslado(k, actual, t)
          return p.tipo === 'parche' ? p.datos : p.tipo === 'descartar' ? undefined : actual
        },
        { revalidate: false },
      ),
    ),
  )
}

/**
 * Botón flotante del hub: posición, imán a los bordes y agrupación de conversaciones.
 * Lógica pura (sin React ni DOM): se prueba con node --test.
 */

export const TAM_BOTON = 56
export const MARGEN = 12
/** Movimiento máximo (px) para que un gesto cuente como clic y no como arrastre. */
export const UMBRAL_CLIC = 6
/** Zona central (fracción del ancho y del alto) de la que la repulsión empuja a una esquina. */
export const ZONA_CENTRAL = { desde: 0.3, hasta: 0.7 }

export type Lado = 'izq' | 'der'

/** Posición persistida: lado y fracción vertical (0 arriba, 1 abajo) del recorrido útil. */
export interface PosicionHub {
  lado: Lado
  fy: number
}

export interface Viewport {
  ancho: number
  alto: number
  /** Espacio ocupado abajo (bottom-nav en móvil). */
  inferior: number
  /** Espacio ocupado arriba (cabecera). */
  superior: number
}

export const POSICION_INICIAL: PosicionHub = { lado: 'der', fy: 1 }

export function clamp(n: number, min: number, max: number): number {
  if (max < min) return min
  return n < min ? min : n > max ? max : n
}

function rangoY(v: Viewport): { min: number; max: number } {
  const min = v.superior + MARGEN
  const max = v.alto - v.inferior - MARGEN - TAM_BOTON
  return { min, max: Math.max(min, max) }
}

function rangoX(v: Viewport): { min: number; max: number } {
  return { min: MARGEN, max: Math.max(MARGEN, v.ancho - MARGEN - TAM_BOTON) }
}

/** Esquina de la pantalla más cercana a un punto (centro del botón). */
export function esquinaMasCercana(cx: number, cy: number, v: Viewport): { lado: Lado; fy: 0 | 1 } {
  return { lado: cx < v.ancho / 2 ? 'izq' : 'der', fy: cy < (v.superior + (v.alto - v.inferior)) / 2 ? 0 : 1 }
}

/** Posición en píxeles (esquina superior izquierda del botón) para una posición guardada. */
export function aPixeles(p: PosicionHub, v: Viewport): { x: number; y: number } {
  const rx = rangoX(v)
  const ry = rangoY(v)
  const fy = clamp(p.fy, 0, 1)
  return { x: p.lado === 'izq' ? rx.min : rx.max, y: Math.round(ry.min + (ry.max - ry.min) * fy) }
}

/**
 * Al soltar el botón (x, y = esquina superior izquierda):
 * - en el 40% central se empuja a la esquina más próxima (repulsión desde el centro);
 * - fuera, se pega al borde lateral más cercano conservando la altura (acotada).
 */
export function resolverSuelta(x: number, y: number, v: Viewport): PosicionHub {
  const cx = x + TAM_BOTON / 2
  const cy = y + TAM_BOTON / 2
  const ry = rangoY(v)
  const util = Math.max(1, v.alto - v.inferior - v.superior)
  const fx = cx / Math.max(1, v.ancho)
  const fyAbs = (cy - v.superior) / util
  const central =
    fx > ZONA_CENTRAL.desde && fx < ZONA_CENTRAL.hasta && fyAbs > ZONA_CENTRAL.desde && fyAbs < ZONA_CENTRAL.hasta
  if (central) return esquinaMasCercana(cx, cy, v)
  const recorrido = ry.max - ry.min
  const fy = recorrido <= 0 ? 1 : clamp((y - ry.min) / recorrido, 0, 1)
  return { lado: cx < v.ancho / 2 ? 'izq' : 'der', fy }
}

/** Mantiene el botón dentro de la pantalla mientras se arrastra. */
export function acotarArrastre(x: number, y: number, v: Viewport): { x: number; y: number } {
  const rx = rangoX(v)
  const ry = rangoY(v)
  return { x: clamp(x, rx.min, rx.max), y: clamp(y, ry.min, ry.max) }
}

export function esClic(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) < UMBRAL_CLIC
}

/** Valida lo leído de localStorage: cualquier cosa rara vuelve a la posición inicial. */
export function posicionGuardada(bruto: unknown): PosicionHub {
  if (typeof bruto === 'string') {
    try {
      return posicionGuardada(JSON.parse(bruto))
    } catch {
      return POSICION_INICIAL
    }
  }
  if (!bruto || typeof bruto !== 'object') return POSICION_INICIAL
  const { lado, fy } = bruto as { lado?: unknown; fy?: unknown }
  if ((lado !== 'izq' && lado !== 'der') || typeof fy !== 'number' || !isFinite(fy)) return POSICION_INICIAL
  return { lado, fy: clamp(fy, 0, 1) }
}

// ─── Agrupación de conversaciones (panel Mensajes) ───────────────────────────

export type GrupoHub = 'club' | 'equipo' | 'directo'

export interface ItemConversacion {
  id: string
  nombre: string
  noLeidos: number
  grupo: GrupoHub
  /** 'canal' y 'directo' abren una conversación; 'tablero' abre el tablero del equipo. */
  origen: 'canal' | 'directo' | 'tablero'
  ambito?: string | null
}

export interface GrupoConversaciones {
  grupo: GrupoHub
  titulo: string
  items: ItemConversacion[]
}

export const TITULO_GRUPO: Record<GrupoHub, string> = { club: 'Club', equipo: 'Equipo', directo: 'Directos' }

export interface CanalEntrada {
  id: string
  nombre: string
  no_leidos: number
  ambito: string | null
}

export interface DirectoEntrada {
  id: string
  nombre?: string | null
  tipo?: string | null
  updated_at?: string | null
  conversacion_participantes?: Array<{ usuario_id: string; ultimo_leido?: string | null }>
}

/** Una conversación heredada tiene algo sin leer si hubo actividad después de mi última lectura. */
export function directoSinLeer(c: DirectoEntrada, yoId: string): boolean {
  const mio = (c.conversacion_participantes ?? []).find((p) => String(p.usuario_id) === yoId)
  if (!mio || !c.updated_at) return false
  if (!mio.ultimo_leido) return true
  return Date.parse(c.updated_at) > Date.parse(mio.ultimo_leido) + 1000
}

function porActividad(a: DirectoEntrada, b: DirectoEntrada): number {
  const ta = a.updated_at ? Date.parse(a.updated_at) : 0
  const tb = b.updated_at ? Date.parse(b.updated_at) : 0
  return tb - ta
}

/**
 * Club (#general, #avisos), Equipo (tablero del equipo activo) y Directos (chat heredado).
 * Un grupo sin elementos no se devuelve. Los hilos de llamamiento no entran aquí: viven en su pestaña.
 */
export function agruparConversaciones(entrada: {
  canales: CanalEntrada[]
  equipoNombre: string | null
  directos: DirectoEntrada[]
  yoId: string
}): GrupoConversaciones[] {
  const club: ItemConversacion[] = entrada.canales.map((c) => ({
    id: c.id, nombre: c.nombre, noLeidos: c.no_leidos, grupo: 'club', origen: 'canal', ambito: c.ambito,
  }))
  const equipo: ItemConversacion[] = entrada.equipoNombre
    ? [{ id: 'tablero', nombre: 'Tablero de ' + entrada.equipoNombre, noLeidos: 0, grupo: 'equipo', origen: 'tablero' }]
    : []
  const directos: ItemConversacion[] = entrada.directos
    .slice()
    .sort(porActividad)
    .map((c) => ({
      id: c.id,
      nombre: (c.nombre ?? '').trim() || 'Conversación',
      noLeidos: directoSinLeer(c, entrada.yoId) ? 1 : 0,
      grupo: 'directo',
      origen: 'directo',
    }))
  const grupos: GrupoConversaciones[] = [
    { grupo: 'club', titulo: TITULO_GRUPO.club, items: club },
    { grupo: 'equipo', titulo: TITULO_GRUPO.equipo, items: equipo },
    { grupo: 'directo', titulo: TITULO_GRUPO.directo, items: directos },
  ]
  return grupos.filter((g) => g.items.length > 0)
}

/** Insignia del botón: mensajes sin leer del canal + llamamientos por responder. */
export function totalInsignia(mensajes: number, llamamientos: number): number {
  return Math.max(0, mensajes | 0) + Math.max(0, llamamientos | 0)
}

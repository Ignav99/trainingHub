export type SalaLinkStatus = 'offline' | 'cloud' | 'direct'

export const SALA_PING_MS = 4_000
export const SALA_RETRY_MS = 350
export const SALA_RETRY_MAX = 12
/** Órdenes fiables sin confirmar que se guardan para reintentar (las más viejas se sueltan). */
export const SALA_PENDING_MAX = 20
/** Con más que esto ya en cola de salida, un fotograma nuevo se descarta (el enlace no da más de sí). */
export const SALA_FRAME_BUFFER_LIMIT = 96 * 1024
/** Una orden sin confirmar tras tanto tiempo ya no es lo que el usuario quiere: se suelta en vez de aplicarse de golpe al volver. */
export const SALA_PENDING_TTL_MS = 10_000
/** Sin aviso de «vídeo directo ok» en este tiempo, el ordenador vuelve a mandar fotogramas por el servidor. */
export const SALA_VIDEO_OK_TTL_MS = 10_000
/** Pasado SALA_RETRY_MAX intentos, se reintenta solo cada tantos ciclos para no inundar un enlace malo. */
export const SALA_RETRY_SLOW_EVERY = 8
export const SALA_RECONNECT_BASE_MS = 400
export const SALA_RECONNECT_MAX_MS = 8_000
/** Por encima de esto el canal directo está atascado: el control sale por la nube. */
export const SALA_DC_BUFFER_LIMIT = 64 * 1024

export type SalaSendChannel = 'dc' | 'ws'

export const SALA_ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302'] },
]

/** Tope de bitrate del vídeo directo: sin él, un hotspot flojo se satura y todo va con retraso. */
export const SALA_VIDEO_MAX_BITRATE = 1_500_000

/** Solo entradas stun/turn/turns bien formadas del servidor; si no queda ninguna, se devuelve vacío. */
export function parseIceServers(raw: unknown): RTCIceServer[] {
  if (!Array.isArray(raw)) return []
  const out: RTCIceServer[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const entry = item as { urls?: unknown; username?: unknown; credential?: unknown }
    const urls = typeof entry.urls === 'string' ? [entry.urls] : entry.urls
    if (!Array.isArray(urls) || urls.length === 0) continue
    if (!urls.every((u) => typeof u === 'string' && /^(stun|turn|turns):/i.test(u))) continue
    const server: RTCIceServer = { urls: urls as string[] }
    if (typeof entry.username === 'string') server.username = entry.username
    if (typeof entry.credential === 'string') server.credential = entry.credential
    out.push(server)
  }
  return out
}

/** H.264 primero: es el códec que reproduce la tablet. */
export function orderVideoCodecs<T extends { mimeType: string }>(codecs: readonly T[]): T[] {
  const h264: T[] = []
  const rest: T[] = []
  for (const codec of codecs) {
    if (codec.mimeType.toLowerCase() === 'video/h264') h264.push(codec)
    else rest.push(codec)
  }
  return [...h264, ...rest]
}

export function reconnectDelay(attempt: number): number {
  const exp = Math.min(SALA_RECONNECT_MAX_MS, SALA_RECONNECT_BASE_MS * 2 ** Math.max(0, attempt))
  return exp
}

export function shouldApplySeq(lastApplied: number, incoming: number | undefined): boolean {
  if (typeof incoming !== 'number' || !Number.isFinite(incoming)) return true
  return incoming > lastApplied
}

export function salaLinkLabel(status: SalaLinkStatus, rttMs?: number | null): string {
  if (status === 'offline') return 'reconectando…'
  const base = status === 'direct' ? 'enlace directo' : 'en vivo'
  return typeof rttMs === 'number' && Number.isFinite(rttMs) ? `${base} · ${Math.round(rttMs)} ms` : base
}

/** Identificador de este enlace: tras recargar la página cambia y el otro lado no confunde los números de orden. */
export function newSalaSid(): string {
  const bytes = new Uint8Array(6)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export type SalaSeqState = { seen: Set<number>; groupMax: Map<string, number> }
export type SalaSeqTracker = Map<string, SalaSeqState>

/** Cuántos números recientes se recuerdan por emisor para detectar repetidos. */
const SALA_SEEN_MAX = 500

/**
 * Grupo de «estado» de un mensaje: ahí gana la última orden (play/pausa, diapositiva, estado del
 * ordenador). Las órdenes acumulativas (fotograma, salto) no tienen grupo: se aplican todas.
 */
export function salaSeqGroup(msg: {
  action?: unknown
  type?: unknown
  show?: unknown
  overlay?: unknown
  t?: unknown
  paused?: unknown
}): string | undefined {
  // Un mensaje con el «show» no se descarta aunque ya haya llegado otro posterior: lleva la lista de diapositivas.
  if (msg.show !== undefined && msg.show !== null) return undefined
  if (msg.action === 'play' || msg.action === 'pause') return 'reproduccion'
  if (msg.action === 'select') return 'diapositiva'
  if (typeof msg.action === 'string') return undefined
  // Solo dibujos (sin posición ni pausa): su propia cola, para que no los tape un empuje de estado.
  if (Array.isArray(msg.overlay) && msg.t == null && msg.paused == null) return 'overlay'
  return 'estado'
}

/**
 * Decide si un mensaje fiable se aplica. Se lleva por emisor (`sid`): si el otro aparato se recarga
 * y vuelve a contar desde 1, sus órdenes se aplican. Un repetido nunca se aplica dos veces; una orden
 * de estado más vieja que otra ya aplicada de su grupo tampoco (llegó tarde tras un reintento).
 */
export function acceptSeq(
  tracker: SalaSeqTracker,
  sid: string | undefined,
  seq: number | undefined,
  group?: string,
): boolean {
  if (typeof seq !== 'number' || !Number.isFinite(seq)) return true
  const key = sid || ''
  let state = tracker.get(key)
  if (!state) {
    state = { seen: new Set(), groupMax: new Map() }
    tracker.set(key, state)
  }
  if (state.seen.has(seq)) return false
  state.seen.add(seq)
  if (state.seen.size > SALA_SEEN_MAX) {
    const oldest = state.seen.values().next().value
    if (oldest !== undefined) state.seen.delete(oldest)
  }
  if (!group) return true
  const max = state.groupMax.get(group) ?? 0
  if (seq < max) return false
  state.groupMax.set(group, seq)
  return true
}

/** Quita las órdenes pendientes de una clase (p. ej. dibujos viejos): solo importa la última. */
export function dropPendingByKey<T extends { key?: string }>(pending: Map<number, T>, key: string): void {
  pending.forEach((entry, seq) => {
    if (entry.key === key) pending.delete(seq)
  })
}

/**
 * Espera extra entre fotogramas: sube si el enlace no absorbe el último (se descartó) y baja
 * poco a poco cuando vuelve a ir bien. 0 = ritmo normal.
 */
export function nextFrameSlow(prev: number, sent: boolean): number {
  if (sent) return Math.max(0, prev - 100)
  return Math.min(2000, Math.max(300, prev * 1.6))
}

/** Guarda una orden por número de orden; si se pasa del tope suelta la más antigua. */
export function pushPending<T>(pending: Map<number, T>, seq: number, entry: T, max = SALA_PENDING_MAX): void {
  pending.set(seq, entry)
  while (pending.size > max) {
    const oldest = pending.keys().next().value
    if (oldest === undefined) break
    pending.delete(oldest)
  }
}

/** Reintento rápido las primeras veces y espaciado después. */
export function shouldRetryNow(tries: number, tick: number): boolean {
  return tries < SALA_RETRY_MAX || tick % SALA_RETRY_SLOW_EVERY === 0
}

/** Media móvil del retraso medido: un pico suelto no baila el número. */
export function smoothRtt(prev: number | null, sample: number): number {
  if (!Number.isFinite(sample) || sample < 0) return prev ?? 0
  return prev === null ? sample : prev * 0.7 + sample * 0.3
}

export function sameSalaCode(incoming: string, current: string): boolean {
  if (!incoming) return true
  return incoming.trim().toUpperCase() === current.trim().toUpperCase()
}

/**
 * La tablet entra siempre con el código del QR. Un token a medias o un equipo
 * que aún no cargó no puede dejar la sala sin abrir.
 */
export function salaSocketMode(input: {
  role: 'host' | 'tablet'
  accessToken?: string | null
  equipoId?: string | null
  guestPass?: string | null
  code?: string | null
}): 'jwt' | 'guest' | 'off' {
  const code = (input.code || '').trim()
  const pass = (input.guestPass || '').trim()
  if (input.role === 'tablet' || pass) return code ? 'guest' : 'off'
  if (input.accessToken && input.equipoId) return 'jwt'
  if (code) return 'guest'
  return 'off'
}

/**
 * Un mensaje fiable sale por el canal directo y por el websocket.
 * Si el directo está abierto pero el buffer no baja (datos móviles), no se usa.
 */
export function salaSendTargets(input: {
  reliable: boolean
  dcOpen: boolean
  dcBuffered: number
  wsOpen: boolean
}): SalaSendChannel[] {
  const buffered = Number.isFinite(input.dcBuffered) ? input.dcBuffered : SALA_DC_BUFFER_LIMIT
  const dcHealthy = input.dcOpen && buffered < SALA_DC_BUFFER_LIMIT
  if (!input.reliable) {
    if (dcHealthy) return ['dc']
    if (input.wsOpen) return ['ws']
    if (input.dcOpen) return ['dc']
    return []
  }
  const targets: SalaSendChannel[] = []
  if (dcHealthy) targets.push('dc')
  if (input.wsOpen) targets.push('ws')
  if (targets.length === 0 && input.dcOpen) targets.push('dc')
  return targets
}

export function wrapSalaEnvelope(
  type: string,
  code: string,
  role: string,
  payload: Record<string, unknown>,
): Record<string, unknown> {
  return {
    type,
    session_code: code.trim().toUpperCase(),
    role,
    ...payload,
  }
}

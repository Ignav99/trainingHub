/**
 * Comunicación del club: tipos y lógica pura (sin React ni red; se prueba con node --test).
 * Los tipos replican lo que devuelve backend/app/models/canal_club.py (respuestas reales).
 * Si cambia allí, cambia aquí. Solo se importan valores con rutas relativas `.ts`.
 */

export type AmbitoConversacion = 'general' | 'avisos' | 'llamamiento'
export type TipoEntidad = 'jugador' | 'sesion' | 'partido'

export interface UsuarioCanal {
  id: string
  nombre: string | null
  apellidos: string | null
  avatar_url: string | null
  rol: string | null
}

export interface ParticipanteCanal extends UsuarioCanal {
  ultimo_leido: string | null
}

/** `tipo` llega como texto libre del servidor; solo los de TipoEntidad tienen ruta. */
export interface EntidadEnlace {
  tipo: string
  id: string
  titulo: string
  fecha?: string | null
  foto_url?: string | null
}

export interface ResumenConversacion {
  id: string
  /** El servidor lo declara opcional (conversaciones heredadas sin ámbito). */
  ambito: AmbitoConversacion | null
  tipo: string | null
  nombre: string
  referencia_id: string | null
  puede_escribir: boolean
  puede_fijar: boolean
  no_leidos: number
  updated_at: string | null
}

export interface DetalleConversacion extends ResumenConversacion {
  participantes: ParticipanteCanal[]
}

export interface ListaCanalesRespuesta {
  canales: ResumenConversacion[]
  hilos: ResumenConversacion[]
  total_no_leidos: number
}

export interface NoLeidosRespuesta {
  total: number
  disponible: boolean
}

export interface MensajeCanal {
  id: string
  conversacion_id: string
  autor_id: string
  autor: UsuarioCanal | null
  contenido: string | null
  tipo: string
  fijado: boolean
  editado: boolean
  editado_en: string | null
  borrado: boolean
  borrado_en: string | null
  borrado_por: string | null
  entidad: EntidadEnlace | null
  created_at: string | null
  /** Solo en cliente: enviado y aún sin confirmar por el servidor. */
  provisional?: boolean
}

export interface PaginaMensajes {
  data: MensajeCanal[]
  fijados: MensajeCanal[]
  hay_mas: boolean
  siguiente_antes: string | null
}

export interface VersionMensaje {
  contenido: string | null
  editado_por: UsuarioCanal | null
  editado_en: string | null
}

export interface HistorialMensaje {
  mensaje_id: string
  contenido_actual: string | null
  borrado: boolean
  versiones: VersionMensaje[]
}

export interface NuevoMensaje {
  contenido: string
  entidad_tipo?: TipoEntidad
  entidad_id?: string
}

export interface MencionElegida {
  id: string
  nombre: string
}

// ─── Claves SWR ──────────────────────────────────────────────────────────────
// Todas llevan "comunicacion": swrPersistCore las excluye del disco (hay test).

export const CANALES_KEY = '/comunicacion/canales'
export const NO_LEIDOS_KEY = '/comunicacion/no-leidos'
export const claveDetalle = (id: string) => `/comunicacion/canales/${id}`
export const claveMensajes = (id: string) => `/comunicacion/canales/${id}/mensajes`
export const claveHistorial = (id: string, mensajeId: string) => `/comunicacion/canales/${id}/mensajes/${mensajeId}/historial`
export const claveHiloLlamamiento = (llamamientoId: string) => `/comunicacion/llamamiento/${llamamientoId}`

/** Tope del texto escrito. Deja margen a las marcas de mención (el servidor admite 4000). */
export const MAX_CARACTERES = 3800
/** A partir de aquí se enseña el contador de caracteres. */
export const AVISO_CARACTERES = 3400

export const DESCRIPCION_AMBITO: Record<AmbitoConversacion, string> = {
  general: 'Todo el cuerpo técnico y la directiva del club.',
  avisos: 'Comunicados de la directiva. Todos leen; escribe la directiva.',
  llamamiento: 'Solo las partes del llamamiento y la directiva.',
}

export function placeholderCompositor(ambito: AmbitoConversacion | null): string {
  if (ambito === 'avisos') return 'Escribe un aviso para todo el club…'
  if (ambito === 'llamamiento') return 'Escribe a las partes del llamamiento…'
  return 'Escribe al club…'
}

// ─── Enlaces a jugador, sesión o partido ─────────────────────────────────────

const UUID_TXT = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}'
const RUTAS: Array<{ tipo: TipoEntidad; re: RegExp }> = [
  { tipo: 'jugador', re: new RegExp('/plantilla/(' + UUID_TXT + ')(?![0-9a-fA-F-])') },
  { tipo: 'sesion', re: new RegExp('/sesiones/(' + UUID_TXT + ')(?![0-9a-fA-F-])') },
  { tipo: 'partido', re: new RegExp('/partidos/(' + UUID_TXT + ')(?![0-9a-fA-F-])') },
]

export const RUTA_ENTIDAD: Record<TipoEntidad, string> = {
  jugador: '/plantilla/',
  sesion: '/sesiones/',
  partido: '/partidos/',
}

export const ETIQUETA_ENTIDAD: Record<TipoEntidad, string> = {
  jugador: 'Jugador',
  sesion: 'Sesión',
  partido: 'Partido',
}

export function esTipoEntidad(tipo: string): tipo is TipoEntidad {
  return tipo === 'jugador' || tipo === 'sesion' || tipo === 'partido'
}

/** Primer enlace de Kabin-e pegado en el texto (jugador, sesión o partido). */
export function detectarEntidad(texto: string): { entidad_tipo: TipoEntidad; entidad_id: string } | null {
  let mejor: { entidad_tipo: TipoEntidad; entidad_id: string; pos: number } | null = null
  for (const ruta of RUTAS) {
    const m = ruta.re.exec(texto)
    if (m && (mejor === null || m.index < mejor.pos)) {
      mejor = { entidad_tipo: ruta.tipo, entidad_id: m[1].toLowerCase(), pos: m.index }
    }
  }
  return mejor ? { entidad_tipo: mejor.entidad_tipo, entidad_id: mejor.entidad_id } : null
}

/** Enlace de vuelta; null si el servidor manda un tipo que esta versión no conoce. */
export function hrefEntidad(e: Pick<EntidadEnlace, 'tipo' | 'id'>): string | null {
  return esTipoEntidad(e.tipo) ? RUTA_ENTIDAD[e.tipo] + e.id : null
}

// ─── Personas y menciones (mismo formato que el tablero: @[Nombre](uuid)) ─────

const MENCION_FUENTE = '@\\[([^\\]\\n]{1,80})\\]\\(([0-9a-fA-F-]{36})\\)'

export type Trozo = { tipo: 'texto'; texto: string } | { tipo: 'mencion'; nombre: string; id: string }

export function nombreCompleto(u?: Pick<UsuarioCanal, 'nombre' | 'apellidos'> | null): string {
  if (!u) return 'Alguien'
  return `${u.nombre ?? ''} ${u.apellidos ?? ''}`.trim() || 'Alguien'
}

/** Nombre y primer apellido, sin caracteres que rompan la marca de mención. */
export function nombreCorto(u?: Pick<UsuarioCanal, 'nombre' | 'apellidos'> | null): string {
  if (!u) return 'Alguien'
  const apellido = (u.apellidos ?? '').trim().split(/\s+/)[0] ?? ''
  return `${(u.nombre ?? '').trim()} ${apellido}`.replace(/[[\]\n]/g, '').trim() || 'Alguien'
}

export function trocear(contenido: string): Trozo[] {
  const out: Trozo[] = []
  const re = new RegExp(MENCION_FUENTE, 'g')
  let ultimo = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(contenido)) !== null) {
    if (m.index > ultimo) out.push({ tipo: 'texto', texto: contenido.slice(ultimo, m.index) })
    out.push({ tipo: 'mencion', nombre: m[1], id: m[2].toLowerCase() })
    ultimo = m.index + m[0].length
  }
  if (ultimo < contenido.length) out.push({ tipo: 'texto', texto: contenido.slice(ultimo) })
  return out
}

export function textoPlano(contenido: string): string {
  return contenido.replace(new RegExp(MENCION_FUENTE, 'g'), (_t: string, nombre: string) => '@' + nombre)
}

/** Texto visible (``@Nombre``) → texto con marcas. Una mención que ya no está en el texto no se envía. */
export function aTokens(texto: string, elegidas: MencionElegida[]): string {
  let out = texto
  for (const e of elegidas) {
    const marca = '@' + e.nombre
    const i = out.indexOf(marca)
    if (i >= 0) out = out.slice(0, i) + '@[' + e.nombre + '](' + e.id + ')' + out.slice(i + marca.length)
  }
  return out
}

/** Texto con marcas → texto visible y menciones elegidas (para editar un mensaje). */
export function desdeTokens(contenido: string): { texto: string; elegidas: MencionElegida[] } {
  const elegidas: MencionElegida[] = []
  const texto = contenido.replace(new RegExp(MENCION_FUENTE, 'g'), (_t: string, nombre: string, id: string) => {
    elegidas.push({ id: id.toLowerCase(), nombre })
    return '@' + nombre
  })
  return { texto, elegidas }
}

export function nuevoMensaje(texto: string, elegidas: MencionElegida[] = []): NuevoMensaje | null {
  const limpio = texto.trim()
  if (!limpio || limpio.length > MAX_CARACTERES) return null
  const contenido = aTokens(limpio, elegidas)
  const entidad = detectarEntidad(limpio)
  return entidad ? { contenido, entidad_tipo: entidad.entidad_tipo, entidad_id: entidad.entidad_id } : { contenido }
}

// ─── Visto por ───────────────────────────────────────────────────────────────

export function vistoPor(m: MensajeCanal, participantes: ParticipanteCanal[]): { vistos: ParticipanteCanal[]; total: number } {
  const otros = participantes.filter((p) => p.id !== m.autor_id)
  if (!m.created_at || m.borrado || m.provisional) return { vistos: [], total: otros.length }
  const t = Date.parse(m.created_at)
  const vistos = otros.filter((p) => p.ultimo_leido !== null && Date.parse(p.ultimo_leido) >= t)
  return { vistos, total: otros.length }
}

export function textoVisto(vistos: number, total: number): string {
  if (total === 0) return ''
  if (vistos === 0) return 'Enviado'
  if (vistos >= total) return 'Visto por todos'
  return `Visto por ${vistos} de ${total}`
}

// ─── Fechas ──────────────────────────────────────────────────────────────────

const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]

function dosCifras(n: number): string {
  return n < 10 ? '0' + n : String(n)
}

function fecha(iso: string | null): Date | null {
  if (!iso) return null
  const d = new Date(iso)
  return isNaN(d.getTime()) ? null : d
}

/** Día local (AAAA-MM-DD) de una marca de tiempo; vacío si no hay fecha. */
export function claveDia(iso: string | null): string {
  const d = fecha(iso)
  if (!d) return ''
  return d.getFullYear() + '-' + dosCifras(d.getMonth() + 1) + '-' + dosCifras(d.getDate())
}

export function etiquetaDia(clave: string, hoy: Date = new Date()): string {
  if (!clave) return 'Enviando'
  const partes = clave.split('-').map(Number)
  const dia = new Date(partes[0], partes[1] - 1, partes[2])
  const base = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())
  const dias = Math.round((base.getTime() - dia.getTime()) / 86_400_000)
  if (dias === 0) return 'Hoy'
  if (dias === 1) return 'Ayer'
  const texto = partes[2] + ' de ' + MESES[partes[1] - 1]
  return partes[0] === hoy.getFullYear() ? texto : texto + ' de ' + partes[0]
}

export function horaCorta(iso: string | null): string {
  const d = fecha(iso)
  return d ? dosCifras(d.getHours()) + ':' + dosCifras(d.getMinutes()) : ''
}

export function fechaHoraCanal(iso: string | null): string {
  const d = fecha(iso)
  if (!d) return ''
  return d.getDate() + ' de ' + MESES[d.getMonth()] + ' de ' + d.getFullYear() + ', ' + horaCorta(iso)
}

export function agruparPorDia(mensajes: MensajeCanal[]): Array<{ clave: string; mensajes: MensajeCanal[] }> {
  const grupos: Array<{ clave: string; mensajes: MensajeCanal[] }> = []
  for (const m of mensajes) {
    const clave = claveDia(m.created_at)
    const ultimo = grupos[grupos.length - 1]
    if (ultimo && ultimo.clave === clave) ultimo.mensajes.push(m)
    else grupos.push({ clave, mensajes: [m] })
  }
  return grupos
}

// ─── Caché de mensajes ───────────────────────────────────────────────────────

function instante(m: MensajeCanal): number {
  const t = m.created_at ? Date.parse(m.created_at) : NaN
  return isNaN(t) ? Infinity : t
}

/** Une dos listas por id (gana la segunda) y ordena por fecha; sin fecha, al final. */
export function fusionarMensajes(a: MensajeCanal[], b: MensajeCanal[]): MensajeCanal[] {
  const porId: Record<string, MensajeCanal> = {}
  const orden: string[] = []
  for (const m of a.concat(b)) {
    if (!(m.id in porId)) orden.push(m.id)
    porId[m.id] = m
  }
  return orden
    .map((id) => porId[id])
    .sort((x, y) => {
      const dx = instante(x)
      const dy = instante(y)
      return dx === dy ? 0 : dx < dy ? -1 : 1
    })
}

export function reemplazarEnPagina(p: PaginaMensajes, m: MensajeCanal): PaginaMensajes {
  const data = p.data.map((x) => (x.id === m.id ? m : x))
  const sinEste = p.fijados.filter((x) => x.id !== m.id)
  const fijados = m.fijado && !m.borrado ? [m].concat(sinEste) : sinEste
  return { ...p, data, fijados }
}

export function marcarBorrado(m: MensajeCanal, yoId: string, ahora: string): MensajeCanal {
  return { ...m, borrado: true, borrado_en: ahora, borrado_por: yoId, contenido: null, fijado: false, entidad: null }
}

export function mensajeProvisional(
  yo: UsuarioCanal,
  conversacionId: string,
  nuevo: NuevoMensaje,
  ahora: string,
  n: number,
): MensajeCanal {
  return {
    id: 'tmp-' + n,
    conversacion_id: conversacionId,
    autor_id: yo.id,
    autor: yo,
    contenido: nuevo.contenido,
    tipo: 'texto',
    fijado: false,
    editado: false,
    editado_en: null,
    borrado: false,
    borrado_en: null,
    borrado_por: null,
    entidad: null,
    created_at: ahora,
    provisional: true,
  }
}

export function puedeEditar(m: MensajeCanal, yoId: string): boolean {
  return !m.borrado && !m.provisional && m.autor_id === yoId
}

export function puedeBorrar(m: MensajeCanal, yoId: string, directiva: boolean): boolean {
  return !m.borrado && !m.provisional && (m.autor_id === yoId || directiva)
}

// ─── Contador y errores ──────────────────────────────────────────────────────

/**
 * Roles que tienen club.canal (cuerpo técnico, directiva y administración). Lista cerrada:
 * jugador, tutor, visualizador o un rol desconocido no ven la entrada ni sondean el contador.
 */
const ROLES_CON_CANAL: readonly string[] = [
  'entrenador_principal', 'segundo_entrenador', 'preparador_fisico', 'entrenador_porteros',
  'analista', 'fisio', 'nutricionista', 'delegado', 'delegado_equipo',
  'presidente', 'administrador_club', 'coordinador_club', 'director_deportivo', 'secretario',
  'admin', 'superadmin_plataforma', 'tecnico_principal', 'tecnico_asistente',
]

export function tieneCanalClub(rol: string | null | undefined): boolean {
  return !!rol && ROLES_CON_CANAL.indexOf(rol) !== -1
}

export function cifraBadge(n: number): string {
  return n > 99 ? '99+' : String(n)
}

/** 503 = el servidor aún no tiene la migración 095: es un estado, no un fallo que reintentar. */
export function canalNoDisponible(status: number | undefined): boolean {
  return status === 503
}

export function mensajeErrorCanal(status: number | undefined, mensaje: string | undefined): string {
  const m = (mensaje ?? '').trim()
  if (status === 503) return 'El canal del club todavía no está activo en el servidor. Avisa al administrador del club.'
  if (status === undefined) return 'Sin conexión. Inténtalo cuando vuelva la red.'
  if (status === 403) return m && !m.startsWith('Permisos insuficientes') ? m : 'No tienes acceso a esta conversación.'
  if (status === 404) return m && m !== 'Not Found' ? m : 'Esta conversación ya no existe.'
  if (status === 409) return m || 'Alguien cambió este mensaje. Recarga la conversación.'
  return m || 'No se pudo completar. Inténtalo de nuevo.'
}

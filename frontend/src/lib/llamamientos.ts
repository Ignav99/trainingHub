/**
 * Llamamientos entre equipos del club y base de jugadores: tipos y lógica pura.
 *
 * Sin React ni red: se prueba con `node --test`. Los tipos replican
 * backend/app/models/llamamiento.py (Optional -> `| null`). Si cambia el schema,
 * cambia aquí. Solo se importan valores con rutas relativas `.ts`.
 */

export type TipoLlamamiento = 'sesion' | 'partido' | 'periodo'
export type EstadoLlamamiento = 'pendiente' | 'aceptado' | 'rechazado' | 'cancelado' | 'expirado'
export type AccionLlamamiento = 'aceptar' | 'rechazar' | 'cancelar'
export type LadoBandeja = 'recibidos' | 'enviados' | 'club'

export interface ResumenJugadorLlamamiento {
  id: string
  nombre: string | null
  apellidos: string | null
  foto_url: string | null
}

export interface ResumenEquipoClub {
  id: string
  nombre: string | null
  categoria: string | null
  temporada?: string | null
  activo?: boolean | null
}

export interface Llamamiento {
  id: string
  organizacion_id: string
  jugador_id: string
  equipo_origen_id: string
  equipo_destino_id: string
  tipo: TipoLlamamiento
  sesion_id: string | null
  partido_id: string | null
  fecha_desde: string
  fecha_hasta: string
  motivo: string | null
  estado: EstadoLlamamiento
  solicitado_por: string | null
  resuelto_por: string | null
  resuelto_en: string | null
  respuesta_motivo: string | null
  /** Conversación previa entre las partes (null hasta que alguien la abre). */
  conversacion_id?: string | null
  created_at: string | null
  updated_at: string | null
  jugador: ResumenJugadorLlamamiento | null
  equipo_origen: ResumenEquipoClub | null
  equipo_destino: ResumenEquipoClub | null
  puedo_resolver: boolean
}

export interface BandejaLlamamientos {
  enviados: Llamamiento[]
  recibidos: Llamamiento[]
  club: Llamamiento[]
}

export interface PeticionLlamamiento {
  jugador_id: string
  equipo_destino_id: string
  tipo: TipoLlamamiento
  sesion_id?: string
  partido_id?: string
  fecha_desde?: string
  fecha_hasta?: string
  motivo?: string
}

export interface LlamamientoResumen {
  id: string
  estado: EstadoLlamamiento
  tipo: TipoLlamamiento
  fecha_desde: string
  fecha_hasta: string
}

export interface BaseJugadorItem {
  id: string
  nombre: string | null
  apellidos: string | null
  apodo: string | null
  foto_url: string | null
  dorsal: number | null
  posicion_principal: string | null
  anio_nacimiento: number | null
  tipo_jugador: string
  disponible: boolean
  equipo: ResumenEquipoClub
  es_de_mi_equipo: boolean
  llamamiento: LlamamientoResumen | null
  /** Ids de MIS equipos para los que es convocable según las normas; null/ausente = sin restricción. */
  convocable_para?: string[] | null
}

export interface BaseJugadoresRespuesta {
  data: BaseJugadorItem[]
  total: number
  page: number
  limit: number
}

/** Lo mínimo para pedir a un jugador (BaseJugadorItem lo cumple). */
export interface JugadorPedible {
  id: string
  nombre: string | null
  apellidos: string | null
  apodo?: string | null
  foto_url: string | null
  dorsal?: number | null
  equipo: ResumenEquipoClub
}

export const ESTADO_TEXTO: Record<EstadoLlamamiento, string> = {
  pendiente: 'Esperando confirmación',
  aceptado: 'Aceptado',
  rechazado: 'Rechazado',
  cancelado: 'Cancelado',
  expirado: 'Caducado',
}

export const TIPO_TEXTO: Record<TipoLlamamiento, string> = {
  sesion: 'Entreno',
  partido: 'Partido',
  periodo: 'Periodo',
}

/** Roles de club con llamamiento.resolver (backend/app/security/permissions.py). */
export const ROLES_DIRECTIVA_RESOLUTORA = [
  'administrador_club',
  'coordinador_club',
  'presidente',
  'director_deportivo',
  'admin',
] as const

export function esDirectivaResolutora(rol: string | null | undefined): boolean {
  return !!rol && (ROLES_DIRECTIVA_RESOLUTORA as readonly string[]).includes(rol)
}

/** Forma del estado (components/ui/estado.tsx). Color solo para lo que pide acción. */
export type MarcaEstado = 'aviso' | 'disponible' | 'baja' | 'neutro'

export function marcaEstado(estado: EstadoLlamamiento): MarcaEstado {
  if (estado === 'pendiente') return 'aviso'
  if (estado === 'aceptado') return 'disponible'
  if (estado === 'rechazado') return 'baja'
  return 'neutro'
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

function dia(iso: string): string {
  return iso.slice(0, 10)
}

export function hoyISO(ahora: Date = new Date()): string {
  const m = String(ahora.getMonth() + 1).padStart(2, '0')
  const d = String(ahora.getDate()).padStart(2, '0')
  return `${ahora.getFullYear()}-${m}-${d}`
}

export function fechaCorta(iso: string): string {
  const [, m, d] = dia(iso).split('-').map(Number)
  return `${d} ${MESES[m - 1]}`
}

export function rangoFechas(desde: string, hasta: string): string {
  if (dia(desde) === dia(hasta)) return fechaCorta(desde)
  return `${fechaCorta(desde)} – ${fechaCorta(hasta)}`
}

export function diasEntre(desde: string, hasta: string): number {
  const [y1, m1, d1] = dia(desde).split('-').map(Number)
  const [y2, m2, d2] = dia(hasta).split('-').map(Number)
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000)
}

export function nombreJugador(
  j: { apodo?: string | null; nombre?: string | null; apellidos?: string | null } | null | undefined,
): string {
  if (!j) return 'Jugador'
  const apodo = j.apodo?.trim()
  if (apodo) return apodo
  const completo = `${j.nombre ?? ''} ${j.apellidos ?? ''}`.replace(/\s+/g, ' ').trim()
  return completo || 'Jugador'
}

export function abierto(estado: EstadoLlamamiento): boolean {
  return estado === 'pendiente' || estado === 'aceptado'
}

/** Espejo de backend/app/services/acceso_jugador.py:cubre + fechas. No mira el estado. */
export function cubre(
  ll: Pick<Llamamiento, 'tipo' | 'sesion_id' | 'partido_id' | 'fecha_desde' | 'fecha_hasta'>,
  ev: { fecha: string; sesionId?: string | null; partidoId?: string | null },
): boolean {
  const f = dia(ev.fecha)
  if (f < dia(ll.fecha_desde) || f > dia(ll.fecha_hasta)) return false
  if (ll.tipo === 'periodo') return true
  const sesionId = ev.sesionId ?? null
  const partidoId = ev.partidoId ?? null
  if (sesionId === null && partidoId === null) return true
  if (ll.tipo === 'sesion') return sesionId !== null && ll.sesion_id === sesionId
  if (ll.tipo === 'partido') return partidoId !== null && ll.partido_id === partidoId
  return false
}

/**
 * Qué botones se pintan. El backend decide de verdad (403 si no toca):
 * aceptar/rechazar solo con puedo_resolver; cancelar lo pide el equipo que llama
 * (enviados), el origen cuando ya aceptó (recibidos) o la directiva que resuelve (club).
 */
export function accionesDisponibles(
  ll: Pick<Llamamiento, 'estado' | 'puedo_resolver'>,
  lado: LadoBandeja,
  opts: { directivaResolutora: boolean },
): AccionLlamamiento[] {
  if (!abierto(ll.estado)) return []
  const out: AccionLlamamiento[] = []
  if (ll.estado === 'pendiente' && ll.puedo_resolver) out.push('aceptar', 'rechazar')
  const cancela =
    lado === 'enviados' ||
    (lado === 'recibidos' && ll.estado === 'aceptado') ||
    (lado === 'club' && opts.directivaResolutora)
  if (cancela) out.push('cancelar')
  return out
}

export function etiquetaAccion(accion: AccionLlamamiento, lado: LadoBandeja, estado: EstadoLlamamiento): string {
  if (accion === 'aceptar') return 'Aceptar'
  if (accion === 'rechazar') return 'Rechazar'
  return lado === 'enviados' && estado === 'pendiente' ? 'Retirar petición' : 'Cancelar llamamiento'
}

/** Texto para toasts. Los detalles del backend ya vienen en castellano; se respetan si sirven. */
export function mensajeErrorLlamamiento(status: number | undefined, mensaje: string | undefined): string {
  const m = (mensaje ?? '').trim()
  if (status === 503) return 'Los llamamientos todavía no están activos en el servidor. Avisa al administrador del club.'
  if (status === undefined) return 'Sin conexión. Inténtalo cuando vuelva la red.'
  if (status === 403) {
    if (!m || m.startsWith('Permisos insuficientes') || m.startsWith('No tenés permiso')) {
      return 'No tienes permiso para hacer esto en ese equipo.'
    }
    return m
  }
  if (status === 404) return m && m !== 'Not Found' ? m : 'Ya no existe: puede que lo hayan borrado.'
  if (status === 409) return m || 'Alguien ha cambiado este llamamiento. Recarga la bandeja.'
  return m || 'No se pudo completar. Inténtalo de nuevo.'
}

export interface FormPeticion {
  tipo: TipoLlamamiento
  sesionId: string
  partidoId: string
  fechaDesde: string
  fechaHasta: string
  motivo: string
}

export const MAX_DIAS_PERIODO = 366
export const MAX_MOTIVO = 1000

/** Mismas reglas que backend/app/services/llamamientos.py:crear, para avisar antes de enviar. */
export function validarPeticion(f: FormPeticion, hoy: string): string | null {
  if (f.motivo.length > MAX_MOTIVO) return 'El motivo no puede pasar de 1000 caracteres.'
  if (f.tipo === 'sesion') return f.sesionId ? null : 'Elige el entreno.'
  if (f.tipo === 'partido') return f.partidoId ? null : 'Elige el partido.'
  if (!f.fechaDesde || !f.fechaHasta) return 'Indica desde y hasta.'
  if (f.fechaHasta < f.fechaDesde) return 'La fecha final no puede ser anterior a la inicial.'
  if (f.fechaHasta < hoy) return 'Esa fecha ya ha pasado.'
  if (diasEntre(f.fechaDesde, f.fechaHasta) > MAX_DIAS_PERIODO) return 'Un llamamiento por periodo no puede pasar de un año.'
  return null
}

export function payloadPeticion(f: FormPeticion, jugadorId: string, equipoDestinoId: string): PeticionLlamamiento {
  const motivo = f.motivo.trim()
  const p: PeticionLlamamiento = { jugador_id: jugadorId, equipo_destino_id: equipoDestinoId, tipo: f.tipo }
  if (f.tipo === 'sesion') p.sesion_id = f.sesionId
  else if (f.tipo === 'partido') p.partido_id = f.partidoId
  else {
    p.fecha_desde = f.fechaDesde
    p.fecha_hasta = f.fechaHasta
  }
  if (motivo) p.motivo = motivo
  return p
}

// ─── Bandeja: actualización optimista ────────────────────────────────────────

export const ESTADO_TRAS_ACCION: Record<AccionLlamamiento, EstadoLlamamiento> = {
  aceptar: 'aceptado',
  rechazar: 'rechazado',
  cancelar: 'cancelado',
}

export function cambiosOptimistas(accion: AccionLlamamiento, motivo?: string): Partial<Llamamiento> {
  return { estado: ESTADO_TRAS_ACCION[accion], respuesta_motivo: motivo ?? null, puedo_resolver: false }
}

function mapBandeja(b: BandejaLlamamientos, fn: (l: Llamamiento) => Llamamiento): BandejaLlamamientos {
  return { enviados: b.enviados.map(fn), recibidos: b.recibidos.map(fn), club: b.club.map(fn) }
}

export function aplicarEnBandeja(b: BandejaLlamamientos, id: string, cambios: Partial<Llamamiento>): BandejaLlamamientos {
  return mapBandeja(b, (l) => (l.id === id ? { ...l, ...cambios } : l))
}

/** Las respuestas de aceptar/rechazar/cancelar NO vienen enriquecidas: solo se copia el estado. */
export function fusionarEnBandeja(b: BandejaLlamamientos, fila: Llamamiento): BandejaLlamamientos {
  return mapBandeja(b, (l) =>
    l.id === fila.id
      ? {
          ...l,
          estado: fila.estado,
          resuelto_por: fila.resuelto_por,
          resuelto_en: fila.resuelto_en,
          respuesta_motivo: fila.respuesta_motivo,
          updated_at: fila.updated_at,
          puedo_resolver: fila.estado === 'pendiente' && l.puedo_resolver,
        }
      : l,
  )
}

export function pendientesDeResponder(b: BandejaLlamamientos | undefined): number {
  if (!b) return 0
  const ids = new Set<string>()
  for (const l of [...b.recibidos, ...b.club]) {
    if (l.estado === 'pendiente' && l.puedo_resolver) ids.add(l.id)
  }
  return ids.size
}

export function localizar(b: BandejaLlamamientos, id: string): { lado: LadoBandeja; llamamiento: Llamamiento } | null {
  for (const lado of ['recibidos', 'enviados', 'club'] as const) {
    const llamamiento = b[lado].find((l) => l.id === id)
    if (llamamiento) return { lado, llamamiento }
  }
  return null
}

const RANGO_ESTADO: Record<EstadoLlamamiento, number> = { pendiente: 0, aceptado: 1, rechazado: 2, cancelado: 2, expirado: 2 }

export function ordenarBandeja(lista: Llamamiento[]): Llamamiento[] {
  return [...lista].sort((a, b) => {
    const r = RANGO_ESTADO[a.estado] - RANGO_ESTADO[b.estado]
    if (r !== 0) return r
    return (b.created_at ?? '').localeCompare(a.created_at ?? '')
  })
}

// ─── Base del club: filtros ──────────────────────────────────────────────────

export type FiltroLlamamiento = '' | 'sin' | 'pendiente' | 'aceptado'

export interface FiltrosBaseClub {
  texto: string
  equipoId: string
  posicion: string
  soloDisponibles: boolean
  llamamiento: FiltroLlamamiento
}

export const FILTROS_VACIOS: FiltrosBaseClub = {
  texto: '',
  equipoId: '',
  posicion: '',
  soloDisponibles: false,
  llamamiento: '',
}

export function normalizarTexto(texto: string | null | undefined): string {
  return (texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

export function filtrarBaseClub(items: BaseJugadorItem[], f: FiltrosBaseClub): BaseJugadorItem[] {
  const q = normalizarTexto(f.texto)
  return items.filter((j) => {
    if (q && !normalizarTexto(`${j.nombre ?? ''} ${j.apellidos ?? ''} ${j.apodo ?? ''}`).includes(q)) return false
    if (f.equipoId && j.equipo.id !== f.equipoId) return false
    if (f.posicion && j.posicion_principal !== f.posicion) return false
    if (f.soloDisponibles && !j.disponible) return false
    if (f.llamamiento === 'sin' && j.llamamiento) return false
    if ((f.llamamiento === 'pendiente' || f.llamamiento === 'aceptado') && j.llamamiento?.estado !== f.llamamiento) return false
    return true
  })
}

export function equiposDeBase(items: BaseJugadorItem[]): ResumenEquipoClub[] {
  const porId = new Map<string, ResumenEquipoClub>()
  for (const j of items) if (!porId.has(j.equipo.id)) porId.set(j.equipo.id, j.equipo)
  return Array.from(porId.values()).sort((a, b) => (a.nombre ?? '').localeCompare(b.nombre ?? '', 'es'))
}

export function posicionesDeBase(items: BaseJugadorItem[]): string[] {
  return Array.from(new Set(items.map((j) => j.posicion_principal).filter((p): p is string => !!p))).sort()
}

export type AccionBase = 'propio' | 'llamado' | 'pedido' | 'pedir'

/** Qué se ofrece en cada fila de la base del club, visto desde mi equipo activo. */
export function accionBase(j: BaseJugadorItem, equipoActivoId: string | undefined): AccionBase {
  if (equipoActivoId && j.equipo.id === equipoActivoId) return 'propio'
  if (j.llamamiento?.estado === 'aceptado') return 'llamado'
  if (j.llamamiento?.estado === 'pendiente') return 'pedido'
  return 'pedir'
}

// ─── Convocatoria: jugadores de otros equipos ────────────────────────────────

export type GrupoOtroEquipo = 'convocable' | 'pendiente' | 'pedir'

export interface OtroEquipoClasificado {
  jugador: BaseJugadorItem
  grupo: GrupoOtroEquipo
  llamamiento: Llamamiento | null
}

export interface ContextoConvocatoria {
  equipoId: string
  fecha: string
  sesionId?: string | null
  partidoId?: string | null
  /** organizaciones.config.llamamientos_obligatorios */
  obligatorios: boolean
  /** Ya convocados o ya en la lista. */
  excluir: ReadonlySet<string>
}

/**
 * Usa los ENVIADOS de la bandeja (traen sesion_id/partido_id), no el resumen de la base,
 * que no distingue de qué sesión es ni hacia cuál de mis equipos va.
 */
export function clasificarOtrosEquipos(
  items: BaseJugadorItem[],
  enviados: Llamamiento[],
  ctx: ContextoConvocatoria,
): Record<GrupoOtroEquipo, OtroEquipoClasificado[]> {
  const out: Record<GrupoOtroEquipo, OtroEquipoClasificado[]> = { convocable: [], pendiente: [], pedir: [] }
  const ev = { fecha: ctx.fecha, sesionId: ctx.sesionId, partidoId: ctx.partidoId }
  for (const jugador of items) {
    if (jugador.equipo.id === ctx.equipoId || ctx.excluir.has(jugador.id)) continue
    const mios = enviados.filter((l) => l.jugador_id === jugador.id && l.equipo_destino_id === ctx.equipoId && cubre(l, ev))
    const aceptado = mios.find((l) => l.estado === 'aceptado') ?? null
    const pendiente = mios.find((l) => l.estado === 'pendiente') ?? null
    if (aceptado) out.convocable.push({ jugador, grupo: 'convocable', llamamiento: aceptado })
    else if (!ctx.obligatorios) out.convocable.push({ jugador, grupo: 'convocable', llamamiento: pendiente })
    else if (pendiente) out.pendiente.push({ jugador, grupo: 'pendiente', llamamiento: pendiente })
    else out.pedir.push({ jugador, grupo: 'pedir', llamamiento: null })
  }
  return out
}

// ─── Ficha ───────────────────────────────────────────────────────────────────

/** Llamamiento aceptado de mi equipo para este jugador: el vigente hoy o, si no, el próximo. */
export function llamamientoParaFicha(
  enviados: Llamamiento[],
  jugadorId: string,
  equipoId: string,
  hoy: string,
): Llamamiento | null {
  const candidatos = enviados
    .filter((l) => l.jugador_id === jugadorId && l.equipo_destino_id === equipoId && l.estado === 'aceptado')
    .filter((l) => dia(l.fecha_hasta) >= hoy)
    .sort((a, b) => a.fecha_desde.localeCompare(b.fecha_desde))
  return candidatos.find((l) => dia(l.fecha_desde) <= hoy) ?? candidatos[0] ?? null
}

/**
 * equipo_id que decide permisos en endpoints por equipo (/medico, /nutricion...).
 * Para un jugador de otro equipo es el mío: el backend comprueba el llamamiento con jugador_id.
 */
/**
 * equipo_id para ESCRIBIR datos de un jugador (nutrición...): el de su propio equipo. Si es de
 * otro equipo (llamamiento), no se escribe: los datos quedarían colgados de mi equipo.
 */
export function equipoParaEscritura(
  jugadorEquipoId: string | null | undefined,
  esAjeno: boolean,
): string | undefined {
  if (!jugadorEquipoId || esAjeno) return undefined
  return jugadorEquipoId
}

export function equipoParaPermisos(
  jugadorEquipoId: string | null | undefined,
  equipoActivoId: string | null | undefined,
): string | undefined {
  if (!jugadorEquipoId) return undefined
  if (equipoActivoId && equipoActivoId !== jugadorEquipoId) return equipoActivoId
  return jugadorEquipoId
}

/** Equipos del club con jugadores en la base, sin el propio, por nombre. */
export function equiposDeLaBase(base: BaseJugadorItem[] | undefined, propioId: string) {
  const mapa = new Map<string, { id: string; nombre: string }>()
  for (const j of base ?? []) {
    const id = j.equipo?.id
    if (!id || id === propioId || mapa.has(id)) continue
    mapa.set(id, { id, nombre: [j.equipo.nombre, j.equipo.categoria].filter(Boolean).join(' · ') || 'Equipo' })
  }
  return Array.from(mapa.values()).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
}

/** ¿Las normas del club permiten convocar a este jugador para ese equipo? (sin normas = sí). */
export function esConvocableParaEquipo(j: Pick<BaseJugadorItem, 'convocable_para'>, equipoId: string): boolean {
  const lista = j.convocable_para
  if (!Array.isArray(lista)) return true
  return lista.indexOf(equipoId) !== -1
}

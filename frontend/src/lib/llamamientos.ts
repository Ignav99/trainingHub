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

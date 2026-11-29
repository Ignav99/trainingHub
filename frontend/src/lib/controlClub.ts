/**
 * Control del club (directiva): tipos y lógica pura. Se prueba con `node --test`.
 * Los tipos replican backend/app/api/v1/club_admin.py y app/models/historial_club.py.
 */

import { TIPO_TEXTO, fechaCorta, rangoFechas, type EstadoLlamamiento, type TipoLlamamiento } from './llamamientos.ts'

export interface EquipoResumen {
  id: string
  nombre: string | null
  categoria: string | null
  temporada?: string | null
  activo?: boolean | null
}

export interface ClubJugadorControl {
  id: string
  nombre: string
  apellidos: string
  apodo?: string | null
  foto_url?: string | null
  dorsal?: number | null
  posicion_principal: string
  fecha_nacimiento?: string | null
  estado: string
  disponibilidad?: string | null
  tipo_jugador: string
  equipo_id: string
  equipos?: { id: string; nombre: string; categoria?: string | null; temporada?: string | null; activo?: boolean | null } | null
}

export interface ClubTemporada {
  id: string | null
  nombre: string
  fecha_inicio: string | null
  fecha_fin: string | null
  activa: boolean
}

/** Valor del selector: el id de la temporada o, si el club no tiene ids (sin migración 094), su nombre. */
export function valorTemporada(t: ClubTemporada): string {
  return t.id ?? t.nombre
}

/** Selección inicial: la temporada activa; si no se puede resolver, 'todas' (no se esconde a nadie). */
export function temporadaPorDefecto(temporadas: ClubTemporada[] | undefined): string {
  const activa = (temporadas ?? []).find((t) => t.activa && (t.id || t.nombre))
  return activa ? valorTemporada(activa) : 'todas'
}

export interface TemporadaResuelta {
  filtro: { temporada_id?: string; temporada?: string }
  nombre?: string
}

/**
 * Valor guardado → filtro para /club/jugadores. Con id se filtra por temporada_id; el nombre
 * solo se usa en clubes sin ids. Un valor que no está entre las temporadas del club ('todas',
 * de otra organización o ya borrada) no filtra.
 */
export function resolverTemporada(valor: string | null, temporadas: ClubTemporada[] | undefined): TemporadaResuelta {
  if (!valor || valor === 'todas' || !temporadas) return { filtro: {} }
  const t = temporadas.find((x) => valorTemporada(x) === valor)
  if (!t) return { filtro: {} }
  return t.id ? { filtro: { temporada_id: t.id }, nombre: t.nombre } : { filtro: { temporada: t.nombre }, nombre: t.nombre }
}

export interface ControlClub {
  llamamientos_pendientes: number
  jugadores_sin_equipo_activo: number
  lesionados_por_equipo: Array<{ equipo_id: string; nombre: string | null; categoria: string | null; lesionados: number }>
  temporada_activa: string | null
}

export interface PertenenciaClub {
  equipo: EquipoResumen | null
  temporada: string | null
  rol: string | null
  dorsal: number | null
  categoria: string | null
  fecha_alta: string | null
  fecha_baja: string | null
}

export interface LlamamientoHistorial {
  id: string
  estado: EstadoLlamamiento
  tipo: TipoLlamamiento
  fecha_desde: string
  fecha_hasta: string
  motivo: string | null
  equipo_origen: EquipoResumen | null
  equipo_destino: EquipoResumen | null
}

export interface LesionResumen {
  id: string
  tipo: string
  estado: string | null
  fecha_inicio: string
  fecha_alta: string | null
  equipo: EquipoResumen | null
}

export interface EvaluacionResumen {
  id: string
  bloque: string | null
  fecha: string | null
}

export interface NumerosTemporada {
  temporada: string
  convocatorias: number
  titularidades: number
  minutos: number
  goles: number
  asistencias: number
}

export interface HistorialClub {
  jugador_id: string
  equipo_principal: EquipoResumen | null
  pertenencias: PertenenciaClub[]
  llamamientos: LlamamientoHistorial[]
  lesiones: LesionResumen[]
  evaluaciones: EvaluacionResumen[]
  temporadas: NumerosTemporada[]
}

// ─── Temporadas ──────────────────────────────────────────────────────────────

const RANGO = /^([0-9]{4})\s*[-/]\s*([0-9]{2}|[0-9]{4})$/

/** Espejo de backend/app/services/temporadas.py:nombre_temporada. */
export function normalizarTemporada(valor: string | null | undefined): string {
  const limpio = (valor ?? '').trim()
  if (!limpio) return 'Sin temporada'
  const m = RANGO.exec(limpio)
  if (m) {
    const anio = Number(m[1])
    const fin = m[2]
    const siguiente = fin.length === 2 ? (anio + 1) % 100 : anio + 1
    if (Number(fin) === siguiente) return `${m[1]}/${String((anio + 1) % 100).padStart(2, '0')}`
  }
  return limpio.slice(0, 20)
}

export function siguienteTemporada(valor: string | null | undefined): string {
  const m = /^([0-9]{4})/.exec(normalizarTemporada(valor))
  if (!m) return ''
  const anio = Number(m[1]) + 1
  return `${anio}/${String((anio + 1) % 100).padStart(2, '0')}`
}

export function temporadaPorFecha(iso: string): string {
  const [y, mes] = iso.slice(0, 10).split('-').map(Number)
  const anio = mes >= 7 ? y : y - 1
  return `${anio}/${String((anio + 1) % 100).padStart(2, '0')}`
}

export function fechaLarga(iso: string): string {
  return `${fechaCorta(iso)} ${iso.slice(0, 4)}`
}

// ─── Estado del jugador ─────────────────────────────────────────────────────

export const ESTADO_JUGADOR_TEXTO: Record<string, string> = {
  activo: 'Disponible',
  lesionado: 'Lesionado',
  en_recuperacion: 'En recuperación',
  enfermo: 'Enfermo',
  sancionado: 'Sancionado',
  baja: 'Baja',
  viaje: 'Viaje',
  permiso: 'Permiso',
  seleccion: '1er equipo',
}

/** Forma para components/ui/estado.tsx; null = disponible (sin color). */
export function marcaJugador(estado: string | null | undefined): 'lesion' | 'tratamiento' | 'sancionado' | 'baja' | null {
  if (estado === 'lesionado') return 'lesion'
  if (estado === 'en_recuperacion' || estado === 'enfermo') return 'tratamiento'
  if (estado === 'sancionado') return 'sancionado'
  if (estado === 'baja') return 'baja'
  return null
}

// ─── CSV ─────────────────────────────────────────────────────────────────────

/** Celda para Excel en castellano (separador ;). Neutraliza fórmulas (=, +, -, @, tab, CR). */
export function celdaCsv(valor: string | number | null | undefined): string {
  if (valor === null || valor === undefined) return ''
  let s = String(valor)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[;"\r\n]/.test(s) || s.startsWith("'") ? `"${s.replace(/"/g, '""')}"` : s
}

const CABECERA = ['Apellidos', 'Nombre', 'Apodo', 'Dorsal', 'Posición', 'Año', 'Equipo', 'Categoría', 'Temporada', 'Estado', 'Disponibilidad']

export function csvJugadoresClub(filas: ClubJugadorControl[]): string {
  const lineas = filas.map((j) =>
    [
      j.apellidos,
      j.nombre,
      j.apodo ?? null,
      j.dorsal ?? null,
      j.posicion_principal,
      j.fecha_nacimiento ? j.fecha_nacimiento.slice(0, 4) : null,
      j.equipos?.nombre ?? null,
      j.equipos?.categoria ?? null,
      j.equipos?.temporada ?? null,
      ESTADO_JUGADOR_TEXTO[j.estado] ?? j.estado,
      j.disponibilidad ?? null,
    ].map(celdaCsv).join(';'),
  )
  return `﻿${[CABECERA.join(';'), ...lineas].join('\r\n')}`
}

// ─── Cierre de temporada ─────────────────────────────────────────────────────

export type DecisionCierre = { tipo: 'sigue' } | { tipo: 'promociona'; equipoId: string } | { tipo: 'sale' }

export function planCierre(
  jugadorIds: string[],
  decisiones: Record<string, DecisionCierre>,
): { jugadores_continuan: string[]; promociones: Array<{ jugador_id: string; equipo_id: string }> } {
  const jugadores_continuan: string[] = []
  const promociones: Array<{ jugador_id: string; equipo_id: string }> = []
  for (const id of jugadorIds) {
    const d = decisiones[id] ?? { tipo: 'sigue' }
    if (d.tipo === 'sigue') jugadores_continuan.push(id)
    else if (d.tipo === 'promociona' && d.equipoId) promociones.push({ jugador_id: id, equipo_id: d.equipoId })
  }
  return { jugadores_continuan, promociones }
}

export function resumenCierre(jugadorIds: string[], decisiones: Record<string, DecisionCierre>) {
  let siguen = 0
  let promocionan = 0
  let salen = 0
  for (const id of jugadorIds) {
    const t = (decisiones[id] ?? { tipo: 'sigue' }).tipo
    if (t === 'sigue') siguen++
    else if (t === 'promociona') promocionan++
    else salen++
  }
  return { siguen, promocionan, salen }
}

export function validarCierre(actual: string | null | undefined, nueva: string, decisiones: Record<string, DecisionCierre>): string | null {
  if (!nueva.trim()) return 'Indica la nueva temporada.'
  // Espejo de NuevaTemporadaRequest.temporada (min_length=2, max_length=20).
  if (nueva.trim().length < 2 || nueva.trim().length > 20) return 'La temporada debe tener entre 2 y 20 caracteres (por ejemplo 2027/28).'
  if (normalizarTemporada(nueva) === normalizarTemporada(actual)) return 'La nueva temporada debe ser distinta de la actual.'
  if (Object.values(decisiones).some((d) => d.tipo === 'promociona' && !d.equipoId)) {
    return 'Elige a qué equipo sube cada jugador promocionado.'
  }
  return null
}

/**
 * Solo se promociona a equipos activos del propio club (los de /club/equipos) y nunca al
 * equipo que se cierra. El backend descarta en silencio un destino ajeno: aquí se bloquea antes.
 */
export function validarDestinos(
  jugadorIds: string[],
  decisiones: Record<string, DecisionCierre>,
  destinosValidos: string[],
  equipoActualId: string,
): string | null {
  for (const id of jugadorIds) {
    const d = decisiones[id]
    if (d?.tipo !== 'promociona') continue
    if (!d.equipoId) return 'Elige a qué equipo sube cada jugador promocionado.'
    if (d.equipoId === equipoActualId || destinosValidos.indexOf(d.equipoId) === -1) {
      return 'Solo puedes mover jugadores a otro equipo activo de tu club. Revisa los destinos.'
    }
  }
  return null
}

export interface ErrorCierre {
  mensaje: string
  /** Sin respuesta o fallo del servidor: el cierre pudo aplicarse en parte. Hay que comprobar antes de reintentar. */
  incierto: boolean
  /** Ya cerrada o a medias (409): no se debe ofrecer reintento. */
  bloquea?: true
}

/** status undefined = sin respuesta (red o timeout). */
export function errorCierre(status: number | undefined, mensaje?: string): ErrorCierre {
  const m = (mensaje ?? '').trim()
  if (status === undefined) {
    return { mensaje: 'Se perdió la conexión mientras se cerraba la temporada.', incierto: true }
  }
  if (status === 400 || status === 422) {
    return { mensaje: m && m !== 'Bad Request' ? m : 'Revisa los datos de la nueva temporada.', incierto: false }
  }
  if (status === 403) {
    const generico = !m || m.startsWith('Permisos insuficientes') || m.startsWith('No tenés permiso') || m.startsWith('Acceso restringido')
    return { mensaje: generico ? 'No tienes permiso para cerrar la temporada de este equipo.' : m, incierto: false }
  }
  if (status === 409) {
    return { mensaje: 'Ya se cerró o quedó a medias; revisa Equipos y Jugadores antes de repetir.', incierto: false, bloquea: true }
  }
  if (status === 404) {
    return { mensaje: 'Este equipo ya no existe o no es de tu club. Recarga Equipos.', incierto: false }
  }
  if (status >= 500) {
    return { mensaje: 'El servidor falló mientras se cerraba la temporada.', incierto: true }
  }
  return { mensaje: m || 'No se pudo cerrar la temporada. Inténtalo de nuevo.', incierto: false }
}

export type EstadoTrasFallo = 'cerrado' | 'a_medias' | 'sin_cambios'

/**
 * Tras un fallo incierto, mira los equipos activos del club (/club/equipos solo devuelve activos).
 * El backend desactiva el equipo antiguo en el último paso: si ya no está activo, el cierre terminó.
 * Si apareció un equipo nuevo de la temporada pedida pero el antiguo sigue activo, quedó a medias
 * y reintentar duplicaría el equipo.
 */
export function estadoTrasFallo(
  activos: Array<{ id: string; temporada?: string | null }>,
  equipoId: string,
  idsAntes: string[],
  nueva: string,
): EstadoTrasFallo {
  if (!activos.some((e) => e.id === equipoId)) return 'cerrado'
  const objetivo = normalizarTemporada(nueva)
  const creado = activos.some((e) => idsAntes.indexOf(e.id) === -1 && normalizarTemporada(e.temporada) === objetivo)
  return creado ? 'a_medias' : 'sin_cambios'
}

/** Aviso si el backend movió menos jugadores de los pedidos (p. ej. alguien cambió de equipo entretanto). */
export function avisoMovimientos(
  plan: { jugadores_continuan: string[]; promociones: unknown[] },
  r: { jugadores_movidos: number; jugadores_promocionados: number },
): string | null {
  const faltanSiguen = plan.jugadores_continuan.length - r.jugadores_movidos
  const faltanSuben = plan.promociones.length - r.jugadores_promocionados
  if (faltanSiguen <= 0 && faltanSuben <= 0) return null
  const partes: string[] = []
  if (faltanSiguen > 0) partes.push(`${faltanSiguen} de los que seguían`)
  if (faltanSuben > 0) partes.push(`${faltanSuben} de los que cambiaban de equipo`)
  return `No se movieron ${partes.join(' ni ')}: ya no estaban en el equipo. Revísalos en Jugadores.`
}

// ─── Línea de tiempo ─────────────────────────────────────────────────────────

export type TipoEvento = 'equipo' | 'llamamiento' | 'lesion' | 'valoracion'

export interface EventoTrayectoria {
  fecha: string
  tipo: TipoEvento
  titulo: string
  detalle: string | null
  estadoLlamamiento?: EstadoLlamamiento
}

const TIPO_REGISTRO: Record<string, string> = {
  lesion: 'Lesión',
  enfermedad: 'Enfermedad',
  molestias: 'Molestias',
  rehabilitacion: 'Rehabilitación',
  otro: 'Registro médico',
}

export function lineaTiempo(h: HistorialClub): EventoTrayectoria[] {
  const ev: EventoTrayectoria[] = []
  for (const p of h.pertenencias) {
    const nombre = p.equipo?.nombre ?? 'equipo'
    const detalle = p.temporada ? `Temporada ${p.temporada}` : null
    if (p.fecha_alta) ev.push({ fecha: p.fecha_alta, tipo: 'equipo', titulo: `Alta en ${nombre}`, detalle })
    if (p.fecha_baja) ev.push({ fecha: p.fecha_baja, tipo: 'equipo', titulo: `Sale de ${nombre}`, detalle })
  }
  for (const l of h.llamamientos) {
    ev.push({
      fecha: l.fecha_desde,
      tipo: 'llamamiento',
      titulo: `Llamado por ${l.equipo_destino?.nombre ?? 'otro equipo'}`,
      detalle: `${TIPO_TEXTO[l.tipo]} · ${rangoFechas(l.fecha_desde, l.fecha_hasta)} · desde ${l.equipo_origen?.nombre ?? 'otro equipo'}`,
      estadoLlamamiento: l.estado,
    })
  }
  for (const r of h.lesiones) {
    ev.push({
      fecha: r.fecha_inicio,
      tipo: 'lesion',
      titulo: TIPO_REGISTRO[r.tipo] ?? 'Registro médico',
      detalle: r.fecha_alta ? `Alta médica ${fechaLarga(r.fecha_alta)}` : 'Sin alta',
    })
  }
  for (const e of h.evaluaciones) {
    if (e.fecha) ev.push({ fecha: e.fecha, tipo: 'valoracion', titulo: 'Valoración', detalle: e.bloque })
  }
  return ev.sort((a, b) => b.fecha.slice(0, 10).localeCompare(a.fecha.slice(0, 10)))
}

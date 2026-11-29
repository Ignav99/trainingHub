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
  if (normalizarTemporada(nueva) === normalizarTemporada(actual)) return 'La nueva temporada debe ser distinta de la actual.'
  if (Object.values(decisiones).some((d) => d.tipo === 'promociona' && !d.equipoId)) {
    return 'Elige a qué equipo sube cada jugador promocionado.'
  }
  return null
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

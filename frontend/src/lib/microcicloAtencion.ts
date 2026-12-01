import type { CargaJugador, Jugador, VistaCompletaMicrociclo } from '@/types'

type Plantilla = VistaCompletaMicrociclo['plantilla']

type JugadorBase = {
  id: string
  nombre?: string | null
  apellidos?: string | null
  dorsal?: number | null
  foto_url?: string | null
  estado?: string | null
  disponibilidad?: string | null
  fecha_vuelta_estimada?: string | null
  motivo_baja?: string | null
}

export type FaseVuelta = 'reposo' | 'fisio' | 'reintegro'

export const FASE_VUELTA_LABEL: Record<FaseVuelta, string> = {
  reposo: 'Reposo',
  fisio: 'Trabajo con fisio',
  reintegro: 'Reintegro',
}

export interface FilaBaja {
  id: string
  nombre: string
  apellidos: string
  dorsal: number | null
  foto_url: string | null
  fase: FaseVuelta | null
  /** YYYY-MM-DD */
  vuelta: string | null
  vuelveEstaSemana: boolean
  motivo: string
}

export interface ResumenDisponibilidad {
  disponibles: number
  enTratamiento: number
  apercibidos: number
  sancionados: number
  lesionados: FilaBaja[]
  otros: FilaBaja[]
  vuelvenEstaSemana: number
}

const ESTADO_OTROS: Record<string, string> = {
  enfermo: 'Enfermo',
  viaje: 'Viaje',
  permiso: 'Permiso',
  seleccion: 'Selección',
  baja: 'Baja',
}

function fase(disp?: string | null, estado?: string | null): FaseVuelta | null {
  if (disp === 'fuera') return 'reposo'
  if (disp === 'individual') return 'fisio'
  if (disp === 'grupo_adaptado') return 'reintegro'
  if (estado === 'lesionado') return 'reposo'
  if (estado === 'en_recuperacion') return 'fisio'
  return null
}

function iso(v?: string | null): string | null {
  if (!v) return null
  const s = String(v).slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null
}

export function resumenDisponibilidad(input: {
  plantilla: Plantilla
  jugadores: Pick<Jugador, 'id' | 'nombre' | 'apellidos' | 'dorsal' | 'foto_url' | 'estado' | 'motivo_baja' | 'fecha_vuelta_estimada' | 'disponibilidad'>[]
  fechaInicio?: string | null
  fechaFin?: string | null
}): ResumenDisponibilidad {
  const { plantilla } = input
  const fotos = new Map<string, string>()
  for (const p of input.jugadores) if (p.foto_url) fotos.set(p.id, p.foto_url)
  const desde = iso(input.fechaInicio)
  const hasta = iso(input.fechaFin)

  const vistos = new Set<string>()
  const lesionados: FilaBaja[] = []
  const fuentes = ([] as JugadorBase[])
    .concat(plantilla.jugadores_lesionados || [])
    .concat(plantilla.jugadores_en_recuperacion || [])
  for (const p of fuentes) {
    if (!p?.id || vistos.has(p.id)) continue
    vistos.add(p.id)
    const vuelta = iso(p.fecha_vuelta_estimada)
    lesionados.push({
      id: p.id,
      nombre: p.nombre || '',
      apellidos: p.apellidos || '',
      dorsal: p.dorsal ?? null,
      foto_url: p.foto_url || fotos.get(p.id) || null,
      fase: fase(p.disponibilidad, p.estado),
      vuelta,
      vuelveEstaSemana: Boolean(vuelta && (!desde || vuelta >= desde) && (!hasta || vuelta <= hasta)),
      motivo: p.motivo_baja || '',
    })
  }
  lesionados.sort((a, b) => {
    if (a.vuelta && b.vuelta) return a.vuelta.localeCompare(b.vuelta)
    if (a.vuelta) return -1
    if (b.vuelta) return 1
    return 0
  })

  const sancionadosIds = new Set((plantilla.jugadores_sancionados || []).map((p) => p.id))
  const otros: FilaBaja[] = []
  for (const p of input.jugadores) {
    const label = ESTADO_OTROS[String(p.estado || '')]
    if (!label || vistos.has(p.id) || sancionadosIds.has(p.id)) continue
    vistos.add(p.id)
    otros.push({
      id: p.id,
      nombre: p.nombre || '',
      apellidos: p.apellidos || '',
      dorsal: p.dorsal ?? null,
      foto_url: p.foto_url || null,
      fase: null,
      vuelta: iso(p.fecha_vuelta_estimada),
      vuelveEstaSemana: false,
      motivo: p.motivo_baja || label,
    })
  }

  const por = plantilla.por_disponibilidad
  return {
    disponibles: por?.pleno ?? plantilla.disponibles ?? 0,
    enTratamiento: por ? (por.fuera ?? 0) + (por.individual ?? 0) + (por.grupo_adaptado ?? 0) : lesionados.length,
    apercibidos: (plantilla.jugadores_apercibidos || []).length,
    sancionados: (plantilla.jugadores_sancionados || []).length,
    lesionados,
    otros,
    vuelvenEstaSemana: lesionados.filter((l) => l.vuelveEstaSemana).length,
  }
}

// ---------------------------------------------------------------------------
// Carga y sanciones: solo quien merece atención
// ---------------------------------------------------------------------------

export type MotivoAtencion = 'carga_critica' | 'sancionado' | 'carga_alta' | 'apercibido'

const PRIORIDAD: Record<MotivoAtencion, number> = {
  carga_critica: 0,
  sancionado: 1,
  carga_alta: 2,
  apercibido: 3,
}

export const MOTIVO_ATENCION_LABEL: Record<MotivoAtencion, string> = {
  carga_critica: 'Carga crítica',
  sancionado: 'Sancionado',
  carga_alta: 'Carga alta',
  apercibido: 'Apercibido',
}

export interface FilaAtencion {
  id: string
  nombre: string
  apellidos: string
  dorsal: number | null
  foto_url: string | null
  motivos: { tipo: MotivoAtencion; detalle: string }[]
}

type CargaLigera = Pick<CargaJugador, 'jugador_id' | 'nombre' | 'apellidos' | 'dorsal' | 'nivel_carga' | 'ratio_acwr'>

export function jugadoresAtencion(input: {
  cargas: CargaLigera[]
  sancionados: JugadorBase[]
  apercibidos: JugadorBase[]
  fotos?: Map<string, string>
}): FilaAtencion[] {
  const filas = new Map<string, FilaAtencion>()
  const add = (p: { id: string; nombre?: string | null; apellidos?: string | null; dorsal?: number | null; foto_url?: string | null }, tipo: MotivoAtencion, detalle = '') => {
    let f = filas.get(p.id)
    if (!f) {
      f = {
        id: p.id,
        nombre: p.nombre || '',
        apellidos: p.apellidos || '',
        dorsal: p.dorsal ?? null,
        foto_url: p.foto_url || input.fotos?.get(p.id) || null,
        motivos: [],
      }
      filas.set(p.id, f)
    }
    if (!f.motivos.some((m) => m.tipo === tipo)) f.motivos.push({ tipo, detalle })
  }

  for (const c of input.cargas) {
    const acwr = typeof c.ratio_acwr === 'number' && Number.isFinite(c.ratio_acwr) ? c.ratio_acwr : null
    const detalle = acwr != null ? `ACWR ${acwr.toFixed(2)}` : ''
    const persona = { id: c.jugador_id, nombre: c.nombre, apellidos: c.apellidos, dorsal: c.dorsal }
    if (c.nivel_carga === 'critico') add(persona, 'carga_critica', detalle)
    else if (c.nivel_carga === 'alto') add(persona, 'carga_alta', detalle)
  }
  for (const p of input.sancionados) add(p, 'sancionado')
  for (const p of input.apercibidos) add(p, 'apercibido')

  const prioridad = (f: FilaAtencion) => Math.min(...f.motivos.map((m) => PRIORIDAD[m.tipo]))
  const out = Array.from(filas.values())
  for (const f of out) f.motivos.sort((a, b) => PRIORIDAD[a.tipo] - PRIORIDAD[b.tipo])
  return out
    .map((f, i) => ({ f, i }))
    .sort((a, b) => prioridad(a.f) - prioridad(b.f) || a.i - b.i)
    .map((x) => x.f)
}

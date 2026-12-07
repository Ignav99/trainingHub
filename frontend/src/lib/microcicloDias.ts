import type { DiaMorfociclo, TipoSesionDia } from '@/types'

/** Tipos de trabajo que se ven como chips en cada día. */
export type TipoTrabajo = 'tactico' | 'fisico' | 'tecnico' | 'psicologico' | 'cognitivo'

export const TIPOS_TRABAJO_FIJOS: { value: TipoTrabajo; label: string; sigla: string }[] = [
  { value: 'tactico', label: 'Táctico', sigla: 'TAC' },
  { value: 'fisico', label: 'Físico', sigla: 'FIS' },
  { value: 'tecnico', label: 'Técnico', sigla: 'TEC' },
  { value: 'psicologico', label: 'Psicológico', sigla: 'PSI' },
]

export const TIPO_TRABAJO_EXTRA: { value: TipoTrabajo; label: string; sigla: string } = {
  value: 'cognitivo',
  label: 'Cognitivo',
  sigla: 'COG',
}

const VALIDOS = new Set<string>(['tactico', 'fisico', 'tecnico', 'psicologico', 'cognitivo'])

export function diaVacio(): DiaMorfociclo {
  return { objetivo_dia: '', tipo_sesion: [], notas: '', descanso: false }
}

function base(dia?: Partial<DiaMorfociclo> | null): DiaMorfociclo {
  const vacio = diaVacio()
  if (!dia) return vacio
  return {
    ...vacio,
    ...dia,
    tipo_sesion: Array.isArray(dia.tipo_sesion) ? dia.tipo_sesion : [],
    descanso: Boolean(dia.descanso),
  } as DiaMorfociclo
}

/** Entrena = no es descanso. `descanso` sigue siendo lo que se guarda. */
export function diaEntrena(dia?: Partial<DiaMorfociclo> | null): boolean {
  return !dia?.descanso
}

export function conEntrena(dia: Partial<DiaMorfociclo> | null | undefined, entrena: boolean): DiaMorfociclo {
  return { ...base(dia), descanso: !entrena }
}

/** Mezcla campos en el día sin perder los que no se tocan. */
export function conCampos(dia: Partial<DiaMorfociclo> | null | undefined, patch: Partial<DiaMorfociclo>): DiaMorfociclo {
  return { ...base(dia), ...patch }
}

/** Tipos visibles. El antiguo técnico-táctico se muestra como Técnico. */
export function tiposDelDia(dia?: Partial<DiaMorfociclo> | null): TipoTrabajo[] {
  const out: TipoTrabajo[] = []
  for (const raw of dia?.tipo_sesion ?? []) {
    const v = String(raw) === 'tecnico_tactico' ? 'tecnico' : String(raw)
    if (!VALIDOS.has(v)) continue
    if (!out.includes(v as TipoTrabajo)) out.push(v as TipoTrabajo)
  }
  return out
}

export function alternarTipo(dia: Partial<DiaMorfociclo> | null | undefined, tipo: TipoTrabajo): DiaMorfociclo {
  const d = base(dia)
  const activos = tiposDelDia(d)
  const actual = d.tipo_sesion.map(String)
  let next: string[]
  if (activos.includes(tipo)) {
    const quitar = tipo === 'tecnico' ? ['tecnico', 'tecnico_tactico'] : [tipo]
    next = actual.filter((t) => !quitar.includes(t))
  } else {
    next = actual.concat(tipo)
  }
  return { ...d, tipo_sesion: next as TipoSesionDia[] }
}

// ---------------------------------------------------------------------------
// Días de la semana
// ---------------------------------------------------------------------------

export type ModoDias = 'md' | 'calendario'

export interface DiaSemanaSlot {
  key: string
  modo: ModoDias
  /** Etiqueta corta: MD-3, LUN… */
  etiqueta: string
  /** YYYY-MM-DD o null si no se puede calcular */
  fecha: string | null
  esPartido: boolean
  editable: boolean
  /** Partidos que caen este día (rival y enlace), también los adicionales de la semana. */
  partidos?: { texto: string; href?: string }[]
}

const MD_ORDER = ['MD+1', 'MD+2', 'MD-4', 'MD-3', 'MD-2', 'MD-1'] as const
const CAL_ORDER = ['lun', 'mar', 'mie', 'jue', 'vie', 'sab', 'dom'] as const
const CAL_LABEL: Record<string, string> = {
  lun: 'LUN', mar: 'MAR', mie: 'MIÉ', jue: 'JUE', vie: 'VIE', sab: 'SÁB', dom: 'DOM',
}

function toDate(iso?: string | null): Date | null {
  if (!iso) return null
  const s = String(iso).slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  return new Date(`${s}T12:00:00Z`)
}

function addDays(d: Date, n: number): string {
  const out = new Date(d.getTime() + n * 86400000)
  return out.toISOString().slice(0, 10)
}

export function diasDeLaSemana(input: {
  modo: ModoDias
  fechaInicio?: string | null
  fechaFin?: string | null
  fechaPartido?: string | null
  /** Todos los partidos de la semana (principal y adicionales) para marcarlos en su día. */
  partidos?: { fecha: string; texto: string; href?: string }[]
}): DiaSemanaSlot[] {
  const marcas = (fecha: string | null) =>
    fecha ? (input.partidos ?? []).filter((x) => String(x.fecha).slice(0, 10) === fecha).map((x) => ({ texto: x.texto, href: x.href })) : []
  const inicio = toDate(input.fechaInicio)
  const partido = toDate(input.fechaPartido)
  const partidoIso = partido ? partido.toISOString().slice(0, 10) : null

  if (input.modo === 'calendario') {
    const lunes = inicio ? new Date(inicio.getTime() - ((inicio.getUTCDay() + 6) % 7) * 86400000) : null
    return CAL_ORDER.map((key, i) => {
      const fecha = lunes ? addDays(lunes, i) : null
      return {
        key,
        modo: 'calendario' as const,
        etiqueta: CAL_LABEL[key],
        fecha,
        esPartido: Boolean(partidoIso && fecha === partidoIso),
        editable: true,
        partidos: marcas(fecha),
      }
    })
  }

  const ancla = partido ?? toDate(input.fechaFin)
  const slots: DiaSemanaSlot[] = MD_ORDER.map((key) => {
    const n = Number(key.slice(2))
    let fecha: string | null = null
    if (n > 0 && inicio) fecha = addDays(inicio, n - 1)
    if (n < 0 && ancla) fecha = addDays(ancla, n)
    return { key, modo: 'md' as const, etiqueta: key, fecha, esPartido: false, editable: true, partidos: marcas(fecha) }
  })
  if (partidoIso) {
    slots.push({ key: 'MD', modo: 'md', etiqueta: 'MD', fecha: partidoIso, esPartido: true, editable: false })
  }
  return slots
}

export interface SesionLigera {
  id: string
  titulo: string
  match_day?: string | null
  fecha?: string | null
}

export function sesionDelDia<T extends SesionLigera>(
  slot: Pick<DiaSemanaSlot, 'key' | 'fecha' | 'modo'>,
  sesiones: T[],
): T | undefined {
  if (slot.modo === 'md') {
    const porMd = sesiones.find((s) => s.match_day === slot.key)
    if (porMd) return porMd
  }
  if (!slot.fecha) return undefined
  return sesiones.find((s) => !!s.fecha && String(s.fecha).slice(0, 10) === slot.fecha)
}

export type EstadoDia = 'descanso' | 'vacio' | 'en_curso' | 'listo'

export function estadoDia(dia: Partial<DiaMorfociclo> | null | undefined, tieneSesion: boolean): EstadoDia {
  if (!diaEntrena(dia)) return 'descanso'
  const conObjetivo = Boolean(dia?.objetivo_dia && dia.objetivo_dia.trim())
  const algo = conObjetivo || tiposDelDia(dia).length > 0 || Boolean(dia?.metodologia) || tieneSesion
  if (!algo) return 'vacio'
  return conObjetivo && tieneSesion ? 'listo' : 'en_curso'
}

export function hrefNuevaSesion(
  microcicloId: string,
  slot: Pick<DiaSemanaSlot, 'key' | 'fecha' | 'modo'>,
): string {
  const params = [`microciclo_id=${encodeURIComponent(microcicloId)}`]
  if (slot.fecha) params.push(`fecha=${slot.fecha}`)
  if (slot.modo === 'md') params.push(`match_day=${encodeURIComponent(slot.key)}`)
  return `/sesiones/nueva?${params.join('&')}`
}

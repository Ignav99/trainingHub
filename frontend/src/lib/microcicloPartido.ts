import type { PlanPartidoData, PreMatchIntel, RivalScoutData } from '@/types'

export type LetraRacha = 'V' | 'E' | 'D'

const LETRA: Record<string, LetraRacha> = { V: 'V', G: 'V', W: 'V', E: 'E', D: 'D', P: 'D', L: 'D' }

function normaliza(list: unknown): LetraRacha[] {
  if (!Array.isArray(list)) return []
  const out: LetraRacha[] = []
  for (const raw of list) {
    const l = LETRA[String(raw ?? '').trim().toUpperCase()]
    if (l) out.push(l)
  }
  return out.slice(0, 5)
}

function mismoEquipo(a: string, b: string): boolean {
  const x = a.trim().toLowerCase()
  const y = b.trim().toLowerCase()
  if (!x || !y) return false
  return x === y || x.includes(y) || y.includes(x)
}

/** Últimos resultados del rival (como mucho 5, el más reciente primero). */
export function rachaRival(intel: Partial<PreMatchIntel> | null | undefined, rivalNombre?: string | null): LetraRacha[] {
  if (!intel) return []
  const ctx = normaliza(intel.contexto_stats?.racha?.ultimos_5)
  if (ctx.length) return ctx
  const clas = normaliza(intel.clasificacion?.ultimos_5)
  if (clas.length) return clas
  const nombre = rivalNombre || intel.rival_nombre || ''
  const res = Array.isArray(intel.ultimos_resultados) ? intel.ultimos_resultados.slice() : []
  res.sort((a, b) => (b.jornada ?? 0) - (a.jornada ?? 0))
  const out: LetraRacha[] = []
  for (const r of res) {
    if (typeof r.goles_local !== 'number' || typeof r.goles_visitante !== 'number') continue
    const local = mismoEquipo(r.local || '', nombre)
    const visitante = mismoEquipo(r.visitante || '', nombre)
    if (!local && !visitante) continue
    const gf = local ? r.goles_local : r.goles_visitante
    const gc = local ? r.goles_visitante : r.goles_local
    out.push(gf > gc ? 'V' : gf < gc ? 'D' : 'E')
    if (out.length >= 5) break
  }
  return out
}

const MAX_LINEA = 90

function linea(texto: unknown): string {
  const t = String(texto ?? '').split('\n')[0].replace(/\s+/g, ' ').trim()
  return t.length > MAX_LINEA ? `${t.slice(0, MAX_LINEA - 1)}…` : t
}

function primeras(list: unknown, n: number): string[] {
  if (!Array.isArray(list)) return []
  return list.map(linea).filter(Boolean).slice(0, n)
}

export interface PuntosClaveInforme {
  sistema: string
  fortalezas: string[]
  debilidades: string[]
  tieneContenido: boolean
}

/** Sistema + 1-2 fortalezas + 1-2 debilidades del informe del rival. */
export function puntosClaveInforme(scout: Partial<RivalScoutData> | null | undefined, max = 2): PuntosClaveInforme {
  const s = scout ?? {}
  const sistema = linea(s.sistema || s.estrategia?.sistema || '')
  let fortalezas = primeras(s.fortalezas, max)
  let debilidades = primeras(s.debilidades, max)
  const fases = Array.isArray(s.fases) ? s.fases : []
  for (const f of fases) {
    if (fortalezas.length < max) fortalezas = fortalezas.concat(primeras(f?.fortalezas, max - fortalezas.length))
    if (debilidades.length < max) debilidades = debilidades.concat(primeras(f?.debilidades, max - debilidades.length))
    const subs = f?.subfases ? Object.values(f.subfases) : []
    for (const sub of subs) {
      if (fortalezas.length < max) fortalezas = fortalezas.concat(primeras(sub?.fortalezas, max - fortalezas.length))
      if (debilidades.length < max) debilidades = debilidades.concat(primeras(sub?.debilidades, max - debilidades.length))
    }
  }
  const tieneFases = fases.some((f) =>
    Boolean(
      f?.comentario_general?.trim() ||
        f?.fortalezas?.length ||
        f?.debilidades?.length ||
        f?.clips?.length ||
        (f?.subfases && Object.values(f.subfases).some((sub) => sub?.notas?.trim())),
    ),
  )
  return {
    sistema,
    fortalezas,
    debilidades,
    tieneContenido: Boolean(sistema || fortalezas.length || debilidades.length || tieneFases),
  }
}

export type EstadoPlanPartido = 'vacio' | 'en_curso' | 'listo'

const FASES_JUEGO = ['ataque_organizado', 'defensa_organizada', 'transicion_ofensiva', 'transicion_defensiva'] as const

function faseConContenido(f: Record<string, unknown> | undefined): boolean {
  if (!f) return false
  const txt = (v: unknown) => typeof v === 'string' && v.trim().length > 0
  if (txt(f.comentario_general) || txt(f.texto) || txt(f.sistema)) return true
  if (Array.isArray(f.roles) && f.roles.length) return true
  if (Array.isArray(f.jugadas_abp) && f.jugadas_abp.length) return true
  if (Array.isArray(f.estructuras_rival) && f.estructuras_rival.length) return true
  if (Array.isArray(f.clips) && f.clips.length) return true
  const subs = f.subfases && typeof f.subfases === 'object' ? Object.values(f.subfases as object) : []
  return subs.some((sub: Record<string, unknown>) =>
    Boolean(sub && (txt(sub.notas) || txt(sub.sistema) || (Array.isArray(sub.roles) && sub.roles.length) || sub.pizarra_diagrama)),
  )
}

/** Vacío / en curso / listo (las cuatro fases de juego con algo escrito). */
export function estadoPlanPartido(plan: Partial<PlanPartidoData> | null | undefined): EstadoPlanPartido {
  if (!plan) return 'vacio'
  const fases = Array.isArray(plan.fases) ? plan.fases : []
  const conFase = new Set<string>()
  for (const f of fases) {
    if (faseConContenido(f as unknown as Record<string, unknown>)) conFase.add(String(f.fase))
  }
  const legacy = ['ataque_organizado', 'defensa_organizada', 'transicion_ofensiva', 'transicion_defensiva', 'abp_ofensiva', 'abp_defensiva'] as const
  for (const k of legacy) {
    const v = (plan as Record<string, unknown>)[k]
    if (typeof v === 'string' && v.trim()) conFase.add(k)
  }
  if (conFase.size === 0) return 'vacio'
  return FASES_JUEGO.every((k) => conFase.has(k)) ? 'listo' : 'en_curso'
}

const FASE_LABEL: Record<string, string> = {
  ataque_organizado: 'Ataque',
  defensa_organizada: 'Defensa',
  transicion_ofensiva: 'Transición ofensiva',
  transicion_defensiva: 'Transición defensiva',
  abp_ofensiva: 'ABP ofensiva',
  abp_defensiva: 'ABP defensiva',
}

/** Una línea por fase con texto, para el resumen de solo lectura. */
export function resumenPlanLineas(plan: Partial<PlanPartidoData> | null | undefined): { fase: string; texto: string }[] {
  if (!plan) return []
  const out: { fase: string; texto: string }[] = []
  const vistas = new Set<string>()
  for (const f of Array.isArray(plan.fases) ? plan.fases : []) {
    const key = String(f?.fase || '')
    if (!FASE_LABEL[key] || vistas.has(key)) continue
    const subs = f.subfases ? Object.values(f.subfases) : []
    const texto = linea(
      f.comentario_general || f.texto || subs.map((s) => s?.notas || '').find((t) => t.trim()) || '',
    )
    if (!texto) continue
    vistas.add(key)
    out.push({ fase: FASE_LABEL[key], texto })
  }
  for (const key of Object.keys(FASE_LABEL)) {
    if (vistas.has(key)) continue
    const texto = linea((plan as Record<string, unknown>)[key])
    if (texto) out.push({ fase: FASE_LABEL[key], texto })
  }
  return out
}

export const ESTADO_PLAN_LABEL: Record<EstadoPlanPartido, string> = {
  vacio: 'Sin empezar',
  en_curso: 'En curso',
  listo: 'Listo',
}

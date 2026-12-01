/** Avisos de la semana: función pura, cada aviso lleva a donde se resuelve. */

export type TonoAviso = 'alerta' | 'aviso' | 'info'

export interface Aviso {
  id: string
  texto: string
  tono: TonoAviso
  /** Enlace (ruta o ancla #) donde se resuelve. */
  href?: string
  /** Acción en la propia pantalla cuando no hay enlace. */
  accion?: 'editar_partido'
  /** Texto largo opcional (p. ej. reflexión completa). */
  detalle?: string
}

export interface DiaAvisoInput {
  key: string
  etiqueta: string
  entrena: boolean
  conObjetivo: boolean
  conSesion: boolean
  hrefSesion: string
}

export interface AvisosInput {
  partidoId?: string | null
  /** El modo de la semana espera un partido oficial. */
  esperaPartido: boolean
  partidoVinculado: boolean
  /** La semana usa informe del rival y plan de partido. */
  conPlanRival: boolean
  /** null = aún cargando */
  informeConContenido: boolean | null
  estadoPlan: 'vacio' | 'en_curso' | 'listo' | null
  dias: DiaAvisoInput[]
  vuelvenEstaSemana: number
  apercibidos: number
  sancionados: number
  reflexion?: { texto: string; partido_id?: string | null; rival_nombre?: string | null } | null
}

const ORDEN: Record<TonoAviso, number> = { alerta: 0, aviso: 1, info: 2 }

function plural(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`
}

export function derivarAvisos(input: AvisosInput): Aviso[] {
  const out: Aviso[] = []
  const partido = input.partidoId ? `/partidos?match=${input.partidoId}` : null

  if (input.esperaPartido && !input.partidoVinculado) {
    out.push({ id: 'partido_no_vinculado', texto: 'Partido no vinculado', tono: 'alerta', accion: 'editar_partido' })
  }
  if (input.conPlanRival && input.partidoVinculado) {
    if (input.informeConContenido === false) {
      out.push({
        id: 'sin_informe',
        texto: 'Sin informe del rival',
        tono: 'alerta',
        ...(partido ? { href: `${partido}&tab=informe-rival` } : { accion: 'editar_partido' as const }),
      })
    }
    if (input.estadoPlan === 'vacio') {
      out.push({
        id: 'plan_vacio',
        texto: 'Plan de partido vacío',
        tono: 'alerta',
        ...(partido ? { href: `${partido}&tab=plan-partido` } : { accion: 'editar_partido' as const }),
      })
    }
  }

  const entrenan = input.dias.filter((d) => d.entrena)
  const sinObjetivo = entrenan.filter((d) => !d.conObjetivo)
  if (sinObjetivo.length) {
    out.push({
      id: 'dias_sin_objetivo',
      texto: plural(sinObjetivo.length, 'día sin objetivo', 'días sin objetivo'),
      tono: 'aviso',
      href: `#dia-${sinObjetivo[0].key}`,
    })
  }
  const sinSesion = entrenan.filter((d) => !d.conSesion)
  if (sinSesion.length) {
    out.push({
      id: 'dias_sin_sesion',
      texto: plural(sinSesion.length, 'día de entreno sin sesión', 'días de entreno sin sesión'),
      tono: 'aviso',
      href: sinSesion[0].hrefSesion || `#dia-${sinSesion[0].key}`,
    })
  }
  if (input.sancionados > 0) {
    out.push({ id: 'sancionados', texto: plural(input.sancionados, 'sancionado', 'sancionados'), tono: 'aviso', href: '#carga-sanciones' })
  }
  if (input.apercibidos > 0) {
    out.push({ id: 'apercibidos', texto: plural(input.apercibidos, 'apercibido', 'apercibidos'), tono: 'aviso', href: '#carga-sanciones' })
  }
  if (input.vuelvenEstaSemana > 0) {
    out.push({
      id: 'vuelven',
      texto: plural(input.vuelvenEstaSemana, 'lesionado vuelve esta semana', 'lesionados vuelven esta semana'),
      tono: 'info',
      href: '#disponibilidad',
    })
  }
  const reflexion = input.reflexion
  if (reflexion?.texto?.trim()) {
    out.push({
      id: 'reflexion',
      texto: `Del partido anterior${reflexion.rival_nombre ? ` vs ${reflexion.rival_nombre}` : ''}`,
      tono: 'info',
      detalle: reflexion.texto.trim(),
      ...(reflexion.partido_id ? { href: `/partidos?match=${reflexion.partido_id}&tab=informe-partido` } : {}),
    })
  }

  return out
    .map((a, i) => ({ a, i }))
    .sort((x, y) => ORDEN[x.a.tono] - ORDEN[y.a.tono] || x.i - y.i)
    .map((x) => x.a)
}

export function avisosVisibles<T>(avisos: T[], max = 4): { visibles: T[]; ocultos: T[] } {
  return { visibles: avisos.slice(0, max), ocultos: avisos.slice(max) }
}

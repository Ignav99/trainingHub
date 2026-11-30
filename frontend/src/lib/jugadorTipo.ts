import type { DisponibilidadOperativa, EstadoJugador, FichaEstado, Jugador, TipoJugador } from '@/types'

export const TIPO_JUGADOR_LABELS: Record<TipoJugador, string> = {
  plantilla: 'Plantilla',
  juvenil: 'Filial',
  prueba: 'Prueba',
  invitado: 'Invitado',
}

export const TIPO_JUGADOR_COLORS: Record<TipoJugador, string> = {
  plantilla: 'bg-emerald-100 text-emerald-800',
  juvenil: 'bg-blue-100 text-blue-800',
  prueba: 'bg-amber-100 text-amber-800',
  invitado: 'bg-slate-100 text-slate-700',
}

/**
 * Tipos que se pueden elegir al dar de alta un jugador desde Plantilla.
 * Prueba e invitado ya no se crean aquí; las filas existentes se conservan y se leen igual.
 */
export const TIPOS_ALTA_PLANTILLA: TipoJugador[] = ['plantilla', 'juvenil']

export const FICHA_ESTADO_LABELS: Record<FichaEstado, string> = {
  completa: 'Ficha completa',
  pre_ficha: 'Pre-ficha',
  minima: 'Mínima',
}

export const DISPONIBILIDAD_LABELS: Record<DisponibilidadOperativa, string> = {
  fuera: 'Fuera',
  individual: 'Individual / margen',
  grupo_adaptado: 'Grupo adaptado',
  pleno: 'Pleno',
}

export const DISPONIBILIDAD_COLORS: Record<DisponibilidadOperativa, string> = {
  fuera: 'bg-red-100 text-red-800 border-red-200',
  individual: 'bg-amber-100 text-amber-800 border-amber-200',
  grupo_adaptado: 'bg-sky-100 text-sky-800 border-sky-200',
  pleno: 'bg-emerald-100 text-emerald-800 border-emerald-200',
}

const FICHA_DEFAULT: Record<TipoJugador, FichaEstado> = {
  plantilla: 'completa',
  juvenil: 'pre_ficha',
  prueba: 'pre_ficha',
  invitado: 'minima',
}

/** Sanción, viaje, permiso y primer equipo. La baja solo la pone una lesión. */
const ADMIN_ESTADOS: EstadoJugador[] = ['sancionado', 'viaje', 'permiso', 'seleccion']

export function resolveTipoJugador(j: Pick<Jugador, 'tipo_jugador' | 'es_invitado'>): TipoJugador {
  if (j.tipo_jugador) return j.tipo_jugador
  return j.es_invitado ? 'invitado' : 'plantilla'
}

export function resolveFichaEstado(j: Pick<Jugador, 'ficha_estado' | 'tipo_jugador' | 'es_invitado'>): FichaEstado {
  if (j.ficha_estado) return j.ficha_estado
  return FICHA_DEFAULT[resolveTipoJugador(j)]
}

export function isPlantilla(j: Pick<Jugador, 'tipo_jugador' | 'es_invitado'>): boolean {
  return resolveTipoJugador(j) === 'plantilla'
}

/** Plantilla por dorsal; filial, prueba e invitados al final (también por dorsal). */
export function rpeRosterSortKey(j: {
  tipo_jugador?: TipoJugador | null
  es_invitado?: boolean
  dorsal?: number | null
  apellidos?: string | null
  nombre?: string | null
}): [number, number, string, string] {
  const tipo = j.tipo_jugador || (j.es_invitado ? 'invitado' : 'plantilla')
  const trailing = tipo === 'plantilla' ? 0 : 1
  const raw = j.dorsal
  const dorsal = typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? raw : 999
  return [trailing, dorsal, (j.apellidos || '').toLocaleLowerCase('es'), (j.nombre || '').toLocaleLowerCase('es')]
}

export function sortRpeRoster<T extends Parameters<typeof rpeRosterSortKey>[0]>(players: T[]): T[] {
  return [...players].sort((a, b) => {
    const ka = rpeRosterSortKey(a)
    const kb = rpeRosterSortKey(b)
    for (let i = 0; i < ka.length; i++) {
      if (ka[i] < kb[i]) return -1
      if (ka[i] > kb[i]) return 1
    }
    return 0
  })
}

/** Cantera / filial (valor persistido: tipo_jugador = juvenil). */
export function isFilial(j: Pick<Jugador, 'tipo_jugador' | 'es_invitado'>): boolean {
  return resolveTipoJugador(j) === 'juvenil'
}

/** Plantilla entra sola en la convocatoria de sesión; filial/prueba/invitado se añaden a mano. */
export function autoIncludeInSesionAsistencia(
  j: Pick<Jugador, 'tipo_jugador' | 'es_invitado'>
): boolean {
  return isPlantilla(j)
}

export function splitSesionAsistenciaRoster<T extends Pick<Jugador, 'id' | 'tipo_jugador' | 'es_invitado'>>(
  all: T[],
  explicitIds: Set<string>
): { inSession: T[]; filialDisponibles: T[] } {
  const inSession = all.filter((j) => autoIncludeInSesionAsistencia(j) || explicitIds.has(j.id))
  const filialDisponibles = all.filter((j) => isFilial(j) && !explicitIds.has(j.id))
  return { inSession, filialDisponibles }
}

/**
 * Tabla de RPE: primera plantilla siempre. El filial solo entra si en esta
 * pestaña se pulsó su botón. Prueba e invitado no salen.
 */
export function filaVisibleEnRpe(
  tipo: TipoJugador | null | undefined,
  mostrarFilial: boolean,
): boolean {
  if (tipo === 'juvenil') return mostrarFilial
  return tipo === 'plantilla'
}

/** Listas operativas: plantilla siempre; filial solo con el botón. */
export function visibleEnListaEquipo(
  j: Pick<Jugador, 'tipo_jugador' | 'es_invitado'>,
  mostrarFilial: boolean,
  opts?: { incluirPrueba?: boolean; incluirInvitado?: boolean }
): boolean {
  const tipo = resolveTipoJugador(j)
  if (tipo === 'plantilla') return true
  if (tipo === 'juvenil') return mostrarFilial
  if (tipo === 'prueba') return !!opts?.incluirPrueba
  if (tipo === 'invitado') return !!opts?.incluirInvitado
  return false
}

/** Resuelve disponibilidad (fallback desde estado si aún no hay columna). */
export function resolveDisponibilidad(
  j: Pick<Jugador, 'disponibilidad' | 'estado'>
): DisponibilidadOperativa {
  if (j.disponibilidad) return j.disponibilidad
  const e = j.estado
  if (e === 'activo') return 'pleno'
  if (e === 'en_recuperacion') return 'individual'
  if (ADMIN_ESTADOS.includes(e) || e === 'lesionado' || e === 'enfermo') return 'fuera'
  return 'pleno'
}

export function isEnTratamiento(j: Pick<Jugador, 'disponibilidad' | 'estado'>): boolean {
  if (ADMIN_ESTADOS.includes(j.estado)) return false
  return resolveDisponibilidad(j) !== 'pleno'
}

export function etiquetaPrograma(j: Pick<Jugador, 'disponibilidad' | 'estado'>): 'disponible' | 'en_tratamiento' | 'admin' {
  if (ADMIN_ESTADOS.includes(j.estado)) return 'admin'
  return isEnTratamiento(j) ? 'en_tratamiento' : 'disponible'
}

export const FASE_TRATAMIENTO_LABELS: Record<string, string> = {
  reposo: 'Reposo',
  margen: 'Margen',
  inicio_grupo: 'Inicio grupo',
  disponible: 'Disponible',
}

export type FaseStepperMode = 'tres' | 'full'

/** Los tres estados operativos. Disponible solo si el caso ya está ahí. */
export function stepperModeForLesion(fase?: string | null): FaseStepperMode {
  if (fase === 'disponible') return 'full'
  return 'tres'
}

export function faseEntrada(fase?: string | null): 'reposo' | 'margen' | 'inicio_grupo' {
  if (fase === 'margen' || fase === 'inicio_grupo') return fase
  return 'reposo'
}

export const FASE_TRATAMIENTO_COLORS: Record<string, string> = {
  reposo: 'bg-red-100 text-red-800 border-red-200',
  margen: 'bg-amber-100 text-amber-800 border-amber-200',
  inicio_grupo: 'bg-sky-100 text-sky-800 border-sky-200',
  disponible: 'bg-emerald-100 text-emerald-800 border-emerald-200',
}

export function faseFromDisponibilidad(disp: DisponibilidadOperativa): 'reposo' | 'margen' | 'inicio_grupo' | 'disponible' {
  if (disp === 'fuera') return 'reposo'
  if (disp === 'individual') return 'margen'
  if (disp === 'grupo_adaptado') return 'inicio_grupo'
  return 'disponible'
}

/** Puede entrar en convocatoria oficial/amistoso según disponibilidad. */
export function isOperativamenteConvocable(
  j: Pick<Jugador, 'disponibilidad' | 'estado'>,
  opts?: { permitirGrupoAdaptado?: boolean }
): boolean {
  if (ADMIN_ESTADOS.includes(j.estado)) return false
  const disp = resolveDisponibilidad(j)
  if (disp === 'pleno') return true
  if (disp === 'grupo_adaptado') return opts?.permitirGrupoAdaptado !== false
  return false
}

/** Convocatoria oficial: plantilla (+ filial convocable) + disponibilidad */
export function isConvocableOficial(j: Pick<Jugador, 'tipo_jugador' | 'es_invitado' | 'es_convocable' | 'estado' | 'disponibilidad'>): boolean {
  if (!isOperativamenteConvocable(j)) return false
  if (!j.es_convocable) return false
  const tipo = resolveTipoJugador(j)
  return tipo === 'plantilla' || tipo === 'juvenil'
}

/** Amistoso / entreno: plantilla + filial + pruebas (+ invitados opcionales) */
export function isConvocableAmistoso(
  j: Pick<Jugador, 'tipo_jugador' | 'es_invitado' | 'es_convocable' | 'estado' | 'disponibilidad'>,
  opts?: { incluirInvitados?: boolean }
): boolean {
  if (!isOperativamenteConvocable(j)) return false
  const tipo = resolveTipoJugador(j)
  if (tipo === 'invitado') return !!opts?.incluirInvitados
  return tipo === 'plantilla' || tipo === 'juvenil' || tipo === 'prueba'
}

/** Incluir en agregados de carga del equipo (solo plantilla) */
export function incluyeCargaEquipo(j: Pick<Jugador, 'tipo_jugador' | 'es_invitado'>): boolean {
  return isPlantilla(j)
}

/** Tracking individual de cargas (plantilla, filial, prueba) */
export function incluyeTrackingCarga(j: Pick<Jugador, 'tipo_jugador' | 'es_invitado' | 'ficha_estado'>): boolean {
  const tipo = resolveTipoJugador(j)
  if (tipo === 'invitado') return false
  return true
}

export function suggestAttendanceFromDisponibilidad(
  j: Pick<Jugador, 'disponibilidad' | 'estado'>
): {
  presente: boolean
  motivo_ausencia?: 'lesion' | 'enfermedad' | 'sancion' | 'permiso' | 'seleccion' | 'viaje' | 'trabajo' | 'otro'
  tipo_participacion: Array<'sesion' | 'fisio' | 'margen' | 'presente'>
} {
  const disp = resolveDisponibilidad(j)
  const e = j.estado

  if (disp === 'fuera' || ADMIN_ESTADOS.includes(e)) {
    const motivo =
      e === 'enfermo' ? 'enfermedad'
        : e === 'sancionado' ? 'sancion'
          : e === 'viaje' ? 'viaje'
            : e === 'permiso' ? 'permiso'
              : e === 'seleccion' ? 'seleccion'
                : 'lesion'
    return { presente: false, motivo_ausencia: motivo, tipo_participacion: [] }
  }

  if (disp === 'individual') {
    return { presente: true, tipo_participacion: ['margen'] }
  }

  return { presente: true, tipo_participacion: ['sesion'] }
}

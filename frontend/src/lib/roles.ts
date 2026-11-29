/**
 * Roles que gestionan el club completo (todos los equipos, staff e invitaciones)
 * desde /gestion, en vez del dashboard operativo de un equipo (/).
 *
 * Unica fuente de verdad: antes esta lista estaba duplicada (y desincronizada)
 * en login/page.tsx, (dashboard)/layout.tsx y gestion/page.tsx, lo que provocaba
 * que roles como 'admin' (legacy) quedaran fuera del redirect a /gestion.
 */
export const CLUB_ADMIN_ROLES = [
  'administrador_club',
  'coordinador_club',
  'presidente',
  'director_deportivo',
  'secretario',
  'admin',
] as const

export function isClubAdminRole(rol: string | undefined | null): boolean {
  return !!rol && (CLUB_ADMIN_ROLES as readonly string[]).includes(rol)
}

export function isSuperadminRole(rol: string | undefined | null): boolean {
  return rol === 'superadmin_plataforma'
}

/** Directiva deportiva (espejo de ROLES_DIRECTIVA_DEPORTIVA del backend): sin secretaría. */
export const ROLES_DIRECTIVA_DEPORTIVA = [
  'presidente',
  'coordinador_club',
  'administrador_club',
  'director_deportivo',
] as const

/** Roles de cuerpo técnico con CONFIG_TEAM por defecto (y los heredados equivalentes). */
const ROLES_CT_CONFIG_EQUIPO = [
  'entrenador_principal',
  'segundo_entrenador',
  'preparador_fisico',
  'entrenador_porteros',
  'analista',
  'fisio',
  'nutricionista',
  'delegado',
  'delegado_equipo',
  'tecnico_principal',
  'tecnico_asistente',
] as const

/**
 * Puede intentar cerrar la temporada de un equipo: el backend exige CONFIG_TEAM en ese equipo o
 * ser directiva deportiva. Secretaría, jugador y tutor no ven el botón.
 */
export function puedeCerrarTemporada(rol: string | undefined | null): boolean {
  if (!rol) return false
  return (
    rol === 'admin' ||
    isSuperadminRole(rol) ||
    (ROLES_DIRECTIVA_DEPORTIVA as readonly string[]).includes(rol) ||
    (ROLES_CT_CONFIG_EQUIPO as readonly string[]).includes(rol)
  )
}

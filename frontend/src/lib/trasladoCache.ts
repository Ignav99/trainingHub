/**
 * Qué datos en caché quedan viejos cuando un jugador cambia de equipo.
 * Antes solo se refrescaba lo que contenía "/jugadores": Gestión → Equipos (contador),
 * la Base del club y el control del club seguían mostrando el equipo anterior (la caché
 * se guarda 24 h en el navegador).
 */
const PATRONES = [
  '/jugadores', '/club/', '/equipos', '/plantilla', '/llamamientos', '/temporadas', '/convocatorias',
]

export function claveAfectadaPorTraslado(clave: unknown): boolean {
  if (typeof clave !== 'string') return false
  return PATRONES.some((p) => clave.includes(p))
}

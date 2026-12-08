/** Título corto de la barra superior móvil, según la ruta. `null` = pantalla de inicio (muestra el club). */

const SECCIONES: Record<string, string> = {
  plantilla: 'Plantilla', sesiones: 'Sesiones', partidos: 'Partidos', microciclos: 'Microciclos', tareas: 'Ejercicios',
  estadisticas: 'Estadísticas', gestion: 'Gestión', 'base-club': 'Base del club', llamamientos: 'Llamamientos',
  comunicacion: 'Comunicación', notificaciones: 'Avisos', rpe: 'RPE', enfermeria: 'Enfermería', nutricion: 'Nutrición',
  rivales: 'Rivales', informes: 'Informes', equipo: 'Equipo', configuracion: 'Configuración', alertas: 'Alertas',
  biblioteca: 'Biblioteca', 'biblioteca-ai': 'Biblioteca', 'biblioteca-cortes': 'Cortes', tablero: 'Tablero',
  competicion: 'Competición', 'modelo-juego': 'Modelo de juego', 'pizarra-tactica': 'Pizarra', 'video-analisis': 'Vídeo',
  abp: 'ABP', ai: 'Asistente', revision: 'Revisión',
}

const SUBRUTAS: Record<string, string> = {
  nuevo: 'Nuevo', nueva: 'Nueva', calendario: 'Calendario', editar: 'Editar', plan: 'Plan de partido',
  invitados: 'Invitados', competicion: 'Competición', 'nueva-ai': 'Nueva con IA',
}

const ESPECIFICOS: Record<string, string> = {
  'plantilla/nuevo': 'Nuevo jugador', 'sesiones/nueva': 'Nueva sesión', 'sesiones/nueva-ai': 'Nueva sesión con IA',
  'partidos/nuevo': 'Nuevo partido', 'tareas/nueva': 'Nuevo ejercicio', 'tareas/nueva-ai': 'Nuevo ejercicio con IA',
  'plantilla/invitados': 'Invitados',
}

const ES_ID = /^[0-9a-f]{8}-|^\d+$/i

export function tituloDeRuta(pathname: string | null | undefined): string | null {
  const partes = (pathname ?? '/').split('?')[0].split('/').filter(Boolean)
  if (partes.length === 0) return null
  const base = SECCIONES[partes[0]] ?? null
  if (!base) return null
  if (partes.length === 1) return base
  const clave = `${partes[0]}/${partes[1]}`
  if (ESPECIFICOS[clave]) return ESPECIFICOS[clave]
  if (ES_ID.test(partes[1])) {
    const ficha: Record<string, string> = {
      plantilla: 'Ficha del jugador', sesiones: 'Sesión', partidos: 'Partido', microciclos: 'Microciclo', tareas: 'Ejercicio',
      rivales: 'Rival', enfermeria: 'Ficha médica', gestion: 'Equipo',
    }
    return ficha[partes[0]] ?? base
  }
  return SUBRUTAS[partes[1]] ? `${base} · ${SUBRUTAS[partes[1]]}` : base
}

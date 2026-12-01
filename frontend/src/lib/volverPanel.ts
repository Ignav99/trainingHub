/**
 * Qué hace la flecha «volver» de un panel lateral (hub o tablero del staff). Lógica pura.
 */

export type AccionVolverPanel = 'subvista' | 'cerrar' | 'cerrar-y-plantilla'

export interface EntradaVolverPanel {
  /** Hay un hilo, conversación o similar abierto dentro del panel. */
  subvista: boolean
  /** El panel se abrió desde una ruta antigua (/comunicacion, /llamamientos, /tablero) redirigida a «/». */
  desdeRedireccion: boolean
  /** Ruta actual. */
  ruta: string
  /** Hay una página previa del propio sitio a la que volver (ver decidirVolver). */
  hayPaginaPrevia: boolean
}

/**
 * Subvista: vuelve a la lista del panel. Raíz: cierra el panel y deja al usuario donde estaba,
 * salvo que llegara por redirección a «/» sin página previa útil: entonces a «/plantilla».
 */
export function decidirVolverPanel(e: EntradaVolverPanel): AccionVolverPanel {
  if (e.subvista) return 'subvista'
  if (e.desdeRedireccion && e.ruta === '/' && !e.hayPaginaPrevia) return 'cerrar-y-plantilla'
  return 'cerrar'
}

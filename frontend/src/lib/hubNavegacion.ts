/**
 * Destinos que abren el hub en lugar de navegar (enlaces antiguos de notificaciones y páginas).
 * Lógica pura: se prueba con node --test.
 */

export type PestanaHub = 'mensajes' | 'llamamientos' | 'pagina'

export interface DestinoHub {
  tab: PestanaHub
  llamamientoId?: string
  conversacionId?: string
  /** Abrir además el hilo del llamamiento. */
  hilo?: boolean
}

function parametros(url: string): { ruta: string; q: URLSearchParams } | null {
  const i = url.indexOf('?')
  const ruta = (i === -1 ? url : url.slice(0, i)).replace(/\/+$/, '')
  if (!ruta.startsWith('/')) return null
  return { ruta, q: new URLSearchParams(i === -1 ? '' : url.slice(i + 1)) }
}

/** `/llamamientos?id=…` y `/comunicacion?c=…` → destino del hub; cualquier otra URL, null. */
export function destinoHubDeUrl(url: string | null | undefined): DestinoHub | null {
  if (!url) return null
  const p = parametros(url)
  if (!p) return null
  if (p.ruta === '/llamamientos') {
    const id = p.q.get('id')
    return { tab: 'llamamientos', ...(id ? { llamamientoId: id } : {}), ...(p.q.get('hilo') === '1' ? { hilo: true } : {}) }
  }
  if (p.ruta === '/comunicacion') {
    const c = p.q.get('c')
    return { tab: 'mensajes', ...(c ? { conversacionId: c } : {}) }
  }
  return null
}

/** Notificación de llamamiento (por tipo de entidad o por url antigua). */
export function esNotificacionDeLlamamiento(n: { entidad_tipo?: string | null; url?: string | null }): boolean {
  return n.entidad_tipo === 'llamamiento_jugador' || (n.url ?? '').startsWith('/llamamientos')
}

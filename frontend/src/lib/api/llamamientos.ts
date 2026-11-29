import { api } from './client'
import type { DetalleConversacion } from '../comunicacion'
import type {
  BandejaLlamamientos,
  BaseJugadorItem,
  BaseJugadoresRespuesta,
  EstadoLlamamiento,
  Llamamiento,
  PeticionLlamamiento,
} from '../llamamientos'

/** Clave SWR de la bandeja (misma que precargaRutas). */
export const LLAMAMIENTOS_KEY = '/llamamientos'
/** Clave SWR de la base completa. El fetcher propio pagina; `todos=1` solo distingue la clave. */
export const BASE_CLUB_KEY = '/club/base-jugadores?todos=1'

const PAGINA_BASE = 200 // máximo que acepta el backend
const MAX_PAGINAS_BASE = 10

function cuerpo(motivo?: string) {
  return motivo ? { motivo } : undefined
}

export const llamamientosApi = {
  bandeja: (estado?: EstadoLlamamiento) =>
    api.get<BandejaLlamamientos>('/llamamientos', estado ? { params: { estado } } : undefined),
  pedir: (peticion: PeticionLlamamiento) => api.post<Llamamiento>('/llamamientos', peticion),
  aceptar: (id: string, motivo?: string) => api.post<Llamamiento>(`/llamamientos/${id}/aceptar`, cuerpo(motivo)),
  rechazar: (id: string, motivo?: string) => api.post<Llamamiento>(`/llamamientos/${id}/rechazar`, cuerpo(motivo)),
  cancelar: (id: string, motivo?: string) => api.post<Llamamiento>(`/llamamientos/${id}/cancelar`, cuerpo(motivo)),
  /** Conversación previa entre las partes (se crea la primera vez). */
  abrirConversacion: (id: string) => api.post<DetalleConversacion>(`/llamamientos/${id}/conversacion`),
}

export const baseClubApi = {
  pagina: (page: number, limit = PAGINA_BASE) =>
    api.get<BaseJugadoresRespuesta>('/club/base-jugadores', { params: { page, limit } }),

  /** Toda la base del club (un club real cabe en 1-3 páginas). Se filtra en cliente. */
  async todos(): Promise<BaseJugadorItem[]> {
    const primera = await baseClubApi.pagina(1)
    const out = [...primera.data]
    const paginas = Math.min(Math.ceil(primera.total / primera.limit), MAX_PAGINAS_BASE)
    for (let p = 2; p <= paginas; p++) {
      const r = await baseClubApi.pagina(p)
      out.push(...r.data)
    }
    return out
  },
}

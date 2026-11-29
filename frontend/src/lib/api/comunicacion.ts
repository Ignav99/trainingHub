import { api } from './client'
import { Conversacion, Mensaje } from '@/types'
import {
  CANALES_KEY,
  NO_LEIDOS_KEY,
  claveDetalle,
  claveHistorial,
  claveHiloLlamamiento,
  claveMensajes,
  type DetalleConversacion,
  type HistorialMensaje,
  type ListaCanalesRespuesta,
  type MensajeCanal,
  type NoLeidosRespuesta,
  type NuevoMensaje,
  type PaginaMensajes,
} from '../comunicacion'

/**
 * Claves SWR del canal (viven en lib/comunicacion.ts para poder probarlas con node).
 * Todas llevan "comunicacion": no se guardan en disco.
 */
export { CANALES_KEY, NO_LEIDOS_KEY, claveDetalle, claveHistorial, claveHiloLlamamiento, claveMensajes }

export interface CreateConversacionData {
  tipo: 'directa' | 'grupo' | 'canal'
  nombre?: string
  participantes: string[]
  equipo_id?: string
}

export interface SendMensajeData {
  contenido: string
  tipo?: 'texto' | 'imagen' | 'archivo'
  archivo_url?: string
}

export const comunicacionApi = {
  listConversaciones: () =>
    api.get<Conversacion[]>('/comunicacion/conversaciones'),

  getConversacion: (id: string) =>
    api.get<Conversacion>(`/comunicacion/conversaciones/${id}`),

  createConversacion: (data: CreateConversacionData) =>
    api.post<Conversacion>('/comunicacion/conversaciones', data),

  getMensajes: (conversacionId: string, params?: { limit?: number; before?: string }) =>
    api.get<Mensaje[]>(`/comunicacion/conversaciones/${conversacionId}/mensajes`, { params }),

  sendMensaje: (conversacionId: string, data: SendMensajeData) =>
    api.post<Mensaje>(`/comunicacion/conversaciones/${conversacionId}/mensajes`, data),

  markRead: (conversacionId: string) =>
    api.post(`/comunicacion/conversaciones/${conversacionId}/leer`),
}

/**
 * Canal interno del club. Sin la migración 095 el servidor responde 503 (no-leidos: 200 con
 * disponible=false). Las lecturas de la lista y del contador no reintentan: el polling ya lo hace.
 */
export const canalClubApi = {
  listar: () => api.get<ListaCanalesRespuesta>(CANALES_KEY, { retries: 0 }),
  noLeidos: () => api.get<NoLeidosRespuesta>(NO_LEIDOS_KEY, { retries: 0 }),
  detalle: (id: string) => api.get<DetalleConversacion>(claveDetalle(id)),
  mensajes: (id: string, antes?: string, limit = 50) =>
    api.get<PaginaMensajes>(claveMensajes(id), { params: antes ? { antes, limit } : { limit } }),
  enviar: (id: string, mensaje: NuevoMensaje) => api.post<MensajeCanal>(claveMensajes(id), mensaje),
  editar: (id: string, mensajeId: string, contenido: string) =>
    api.patch<MensajeCanal>(`${claveMensajes(id)}/${mensajeId}`, { contenido }),
  borrar: (id: string, mensajeId: string) => api.delete(`${claveMensajes(id)}/${mensajeId}`),
  fijar: (id: string, mensajeId: string, fijado: boolean) =>
    api.post<MensajeCanal>(`${claveMensajes(id)}/${mensajeId}/fijar`, { fijado }),
  historial: (id: string, mensajeId: string) => api.get<HistorialMensaje>(claveHistorial(id, mensajeId)),
  marcarLeido: (id: string) => api.post<{ ok: boolean }>(`${claveDetalle(id)}/leido`),
}

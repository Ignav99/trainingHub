import { useCallback, useState } from 'react'
import useSWR, { mutate, type SWRConfiguration } from 'swr'
import {
  CANALES_KEY,
  NO_LEIDOS_KEY,
  canalClubApi,
  claveDetalle,
  claveMensajes,
} from '@/lib/api/comunicacion'
import { ApiError } from '@/lib/api/client'
import { decisionReintentoSWR } from '@/lib/api/reintento'
import {
  canalNoDisponible,
  fusionarMensajes,
  marcarBorrado,
  mensajeProvisional,
  reemplazarEnPagina,
  type DetalleConversacion,
  type ListaCanalesRespuesta,
  type MensajeCanal,
  type NoLeidosRespuesta,
  type NuevoMensaje,
  type PaginaMensajes,
  type UsuarioCanal,
} from '@/lib/comunicacion'

/**
 * Polling (no WebSocket): Render corre un solo worker que se reinicia; ver plan Fase 4.
 * SWR no repite mientras la pestaña está oculta (refreshWhenHidden=false) y al volver
 * a verla revalida (revalidateOnFocus).
 */
const CADA_CONVERSACION = 15_000
const CADA_LISTA = 30_000
const CADA_CONTADOR = 60_000
const CADA_DETALLE = 60_000

function estado(err: unknown): number | undefined {
  return err instanceof ApiError ? err.statusCode : undefined
}

/**
 * Opciones comunes del canal. Un 503 (migración 095 sin aplicar) es un estado, no un fallo:
 * no se reintenta ni se sigue consultando; el resto de errores usan la política global.
 */
function opcionesCanal(
  cadaMs: number,
  alNoDisponible: () => void,
  propias: SWRConfiguration = {},
): SWRConfiguration {
  return {
    refreshInterval: cadaMs,
    refreshWhenHidden: false,
    revalidateOnFocus: true,
    // Con la clave de otra conversación nunca se pinta la anterior.
    keepPreviousData: false,
    onError: (err) => {
      if (canalNoDisponible(estado(err))) alNoDisponible()
    },
    onErrorRetry: (err, _key, _config, revalidate, { retryCount }) => {
      if (canalNoDisponible(estado(err))) return
      const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false
      const espera = decisionReintentoSWR(err, retryCount, { maxIntentos: 4, online })
      if (espera === null) return
      setTimeout(() => void revalidate({ retryCount }), espera)
    },
    ...propias,
  }
}

/** Devuelve [noDisponible, marcar]: cuando es true, el hook deja de hacer polling. */
function useNoDisponible(): [boolean, () => void, () => void] {
  const [nd, setNd] = useState(false)
  const marcar = useCallback(() => setNd(true), [])
  const limpiar = useCallback(() => setNd(false), [])
  return [nd, marcar, limpiar]
}

export function useCanales(activo = true) {
  const [noDisponible, marcar, limpiar] = useNoDisponible()
  const swr = useSWR<ListaCanalesRespuesta>(
    activo ? CANALES_KEY : null,
    opcionesCanal(noDisponible ? 0 : CADA_LISTA, marcar, { onSuccess: limpiar }),
  )
  return { ...swr, noDisponible: noDisponible || canalNoDisponible(estado(swr.error)) }
}

/**
 * Contador del menú. Sin la migración 095 el servidor dice disponible=false (200): 0.
 * Es el único sondeo que sigue a ritmo lento aunque el canal no esté disponible.
 */
export function useNoLeidos(activo = true): number {
  const { data } = useSWR<NoLeidosRespuesta>(activo ? NO_LEIDOS_KEY : null, {
    refreshInterval: CADA_CONTADOR,
    refreshWhenHidden: false,
    revalidateOnFocus: true,
    shouldRetryOnError: false,
  })
  return data?.disponible ? data.total : 0
}

export function useDetalleConversacion(id: string | null) {
  const [noDisponible, marcar, limpiar] = useNoDisponible()
  const swr = useSWR<DetalleConversacion>(
    id ? claveDetalle(id) : null,
    opcionesCanal(noDisponible ? 0 : CADA_DETALLE, marcar, { onSuccess: limpiar }),
  )
  return { ...swr, noDisponible: noDisponible || canalNoDisponible(estado(swr.error)) }
}

export function useMensajes(id: string | null) {
  const [noDisponible, marcar, limpiar] = useNoDisponible()
  const swr = useSWR<PaginaMensajes>(
    id ? claveMensajes(id) : null,
    opcionesCanal(noDisponible ? 0 : CADA_CONVERSACION, marcar, { onSuccess: limpiar }),
  )
  return { ...swr, noDisponible: noDisponible || canalNoDisponible(estado(swr.error)) }
}

function actualizarPagina(id: string, fn: (p: PaginaMensajes) => PaginaMensajes, revalidate = false) {
  return mutate<PaginaMensajes>(claveMensajes(id), (p) => (p ? fn(p) : p), { revalidate })
}

let secuencia = 0
/** Envíos en curso por conversación y texto: un doble clic no duplica el mensaje. */
const enCurso: Record<string, Promise<MensajeCanal>> = {}

/** Pinta el mensaje al momento; si el servidor falla, lo quita y relanza el error. */
export function enviarMensaje(id: string, yo: UsuarioCanal, nuevo: NuevoMensaje): Promise<MensajeCanal> {
  const huella = id + '\u0000' + nuevo.contenido
  const previo = enCurso[huella]
  if (previo) return previo
  const promesa = enviar(id, yo, nuevo).finally(() => {
    delete enCurso[huella]
  })
  enCurso[huella] = promesa
  return promesa
}

async function enviar(id: string, yo: UsuarioCanal, nuevo: NuevoMensaje): Promise<MensajeCanal> {
  secuencia += 1
  const provisional = mensajeProvisional(yo, id, nuevo, new Date().toISOString(), secuencia)
  await actualizarPagina(id, (p) => ({ ...p, data: fusionarMensajes(p.data, [provisional]) }))
  try {
    const creado = await canalClubApi.enviar(id, nuevo)
    // El polling pudo traer ya el mensaje real: se fusiona por id, sin duplicar.
    await actualizarPagina(id, (p) => ({
      ...p,
      data: fusionarMensajes(
        p.data.filter((x) => x.id !== provisional.id),
        [creado],
      ),
    }))
    void mutate(CANALES_KEY)
    return creado
  } catch (err) {
    await actualizarPagina(id, (p) => ({ ...p, data: p.data.filter((x) => x.id !== provisional.id) }))
    throw err
  }
}

export async function editarMensaje(id: string, mensajeId: string, contenido: string): Promise<MensajeCanal> {
  const editado = await canalClubApi.editar(id, mensajeId, contenido)
  await actualizarPagina(id, (p) => reemplazarEnPagina(p, editado))
  return editado
}

export async function borrarMensaje(id: string, mensaje: MensajeCanal, yoId: string): Promise<MensajeCanal> {
  await canalClubApi.borrar(id, mensaje.id)
  const borrado = marcarBorrado(mensaje, yoId, new Date().toISOString())
  await actualizarPagina(id, (p) => reemplazarEnPagina(p, borrado), true)
  return borrado
}

export async function fijarMensaje(id: string, mensajeId: string, fijado: boolean): Promise<MensajeCanal> {
  const cambiado = await canalClubApi.fijar(id, mensajeId, fijado)
  await actualizarPagina(id, (p) => reemplazarEnPagina(p, cambiado))
  return cambiado
}

export async function marcarLeido(id: string): Promise<void> {
  await canalClubApi.marcarLeido(id)
  void mutate(NO_LEIDOS_KEY)
  void mutate(CANALES_KEY)
}

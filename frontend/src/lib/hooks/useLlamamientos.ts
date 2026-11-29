import useSWR, { mutate } from 'swr'
import { BASE_CLUB_KEY, LLAMAMIENTOS_KEY, baseClubApi, llamamientosApi } from '@/lib/api/llamamientos'
import {
  aplicarEnBandeja,
  cambiosOptimistas,
  fusionarEnBandeja,
  pendientesDeResponder,
  type AccionLlamamiento,
  type BandejaLlamamientos,
  type BaseJugadorItem,
  type Llamamiento,
  type PeticionLlamamiento,
} from '@/lib/llamamientos'

export function useBandejaLlamamientos(activo = true) {
  return useSWR<BandejaLlamamientos>(activo ? LLAMAMIENTOS_KEY : null, { revalidateOnFocus: true })
}

/** Contador del menú: refresco cada minuto y al volver a la pestaña. */
export function usePendientesLlamamientos(activo = true): number {
  const { data } = useSWR<BandejaLlamamientos>(activo ? LLAMAMIENTOS_KEY : null, {
    refreshInterval: 60_000,
    revalidateOnFocus: true,
  })
  return pendientesDeResponder(data)
}

/** Base del club completa. No se persiste en disco (la clave lleva "jugador"). */
export function useBaseClub(activo = true) {
  return useSWR<BaseJugadorItem[]>(activo ? BASE_CLUB_KEY : null, () => baseClubApi.todos(), {
    revalidateOnFocus: false,
    dedupingInterval: 60_000,
  })
}

const LLAMADA: Record<AccionLlamamiento, (id: string, motivo?: string) => Promise<Llamamiento>> = {
  aceptar: llamamientosApi.aceptar,
  rechazar: llamamientosApi.rechazar,
  cancelar: llamamientosApi.cancelar,
}

/** Pinta el cambio al momento; si el servidor falla, vuelve atrás y relanza el error. */
export async function responderLlamamiento(accion: AccionLlamamiento, id: string, motivo?: string): Promise<Llamamiento> {
  let previo: BandejaLlamamientos | undefined
  await mutate<BandejaLlamamientos>(
    LLAMAMIENTOS_KEY,
    (actual) => {
      previo = actual
      return actual ? aplicarEnBandeja(actual, id, cambiosOptimistas(accion, motivo)) : actual
    },
    { revalidate: false },
  )
  try {
    const fila = await LLAMADA[accion](id, motivo)
    await mutate<BandejaLlamamientos>(LLAMAMIENTOS_KEY, (actual) => (actual ? fusionarEnBandeja(actual, fila) : actual), {
      revalidate: true,
    })
    void mutate(BASE_CLUB_KEY)
    return fila
  } catch (err) {
    await mutate<BandejaLlamamientos>(LLAMAMIENTOS_KEY, previo, { revalidate: true })
    throw err
  }
}

export async function pedirLlamamiento(peticion: PeticionLlamamiento): Promise<Llamamiento> {
  const fila = await llamamientosApi.pedir(peticion)
  void mutate(LLAMAMIENTOS_KEY)
  void mutate(BASE_CLUB_KEY)
  return fila
}

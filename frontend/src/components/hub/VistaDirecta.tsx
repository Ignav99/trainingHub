'use client'

import { useEffect, useRef, useState } from 'react'
import useSWR, { mutate } from 'swr'
import { ArrowLeft, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api/client'
import { horaCorta, MAX_CARACTERES, nombreCompleto } from '@/lib/comunicacion'
import type { DirectoEntrada } from '@/lib/hubPosicion'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/authStore'

/**
 * Conversaciones heredadas del chat interno (ámbito nulo). El canal del club no las sirve
 * (su API responde 404 a lo que no es canal ni hilo), así que usan los endpoints heredados.
 * Todas las claves llevan "comunicacion": no se guardan en disco.
 */
export const DIRECTOS_KEY = '/comunicacion/conversaciones'
const claveMensajesDirecto = (id: string) => `/comunicacion/conversaciones/${id}/mensajes`

export function useDirectos(activo: boolean) {
  const { data, error } = useSWR<{ data: DirectoEntrada[] }>(activo ? DIRECTOS_KEY : null, {
    refreshInterval: 30_000,
    refreshWhenHidden: false,
    revalidateOnFocus: true,
    // Un 403/500 aquí no debe romper el panel: simplemente no hay sección Directos.
    shouldRetryOnError: false,
  })
  return { directos: error ? [] : (data?.data ?? []), error }
}

interface MensajeDirecto {
  id: string
  autor_id: string
  contenido: string
  created_at: string | null
  usuarios?: { nombre: string | null; apellidos: string | null } | null
}

export function VistaDirecta({ conversacionId, titulo, onVolver }: { conversacionId: string; titulo: string; onVolver: () => void }) {
  const yoId = useAuthStore((s) => s.user?.id) ?? ''
  // 15 s con la conversación abierta; SWR no repite con la pestaña oculta.
  const { data, error, isLoading } = useSWR<{ data: MensajeDirecto[] }>(claveMensajesDirecto(conversacionId), {
    refreshInterval: 15_000,
    refreshWhenHidden: false,
    revalidateOnFocus: true,
    shouldRetryOnError: false,
  })
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const fin = useRef<HTMLDivElement>(null)
  // El servidor devuelve lo más reciente primero.
  const mensajes = (data?.data ?? []).slice().reverse()

  useEffect(() => {
    fin.current?.scrollIntoView({ block: 'end' })
  }, [mensajes.length])

  // Leer la conversación la marca como leída en el servidor: refresca la lista.
  useEffect(() => {
    if (data) void mutate(DIRECTOS_KEY)
  }, [data])

  async function enviar() {
    const limpio = texto.trim()
    if (!limpio || limpio.length > MAX_CARACTERES || enviando) return
    setEnviando(true)
    setFallo(null)
    try {
      await api.post('/comunicacion/mensajes', { conversacion_id: conversacionId, contenido: limpio, tipo: 'texto' })
      setTexto('')
      await mutate(claveMensajesDirecto(conversacionId))
    } catch {
      setFallo('No se pudo enviar. Inténtalo de nuevo.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        <Button variant="ghost" size="icon" aria-label="Volver a los mensajes" onClick={onVolver}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <h3 className="min-w-0 flex-1 truncate font-semibold text-foreground">{titulo}</h3>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3" aria-live="polite">
        {isLoading && !data ? (
          <div aria-busy="true" className="space-y-2">
            <Skeleton className="h-10 w-3/4" />
            <Skeleton className="h-10 w-2/3" />
          </div>
        ) : error && !data ? (
          <p role="alert" className="p-4 text-sm text-muted-foreground">No se pudo abrir la conversación.</p>
        ) : mensajes.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">Aún no hay mensajes.</p>
        ) : (
          mensajes.map((m) => {
            const mio = m.autor_id === yoId
            return (
              <div key={m.id} className={cn('flex flex-col', mio ? 'items-end' : 'items-start')}>
                <div className={cn('max-w-[85%] border border-border px-3 py-2 text-sm', mio ? 'bg-sunken' : 'bg-card')}>
                  {!mio && <p className="text-xs font-semibold text-muted-foreground">{nombreCompleto(m.usuarios)}</p>}
                  <p className="whitespace-pre-wrap break-words text-foreground">{m.contenido}</p>
                </div>
                <time className="mt-0.5 text-[11px] tabular-nums text-muted-foreground" dateTime={m.created_at ?? undefined}>
                  {horaCorta(m.created_at)}
                </time>
              </div>
            )
          })
        )}
        <div ref={fin} />
      </div>
      <form
        className="flex items-end gap-2 border-t border-border p-3"
        onSubmit={(e) => {
          e.preventDefault()
          void enviar()
        }}
      >
        <label className="sr-only" htmlFor="hub-directo-texto">Mensaje</label>
        <textarea
          id="hub-directo-texto"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              void enviar()
            }
          }}
          rows={1}
          maxLength={MAX_CARACTERES}
          placeholder="Escribe un mensaje…"
          className="min-h-11 flex-1 resize-none border border-input bg-background px-3 py-2 text-sm"
        />
        <Button type="submit" size="icon" className="h-11 w-11" disabled={enviando || !texto.trim()} aria-label="Enviar">
          <Send className="h-4 w-4" />
        </Button>
      </form>
      {fallo && <p role="alert" className="px-3 pb-2 text-xs text-destructive">{fallo}</p>}
    </div>
  )
}

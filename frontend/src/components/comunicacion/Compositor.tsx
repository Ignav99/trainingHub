'use client'

import { useRef, useState } from 'react'
import { AtSign, Link2, Send } from 'lucide-react'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  AVISO_CARACTERES,
  ETIQUETA_ENTIDAD,
  MAX_CARACTERES,
  detectarEntidad,
  nombreCompleto,
  nombreCorto,
  nuevoMensaje,
  type MencionElegida,
  type NuevoMensaje,
  type ParticipanteCanal,
} from '@/lib/comunicacion'

interface Props {
  placeholder: string
  participantes: ParticipanteCanal[]
  yoId: string
  onEnviar: (mensaje: NuevoMensaje) => Promise<void>
}

export function Compositor({ placeholder, participantes, yoId, onEnviar }: Props) {
  const [texto, setTexto] = useState('')
  const [elegidas, setElegidas] = useState<MencionElegida[]>([])
  const [menciones, setMenciones] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  const entidad = detectarEntidad(texto)
  const listo = nuevoMensaje(texto, elegidas)
  const candidatos = participantes.filter((p) => p.id !== yoId)

  function mencionar(p: ParticipanteCanal) {
    const nombre = nombreCorto(p)
    setTexto((t) => (t && !t.endsWith(' ') ? t + ' ' : t) + '@' + nombre + ' ')
    setElegidas((e) => (e.some((x) => x.id === p.id) ? e : e.concat({ id: p.id, nombre })))
    setMenciones(false)
    ref.current?.focus()
  }

  async function enviar() {
    if (!listo || enviando) return
    const previo = { texto, elegidas }
    setEnviando(true)
    setTexto('')
    setElegidas([])
    try {
      await onEnviar(listo)
    } catch {
      // Se devuelve el texto al cuadro para no perderlo; el aviso lo da quien envía.
      setTexto(previo.texto)
      setElegidas(previo.elegidas)
    } finally {
      setEnviando(false)
      ref.current?.focus()
    }
  }

  return (
    <div className="border-t border-border p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      {menciones && candidatos.length > 0 && (
        <ul className="mb-2 max-h-48 overflow-y-auto border border-border bg-card" aria-label="Mencionar a">
          {candidatos.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => mencionar(p)}
                className="flex min-h-11 w-full items-center gap-2 px-2 text-left text-sm hover:bg-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Avatar src={p.avatar_url} alt={nombreCompleto(p)} fallback={(p.nombre ?? '?').charAt(0).toUpperCase()} size="sm" />
                <span className="truncate">{nombreCompleto(p)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="flex-none"
          aria-label="Mencionar"
          aria-expanded={menciones}
          onClick={() => setMenciones((v) => !v)}
          disabled={candidatos.length === 0}
        >
          <AtSign className="h-4 w-4" />
        </Button>
        <Textarea
          ref={ref}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void enviar()
            }
          }}
          placeholder={placeholder}
          rows={1}
          maxLength={MAX_CARACTERES}
          className="max-h-40 min-h-11 min-w-0 flex-1 resize-none text-base md:min-h-10 md:text-sm"
          aria-label="Mensaje"
        />
        <Button type="button" className="min-h-11 min-w-11 flex-none md:min-h-10" onClick={() => void enviar()} disabled={!listo || enviando} aria-label="Enviar">
          <Send className="h-4 w-4" />
          <span className="ml-1 hidden sm:inline">Enviar</span>
        </Button>
      </div>
      {(entidad || texto.length > AVISO_CARACTERES) && (
        <p className="mt-1 flex flex-wrap items-center gap-x-3 pl-12 text-xs text-muted-foreground">
          {entidad && (
            <span className="inline-flex items-center gap-1">
              <Link2 className="h-3 w-3" aria-hidden />
              Se enlazará: {ETIQUETA_ENTIDAD[entidad.entidad_tipo]}
            </span>
          )}
          {texto.length > AVISO_CARACTERES && (
            <span className="tabular-nums">
              {texto.length} / {MAX_CARACTERES}
            </span>
          )}
        </p>
      )}
    </div>
  )
}

'use client'

import { useState } from 'react'
import Link from 'next/link'
import { History, Pencil, Pin, PinOff, Trash2 } from 'lucide-react'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { PlayerAvatar } from '@/components/player/PlayerAvatar'
import {
  ETIQUETA_ENTIDAD,
  MAX_CARACTERES,
  desdeTokens,
  esTipoEntidad,
  hrefEntidad,
  horaCorta,
  nombreCompleto,
  puedeBorrar,
  puedeEditar,
  textoVisto,
  trocear,
  vistoPor,
  type MensajeCanal,
  type ParticipanteCanal,
} from '@/lib/comunicacion'

interface Props {
  mensaje: MensajeCanal
  yoId: string
  directiva: boolean
  puedeFijar: boolean
  participantes: ParticipanteCanal[]
  onGuardar: (m: MensajeCanal, texto: string) => Promise<void>
  onBorrar: (m: MensajeCanal) => void
  onFijar: (m: MensajeCanal) => void
  onHistorial: (m: MensajeCanal) => void
}

export function FilaMensaje({ mensaje: m, yoId, directiva, puedeFijar, participantes, onGuardar, onBorrar, onFijar, onHistorial }: Props) {
  const [editando, setEditando] = useState(false)
  const [texto, setTexto] = useState('')
  const [guardando, setGuardando] = useState(false)
  const propio = m.autor_id === yoId
  const visto = vistoPor(m, participantes)
  const editable = puedeEditar(m, yoId)
  const borrable = puedeBorrar(m, yoId, directiva)
  const fijable = puedeFijar && !m.borrado && !m.provisional
  const href = m.entidad ? hrefEntidad(m.entidad) : null

  function empezarEdicion() {
    setTexto(desdeTokens(m.contenido ?? '').texto)
    setEditando(true)
  }

  async function guardar() {
    setGuardando(true)
    try {
      await onGuardar(m, texto)
      setEditando(false)
    } catch {
      // El aviso ya lo dio quien guarda; se queda en edición para no perder el texto.
    } finally {
      setGuardando(false)
    }
  }

  const chipEntidad = m.entidad && !m.borrado && (
    <>
      {m.entidad.tipo === 'jugador' && (
        <PlayerAvatar player={{ nombre: m.entidad.titulo, foto_url: m.entidad.foto_url ?? null }} size="xs" />
      )}
      <span className="text-muted-foreground">{esTipoEntidad(m.entidad.tipo) ? ETIQUETA_ENTIDAD[m.entidad.tipo] : 'Enlace'}</span>
      <span className="truncate font-medium text-foreground">{m.entidad.titulo}</span>
    </>
  )

  return (
    <li className="group flex gap-3 px-3 py-2">
      <Avatar
        src={m.autor?.avatar_url}
        alt={nombreCompleto(m.autor)}
        fallback={(m.autor?.nombre ?? '?').charAt(0).toUpperCase()}
        size="md"
        className="mt-0.5"
      />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="font-semibold text-foreground">{nombreCompleto(m.autor)}</span>
          <time className="text-xs tabular-nums text-muted-foreground" dateTime={m.created_at ?? undefined}>
            {m.provisional ? 'Enviando…' : horaCorta(m.created_at)}
          </time>
          {m.editado && !m.borrado && (
            <button
              type="button"
              className="min-h-6 text-xs text-muted-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => onHistorial(m)}
            >
              editado
            </button>
          )}
          {m.fijado && (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Pin className="h-3 w-3" aria-hidden />
              Fijado
            </span>
          )}
        </p>

        {m.borrado ? (
          <p className="text-sm italic text-muted-foreground">
            Mensaje eliminado
            {directiva && (
              <>
                {' · '}
                <button
                  type="button"
                  className="not-italic underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => onHistorial(m)}
                >
                  ver original
                </button>
              </>
            )}
          </p>
        ) : editando ? (
          <div className="mt-1 space-y-2">
            <Textarea
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              maxLength={MAX_CARACTERES}
              rows={3}
              aria-label="Editar mensaje"
              autoFocus
            />
            <div className="flex gap-2">
              <Button size="sm" className="min-h-10" onClick={() => void guardar()} disabled={guardando || !texto.trim()}>
                Guardar
              </Button>
              <Button size="sm" variant="outline" className="min-h-10" onClick={() => setEditando(false)} disabled={guardando}>
                Cancelar
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">La versión anterior queda guardada.</p>
          </div>
        ) : (
          <p className="whitespace-pre-wrap break-words text-sm text-foreground">
            {trocear(m.contenido ?? '').map((t, i) =>
              t.tipo === 'mencion' ? (
                <span key={i} className="font-semibold text-primary">
                  @{t.nombre}
                </span>
              ) : (
                <span key={i}>{t.texto}</span>
              ),
            )}
          </p>
        )}

        {chipEntidad &&
          (href ? (
            <Link
              href={href}
              className="mt-1 inline-flex min-h-8 max-w-full items-center gap-2 rounded-[2px] border border-border px-2 py-1 text-xs hover:bg-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {chipEntidad}
            </Link>
          ) : (
            <span className="mt-1 inline-flex max-w-full items-center gap-2 rounded-[2px] border border-border px-2 py-1 text-xs">
              {chipEntidad}
            </span>
          ))}

        {propio && !m.borrado && visto.total > 0 && (
          <p className="mt-0.5 text-[11px] text-muted-foreground" title={visto.vistos.map((p) => nombreCompleto(p)).join(', ')}>
            {textoVisto(visto.vistos.length, visto.total)}
          </p>
        )}
      </div>

      {!editando && (editable || borrable || fijable) && (
        <div className="flex flex-none items-start gap-0.5 transition-opacity duration-rapido [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100">
          {fijable && (
            <Button size="icon" variant="ghost" aria-label={m.fijado ? 'Quitar de fijados' : 'Fijar'} onClick={() => onFijar(m)}>
              {m.fijado ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
            </Button>
          )}
          {editable && (
            <Button size="icon" variant="ghost" aria-label="Editar" onClick={empezarEdicion}>
              <Pencil className="h-4 w-4" />
            </Button>
          )}
          {m.editado && (
            <Button size="icon" variant="ghost" aria-label="Ver versiones" onClick={() => onHistorial(m)}>
              <History className="h-4 w-4" />
            </Button>
          )}
          {borrable && (
            <Button size="icon" variant="ghost" aria-label="Eliminar" onClick={() => onBorrar(m)}>
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      )}
    </li>
  )
}

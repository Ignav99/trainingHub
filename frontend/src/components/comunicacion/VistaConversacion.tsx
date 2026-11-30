'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Hash, Megaphone, MessageSquare, Pin } from 'lucide-react'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { canalClubApi } from '@/lib/api/comunicacion'
import {
  borrarMensaje,
  editarMensaje,
  enviarMensaje,
  fijarMensaje,
  marcarLeido,
  useDetalleConversacion,
  useMensajes,
} from '@/lib/hooks/useComunicacion'
import {
  DESCRIPCION_AMBITO,
  aTokens,
  agruparPorDia,
  desdeTokens,
  etiquetaDia,
  fusionarMensajes,
  nombreCompleto,
  placeholderCompositor,
  textoPlano,
  type MensajeCanal,
  type NuevoMensaje,
  type UsuarioCanal,
} from '@/lib/comunicacion'
import { isClubAdminRole } from '@/lib/roles'
import { useAuthStore } from '@/stores/authStore'
import { avisarErrorCanal, textoErrorCanal } from './avisos'
import { Compositor } from './Compositor'
import { FilaMensaje } from './FilaMensaje'
import { HistorialMensajeDialog } from './HistorialMensajeDialog'

const ICONO = { general: Hash, avisos: Megaphone, llamamiento: MessageSquare } as const
/** Si el usuario está a menos de esto del final, un mensaje nuevo baja la vista. */
const CERCA_DEL_FINAL = 160

interface Props {
  conversacionId: string
  onVolver?: () => void
  /** Sin cabecera (cuando la pone el contenedor, p. ej. el diálogo del llamamiento). */
  compacto?: boolean
  /** El botón Volver se ve también en escritorio (panel del hub, donde no hay lista al lado). */
  volverSiempre?: boolean
}

export function VistaConversacion({ conversacionId, onVolver, compacto = false, volverSiempre = false }: Props) {
  const usuario = useAuthStore((s) => s.user)
  const yoId = usuario?.id ?? ''
  const directiva = isClubAdminRole(usuario?.rol)
  const { data: detalle } = useDetalleConversacion(conversacionId)
  const { data: pagina, error, isLoading, mutate, noDisponible } = useMensajes(conversacionId)
  const [anteriores, setAnteriores] = useState<MensajeCanal[]>([])
  const [cursorPropio, setCursorPropio] = useState<string | null | undefined>(undefined)
  const [cargandoAnteriores, setCargandoAnteriores] = useState(false)
  const [historial, setHistorial] = useState<MensajeCanal | null>(null)
  const [aBorrar, setABorrar] = useState<MensajeCanal | null>(null)
  const listaRef = useRef<HTMLDivElement>(null)
  const finRef = useRef<HTMLDivElement>(null)
  const desplazadoRef = useRef(false)

  useEffect(() => {
    setAnteriores([])
    setCursorPropio(undefined)
    desplazadoRef.current = false
  }, [conversacionId])

  const mensajes = useMemo(() => fusionarMensajes(anteriores, pagina?.data ?? []), [anteriores, pagina])
  const grupos = useMemo(() => agruparPorDia(mensajes), [mensajes])
  const cursor = cursorPropio !== undefined ? cursorPropio : pagina?.hay_mas ? pagina.siguiente_antes : null
  const ultimo = mensajes.length ? mensajes[mensajes.length - 1] : null
  const ultimoId = ultimo?.id ?? null

  // Mensaje nuevo: baja si estabas abajo (o es tuyo, o es la primera carga) y marca leído.
  useEffect(() => {
    if (!ultimo) return
    const lista = listaRef.current
    const cerca = !lista || lista.scrollHeight - lista.scrollTop - lista.clientHeight < CERCA_DEL_FINAL
    if (!desplazadoRef.current || cerca || ultimo.autor_id === yoId) {
      finRef.current?.scrollIntoView({ block: 'end' })
      desplazadoRef.current = true
    }
    if (!ultimo.provisional && document.visibilityState === 'visible') {
      void marcarLeido(conversacionId).catch(() => undefined)
    }
    // Solo cuando cambia el último mensaje: cada refresco trae objetos nuevos con el mismo id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ultimoId, conversacionId])

  // Al volver a la pestaña, lo que llegó mientras estaba oculta se marca como leído.
  useEffect(() => {
    function alVolver() {
      if (document.visibilityState === 'visible' && ultimoId && !ultimoId.startsWith('tmp-')) {
        void marcarLeido(conversacionId).catch(() => undefined)
      }
    }
    document.addEventListener('visibilitychange', alVolver)
    return () => document.removeEventListener('visibilitychange', alVolver)
  }, [conversacionId, ultimoId])

  const yo: UsuarioCanal = {
    id: yoId,
    nombre: usuario?.nombre ?? null,
    apellidos: usuario?.apellidos ?? null,
    avatar_url: usuario?.avatar_url ?? null,
    rol: usuario?.rol ?? null,
  }

  const enAnteriores = (m: MensajeCanal) => setAnteriores((a) => a.map((x) => (x.id === m.id ? m : x)))

  async function cargarAnteriores() {
    if (!cursor || cargandoAnteriores) return
    const lista = listaRef.current
    const alturaPrevia = lista?.scrollHeight ?? 0
    setCargandoAnteriores(true)
    try {
      const p = await canalClubApi.mensajes(conversacionId, cursor)
      setAnteriores((a) => fusionarMensajes(p.data, a))
      setCursorPropio(p.hay_mas ? p.siguiente_antes : null)
      requestAnimationFrame(() => {
        if (lista) lista.scrollTop += lista.scrollHeight - alturaPrevia
      })
    } catch (err) {
      avisarErrorCanal(err)
    } finally {
      setCargandoAnteriores(false)
    }
  }

  async function enviar(nuevo: NuevoMensaje) {
    try {
      await enviarMensaje(conversacionId, yo, nuevo)
    } catch (err) {
      avisarErrorCanal(err)
      throw err
    }
  }

  async function guardar(m: MensajeCanal, texto: string) {
    const limpio = texto.trim()
    if (!limpio) return
    try {
      enAnteriores(await editarMensaje(conversacionId, m.id, aTokens(limpio, desdeTokens(m.contenido ?? '').elegidas)))
    } catch (err) {
      avisarErrorCanal(err)
      throw err
    }
  }

  async function fijar(m: MensajeCanal) {
    try {
      enAnteriores(await fijarMensaje(conversacionId, m.id, !m.fijado))
    } catch (err) {
      avisarErrorCanal(err)
    }
  }

  async function confirmarBorrado() {
    const m = aBorrar
    if (!m) return
    setABorrar(null)
    try {
      enAnteriores(await borrarMensaje(conversacionId, m, yoId))
    } catch (err) {
      avisarErrorCanal(err)
    }
  }

  const ambito = detalle?.ambito ?? 'general'
  const Icono = ICONO[ambito]
  const participantes = detalle?.participantes ?? []
  const fijados = pagina?.fijados ?? []

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col">
      {!compacto && (
        <header className="flex items-center gap-2 border-b border-border px-3 py-2">
          {onVolver && (
            <Button variant="ghost" size="icon" className={volverSiempre ? undefined : 'lg:hidden'} aria-label="Volver a los canales" onClick={onVolver}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
          )}
          <Icono className="h-5 w-5 flex-none text-muted-foreground" aria-hidden />
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-semibold text-foreground">{detalle?.nombre ?? 'Cargando…'}</h2>
            {detalle && <p className="truncate text-xs text-muted-foreground">{DESCRIPCION_AMBITO[ambito]}</p>}
          </div>
          {participantes.length > 0 && (
            <div className="hidden items-center sm:flex" role="img" aria-label={`${participantes.length} personas`}>
              {participantes.slice(0, 5).map((p) => (
                <Avatar
                  key={p.id}
                  src={p.avatar_url}
                  alt={nombreCompleto(p)}
                  fallback={(p.nombre ?? '?').charAt(0).toUpperCase()}
                  size="sm"
                  className="-ml-2 border-2 border-card first:ml-0"
                />
              ))}
              {participantes.length > 5 && (
                <span className="ml-1 text-xs tabular-nums text-muted-foreground">+{participantes.length - 5}</span>
              )}
            </div>
          )}
        </header>
      )}

      {fijados.length > 0 && (
        <div className="border-b border-border bg-sunken px-3 py-2 text-xs">
          <p className="flex items-center gap-1 font-semibold text-foreground">
            <Pin className="h-3 w-3" aria-hidden />
            Fijado
          </p>
          <p className="truncate text-muted-foreground">
            {nombreCompleto(fijados[0].autor)}: {textoPlano(fijados[0].contenido ?? '')}
          </p>
          {fijados.length > 1 && <p className="text-muted-foreground">y {fijados.length - 1} más</p>}
        </div>
      )}

      {/* Única zona con scroll. role=log + aria-live: los lectores de pantalla oyen los mensajes nuevos. */}
      <div
        ref={listaRef}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label="Mensajes"
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
      >
        {noDisponible && !pagina ? (
          <div role="status" className="space-y-1 p-6 text-sm">
            <p className="font-semibold text-foreground">El canal aún no está disponible</p>
            <p className="text-muted-foreground">{textoErrorCanal(error)}</p>
          </div>
        ) : isLoading && !pagina ? (
          <div className="space-y-3 p-3" aria-busy="true">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex gap-3">
                <Skeleton className="h-10 w-10 rounded-full" />
                <div className="flex-1 space-y-1">
                  <Skeleton className="h-3 w-32" />
                  <Skeleton className="h-4 w-full" />
                </div>
              </div>
            ))}
          </div>
        ) : error && !pagina ? (
          <div role="alert" className="space-y-3 p-6 text-sm">
            <p>{textoErrorCanal(error)}</p>
            <Button variant="outline" className="min-h-10" onClick={() => mutate()}>
              Reintentar
            </Button>
          </div>
        ) : mensajes.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            Todavía no hay mensajes.{detalle?.puede_escribir ? ' Escribe el primero.' : ''}
          </p>
        ) : (
          <>
            {cursor && (
              <div className="flex justify-center py-2">
                <Button variant="ghost" size="sm" className="min-h-10" onClick={() => void cargarAnteriores()} disabled={cargandoAnteriores}>
                  {cargandoAnteriores ? 'Cargando…' : 'Ver mensajes anteriores'}
                </Button>
              </div>
            )}
            {grupos.map((g) => (
              <section key={g.clave || 'enviando'} aria-label={etiquetaDia(g.clave)}>
                <h3 className="sticky top-0 z-[1] bg-card px-3 py-1 text-center text-xs font-semibold text-muted-foreground">
                  {etiquetaDia(g.clave)}
                </h3>
                <ul>
                  {g.mensajes.map((m) => (
                    <FilaMensaje
                      key={m.id}
                      mensaje={m}
                      yoId={yoId}
                      directiva={directiva}
                      puedeFijar={detalle?.puede_fijar ?? false}
                      participantes={participantes}
                      onGuardar={guardar}
                      onBorrar={setABorrar}
                      onFijar={(x) => void fijar(x)}
                      onHistorial={setHistorial}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
        <div ref={finRef} />
      </div>

      {detalle &&
        !noDisponible &&
        (detalle.puede_escribir ? (
          <Compositor placeholder={placeholderCompositor(detalle.ambito)} participantes={participantes} yoId={yoId} onEnviar={enviar} />
        ) : (
          <p className="border-t border-border px-3 py-3 text-xs text-muted-foreground">
            {ambito === 'avisos'
              ? 'En avisos solo escribe la directiva. Para comentar, usa General.'
              : 'No puedes escribir en esta conversación.'}
          </p>
        ))}

      <HistorialMensajeDialog conversacionId={conversacionId} mensaje={historial} onCerrar={() => setHistorial(null)} />

      <Dialog open={!!aBorrar} onOpenChange={(abierto) => !abierto && setABorrar(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Eliminar mensaje</DialogTitle>
            <DialogDescription>
              Dejará de verse, pero queda constancia de que existió, de quién lo escribió y de quién lo eliminó.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" className="min-h-10" onClick={() => setABorrar(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" className="min-h-10" onClick={() => void confirmarBorrado()}>
              Eliminar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

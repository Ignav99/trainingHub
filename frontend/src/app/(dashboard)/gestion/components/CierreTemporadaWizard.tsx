'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import useSWR, { mutate } from 'swr'
import { ArrowRight, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Skeleton } from '@/components/ui/skeleton'
import { PlayerAvatar } from '@/components/player/PlayerAvatar'
import { ApiError } from '@/lib/api/client'
import { apiKey } from '@/lib/swr'
import { clubAdminApi, type ClubEquipo } from '@/lib/api/clubAdmin'
import { equiposApi } from '@/lib/api/equipos'
import {
  avisoMovimientos,
  errorCierre,
  estadoTrasFallo,
  planCierre,
  resumenCierre,
  siguienteTemporada,
  validarCierre,
  validarDestinos,
  type ClubJugadorControl,
  type DecisionCierre,
} from '@/lib/controlClub'
import { cn } from '@/lib/utils'

interface Props {
  equipo: ClubEquipo | null
  onCerrar: () => void
  onHecho: () => void
}

const LIMITE = 200
const campo = 'min-h-10 rounded-md border border-input bg-card px-3 text-sm text-foreground disabled:opacity-60'
const PASOS = ['Temporada', 'Jugadores', 'Revisar y confirmar'] as const

function nombreJugador(j: ClubJugadorControl): string {
  return j.apodo || `${j.nombre} ${j.apellidos}`.trim()
}

function ListaPrevia({ titulo, jugadores, destino }: {
  titulo: string
  jugadores: ClubJugadorControl[]
  destino?: (j: ClubJugadorControl) => string
}) {
  return (
    <section className="cal-linea bg-card" aria-label={titulo}>
      <h4 className="cal-rotulo flex items-center justify-between px-3 pt-3 text-muted-foreground">
        <span>{titulo}</span>
        <span className="tabular-nums">{jugadores.length}</span>
      </h4>
      {jugadores.length === 0 ? (
        <p className="px-3 pb-3 pt-1 text-sm text-muted-foreground">Nadie.</p>
      ) : (
        <ul className="mt-1">
          {jugadores.map((j) => (
            <li key={j.id} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 border-t border-border px-3 py-1.5">
              <PlayerAvatar player={j} size="sm" preferDorsalFallback />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{nombreJugador(j)}</span>
              {destino && (
                <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                  <ArrowRight className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
                  <span className="truncate">{destino(j)}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function CierreTemporadaWizard({ equipo, onCerrar, onHecho }: Props) {
  const abierto = !!equipo
  const [paso, setPaso] = useState(0)
  const [nueva, setNueva] = useState('')
  const [nombre, setNombre] = useState('')
  const [decisiones, setDecisiones] = useState<Record<string, DecisionCierre>>({})
  const [confirmado, setConfirmado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  // Tras un fallo que dejó el cierre a medias, reintentar duplicaría el equipo nuevo.
  const [bloqueado, setBloqueado] = useState(false)
  const enviandoRef = useRef(false)

  const equipoId = equipo?.id
  const temporadaActual = equipo?.temporada
  const nombreActual = equipo?.nombre
  useEffect(() => {
    if (!equipoId) return
    setPaso(0)
    setNueva(siguienteTemporada(temporadaActual))
    setNombre(nombreActual ?? '')
    setDecisiones({})
    setConfirmado(false)
    setError(null)
    setBloqueado(false)
  }, [equipoId, temporadaActual, nombreActual])

  const {
    data: plantilla,
    error: errorPlantilla,
    isLoading,
    mutate: recargarPlantilla,
  } = useSWR<{ data: ClubJugadorControl[]; total: number }>(
    equipoId ? apiKey('/club/jugadores', { equipo_id: equipoId, limit: LIMITE }) : null,
  )
  const { data: equipos, error: errorEquipos } = useSWR<ClubEquipo[]>(abierto ? '/club/equipos' : null)

  // /club/equipos solo devuelve equipos activos de la organización del usuario.
  const destinos = useMemo(
    () => (equipos ?? []).filter((e) => e.activo && e.id !== equipoId),
    [equipos, equipoId],
  )
  const destinoIds = useMemo(() => destinos.map((e) => e.id), [destinos])
  const jugadores = useMemo(
    () => (plantilla?.data ?? []).filter((j) => j.equipo_id === equipoId),
    [plantilla, equipoId],
  )
  const ids = useMemo(() => jugadores.map((j) => j.id), [jugadores])
  const incompleta = !!plantilla && plantilla.total > (plantilla.data?.length ?? 0)
  const resumen = resumenCierre(ids, decisiones)
  const nombreNuevo = nombre.trim() || equipo?.nombre || ''

  const decisionDe = (id: string): DecisionCierre => decisiones[id] ?? { tipo: 'sigue' }
  const decidir = (id: string, d: DecisionCierre) => {
    setConfirmado(false)
    setDecisiones((prev) => ({ ...prev, [id]: d }))
  }
  const nombreDestino = (id: string) => {
    const e = destinos.find((x) => x.id === id)
    return e ? `${e.nombre}${e.temporada ? ` ${e.temporada}` : ''}` : 'Equipo desconocido'
  }

  const siguen = jugadores.filter((j) => decisionDe(j.id).tipo === 'sigue')
  const cambian = jugadores.filter((j) => decisionDe(j.id).tipo === 'promociona')
  const salen = jugadores.filter((j) => decisionDe(j.id).tipo === 'sale')

  const fallosDe = (hasta: number): string | null => {
    if (!equipo) return 'Elige un equipo.'
    if (hasta >= 0) {
      const f = validarCierre(equipo.temporada, nueva, {})
      if (f) return f
    }
    if (hasta >= 1) {
      if (errorPlantilla || !plantilla) return 'No se pudo cargar la plantilla del equipo.'
      if (incompleta) return `El equipo tiene más de ${LIMITE} jugadores: no se puede cerrar desde aquí.`
      const f = validarCierre(equipo.temporada, nueva, decisiones) ?? validarDestinos(ids, decisiones, destinoIds, equipo.id)
      if (f) return f
    }
    return null
  }

  const irA = (p: number) => {
    setError(null)
    setConfirmado(false)
    setPaso(p)
  }

  const siguiente = () => {
    const fallo = fallosDe(paso)
    if (fallo) return setError(fallo)
    irA(Math.min(paso + 1, PASOS.length - 1))
  }

  const confirmar = async () => {
    if (!equipo || enviandoRef.current || bloqueado) return
    if (!confirmado) return setError('Marca la casilla para confirmar que has revisado el cierre.')
    const fallo = fallosDe(1)
    if (fallo) return setError(fallo)

    enviandoRef.current = true
    setEnviando(true)
    setError(null)
    const plan = planCierre(ids, decisiones)
    const temporada = nueva.trim()
    const idsAntes = (equipos ?? []).map((e) => e.id)
    try {
      const r = await equiposApi.nuevaTemporada(equipo.id, {
        temporada,
        nombre: nombre.trim() || undefined,
        jugadores_continuan: plan.jugadores_continuan,
        promociones: plan.promociones,
      })
      toast.success(`Temporada ${temporada} abierta: ${r.jugadores_movidos} siguen, ${r.jugadores_promocionados} cambian de equipo`)
      const aviso = avisoMovimientos(plan, r)
      if (aviso) toast.warning(aviso)
      toast.info('Recuerda asignar el cuerpo técnico al equipo nuevo.')
      void mutate((k: unknown) => typeof k === 'string' && (k.startsWith('/club/') || k.startsWith('/equipos')))
      onHecho()
    } catch (err) {
      const status = err instanceof ApiError ? (err.sinRespuesta ? undefined : err.statusCode) : 0
      const { mensaje, incierto, bloquea } = errorCierre(status, err instanceof Error ? err.message : undefined)
      if (!incierto) {
        // 409: ya cerrada o a medias; no se ofrece reintento.
        if (bloquea) {
          setBloqueado(true)
          void mutate((k: unknown) => typeof k === 'string' && (k.startsWith('/club/') || k.startsWith('/equipos')))
        }
        setError(mensaje)
        return
      }
      // Puede haberse aplicado en parte: comprobar el estado real antes de dejar reintentar.
      try {
        const activos = await clubAdminApi.getEquipos()
        const estado = estadoTrasFallo(activos, equipo.id, idsAntes, temporada)
        if (estado === 'cerrado') {
          toast.warning(`La temporada ${temporada} se cerró aunque la respuesta no llegó. Revisa los equipos y asigna el cuerpo técnico.`)
          void mutate((k: unknown) => typeof k === 'string' && (k.startsWith('/club/') || k.startsWith('/equipos')))
          onHecho()
          return
        }
        if (estado === 'a_medias') {
          setBloqueado(true)
          setError(
            `${mensaje} Se creó el equipo de ${temporada} pero el cierre no terminó. No lo repitas: revisa en Equipos y Jugadores quién se movió y avisa al administrador.`,
          )
          void mutate((k: unknown) => typeof k === 'string' && (k.startsWith('/club/') || k.startsWith('/equipos')))
          return
        }
        setError(`${mensaje} No se aplicó ningún cambio: puedes volver a intentarlo.`)
      } catch {
        setBloqueado(true)
        setError(`${mensaje} No se pudo comprobar si se aplicó. Recarga Equipos antes de volver a intentarlo.`)
      }
    } finally {
      enviandoRef.current = false
      setEnviando(false)
    }
  }

  const cerrar = () => {
    if (enviandoRef.current) return
    // Cierre a medias o sin comprobar: al salir se recarga Equipos para ver el estado real.
    if (bloqueado) onHecho()
    else onCerrar()
  }

  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && cerrar()}>
      <DialogContent className="flex max-h-[90vh] w-[calc(100vw-2rem)] flex-col sm:max-w-2xl" aria-busy={enviando}>
        <DialogHeader>
          <DialogTitle>Cerrar temporada · {equipo?.nombre}</DialogTitle>
          <DialogDescription>
            Paso {paso + 1} de {PASOS.length}: {PASOS[paso]}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {paso === 0 && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                <span className="cal-rotulo text-muted-foreground">Temporada que acaba</span>
                <input className={cn(campo, 'mt-1 w-full')} value={equipo?.temporada || 'Sin temporada'} disabled readOnly />
              </label>
              <label className="text-sm">
                <span className="cal-rotulo text-muted-foreground">Nueva temporada</span>
                <input
                  className={cn(campo, 'mt-1 w-full')}
                  value={nueva}
                  maxLength={20}
                  onChange={(e) => setNueva(e.target.value)}
                  placeholder="2027/28"
                />
              </label>
              <label className="text-sm sm:col-span-2">
                <span className="cal-rotulo text-muted-foreground">Nombre del equipo nuevo</span>
                <input className={cn(campo, 'mt-1 w-full')} value={nombre} onChange={(e) => setNombre(e.target.value)} />
              </label>
              <p className="text-sm text-muted-foreground sm:col-span-2">
                Se creará un equipo nuevo para {nueva.trim() || 'la nueva temporada'} y {equipo?.nombre} {equipo?.temporada ?? ''} quedará cerrado.
                En el paso siguiente decides quién sigue, quién cambia de equipo y quién no sigue.
              </p>
            </div>
          )}

          {paso === 1 &&
            (isLoading && !plantilla ? (
              <div className="space-y-px" aria-busy="true" aria-label="Cargando plantilla">
                {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-11 w-full rounded-none" />)}
              </div>
            ) : errorPlantilla && !plantilla ? (
              <div role="alert" className="cal-linea space-y-2 bg-card p-4 text-sm">
                <p>No se pudo cargar la plantilla del equipo.</p>
                <Button variant="outline" className="min-h-10" onClick={() => void recargarPlantilla()}>Reintentar</Button>
              </div>
            ) : jugadores.length === 0 ? (
              <p className="cal-linea bg-card p-4 text-sm text-muted-foreground">
                El equipo no tiene jugadores. Al confirmar solo se crea el equipo nuevo vacío.
              </p>
            ) : (
              <div className="space-y-3">
                {incompleta && (
                  <p role="alert" className="text-sm font-semibold text-destructive">
                    El equipo tiene más de {LIMITE} jugadores: no se puede cerrar desde aquí.
                  </p>
                )}
                {errorEquipos && (
                  <p role="alert" className="text-sm text-muted-foreground">
                    No se pudieron cargar los otros equipos del club: de momento nadie puede cambiar de equipo.
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <p className="tabular-nums text-muted-foreground">
                    {resumen.siguen} siguen · {resumen.promocionan} cambian · {resumen.salen} no siguen
                  </p>
                  <Button variant="ghost" className="min-h-10" onClick={() => { setConfirmado(false); setDecisiones({}) }}>
                    Todos siguen
                  </Button>
                </div>
                <ul className="cal-linea bg-card">
                  {jugadores.map((j) => {
                    const d = decisionDe(j.id)
                    const nom = nombreJugador(j)
                    return (
                      <li key={j.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-3 py-2 last:border-b-0">
                        <PlayerAvatar player={j} size="sm" preferDorsalFallback />
                        <span className="min-w-0 flex-1 truncate font-medium">{nom}</span>
                        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                          <select
                            aria-label={`Qué hace ${nom} la próxima temporada`}
                            className={cn(campo, 'w-full sm:w-auto')}
                            value={d.tipo}
                            onChange={(e) => {
                              const t = e.target.value as DecisionCierre['tipo']
                              decidir(j.id, t === 'promociona' ? { tipo: 'promociona', equipoId: '' } : { tipo: t })
                            }}
                          >
                            <option value="sigue">Sigue</option>
                            <option value="promociona" disabled={destinos.length === 0}>Cambia de equipo</option>
                            <option value="sale">No sigue</option>
                          </select>
                          {d.tipo === 'promociona' && (
                            <select
                              aria-label={`Equipo nuevo de ${nom}`}
                              className={cn(campo, 'w-full sm:w-auto sm:max-w-[14rem]')}
                              value={d.equipoId}
                              onChange={(e) => decidir(j.id, { tipo: 'promociona', equipoId: e.target.value })}
                            >
                              <option value="">Elige equipo</option>
                              {destinos.map((e) => (
                                <option key={e.id} value={e.id}>
                                  {e.nombre}{e.categoria ? ` · ${e.categoria}` : ''}{e.temporada ? ` · ${e.temporada}` : ''}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}

          {paso === 2 && (
            <div className="space-y-3 text-sm">
              <p className="tabular-nums">
                Se crea <strong>{nombreNuevo} {nueva.trim()}</strong> y <strong>{equipo?.nombre} {equipo?.temporada ?? ''}</strong> queda cerrado.
              </p>
              <ListaPrevia titulo={`Siguen en ${nombreNuevo} ${nueva.trim()}`} jugadores={siguen} />
              <ListaPrevia
                titulo="Cambian de equipo"
                jugadores={cambian}
                destino={(j) => {
                  const d = decisionDe(j.id)
                  return d.tipo === 'promociona' ? nombreDestino(d.equipoId) : ''
                }}
              />
              <ListaPrevia titulo="No siguen (quedan sin equipo esta temporada)" jugadores={salen} />

              <div className="cal-linea bg-card p-4">
                <p className="cal-rotulo text-muted-foreground">Se conserva</p>
                <p>
                  La plantilla de {equipo?.temporada || 'esta temporada'}, convocatorias, cargas, RPE, valoraciones y fichas médicas.
                  El equipo antiguo queda cerrado, no se borra. Los que no siguen quedan en la base del club como «sin equipo esta temporada».
                </p>
              </div>
              <div className="cal-linea bg-card p-4" role="note">
                <p className="cal-rotulo text-muted-foreground">No se copia</p>
                <p>
                  <strong>El cuerpo técnico</strong>
                  {equipo && equipo.num_staff > 0 ? ` (${equipo.num_staff} ${equipo.num_staff === 1 ? 'persona' : 'personas'})` : ''} no pasa al equipo nuevo.
                  Tendrás que asignarlo a {nombreNuevo} {nueva.trim()} desde Equipos. Tampoco se copian sesiones ni tareas.
                </p>
              </div>
              <p className="font-semibold text-destructive">Este paso no se deshace desde la app.</p>
              <label className="flex min-h-11 cursor-pointer items-center gap-3">
                <Checkbox
                  checked={confirmado}
                  onCheckedChange={setConfirmado}
                  disabled={enviando || bloqueado}
                  aria-label="He revisado quién sigue, quién cambia y quién no sigue, y entiendo que no se deshace"
                />
                <span>He revisado quién sigue, quién cambia y quién no sigue, y entiendo que no se deshace.</span>
              </label>
            </div>
          )}
        </div>

        {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}

        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            className="min-h-10"
            onClick={paso === 0 || bloqueado ? cerrar : () => irA(paso - 1)}
            disabled={enviando}
          >
            {paso === 0 || bloqueado ? 'Cerrar' : 'Atrás'}
          </Button>
          {paso < PASOS.length - 1 ? (
            <Button
              className="min-h-10"
              onClick={siguiente}
              disabled={paso === 1 && ((isLoading && !plantilla) || (!!errorPlantilla && !plantilla) || incompleta)}
            >
              Siguiente
            </Button>
          ) : (
            <Button
              variant="destructive"
              className="min-h-10"
              onClick={confirmar}
              disabled={enviando || bloqueado || !confirmado}
              aria-disabled={enviando || bloqueado || !confirmado}
            >
              {enviando && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              {enviando ? 'Cerrando…' : 'Cerrar temporada'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

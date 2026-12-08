'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowUpCircle, Edit, Eye, MoreHorizontal, Trash2, UserCog } from 'lucide-react'
import { Ficha } from '@/components/ui/ficha'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { FormGuide } from '@/components/player/FormGuide'
import { POSICIONES, posicionMeta, jugadorNombreVisible, type Jugador } from '@/lib/api/jugadores'
import { prefetchRecord } from '@/lib/prefetchRecord'
import { TIPO_JUGADOR_LABELS, isPlantilla, resolveTipoJugador } from '@/lib/jugadorTipo'
import type { CargaJugador, WellnessAggregates } from '@/types'
import type { JugadorResumenConvocatorias } from '@/lib/api/convocatorias'
import { lecturaSancion, textoCumple, type SancionOficial } from '@/lib/plantillaColumnas'
import { EstadoMarca, estadoDe, esApercibido } from '@/components/plantilla/PlantillaTablaCal'

interface Props {
  jugadores: Jugador[]
  resumenMap: Record<string, JugadorResumenConvocatorias>
  cargaMap: Record<string, CargaJugador>
  wellnessMap?: Record<string, WellnessAggregates>
  sancionMap: Record<string, SancionOficial> | null
  onEdit: (jugador: Jugador) => void
  onDelete: (jugador: Jugador) => void
  onChangeEstado: (jugador: Jugador) => void
  onPromover?: (jugador: Jugador) => void
}

const GRUPOS = [
  { zona: 'porteria', rotulo: 'Porteros' },
  { zona: 'defensa', rotulo: 'Defensas' },
  { zona: 'mediocampo', rotulo: 'Medios' },
  { zona: 'ataque', rotulo: 'Delanteros' },
  { zona: 'sin', rotulo: 'Sin posición' },
] as const

type Filtro = 'todos' | 'aviso' | (typeof GRUPOS)[number]['zona']

const zonaDe = (j: Jugador): string => posicionMeta(j.posicion_principal)?.zona ?? 'sin'

function Tarjetita({ color, n, nombre }: { color: string; n: number; nombre: string }) {
  return (
    <span className="inline-flex items-center gap-1 tabular-nums">
      <span aria-hidden="true" className={`inline-block h-3 w-2 flex-none rotate-[10deg] rounded-[1px] ${color}`} />
      <span className="sr-only">{nombre}: </span>
      {n}
    </span>
  )
}

/** Lista de tarjetas de la plantilla para móvil (< md): una tarjeta táctil por jugador. */
export function PlantillaListaMovil({
  jugadores,
  resumenMap,
  cargaMap,
  sancionMap,
  onEdit,
  onDelete,
  onChangeEstado,
  onPromover,
}: Props) {
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [menu, setMenu] = useState<Jugador | null>(null)

  const conAviso = (j: Jugador) => estadoDe(j).texto !== 'disponible'
  const avisos = jugadores.filter(conAviso).length

  const visibles = useMemo(
    () =>
      jugadores.filter((j) => (filtro === 'todos' ? true : filtro === 'aviso' ? conAviso(j) : zonaDe(j) === filtro)),
    [jugadores, filtro],
  )

  const grupos = GRUPOS.map((g) => ({ ...g, jugadores: visibles.filter((j) => zonaDe(j) === g.zona) })).filter(
    (g) => g.jugadores.length > 0,
  )

  const chips: Array<{ id: Filtro; rotulo: string; n: number }> = [
    { id: 'todos', rotulo: 'Todos', n: jugadores.length },
    ...GRUPOS.map((g) => ({ id: g.zona as Filtro, rotulo: g.rotulo, n: jugadores.filter((j) => zonaDe(j) === g.zona).length })).filter(
      (c) => c.n > 0,
    ),
  ]
  if (avisos > 0) chips.push({ id: 'aviso', rotulo: 'Con aviso', n: avisos })

  const accion = 'flex min-h-12 w-full items-center gap-3 rounded-[var(--radius)] px-3 text-left text-base hover:bg-sunken'

  return (
    <div className="space-y-4">
      <div className="tira-chips -mx-4 px-4" role="tablist" aria-label="Filtrar plantilla">
        {chips.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={filtro === c.id}
            onClick={() => setFiltro(c.id)}
            className={`objetivo-44 gap-1.5 rounded-full border-[1.5px] px-4 text-sm font-semibold ${
              filtro === c.id ? 'border-primary bg-primary text-white' : 'border-line bg-card text-foreground'
            }`}
          >
            {c.rotulo}
            <span className={`text-xs tabular-nums ${filtro === c.id ? 'text-white/80' : 'text-muted-foreground'}`}>{c.n}</span>
          </button>
        ))}
      </div>

      {grupos.length === 0 && (
        <p className="py-8 text-center text-sm text-muted-foreground">Ningún jugador en este filtro.</p>
      )}

      {grupos.map((g) => (
        <section key={g.zona} aria-label={g.rotulo}>
          <h2 className="mb-2 flex items-baseline gap-2">
            <span className="cal-rotulo">{g.rotulo}</span>
            <span className="text-xs tabular-nums text-muted-foreground">{g.jugadores.length}</span>
          </h2>
          <ul className="space-y-2">
            {g.jugadores.map((j) => {
              const meta = POSICIONES[j.posicion_principal as keyof typeof POSICIONES] ?? posicionMeta(j.posicion_principal)
              const est = estadoDe(j)
              const nombre = jugadorNombreVisible(j)
              const tipo = resolveTipoJugador(j)
              const resumen = resumenMap[j.id]
              const carga = cargaMap?.[j.id]
              const amarillas = resumen?.amarillas ?? carga?.tarjetas_amarillas ?? 0
              const rojas = resumen?.rojas ?? carga?.tarjetas_rojas ?? 0
              const sancion = lecturaSancion(sancionMap?.[j.id], sancionMap !== null)
              const cumple = textoCumple(sancion.lectura, sancion.restantes)
              const apercibido = !cumple && est.tipo !== 'sancionado' && esApercibido(amarillas)
              const goles = resumen?.goles ?? 0
              const asist = resumen?.asistencias ?? 0
              const racha = resumen?.racha ?? []
              const destino = `/plantilla/${j.id}`
              return (
                <li key={j.id} className="tarjeta-fila !gap-0 !p-0">
                  <Link
                    href={destino}
                    onPointerDown={() => prefetchRecord(`/jugadores/${j.id}`)}
                    className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-3 pr-1"
                  >
                    <Ficha dorsal={j.dorsal} estado={est.ficha} size="xl" fotoUrl={j.foto_url} label={nombre} className="flex-none" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-base font-semibold">{nombre}</span>
                        {j.es_capitan && <span className="flex-none text-xs text-muted-foreground">cap.</span>}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                        {meta && <span aria-hidden="true" className="inline-block h-1.5 w-1.5 flex-none" style={{ backgroundColor: meta.color }} />}
                        <span className="font-mono">{j.posicion_principal}</span>
                        {j.edad ? <span>· {j.edad} años</span> : null}
                        {!isPlantilla(j) && <span>· {TIPO_JUGADOR_LABELS[tipo].toLowerCase()}</span>}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
                        <span className="tabular-nums">
                          <span className="font-semibold">{resumen?.minutos_totales ?? 0}</span>
                          <span className="text-muted-foreground"> min</span>
                        </span>
                        {goles > 0 && (
                          <span className="tabular-nums">
                            <span className="font-semibold">{goles}</span>
                            <span className="text-muted-foreground"> G</span>
                          </span>
                        )}
                        {asist > 0 && (
                          <span className="tabular-nums">
                            <span className="font-semibold">{asist}</span>
                            <span className="text-muted-foreground"> A</span>
                          </span>
                        )}
                        {amarillas > 0 && (
                          <Tarjetita color={apercibido ? 'bg-orange-500' : 'bg-warning'} n={amarillas} nombre="amarillas" />
                        )}
                        {rojas > 0 && <Tarjetita color="bg-destructive" n={rojas} nombre="rojas" />}
                        {racha.length > 0 && <FormGuide racha={racha} />}
                      </span>
                      {est.texto !== 'disponible' && (
                        <span className="mt-1 block text-xs">
                          <EstadoMarca est={est} className="text-xs" />
                        </span>
                      )}
                      {(apercibido || cumple) && (
                        <span className="mt-0.5 block text-xs font-semibold text-orange-600">
                          {cumple ? <span className="text-destructive">{cumple}</span> : 'apercibido'}
                        </span>
                      )}
                    </span>
                    {est.texto === 'disponible' && (
                      <span className="flex-none self-start pt-0.5 text-xs">
                        <EstadoMarca est={est} className="text-xs" />
                      </span>
                    )}
                  </Link>
                  <button
                    type="button"
                    aria-label={`Acciones de ${nombre}`}
                    onClick={() => setMenu(j)}
                    className="objetivo-44 mr-1 flex-none self-stretch px-1 text-muted-foreground"
                  >
                    <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}

      <Dialog open={!!menu} onOpenChange={(o) => !o && setMenu(null)}>
        <DialogContent>
          {menu && (
            <>
              <DialogHeader>
                <DialogTitle className="pr-10 text-left">{jugadorNombreVisible(menu)}</DialogTitle>
              </DialogHeader>
              <div className="-mx-1 space-y-1">
                <Link href={`/plantilla/${menu.id}`} className={accion}>
                  <Eye className="h-5 w-5" aria-hidden="true" /> Ver ficha
                </Link>
                <button type="button" className={accion} onClick={() => { const j = menu; setMenu(null); onEdit(j) }}>
                  <Edit className="h-5 w-5" aria-hidden="true" /> Editar
                </button>
                <button type="button" className={accion} onClick={() => { const j = menu; setMenu(null); onChangeEstado(j) }}>
                  <UserCog className="h-5 w-5" aria-hidden="true" /> Cambiar estado
                </button>
                {onPromover && !isPlantilla(menu) && (
                  <button type="button" className={`${accion} text-success`} onClick={() => { const j = menu; setMenu(null); onPromover(j) }}>
                    <ArrowUpCircle className="h-5 w-5" aria-hidden="true" /> Promover a plantilla
                  </button>
                )}
                <button type="button" className={`${accion} text-destructive`} onClick={() => { const j = menu; setMenu(null); onDelete(j) }}>
                  <Trash2 className="h-5 w-5" aria-hidden="true" /> Eliminar
                </button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

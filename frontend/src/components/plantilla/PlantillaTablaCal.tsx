'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { format, parseISO } from 'date-fns'
import { es } from 'date-fns/locale'
import { ArrowDown, ArrowRight, ArrowUp, ArrowUpCircle, Edit, Eye, MoreHorizontal, Trash2, UserCog } from 'lucide-react'
import { Ficha, type FichaEstado } from '@/components/ui/ficha'
import { Estado, type EstadoTipo } from '@/components/ui/estado'
import { Tirita } from '@/components/ui/tirita'
import { FormGuide } from '@/components/player/FormGuide'
import { POSICIONES, posicionMeta, jugadorNombreVisible, type Jugador } from '@/lib/api/jugadores'
import { prefetchRecord } from '@/lib/prefetchRecord'
import { columnasVisibles, totalColumnas, type ColumnaOpcional } from '@/lib/plantillaAncho'
import {
  TIPO_JUGADOR_LABELS,
  etiquetaPrograma,
  isPlantilla,
  resolveDisponibilidad,
  resolveTipoJugador,
} from '@/lib/jugadorTipo'
import type { CargaJugador, NivelCarga, WellnessAggregates } from '@/types'
import type { JugadorResumenConvocatorias } from '@/lib/api/convocatorias'
import {
  lecturaSancion,
  minutosPorPartido,
  textoCumple,
  perfilJugador,
  presencias,
  rindeEnPartidos,
  wellnessVisible,
  type SancionOficial,
} from '@/lib/plantillaColumnas'

interface Props {
  jugadores: Jugador[]
  /** Resumen de plantilla oficial; solo en la pestaña Plantilla. */
  /** Opcional: ya no hay vista entre categorías. */
  isCrossTeam?: (jugador: Jugador) => boolean
  resumenMap: Record<string, JugadorResumenConvocatorias>
  cargaMap: Record<string, CargaJugador>
  wellnessMap: Record<string, WellnessAggregates>
  /** Sanción vigente según actas. `null` si esas actas no se han podido leer. */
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

function zonaDe(j: Jugador): string {
  return posicionMeta(j.posicion_principal)?.zona ?? 'sin'
}

export type TonoEstado = 'destructive' | 'warning' | 'info' | 'neutro'

/** Estado escrito + forma, a partir de los mismos datos que usaban las tarjetas. */
export function estadoDe(j: Jugador): { tipo: EstadoTipo; ficha: FichaEstado; texto: string; tono: TonoEstado } {
  const prog = etiquetaPrograma(j)
  if (prog === 'admin') {
    if (j.estado === 'sancionado') return { tipo: 'sancionado', ficha: 'sancionado', texto: 'sancionado', tono: 'destructive' }
    const texto = j.estado === 'seleccion' ? '1er equipo' : j.estado
    return { tipo: 'aviso', ficha: 'duda', texto, tono: 'neutro' }
  }
  if (prog === 'en_tratamiento') {
    // Etapa a partir de la disponibilidad: fuera (reposo), individual (readaptación), con el grupo adaptado.
    const disp = resolveDisponibilidad(j)
    if (disp === 'fuera') return { tipo: 'lesion', ficha: 'baja', texto: 'en tratamiento, fuera', tono: 'destructive' }
    if (disp === 'individual') return { tipo: 'tratamiento', ficha: 'duda', texto: 'readaptación', tono: 'warning' }
    return { tipo: 'tratamiento', ficha: 'duda', texto: 'con el grupo, adaptado', tono: 'info' }
  }
  return { tipo: 'disponible', ficha: 'disponible', texto: 'disponible', tono: 'neutro' }
}

/** Apercibido: a una amarilla de la sanción (ciclo de 5). */
export function esApercibido(amarillas: number): boolean {
  return amarillas > 0 && amarillas % 5 === 4
}

/** Marca de estado; la tirita en etapa final (con el grupo) va en azul, el resto usa Estado. */
export function EstadoMarca({ est, className }: { est: ReturnType<typeof estadoDe>; className?: string }) {
  if (est.tipo === 'tratamiento' && est.tono === 'info') {
    return (
      <span className={`inline-flex items-center gap-[0.4em] font-semibold ${className ?? ''}`}>
        <Tirita className="text-info" />
        {est.texto}
      </span>
    )
  }
  return (
    <Estado tipo={est.tipo} className={className}>
      {est.texto}
    </Estado>
  )
}

/** Carga actual: solo las alertas llevan color y palabra. */
function cargaAlerta(nivel?: NivelCarga | null): { texto: string; clase: string; nombre: string } | null {
  if (nivel === 'critico') return { texto: '!!', clase: 'text-destructive', nombre: 'crítica' }
  if (nivel === 'alto') return { texto: '!', clase: 'text-warning', nombre: 'vigilar' }
  if (nivel === 'bajo') return { texto: '↓', clase: 'text-info', nombre: 'baja' }
  return null
}

type Tendencia = 'sube' | 'baja' | 'igual'

/** Flecha de forma: verde sube, ámbar igual, roja baja. Va con texto para lectores de pantalla. */
function TendenciaFlecha({ tendencia }: { tendencia?: Tendencia | null }) {
  if (!tendencia) return null
  const cfg = {
    sube: { Icono: ArrowUp, clase: 'text-success', texto: 'mejorando' },
    igual: { Icono: ArrowRight, clase: 'text-warning', texto: 'estable' },
    baja: { Icono: ArrowDown, clase: 'text-destructive', texto: 'empeorando' },
  }[tendencia]
  return (
    <span className={`inline-flex flex-none ${cfg.clase}`} title={`Tendencia: ${cfg.texto}`}>
      <cfg.Icono className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />
      <span className="sr-only">{cfg.texto}</span>
    </span>
  )
}

/** Perfil en abreviatura: ★ = top, TEC/TAC/FÍS/MEN = eje que destaca. */
const PERFIL_CORTO: Record<string, string> = { técnico: 'TEC', táctico: 'TAC', físico: 'FÍS', mental: 'MEN' }
function perfilCorto(texto: string): string {
  if (texto === 'top') return '★'
  const eje = texto.replace(/^top /, '')
  const abrev = PERFIL_CORTO[eje] ?? eje
  return texto.startsWith('top ') ? `★ ${abrev}` : abrev
}

const num = (v?: number | null) => (v === undefined || v === null ? '–' : v)

/** Motivo de baja y fecha de vuelta, para el title de la celda de estado. */
export function detalleEstado(j: Jugador): string | undefined {
  const partes: string[] = []
  if (j.motivo_baja) partes.push(j.motivo_baja)
  if (j.fecha_vuelta_estimada) {
    try {
      partes.push(`vuelta estimada: ${format(parseISO(j.fecha_vuelta_estimada), "d MMM yyyy", { locale: es })}`)
    } catch {
      partes.push(`vuelta estimada: ${j.fecha_vuelta_estimada}`)
    }
  }
  return partes.length > 0 ? partes.join(' · ') : undefined
}

function tituloEstado(
  j: Jugador,
  texto: string,
  amarillas: number,
  rojas: number,
  cumple: string | null,
  apercibido: boolean,
  restantes?: number,
): string {
  const partes = [texto === 'disponible' ? 'Puede jugar' : detalleEstado(j) || texto]
  if (amarillas > 0) partes.push(amarillas === 1 ? '1 amarilla' : `${amarillas} amarillas`)
  if (rojas > 0) partes.push(rojas === 1 ? '1 roja' : `${rojas} rojas`)
  if (apercibido) partes.push('apercibido')
  if (cumple) partes.push(restantes && restantes > 1 ? `Le quedan ${restantes} partidos` : 'Cumple sanción')
  return partes.filter(Boolean).join(' · ')
}

function Tarjeta({ color, cantidad, etiqueta, className }: { color: 'bg-warning' | 'bg-destructive' | 'bg-orange-500'; cantidad: number; etiqueta: string; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 ${className ?? ''}`} title={`${cantidad} ${etiqueta}`}>
      <span aria-hidden="true" className={`inline-block h-[0.85em] w-[0.6em] flex-none rotate-[10deg] rounded-[1px] ${color}`} />
      <span className="sr-only">{etiqueta}: </span>
      {cantidad}
    </span>
  )
}

function MenuAcciones({
  jugador,
  onEdit,
  onDelete,
  onChangeEstado,
  onPromover,
}: {
  jugador: Jugador
  onEdit: () => void
  onDelete: () => void
  onChangeEstado: () => void
  onPromover?: () => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null)
  const boton = useRef<HTMLButtonElement>(null)
  const nombre = jugadorNombreVisible(jugador)

  useLayoutEffect(() => {
    if (!abierto || !boton.current) return
    const r = boton.current.getBoundingClientRect()
    setPos({ top: r.bottom + 4, right: window.innerWidth - r.right })
  }, [abierto])

  useEffect(() => {
    if (!abierto) return
    const cerrar = () => setAbierto(false)
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAbierto(false)
        boton.current?.focus()
      }
    }
    window.addEventListener('scroll', cerrar, true)
    window.addEventListener('resize', cerrar)
    window.addEventListener('keydown', tecla)
    return () => {
      window.removeEventListener('scroll', cerrar, true)
      window.removeEventListener('resize', cerrar)
      window.removeEventListener('keydown', tecla)
    }
  }, [abierto])

  const item =
    'flex w-full items-center gap-2 px-3 h-10 text-left text-sm hover:bg-sunken focus-visible:bg-sunken focus-visible:outline-none'

  return (
    <div onClick={(e) => e.stopPropagation()}>
      <button
        ref={boton}
        type="button"
        aria-label={`Acciones de ${nombre}`}
        aria-haspopup="menu"
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
        className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius)] text-muted-foreground [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
      >
        <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
      </button>
      {abierto &&
        pos &&
        createPortal(
          <>
            <div className="fixed inset-0 z-40" onClick={() => setAbierto(false)} aria-hidden="true" />
            <div
              role="menu"
              style={{ top: pos.top, right: pos.right }}
              className="cal-linea fixed z-50 w-48 bg-card py-1"
            >
              <Link role="menuitem" href={`/plantilla/${jugador.id}`} className={item}>
                <Eye className="h-4 w-4" aria-hidden="true" />
                Ver ficha
              </Link>
              <button
                role="menuitem"
                type="button"
                className={item}
                onClick={() => {
                  setAbierto(false)
                  onEdit()
                }}
              >
                <Edit className="h-4 w-4" aria-hidden="true" />
                Editar
              </button>
              <button
                role="menuitem"
                type="button"
                className={item}
                onClick={() => {
                  setAbierto(false)
                  onChangeEstado()
                }}
              >
                <UserCog className="h-4 w-4" aria-hidden="true" />
                Cambiar estado
              </button>
              {onPromover && (
                <button
                  role="menuitem"
                  type="button"
                  className={`${item} text-success`}
                  onClick={() => {
                    setAbierto(false)
                    onPromover()
                  }}
                >
                  <ArrowUpCircle className="h-4 w-4" aria-hidden="true" />
                  Promover a plantilla
                </button>
              )}
              <button
                role="menuitem"
                type="button"
                className={`${item} text-destructive`}
                onClick={() => {
                  setAbierto(false)
                  onDelete()
                }}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Eliminar
              </button>
            </div>
          </>,
          document.body
        )}
    </div>
  )
}

export function PlantillaTablaCal({
  jugadores,
  isCrossTeam,
  resumenMap,
  cargaMap,
  wellnessMap,
  sancionMap,
  onEdit,
  onDelete,
  onChangeEstado,
  onPromover,
}: Props) {
  const router = useRouter()

  const grupos = GRUPOS.map((g) => ({
    ...g,
    jugadores: jugadores.filter((j) => zonaDe(j) === g.zona),
  })).filter((g) => g.jugadores.length > 0)

  const contenedor = useRef<HTMLDivElement>(null)
  const [ancho, setAncho] = useState(100000)
  useLayoutEffect(() => {
    const el = contenedor.current
    if (!el) return
    const medir = () => setAncho(el.clientWidth)
    medir()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const vis = columnasVisibles(ancho)
  const columnas = totalColumnas(vis)
  const oc = (k: ColumnaOpcional) => (vis[k] ? '' : 'hidden')

  const cab = 'h-10 px-2 text-xs font-semibold text-muted-foreground [font-stretch:75%]'
  const cifra = 'px-2 text-right tabular-nums'
  
  return (
    <div className="space-y-3">
      <div ref={contenedor} className="cal-linea bg-card">
        <table className="w-full border-collapse whitespace-nowrap text-sm">
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className={`${cab} w-full text-left`}>Jugador</th>
              <th scope="col" className={`${cab} w-px whitespace-nowrap text-left`} title="Disponibilidad, tarjetas que lleva y si cumple sanción">Estado</th>
              <th scope="col" className={`${cab} text-right ${oc('edad')}`}>Edad</th>
              <th scope="col" className={`${cab} text-right ${oc('min')}`}>Min.</th>
              <th scope="col" className={`${cab} text-right ${oc('minp')}`} title="Minutos por partido jugado">Min/p</th>
              <th scope="col" className={`${cab} text-right ${oc('ts')}`} title="Titularidades / suplencias. Convocado y no titular cuenta, aunque no juegue">T/S</th>
              <th scope="col" className={`${cab} text-right ${oc('gol')}`}>Gol</th>
              <th scope="col" className={`${cab} text-right ${oc('ast')}`}>Ast</th>
              <th scope="col" className={`${cab} text-left ${oc('racha')}`}>Racha</th>
              <th scope="col" className={`${cab} text-left ${oc('rinde')}`} title="Media de las últimas notas de partido y su tendencia: flecha verde sube, ámbar igual, roja baja (necesita 3 notas)">Rinde</th>
              <th scope="col" className={`${cab} text-left ${oc('perfil')}`} title="Nivel. ★ top · TEC técnico · TAC táctico · FÍS físico · MEN mental · o la media si va parejo">Nivel</th>
              <th scope="col" className={`${cab} text-right ${oc('well')}`} title="Wellness, media de 7 días o el último registro">Well.</th>
              <th scope="col" className={`${cab} text-right ${oc('carga')}`} title="Carga actual (ACWR)">Carga</th>
              <th scope="col" className="w-10 px-0">
                <span className="sr-only">Acciones</span>
              </th>
            </tr>
          </thead>
          {grupos.map((g) => (
            <tbody key={g.zona}>
              <tr className="border-b border-border bg-sunken">
                <th scope="colgroup" colSpan={columnas} className="h-9 px-3 [@media(pointer:coarse)]:h-10 text-left font-normal">
                  <span className="cal-rotulo">{g.rotulo}</span>
                  <span className="ml-2 text-xs tabular-nums text-muted-foreground">{g.jugadores.length}</span>
                </th>
              </tr>
              {g.jugadores.map((j) => {
                const meta = POSICIONES[j.posicion_principal as keyof typeof POSICIONES] ?? posicionMeta(j.posicion_principal)
                const est = estadoDe(j)
                const nombre = jugadorNombreVisible(j)
                const tipo = resolveTipoJugador(j)
                const extra = !isPlantilla(j)
                const cruz = isCrossTeam?.(j) ?? false
                const resumen = resumenMap[j.id]
                const carga = cargaMap?.[j.id]
                const amarillas = resumen?.amarillas ?? carga?.tarjetas_amarillas ?? 0
                const rojas = resumen?.rojas ?? carga?.tarjetas_rojas ?? 0
                const racha = resumen?.racha ?? []
                const sancion = lecturaSancion(sancionMap?.[j.id], sancionMap !== null)
                const cumple = textoCumple(sancion.lectura, sancion.restantes)
                const apercibido = !cumple && est.tipo !== 'sancionado' && esApercibido(amarillas)
                const alerta = cargaAlerta(carga?.nivel_carga)
                const perfil = perfilJugador(j)
                const rinde = rindeEnPartidos(resumen?.rendimiento_reciente, resumen?.rendimiento_partidos ?? 0)
                const well = wellnessVisible(wellnessMap[j.id])
                const goles = resumen?.goles ?? 0
                const asistencias = resumen?.asistencias ?? 0
                const ts = presencias(resumen?.titularidades ?? 0, resumen?.suplencias ?? 0)
                const minPartido = minutosPorPartido(resumen?.minutos_totales ?? 0, resumen?.partidos_jugados ?? 0)
                const destino = `/plantilla/${j.id}`
                return (
                  <tr
                    key={j.id}
                    onClick={() => router.push(destino)}
                    onPointerEnter={() => {
                      router.prefetch(destino)
                      prefetchRecord(`/jugadores/${j.id}`)
                    }}
                    className="h-11 cursor-pointer [@media(pointer:coarse)]:h-[52px] border-b border-border last:border-b-0 hover:bg-sunken focus-within:bg-sunken"
                  >
                    <td className="w-full max-w-0 px-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <Ficha dorsal={j.dorsal} estado={est.ficha} size="xl" fotoUrl={j.foto_url} label={nombre} className="flex-none" />
                        {j.posicion_principal && (
                          <span
                            className="inline-flex flex-none items-center gap-1 font-mono text-[10px] leading-none text-muted-foreground"
                            title={meta?.nombre ?? j.posicion_principal}
                          >
                            {meta && (
                              <span aria-hidden="true" className="inline-block h-1.5 w-1.5 flex-none" style={{ backgroundColor: meta.color }} />
                            )}
                            {j.posicion_principal}
                          </span>
                        )}
                        <Link
                          href={destino}
                          onClick={(e) => e.stopPropagation()}
                          className="min-w-0 truncate font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                        >
                          {nombre}
                        </Link>
                        {j.es_capitan && (
                          <span className="flex-none text-xs text-muted-foreground [font-stretch:75%]">cap.</span>
                        )}
                        {extra && (
                          <span className="flex-none text-xs text-muted-foreground [font-stretch:75%]">
                            {TIPO_JUGADOR_LABELS[tipo].toLowerCase()}
                          </span>
                        )}
                        {cruz && j.equipos && (
                          <span className="flex-none text-xs text-muted-foreground [font-stretch:75%]">{j.equipos.nombre}</span>
                        )}
                      </div>
                    </td>
                    <td className="w-px px-2" title={tituloEstado(j, est.texto, amarillas, rojas, cumple, apercibido, sancion.restantes)}>
                      <span className="inline-flex items-center gap-1.5">
                        {est.texto === 'disponible' ? (
                          <Estado tipo="disponible" className="shrink-0 px-0.5">
                            <span className="sr-only">puede jugar</span>
                          </Estado>
                        ) : (
                          <EstadoMarca est={est} />
                        )}
                        {amarillas > 0 && (
                          <Tarjeta
                            color={apercibido ? 'bg-orange-500' : 'bg-warning'}
                            cantidad={amarillas}
                            etiqueta={amarillas === 1 ? 'amarilla' : 'amarillas'}
                            className={apercibido ? 'font-semibold text-orange-600' : undefined}
                          />
                        )}
                        {rojas > 0 && (
                          <Tarjeta
                            color="bg-destructive"
                            cantidad={rojas}
                            etiqueta={rojas === 1 ? 'roja' : 'rojas'}
                          />
                        )}
                        {apercibido && (
                          <span className="text-xs font-semibold text-orange-600 [font-stretch:75%]">apercibido</span>
                        )}
                        {cumple && (
                          <span className="text-xs font-semibold text-destructive [font-stretch:75%]">
                            {cumple}
                          </span>
                        )}
                      </span>
                    </td>
                    <td className={`${cifra} ${oc('edad')}`}>{num(j.edad)}</td>
                    <td className={`${cifra} ${oc('min')}`}>{resumen?.minutos_totales ?? 0}</td>
                    <td className={`${cifra} ${oc('minp')}`}>
                      {minPartido == null ? <span className="text-muted-foreground">–</span> : minPartido}
                    </td>
                    <td
                      className={`${cifra} ${oc('ts')}`}
                      title={
                        ts
                          ? `${resumen?.titularidades ?? 0} titular, ${resumen?.suplencias ?? 0} suplente`
                          : undefined
                      }
                    >
                      {ts ?? <span className="text-muted-foreground">–</span>}
                    </td>
                    <td className={`${cifra} ${oc('gol')}`}>
                      {goles > 0 ? goles : <span className="text-muted-foreground">–</span>}
                    </td>
                    <td className={`${cifra} ${oc('ast')}`}>
                      {asistencias > 0 ? asistencias : <span className="text-muted-foreground">–</span>}
                    </td>
                    <td className={`px-2 ${oc('racha')}`}>
                      {racha.length > 0 ? <FormGuide racha={racha} /> : <span className="text-muted-foreground">–</span>}
                    </td>
                    <td className={`px-2 ${oc('rinde')}`} title={rinde ? `${rinde.partidos} partidos con nota` : 'Sin dos notas de partido'}>
                      {rinde ? (
                        <span className="inline-flex items-center gap-1">
                          <TendenciaFlecha tendencia={resumen?.tendencia_rendimiento} />
                          <span className="tabular-nums">{rinde.nota.toFixed(1)}</span>
                        </span>
                      ) : resumen?.rendimiento_reciente != null && (resumen.rendimiento_partidos ?? 0) === 1 ? (
                        <span className="tabular-nums text-muted-foreground" title="Un solo partido con nota">
                          {resumen.rendimiento_reciente.toFixed(1)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">–</span>
                      )}
                    </td>
                    <td className={`px-2 ${oc('perfil')}`}>
                      {perfil.kind === 'clase' ? (
                        <span className="font-semibold" title={perfil.texto}>{perfilCorto(perfil.texto)}</span>
                      ) : perfil.kind === 'media' ? (
                        <span className="tabular-nums">{perfil.valor}</span>
                      ) : (
                        <span className="text-muted-foreground">–</span>
                      )}
                    </td>
                    <td
                      className={`${cifra} ${oc('well')}`}
                      title={
                        well
                          ? well.reciente
                            ? 'Último wellness'
                            : 'Media de wellness de 7 días'
                          : undefined
                      }
                    >
                      {well ? (
                        <span className={well.valor < 15 || wellnessMap[j.id]?.wellness_alerta ? 'font-semibold text-warning' : undefined}>
                          {Number.isInteger(well.valor) ? well.valor : well.valor.toFixed(1)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">–</span>
                      )}
                    </td>
                    <td className={`${cifra} ${oc('carga')}`}>
                      {carga && (carga.ratio_acwr != null || alerta) ? (
                        <span className="inline-flex items-center justify-end gap-1">
                          <span className="sr-only">ACWR: </span>
                          {carga.ratio_acwr != null ? carga.ratio_acwr.toFixed(2) : '–'}
                          {alerta && (
                            <span className={`text-xs font-semibold ${alerta.clase}`} title={`Carga ${alerta.nombre}`}>
                              <span aria-hidden="true">{alerta.texto}</span>
                              <span className="sr-only">{alerta.nombre}</span>
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">–</span>
                      )}
                    </td>
                    <td className="px-0 text-right">
                      <MenuAcciones
                        jugador={j}
                        onEdit={() => onEdit(j)}
                        onDelete={() => onDelete(j)}
                        onChangeEstado={() => onChangeEstado(j)}
                        onPromover={onPromover && !isPlantilla(j) ? () => onPromover(j) : undefined}
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  )
}

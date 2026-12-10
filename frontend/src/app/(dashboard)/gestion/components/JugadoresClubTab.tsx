'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { Download, Loader2, Plus, Search } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Estado } from '@/components/ui/estado'
import { PlayerAvatar } from '@/components/player/PlayerAvatar'
import { Procedencia } from '@/components/llamamientos/Procedencia'
import { apiKey } from '@/lib/swr'
import { clubAdminApi, type ClubEquipo } from '@/lib/api/clubAdmin'
import { ApiError } from '@/lib/api/client'
import { useAuthStore } from '@/stores/authStore'
import { useTemporadaClub } from '@/stores/temporadaClubStore'
import {
  ESTADO_JUGADOR_TEXTO,
  csvJugadoresClub,
  marcaJugador,
  resolverTemporada,
  type ClubJugadorControl,
  type ClubTemporada,
} from '@/lib/controlClub'

const LIMIT = 50
const campo = 'min-h-11 rounded-md border border-input bg-card px-3 text-base md:min-h-10 md:text-sm'

/** Mensaje en español según el código HTTP (403 sin permiso, 404 ruta ausente, 503 servidor). */
function mensajeError(err: unknown, accion: string): string {
  const status = err instanceof ApiError ? err.statusCode : undefined
  if (status === 403) return `No tienes permiso para ${accion}.`
  if (status === 404) return `No se encontró lo que pides. Recarga la página.`
  if (status === 503 || status === 502 || status === 504) return 'El servidor no responde ahora mismo. Inténtalo en unos segundos.'
  return err instanceof Error && err.message ? err.message : `No se pudo ${accion}.`
}

const ESTADOS = ['activo', 'lesionado', 'en_recuperacion', 'enfermo', 'sancionado', 'baja']

function EstadoCelda({ estado }: { estado: string }) {
  const m = marcaJugador(estado)
  const texto = ESTADO_JUGADOR_TEXTO[estado] ?? estado
  return m ? <Estado tipo={m} className="text-xs">{texto}</Estado> : <span className="text-xs text-muted-foreground">{texto}</span>
}

function EquipoCelda({ j }: { j: ClubJugadorControl }) {
  return (
    <span className="flex flex-col">
      <Procedencia equipo={j.equipos ? { nombre: j.equipos.nombre, categoria: j.equipos.categoria ?? null } : null} className="text-sm" />
      {j.equipos?.activo === false && <span className="text-[11px] font-semibold text-warning">Sin equipo esta temporada</span>}
    </span>
  )
}

export default function JugadoresClubTab() {
  const organizacionId = useAuthStore((s) => s.user?.organizacion_id)
  const { temporada: temporadaClub } = useTemporadaClub(organizacionId)
  const { data: temporadas, error: errorTemporadas } = useSWR<ClubTemporada[]>('/club/temporadas')
  // Filtro por temporada_id; un valor que no es de este club no filtra (nadie desaparece).
  const { filtro: filtroTemporada, nombre: temporada } = resolverTemporada(temporadaClub, temporadas)
  const [texto, setTexto] = useState('')
  const [search, setSearch] = useState('')
  const [equipoId, setEquipoId] = useState('')
  const [categoria, setCategoria] = useState('')
  const [estado, setEstado] = useState('')
  const [page, setPage] = useState(1)
  const [exportando, setExportando] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(texto.trim())
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [texto])
  useEffect(() => setPage(1), [temporadaClub, equipoId, categoria, estado])

  const { data: equipos } = useSWR<ClubEquipo[]>('/club/equipos')
  const categorias = useMemo(
    () => Array.from(new Set((equipos ?? []).map((e) => e.categoria).filter((c): c is string => !!c))).sort(),
    [equipos],
  )
  const filtros = {
    search: search || undefined,
    equipo_id: equipoId || undefined,
    categoria: categoria || undefined,
    temporada_id: filtroTemporada.temporada_id,
    temporada: filtroTemporada.temporada,
    estado: estado || undefined,
  }
  // Espera a que el selector resuelva la temporada para no pedir dos veces.
  const { data, error, isLoading, mutate } = useSWR<{ data: ClubJugadorControl[]; total: number }>(
    temporadaClub === null || (temporadaClub !== 'todas' && !temporadas && !errorTemporadas) ? null : apiKey('/club/jugadores', { ...filtros, page, limit: LIMIT }),
  )
  useEffect(() => {
    if (error) toast.error(mensajeError(error, 'ver los jugadores del club'))
  }, [error])
  const totalPaginas = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1

  const exportar = async () => {
    setExportando(true)
    try {
      const filas: ClubJugadorControl[] = []
      for (let p = 1; p <= 25; p++) {
        const r = await clubAdminApi.getClubJugadores({ ...filtros, page: p, limit: 200 })
        filas.push(...r.data)
        if (filas.length >= r.total || r.data.length === 0) break
      }
      const blob = new Blob([csvJugadoresClub(filas)], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `jugadores-club-${(temporada ?? 'todas').replace('/', '-')}.csv`
      a.click()
      URL.revokeObjectURL(url)
      toast.success(`${filas.length} jugadores exportados`)
    } catch (err) {
      toast.error(mensajeError(err, 'exportar los jugadores'))
    } finally {
      setExportando(false)
    }
  }

  const cab = 'h-9 px-2 text-xs font-semibold text-muted-foreground [font-stretch:75%]'
  const lista = data?.data ?? []

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center">
        <label className="relative col-span-2 min-w-0 md:min-w-[12rem] md:flex-1">
          <span className="sr-only">Buscar jugador</span>
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input className={`${campo} w-full pl-9`} placeholder="Buscar por nombre" value={texto} onChange={(e) => setTexto(e.target.value)} />
        </label>
        <select aria-label="Equipo" className={`${campo} col-span-2 md:col-span-1`} value={equipoId} onChange={(e) => setEquipoId(e.target.value)}>
          <option value="">Todos los equipos</option>
          {(equipos ?? []).map((e) => (
            <option key={e.id} value={e.id}>{e.nombre}{e.activo ? '' : ' (cerrado)'}</option>
          ))}
        </select>
        <select aria-label="Categoría" className={campo} value={categoria} onChange={(e) => setCategoria(e.target.value)}>
          <option value="">Todas las categorías</option>
          {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select aria-label="Estado" className={campo} value={estado} onChange={(e) => setEstado(e.target.value)}>
          <option value="">Cualquier estado</option>
          {ESTADOS.map((s) => <option key={s} value={s}>{ESTADO_JUGADOR_TEXTO[s]}</option>)}
        </select>
        <Button asChild className="col-span-2 min-h-11 md:col-span-1 md:min-h-10">
          <Link href={equipoId ? `/plantilla/nuevo?equipo=${equipoId}` : '/plantilla/nuevo'}>
            <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
            Nuevo jugador
          </Link>
        </Button>
        <Button variant="outline" className="col-span-2 min-h-11 md:col-span-1 md:min-h-10" onClick={exportar} disabled={exportando || !data?.total}>
          {exportando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="mr-2 h-4 w-4" aria-hidden="true" />}
          Exportar CSV
        </Button>
      </div>

      <p className="text-sm tabular-nums text-muted-foreground">
        {data ? `${data.total} jugadores` : ' '}
        {temporada ? ` · temporada ${temporada}` : ''}
      </p>

      {(isLoading || temporadaClub === null) && !data ? (
        <div className="cal-linea space-y-px bg-card" aria-busy="true">
          {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-11 w-full rounded-none" />)}
        </div>
      ) : error && !data ? (
        <div role="alert" className="cal-linea flex flex-wrap items-center gap-3 bg-card p-6 text-sm">
          <span>{mensajeError(error, 'ver los jugadores del club')}</span>
          <Button variant="outline" className="min-h-10" onClick={() => mutate()}>Reintentar</Button>
        </div>
      ) : lista.length === 0 ? (
        <p className="cal-linea bg-card p-6 text-sm text-muted-foreground">Nadie coincide con esos filtros.</p>
      ) : (
        <>
          <div className="cal-linea hidden bg-card md:block">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className={`${cab} text-left`}>Jugador</th>
                  <th scope="col" className={`${cab} text-left`}>Pos.</th>
                  <th scope="col" className={`${cab} text-right`}>Año</th>
                  <th scope="col" className={`${cab} text-left`}>Equipo</th>
                  <th scope="col" className={`${cab} text-left`}>Temporada</th>
                  <th scope="col" className={`${cab} text-left`}>Estado</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((j) => (
                  <tr key={j.id} className="h-11 border-b border-border last:border-b-0">
                    <td className="px-2">
                      <Link href={`/plantilla/${j.id}`} className="flex min-w-0 items-center gap-2 hover:underline">
                        <PlayerAvatar player={j} size="sm" preferDorsalFallback />
                        <span className="truncate font-semibold">{j.apodo || `${j.nombre} ${j.apellidos}`}</span>
                      </Link>
                    </td>
                    <td className="px-2">{j.posicion_principal}</td>
                    <td className="px-2 text-right tabular-nums">{j.fecha_nacimiento?.slice(0, 4) ?? '–'}</td>
                    <td className="px-2"><EquipoCelda j={j} /></td>
                    <td className="px-2 tabular-nums">{j.equipos?.temporada ?? '–'}</td>
                    <td className="px-2"><EstadoCelda estado={j.estado} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="cal-linea bg-card md:hidden">
            {lista.map((j) => (
              <li key={j.id} className="border-b border-border last:border-b-0">
                <Link href={`/plantilla/${j.id}`} className="flex min-h-14 items-center gap-3 px-3 py-2">
                  <PlayerAvatar player={j} size="md" preferDorsalFallback />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{j.apodo || `${j.nombre} ${j.apellidos}`}</p>
                    <EquipoCelda j={j} />
                  </div>
                  <EstadoCelda estado={j.estado} />
                </Link>
              </li>
            ))}
          </ul>

          {totalPaginas > 1 && (
            <div className="flex items-center justify-center gap-2">
              <Button variant="outline" className="min-h-11" disabled={page === 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Anterior</Button>
              <span className="text-sm tabular-nums text-muted-foreground">Página {page} de {totalPaginas}</span>
              <Button variant="outline" className="min-h-11" disabled={page >= totalPaginas} onClick={() => setPage((p) => p + 1)}>Siguiente</Button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

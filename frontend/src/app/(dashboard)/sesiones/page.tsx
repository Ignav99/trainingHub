'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import useSWR, { mutate } from 'swr'
import {
  Plus,
  Calendar as CalendarIcon,
  Clock,
  Target,
  MoreHorizontal,
  Edit,
  Trash2,
  FileText,
  ChevronLeft,
  ChevronRight,
  Search,
  Filter,
  ListChecks,
  Eye,
  Library,
  Activity,
} from 'lucide-react'
import { toast } from 'sonner'
import { ListPageSkeleton } from '@/components/ui/page-skeletons'
import { PageHeader } from '@/components/ui/page-header'
import { EmptyState } from '@/components/ui/empty-state'
import { apiKey } from '@/lib/swr'
import { prefetchRecord } from '@/lib/prefetchRecord'
import { Sesion, MatchDay, PaginatedResponse } from '@/types'
import { sesionesApi } from '@/lib/api/sesiones'
import { uniqueById } from '@/lib/uniqueById'
import { FASES_JUEGO, MATERIALES } from '@/lib/catalogos/canonico'
import { format, parseISO } from 'date-fns'
import { es } from 'date-fns/locale'
import { AsignarRpeDialog } from '@/components/sesiones/AsignarRpeDialog'
import { SesionesListaCal } from '@/components/sesiones/SesionesListaCal'
import { SesionesTablaCal } from '@/components/sesiones/SesionesTablaCal'
import { PorAspecto } from '@/components/appearance/PorAspecto'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useIsMobile } from '@/hooks/useMediaQuery'
import { continueHref, PASO_LABEL, readCreacionPaso } from '@/lib/sesionBorrador'

// Badge de Match Day
function MatchDayBadge({ matchDay }: { matchDay: string }) {
  const colors: Record<string, string> = {
    'MD+1': 'bg-green-100 text-green-800',
    'MD+2': 'bg-green-50 text-green-700',
    'MD-4': 'bg-red-100 text-red-800',
    'MD-3': 'bg-orange-100 text-orange-800',
    'MD-2': 'bg-blue-100 text-blue-800',
    'MD-1': 'bg-purple-100 text-purple-800',
    'MD': 'bg-gray-900 text-white',
  }

  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded text-xs font-bold ${colors[matchDay] || 'bg-gray-100 text-gray-800'}`}>
      {matchDay}
    </span>
  )
}

// Badge de estado
function EstadoBadge({ estado, creacionPaso }: { estado: string; creacionPaso?: string | null }) {
  if (creacionPaso && estado === 'borrador') {
    const lugar = PASO_LABEL[creacionPaso as keyof typeof PASO_LABEL] || creacionPaso
    return (
      <span className="inline-flex flex-col items-start gap-0.5">
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-50 text-amber-900 border border-amber-200">
          Sin terminar
        </span>
        <span className="text-[10px] leading-tight text-amber-800">{lugar}</span>
      </span>
    )
  }

  const config: Record<string, { bg: string; text: string; label: string }> = {
    borrador: { bg: 'bg-gray-100', text: 'text-gray-700', label: 'Borrador' },
    planificada: { bg: 'bg-blue-100', text: 'text-blue-700', label: 'Planificada' },
    completada: { bg: 'bg-green-100', text: 'text-green-700', label: 'Completada' },
    cancelada: { bg: 'bg-red-100', text: 'text-red-700', label: 'Cancelada' },
  }

  const { bg, text, label } = config[estado] || config.borrador

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${bg} ${text}`}>
      {label}
    </span>
  )
}

export default function SesionesPage() {
  const router = useRouter()
  const esMovil = useIsMobile()
  const warmSesion = (sesion: Sesion) => {
    router.prefetch(continueHref(sesion.id, sesion.fase_notas, sesion.estado))
    prefetchRecord(`/sesiones/${sesion.id}`)
  }

  // Paginación
  const [page, setPage] = useState(1)
  const limit = 10

  // Filtros
  const [busqueda, setBusqueda] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [matchDayFilter, setMatchDayFilter] = useState('')
  const [estadoFilter, setEstadoFilter] = useState('')
  const [fechaDesde, setFechaDesde] = useState('')
  const [fechaHasta, setFechaHasta] = useState('')
  const [keywordFilter, setKeywordFilter] = useState('')
  const [faseJuegoFilter, setFaseJuegoFilter] = useState('')
  const [abpFilter, setAbpFilter] = useState('')
  const [materialFilter, setMaterialFilter] = useState('')
  const [rivalFilter, setRivalFilter] = useState('')
  const [objFisicoFilter, setObjFisicoFilter] = useState('')
  const [objPsicoFilter, setObjPsicoFilter] = useState('')
  const [showFilters, setShowFilters] = useState(false)

  // Menú de acciones
  const [activeMenu, setActiveMenu] = useState<string | null>(null)
  const [rpeSesionId, setRpeSesionId] = useState<string | null>(null)

  // SWR data fetching
  const { data, error, isLoading } = useSWR<PaginatedResponse<Sesion>>(
    apiKey('/sesiones', {
      page,
      limit,
      match_day: matchDayFilter || undefined,
      estado: estadoFilter || undefined,
      fecha_desde: fechaDesde || undefined,
      fecha_hasta: fechaHasta || undefined,
      busqueda: searchTerm || undefined,
      keyword: keywordFilter || undefined,
      fase_juego: faseJuegoFilter || undefined,
      abp: abpFilter === '1' ? true : abpFilter === '0' ? false : undefined,
      material: materialFilter || undefined,
      rival: rivalFilter || undefined,
      objetivo_fisico: objFisicoFilter || undefined,
      objetivo_psicologico: objPsicoFilter || undefined,
    })
  )

  const sesiones = uniqueById(data?.data || [])
  const totalPages = data?.pages || 1
  const total = data?.total || 0
  const loading = isLoading

  // Close menu when clicking outside
  useEffect(() => {
    const handleClickOutside = () => setActiveMenu(null)
    if (activeMenu) {
      document.addEventListener('click', handleClickOutside)
      return () => document.removeEventListener('click', handleClickOutside)
    }
  }, [activeMenu])

  // Auto-completar planificadas vencidas (fecha < hoy)
  useEffect(() => {
    sesionesApi.completarVencidas?.().catch(() => {})
  }, [])

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    setPage(1)
    setSearchTerm(busqueda)
  }

  // La lista filtra mientras se escribe, sin esperar a pulsar buscar.
  useEffect(() => {
    if (busqueda === searchTerm) return
    const timer = setTimeout(() => {
      setPage(1)
      setSearchTerm(busqueda)
    }, 180)
    return () => clearTimeout(timer)
  }, [busqueda, searchTerm])

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (!confirm('¿Estás seguro de que quieres eliminar esta sesión?')) return

    try {
      await sesionesApi.delete(id)
      mutate((key: string) => typeof key === 'string' && key.includes('/sesiones'))
    } catch (err) {
      console.error('Error deleting sesion:', err)
    }
    setActiveMenu(null)
  }

  const handleGeneratePdf = async (
    id: string,
    e: React.MouseEvent,
    fecha?: string | null,
    variant: 'reducido' | 'extendido' = 'reducido',
  ) => {
    e.stopPropagation()
    try {
      await sesionesApi.generatePdf(id, variant, { fecha })
    } catch (err) {
      console.error('Error generating PDF:', err)
      toast.error('Error al generar el PDF')
    }
    setActiveMenu(null)
  }

  const clearFilters = () => {
    setMatchDayFilter('')
    setEstadoFilter('')
    setFechaDesde('')
    setFechaHasta('')
    setKeywordFilter('')
    setFaseJuegoFilter('')
    setAbpFilter('')
    setMaterialFilter('')
    setRivalFilter('')
    setObjFisicoFilter('')
    setObjPsicoFilter('')
    setBusqueda('')
    setSearchTerm('')
    setPage(1)
  }

  const hasActiveFilters = matchDayFilter || estadoFilter || fechaDesde || fechaHasta || keywordFilter || faseJuegoFilter || abpFilter || materialFilter || rivalFilter || objFisicoFilter || objPsicoFilter

  const formatDate = (dateStr: string) => {
    try {
      return format(parseISO(dateStr), "d 'de' MMMM, yyyy", { locale: es })
    } catch {
      return dateStr
    }
  }

  const formatShortDate = (dateStr: string) => {
    try {
      return format(parseISO(dateStr), "d MMM", { locale: es })
    } catch {
      return dateStr
    }
  }

  const matchDays = ['MD+1', 'MD+2', 'MD-4', 'MD-3', 'MD-2', 'MD-1', 'MD']
  const estados = [
    { value: 'borrador', label: 'Borrador' },
    { value: 'planificada', label: 'Planificada' },
    { value: 'completada', label: 'Completada' },
    { value: 'cancelada', label: 'Cancelada' },
  ]

  const numFiltrosAvanzados = [estadoFilter, fechaDesde, fechaHasta, keywordFilter, faseJuegoFilter, abpFilter, materialFilter, rivalFilter, objFisicoFilter, objPsicoFilter].filter(Boolean).length
  const campoMovil = 'h-11 w-full rounded-[var(--radius)] border border-border bg-card px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-primary'
  const chipMovil = (activo: boolean) =>
    `inline-flex h-11 items-center gap-1.5 rounded-[var(--radius)] border px-4 text-sm font-semibold transition-colors active:scale-[.97] ${
      activo ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground'
    }`

  return (
    <div className="space-y-6 min-w-0 max-w-full max-md:space-y-3 max-md:pb-16">
      {/* Móvil: buscador + filtros a mano; el título ya está en la barra superior */}
      <div className="space-y-2 md:hidden">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar sesión, rival…"
              aria-label="Buscar sesiones"
              className={`${campoMovil} pl-9`}
            />
          </div>
          <button
            type="button"
            onClick={() => setShowFilters(true)}
            aria-label={numFiltrosAvanzados ? `Filtros (${numFiltrosAvanzados} activos)` : 'Filtros'}
            className={`objetivo-44 relative flex-none rounded-[var(--radius)] border ${numFiltrosAvanzados ? 'border-primary bg-primary/5 text-primary' : 'border-border bg-card'}`}
          >
            <Filter className="h-5 w-5" aria-hidden="true" />
            {numFiltrosAvanzados ? (
              <span className="absolute -right-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-bold tabular-nums text-primary-foreground">
                {numFiltrosAvanzados}
              </span>
            ) : null}
          </button>
          <Link
            href="/sesiones/calendario"
            aria-label="Calendario"
            className="objetivo-44 flex-none rounded-[var(--radius)] border border-border bg-card"
          >
            <CalendarIcon className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
        <div className="tira-chips" role="group" aria-label="Filtrar por match day">
          <button type="button" aria-pressed={!matchDayFilter} onClick={() => { setMatchDayFilter(''); setPage(1) }} className={chipMovil(!matchDayFilter)}>
            Todas
          </button>
          {matchDays.map((md) => (
            <button
              key={md}
              type="button"
              aria-pressed={matchDayFilter === md}
              onClick={() => { setMatchDayFilter(matchDayFilter === md ? '' : md); setPage(1) }}
              className={chipMovil(matchDayFilter === md)}
            >
              {md}
            </button>
          ))}
          <Link href="/tareas" className={chipMovil(false)}>
            <Library className="h-4 w-4" aria-hidden="true" />
            Biblioteca
          </Link>
        </div>
        <p className="px-0.5 text-xs text-muted-foreground tabular-nums">
          {total} {total === 1 ? 'sesión' : 'sesiones'}
          {hasActiveFilters ? ' con estos filtros' : ''}
        </p>
      </div>

      {/* Móvil: filtros avanzados en hoja inferior */}
      <Dialog open={showFilters && esMovil} onOpenChange={setShowFilters}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Filtros</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-sm font-medium">Estado</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={!estadoFilter} onClick={() => { setEstadoFilter(''); setPage(1) }} className={chipMovil(!estadoFilter)}>
                  Todos
                </button>
                {estados.map((e) => (
                  <button
                    key={e.value}
                    type="button"
                    aria-pressed={estadoFilter === e.value}
                    onClick={() => { setEstadoFilter(estadoFilter === e.value ? '' : e.value); setPage(1) }}
                    className={chipMovil(estadoFilter === e.value)}
                  >
                    {e.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block min-w-0 text-sm font-medium">
                Desde
                <input type="date" value={fechaDesde} onChange={(e) => { setFechaDesde(e.target.value); setPage(1) }} className={`${campoMovil} mt-1`} />
              </label>
              <label className="block min-w-0 text-sm font-medium">
                Hasta
                <input type="date" value={fechaHasta} onChange={(e) => { setFechaHasta(e.target.value); setPage(1) }} className={`${campoMovil} mt-1`} />
              </label>
              <label className="col-span-2 block text-sm font-medium">
                Fase de juego
                <select value={faseJuegoFilter} onChange={(e) => { setFaseJuegoFilter(e.target.value); setPage(1) }} className={`${campoMovil} mt-1`}>
                  <option value="">Todas</option>
                  {FASES_JUEGO.slice(0, 4).map((f) => (
                    <option key={f.codigo} value={f.codigo}>{f.nombre}</option>
                  ))}
                </select>
              </label>
              <label className="block min-w-0 text-sm font-medium">
                ABP
                <select value={abpFilter} onChange={(e) => { setAbpFilter(e.target.value); setPage(1) }} className={`${campoMovil} mt-1`}>
                  <option value="">Todas</option>
                  <option value="1">Con ABP</option>
                </select>
              </label>
              <label className="block min-w-0 text-sm font-medium">
                Material
                <select value={materialFilter} onChange={(e) => { setMaterialFilter(e.target.value); setPage(1) }} className={`${campoMovil} mt-1`}>
                  <option value="">Todos</option>
                  {MATERIALES.map((m) => (
                    <option key={m.codigo} value={m.codigo}>{m.nombre}</option>
                  ))}
                </select>
              </label>
              <label className="block min-w-0 text-sm font-medium">
                Rival
                <input type="text" value={rivalFilter} onChange={(e) => { setRivalFilter(e.target.value); setPage(1) }} className={`${campoMovil} mt-1`} />
              </label>
              <label className="block min-w-0 text-sm font-medium">
                Keyword
                <input type="text" value={keywordFilter} placeholder="presión, abp…" onChange={(e) => { setKeywordFilter(e.target.value); setPage(1) }} className={`${campoMovil} mt-1`} />
              </label>
              <label className="block min-w-0 text-sm font-medium">
                Obj. físico
                <input type="text" value={objFisicoFilter} onChange={(e) => { setObjFisicoFilter(e.target.value); setPage(1) }} className={`${campoMovil} mt-1`} />
              </label>
              <label className="block min-w-0 text-sm font-medium">
                Obj. psicológico
                <input type="text" value={objPsicoFilter} onChange={(e) => { setObjPsicoFilter(e.target.value); setPage(1) }} className={`${campoMovil} mt-1`} />
              </label>
            </div>
          </div>
          <DialogFooter className="flex-row gap-2">
            <Button type="button" variant="outline" className="min-h-11 flex-1" onClick={clearFilters} disabled={!hasActiveFilters}>
              Limpiar
            </Button>
            <Button type="button" className="min-h-11 flex-1" onClick={() => setShowFilters(false)}>
              Ver {total} {total === 1 ? 'sesión' : 'sesiones'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Móvil: la acción principal, abajo y al alcance del pulgar */}
      <div className="md:hidden">
        <div className="acciones-fijas">
          <Button asChild className="min-h-11">
            <Link href="/sesiones/nueva">
              <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
              Nueva sesión
            </Link>
          </Button>
        </div>
      </div>

      {/* Header */}
      <div className="max-md:hidden">
      <PageHeader
        title="Sesiones"
        description={`${total} sesiones en total`}
        actions={
          <>
            <Link
              href="/tareas"
              className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
            >
              <Library className="h-4 w-4" />
              Biblioteca de Tareas
            </Link>
            <Link
              href="/sesiones/calendario"
              className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
            >
              <CalendarIcon className="h-4 w-4" />
              Calendario
            </Link>
            <Link
              href="/sesiones/nueva"
              className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors"
            >
              <Plus className="h-4 w-4" />
              Nueva sesión
            </Link>
          </>
        }
      />
      </div>

      {/* Filtros */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 max-md:hidden">
        <form onSubmit={handleSearch} className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-4">
            {/* Búsqueda */}
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <input
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar por título, objetivo, rival..."
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent outline-none"
              />
            </div>

            {/* Match Day filter */}
            <select
              value={matchDayFilter}
              onChange={(e) => { setMatchDayFilter(e.target.value); setPage(1) }}
              className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent outline-none bg-white"
            >
              <option value="">Todos los MD</option>
              {matchDays.map((md) => (
                <option key={md} value={md}>{md}</option>
              ))}
            </select>

            {/* Más filtros toggle */}
            <button
              type="button"
              onClick={() => setShowFilters(!showFilters)}
              className={`inline-flex items-center gap-2 px-4 py-2 border rounded-lg transition-colors ${
                hasActiveFilters
                  ? 'border-primary bg-primary/5 text-primary'
                  : 'border-gray-300 text-gray-700 hover:bg-gray-50'
              }`}
            >
              <Filter className="h-4 w-4" />
              Filtros
              {hasActiveFilters && (
                <span className="w-2 h-2 bg-primary rounded-full" />
              )}
            </button>

            <button
              type="submit"
              className="px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 transition-colors"
            >
              Buscar
            </button>
          </div>

          {/* Filtros expandidos */}
          {showFilters && (
            <div className="flex flex-wrap gap-4 pt-4 border-t border-gray-200">
              {/* Estado */}
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Estado</label>
                <select
                  value={estadoFilter}
                  onChange={(e) => { setEstadoFilter(e.target.value); setPage(1) }}
                  className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary focus:border-transparent outline-none bg-white"
                >
                  <option value="">Todos</option>
                  {estados.map((e) => (
                    <option key={e.value} value={e.value}>{e.label}</option>
                  ))}
                </select>
              </div>

              {/* Fecha desde */}
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Desde</label>
                <input
                  type="date"
                  value={fechaDesde}
                  onChange={(e) => { setFechaDesde(e.target.value); setPage(1) }}
                  className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary focus:border-transparent outline-none"
                />
              </div>

              {/* Fecha hasta */}
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Hasta</label>
                <input
                  type="date"
                  value={fechaHasta}
                  onChange={(e) => { setFechaHasta(e.target.value); setPage(1) }}
                  className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary focus:border-transparent outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Keyword</label>
                <input
                  type="text"
                  value={keywordFilter}
                  onChange={(e) => { setKeywordFilter(e.target.value); setPage(1) }}
                  placeholder="presion, abp…"
                  className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary focus:border-transparent outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Fase de juego</label>
                <select
                  value={faseJuegoFilter}
                  onChange={(e) => { setFaseJuegoFilter(e.target.value); setPage(1) }}
                  className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary focus:border-transparent outline-none bg-white"
                >
                  <option value="">Todas</option>
                  {FASES_JUEGO.slice(0, 4).map((f) => (
                    <option key={f.codigo} value={f.codigo}>{f.nombre}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">ABP</label>
                <select
                  value={abpFilter}
                  onChange={(e) => { setAbpFilter(e.target.value); setPage(1) }}
                  className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary focus:border-transparent outline-none bg-white"
                >
                  <option value="">Todas</option>
                  <option value="1">Con ABP</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Material</label>
                <select
                  value={materialFilter}
                  onChange={(e) => { setMaterialFilter(e.target.value); setPage(1) }}
                  className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary focus:border-transparent outline-none bg-white"
                >
                  <option value="">Todos</option>
                  {MATERIALES.map((m) => (
                    <option key={m.codigo} value={m.codigo}>{m.nombre}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Rival</label>
                <input
                  type="text"
                  value={rivalFilter}
                  onChange={(e) => { setRivalFilter(e.target.value); setPage(1) }}
                  className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary focus:border-transparent outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Obj. físico</label>
                <input
                  type="text"
                  value={objFisicoFilter}
                  onChange={(e) => { setObjFisicoFilter(e.target.value); setPage(1) }}
                  className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary focus:border-transparent outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Obj. psicológico</label>
                <input
                  type="text"
                  value={objPsicoFilter}
                  onChange={(e) => { setObjPsicoFilter(e.target.value); setPage(1) }}
                  className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary focus:border-transparent outline-none"
                />
              </div>

              {/* Limpiar filtros */}
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="self-end px-3 py-1.5 text-sm text-gray-600 hover:text-gray-900"
                >
                  Limpiar filtros
                </button>
              )}
            </div>
          )}
        </form>
      </div>

      {/* Lista de sesiones */}
      {loading ? (
        <ListPageSkeleton />
      ) : error && !data ? (
        <div className="text-center py-12">
          <p className="text-red-600 mb-4">Error al cargar las sesiones</p>
          <button
            onClick={() => mutate((key: string) => typeof key === 'string' && key.includes('/sesiones'))}
            className="px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90"
          >
            Reintentar
          </button>
        </div>
      ) : sesiones.length === 0 ? (
        <EmptyState
          icon={<CalendarIcon className="h-12 w-12" />}
          title="Sin sesiones"
          description={
            hasActiveFilters
              ? 'No se encontraron sesiones con los filtros seleccionados'
              : 'Crea tu primera sesión de entrenamiento'
          }
          action={
            hasActiveFilters ? (
              <button
                onClick={clearFilters}
                className="inline-flex items-center gap-2 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-200"
              >
                Limpiar filtros
              </button>
            ) : (
              <Link
                href="/sesiones/nueva"
                className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90"
              >
                <Plus className="h-4 w-4" />
                Nueva sesión
              </Link>
            )
          }
        />
      ) : (
        <>
          {/* Mobile: same data and actions, stacked so the page does not pan */}
          <PorAspecto
            cal={
              <div className="lg:hidden">
                <SesionesListaCal
                  sesiones={sesiones}
                  activeMenu={activeMenu}
                  setActiveMenu={setActiveMenu}
                  onWarm={warmSesion}
                  onPdf={handleGeneratePdf}
                  onRpe={setRpeSesionId}
                  onDelete={handleDelete}
                />
              </div>
            }
            resto={
          <div className="lg:hidden space-y-3 animate-fade-in">
            {sesiones.map((sesion) => (
              <div
                key={sesion.id}
                className="bg-white rounded-xl border border-gray-200 p-4"
              >
                <button
                  type="button"
                  onClick={() => router.push(continueHref(sesion.id, sesion.fase_notas, sesion.estado))}
                  onPointerEnter={() => warmSesion(sesion)}
                  className="w-full text-left min-w-0"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-gray-900 break-words">{sesion.titulo}</p>
                      {readCreacionPaso(sesion.fase_notas) && sesion.estado === 'borrador' ? (
                        <p className="text-xs text-amber-800 mt-0.5">
                          Te quedaste en {PASO_LABEL[readCreacionPaso(sesion.fase_notas)!]}
                        </p>
                      ) : null}
                      <p className="text-xs text-gray-500 mt-0.5">
                        {formatDate(sesion.fecha)}
                        {sesion.rival ? ` · ` : ''}
                      </p>
                    </div>
                    <EstadoBadge estado={sesion.estado} creacionPaso={readCreacionPaso(sesion.fase_notas)} />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-2">
                    <MatchDayBadge matchDay={sesion.match_day} />
                    {sesion.numero_sesion ? (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">
                        Nº {sesion.numero_sesion}
                      </span>
                    ) : null}
                    {sesion.es_pretemporada || sesion.contexto_periodo === 'pretemporada' ? (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-50 text-amber-800">
                        Pretemporada
                      </span>
                    ) : sesion.contexto_periodo === 'transicion' ? (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                        Transición
                      </span>
                    ) : null}
                    <span className="inline-flex items-center gap-1 text-xs text-gray-500">
                      <ListChecks className="h-3.5 w-3.5" />
                      {sesion.tareas?.length || 0}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-gray-500">
                      <Clock className="h-3.5 w-3.5" />
                      {sesion.duracion_total ? `${sesion.duracion_total} min` : '-'}
                    </span>
                  </div>
                  {sesion.objetivo_principal && (
                    <p className="text-sm text-gray-500 mt-2 line-clamp-2">{sesion.objetivo_principal}</p>
                  )}
                </button>
                <div className="relative mt-3 pt-3 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setActiveMenu(activeMenu === sesion.id ? null : sesion.id)
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-600"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                    Acciones
                  </button>
                  {activeMenu === sesion.id && (
                    <div className="absolute left-0 right-0 top-10 bg-white rounded-lg shadow-lg border border-gray-200 py-1 z-10">
                      <Link
                        href={continueHref(sesion.id, sesion.fase_notas, sesion.estado)}
                        className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                      >
                        <Eye className="h-4 w-4" />
                        {readCreacionPaso(sesion.fase_notas) && sesion.estado === 'borrador' ? 'Continuar' : 'Ver detalle'}
                      </Link>
                      <button
                        onClick={(e) => handleGeneratePdf(sesion.id, e, sesion.fecha, 'reducido')}
                        className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 w-full"
                      >
                        <FileText className="h-4 w-4" />
                        PDF reducido
                      </button>
                      <button
                        onClick={(e) => handleGeneratePdf(sesion.id, e, sesion.fecha, 'extendido')}
                        className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 w-full"
                      >
                        <FileText className="h-4 w-4" />
                        PDF extendido
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          setActiveMenu(null)
                          setRpeSesionId(sesion.id)
                        }}
                        className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 w-full"
                      >
                        <Activity className="h-4 w-4" />
                        Asignar RPE
                      </button>
                      <button
                        onClick={(e) => handleDelete(sesion.id, e)}
                        className="flex items-center gap-2 px-4 py-2 text-sm text-red-600 hover:bg-red-50 w-full"
                      >
                        <Trash2 className="h-4 w-4" />
                        Eliminar
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
            }
          />

          {/* Desktop table */}
          <PorAspecto
            cal={
              <div className="hidden lg:block">
                <SesionesTablaCal
                  sesiones={sesiones}
                  activeMenu={activeMenu}
                  setActiveMenu={setActiveMenu}
                  onWarm={warmSesion}
                  onPdf={handleGeneratePdf}
                  onRpe={setRpeSesionId}
                  onDelete={handleDelete}
                />
              </div>
            }
            resto={
              <div className="hidden lg:block bg-white rounded-xl border border-gray-200 overflow-hidden animate-fade-in">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Fecha
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Match Day
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Título / Objetivo
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Tareas
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Duración
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Estado
                      </th>
                      <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Acciones
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {sesiones.map((sesion) => (
                      <tr
                        key={sesion.id}
                        onClick={() => router.push(continueHref(sesion.id, sesion.fase_notas, sesion.estado))}
                        onPointerEnter={() => warmSesion(sesion)}
                        className="row-hover cursor-pointer"
                      >
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <CalendarIcon className="h-4 w-4 text-gray-400" />
                            <span className="text-sm text-gray-900">
                              {formatDate(sesion.fecha)}
                            </span>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <MatchDayBadge matchDay={sesion.match_day} />
                        </td>
                        <td className="px-6 py-4">
                          <div>
                            <p className="text-sm font-medium text-gray-900">{sesion.titulo}</p>
                            {readCreacionPaso(sesion.fase_notas) && sesion.estado === 'borrador' ? (
                              <p className="text-xs text-amber-800 mt-0.5">
                                Te quedaste en {PASO_LABEL[readCreacionPaso(sesion.fase_notas)!]}
                              </p>
                            ) : null}
                            <div className="flex flex-wrap items-center gap-1 mt-0.5">
                              {sesion.numero_sesion ? (
                                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">
                                  Nº {sesion.numero_sesion}
                                </span>
                              ) : null}
                              {sesion.es_pretemporada || sesion.contexto_periodo === 'pretemporada' ? (
                                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-50 text-amber-800">
                                  Pretemporada
                                </span>
                              ) : sesion.contexto_periodo === 'transicion' ? (
                                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                  Transición
                                </span>
                              ) : null}
                            </div>
                            {sesion.objetivo_principal && (
                              <p className="text-sm text-gray-500 truncate max-w-xs">
                                {sesion.objetivo_principal}
                              </p>
                            )}
                            {sesion.rival && (
                              <p className="text-xs text-gray-400 mt-0.5">
                                {sesion.rival}
                              </p>
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center gap-1 text-sm text-gray-500">
                            <ListChecks className="h-4 w-4" />
                            {sesion.tareas?.length || 0}
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center gap-1 text-sm text-gray-500">
                            <Clock className="h-4 w-4" />
                            {sesion.duracion_total ? `${sesion.duracion_total} min` : '-'}
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <EstadoBadge estado={sesion.estado} creacionPaso={readCreacionPaso(sesion.fase_notas)} />
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-right">
                          <div className="relative inline-block" onClick={(e) => e.stopPropagation()}>
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                setActiveMenu(activeMenu === sesion.id ? null : sesion.id)
                              }}
                              className="p-1 text-gray-400 hover:text-gray-600 rounded"
                            >
                              <MoreHorizontal className="h-5 w-5" />
                            </button>

                            {activeMenu === sesion.id && (
                              <div className="absolute right-0 top-8 w-52 bg-white rounded-lg shadow-lg border border-gray-200 py-1 z-10">
                                <Link
                                  href={continueHref(sesion.id, sesion.fase_notas, sesion.estado)}
                                  className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <Eye className="h-4 w-4" />
                                  {readCreacionPaso(sesion.fase_notas) && sesion.estado === 'borrador' ? 'Continuar' : 'Ver detalle'}
                                </Link>
                                <button
                                  onClick={(e) => handleGeneratePdf(sesion.id, e, sesion.fecha, 'reducido')}
                                  className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 w-full"
                                >
                                  <FileText className="h-4 w-4" />
                                  PDF reducido
                                </button>
                                <button
                                  onClick={(e) => handleGeneratePdf(sesion.id, e, sesion.fecha, 'extendido')}
                                  className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 w-full"
                                >
                                  <FileText className="h-4 w-4" />
                                  PDF extendido
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setActiveMenu(null)
                                    setRpeSesionId(sesion.id)
                                  }}
                                  className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 w-full"
                                >
                                  <Activity className="h-4 w-4" />
                                  Asignar RPE
                                </button>
                                <button
                                  onClick={(e) => handleDelete(sesion.id, e)}
                                  className="flex items-center gap-2 px-4 py-2 text-sm text-red-600 hover:bg-red-50 w-full"
                                >
                                  <Trash2 className="h-4 w-4" />
                                  Eliminar
                                </button>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            }
          />

          {/* Paginación */}
          {totalPages > 1 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white rounded-xl border border-gray-200 px-4 py-3">
              <div className="text-sm text-gray-500">
                Mostrando {((page - 1) * limit) + 1} - {Math.min(page * limit, total)} de {total}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPage(page - 1)}
                  disabled={page === 1}
                  className="p-2 border border-gray-300 rounded-lg max-md:inline-flex max-md:min-h-11 max-md:min-w-11 max-md:items-center max-md:justify-center disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="text-sm text-gray-700">
                  Página {page} de {totalPages}
                </span>
                <button
                  onClick={() => setPage(page + 1)}
                  disabled={page === totalPages}
                  className="p-2 border border-gray-300 rounded-lg max-md:inline-flex max-md:min-h-11 max-md:min-w-11 max-md:items-center max-md:justify-center disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
      <AsignarRpeDialog
        open={Boolean(rpeSesionId)}
        onOpenChange={(open) => {
          if (!open) setRpeSesionId(null)
        }}
        sesionId={rpeSesionId}
      />
    </div>
  )
}

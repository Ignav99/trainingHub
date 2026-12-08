'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { useSearchParams, useRouter } from 'next/navigation'
import useSWR from 'swr'
import { Plus, UserCheck } from 'lucide-react'
import { cn } from '@/lib/utils'
import { FlechaVolver } from '@/components/ui/BotonVolver'
import { useEquipoStore } from '@/stores/equipoStore'
import { apiKey } from '@/lib/swr'
import { PageHeader } from '@/components/ui/page-header'
import { Button } from '@/components/ui/button'
import { PartidosList } from '@/components/partidos/PartidosList'
import { PartidosListaCal } from '@/components/partidos/PartidosListaCal'
import { PorAspecto } from '@/components/appearance/PorAspecto'
import { MatchDetailPanel } from '@/components/partidos/MatchDetailPanel'
import { RevisarTitularesDialog } from '@/components/partidos/RevisarTitularesDialog'
import {
  PartidosCollapsedRail,
  PartidosListCollapseToggle,
  usePartidosListCollapsed,
} from '@/components/partidos/PartidosListCollapse'
import type { Convocatoria, Partido, PaginatedResponse, EstadisticaPartido, TipoCompeticion } from '@/types'

const COMPETICION_TEXTO: Record<TipoCompeticion, string> = {
  liga: 'Liga',
  copa: 'Copa',
  amistoso: 'Amistosos',
  torneo: 'Torneos',
  otro: 'Otros',
}

export default function PartidosPage() {
  const { equipoActivo } = useEquipoStore()
  const router = useRouter()
  const searchParams = useSearchParams()

  const matchParam = searchParams.get('match')
  const rawTab = searchParams.get('tab') || 'convocatoria'
  const tabParam =
    rawTab === 'pre-partido'
      ? 'plan-partido'
      : rawTab === 'post-partido'
        ? 'informe-partido'
        : rawTab === 'plan-rival'
          ? 'informe-rival'
          : rawTab

  // ---- Data: partidos list ----
  const { data: partidosData, isLoading: loading, error: partidosError } = useSWR<PaginatedResponse<Partido>>(
    apiKey('/partidos', {
      equipo_id: equipoActivo?.id,
      orden: 'fecha',
      direccion: 'desc',
      limit: 50,
    }, ['equipo_id'])
  )
  const todosPartidos = partidosData?.data || []

  // Filtro por competición (solo visible en móvil y tablet; en escritorio queda en «todas»)
  const [filtroComp, setFiltroComp] = useState<TipoCompeticion | 'todas'>('todas')
  const competicionesPresentes = useMemo(() => {
    const vistas = new Set<string>()
    for (const p of todosPartidos) if (p.competicion) vistas.add(p.competicion)
    return (Object.keys(COMPETICION_TEXTO) as TipoCompeticion[]).filter((c) => vistas.has(c))
  }, [todosPartidos])
  const allPartidos = useMemo(
    () => (filtroComp === 'todas' ? todosPartidos : todosPartidos.filter((p) => p.competicion === filtroComp)),
    [todosPartidos, filtroComp]
  )

  // Chronology split
  const { proximos, jugados } = useMemo(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const prox: Partido[] = []
    const past: Partido[] = []
    for (const p of allPartidos) {
      const fecha = new Date(p.fecha)
      fecha.setHours(0, 0, 0, 0)
      if (fecha >= today) prox.push(p)
      else past.push(p)
    }
    prox.sort((a, b) => new Date(a.fecha).getTime() - new Date(b.fecha).getTime())
    past.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime())
    return { proximos: prox, jugados: past }
  }, [allPartidos])

  // Selected match
  const [selectedId, setSelectedId] = useState<string | null>(matchParam)

  const { data: partidoDetail } = useSWR<Partido>(
    selectedId ? apiKey(`/partidos/${selectedId}`) : null
  )

  const selectedPartido = useMemo(() => {
    if (partidoDetail?.id === selectedId) return partidoDetail
    return allPartidos.find((p) => p.id === selectedId) || null
  }, [partidoDetail, allPartidos, selectedId])

  // Auto-select next match on load
  useEffect(() => {
    if (matchParam) {
      setSelectedId(matchParam)
      return
    }
    if (!selectedId && proximos.length > 0) {
      setSelectedId(proximos[0].id)
    } else if (!selectedId && jugados.length > 0) {
      setSelectedId(jugados[0].id)
    }
  }, [matchParam, proximos, jugados]) // eslint-disable-line react-hooks/exhaustive-deps

  const selectMatch = (id: string) => {
    setSelectedId(id)
    const params = new URLSearchParams(searchParams.toString())
    params.set('match', id)
    // Móvil y tablet: lista y detalle son dos pantallas; el «atrás» del sistema vuelve a la lista.
    const pantallasSeparadas = typeof window !== 'undefined' && window.innerWidth < 1024
    if (pantallasSeparadas) router.push(`/partidos?${params.toString()}`)
    else router.replace(`/partidos?${params.toString()}`, { scroll: false })
  }

  /** En móvil y tablet se ve la lista o el detalle; con `match` en la URL, el detalle. */
  const enDetalle = Boolean(matchParam)
  const volverALista = () => {
    const params = new URLSearchParams(searchParams.toString())
    params.delete('match')
    params.delete('tab')
    const q = params.toString()
    router.replace(q ? `/partidos?${q}` : '/partidos', { scroll: false })
  }

  const setTab = (tab: string) => {
    const params = new URLSearchParams(searchParams.toString())
    if (selectedId) params.set('match', selectedId)
    if (tab === 'convocatoria') params.delete('tab')
    else params.set('tab', tab)
    router.replace(`/partidos?${params.toString()}`, { scroll: false })
  }

  // ---- Data: convocatoria for selected match ----
  const { data: convocadosData, isLoading: loadingConv } = useSWR<{ data: Convocatoria[]; total: number }>(
    selectedId ? apiKey(`/convocatorias/partido/${selectedId}`) : null
  )
  const convocados = convocadosData?.data || []

  // ---- Data: estadisticas for selected match ----
  const { data: estadisticasData } = useSWR<EstadisticaPartido>(
    selectedId ? apiKey(`/estadisticas-partido/${selectedId}`) : null
  )

  const handleDeleteSuccess = () => {
    setSelectedId(null)
    router.replace('/partidos')
  }

  const { collapsed: listCollapsed, toggle: toggleList } = usePartidosListCollapsed()
  const [revisarOpen, setRevisarOpen] = useState(false)
  const selectedLabel =
    (selectedPartido as Partido & { rival?: { nombre?: string } } | null)?.rival?.nombre ||
    selectedPartido?.fecha ||
    undefined

  // ============ Render ============

  return (
    <div className="space-y-6 min-w-0 max-w-full max-lg:space-y-4">
      {/* Header (en móvil/tablet solo en la pantalla de lista) */}
      <div className={cn(enDetalle && 'max-lg:hidden')}>
        <PageHeader
          title="Partidos"
          description="Informe Rival, Plan de Partido, convocatoria e Informe del partido"
          actions={
            <div className="flex flex-wrap gap-2 max-md:hidden">
              <Button variant="outline" onClick={() => setRevisarOpen(true)} disabled={jugados.length === 0}>
                <UserCheck className="h-4 w-4 mr-2" />
                Revisar titulares
              </Button>
              <Button asChild>
                <Link href="/partidos/nuevo">
                  <Plus className="h-4 w-4 mr-2" />
                  Nuevo Partido
                </Link>
              </Button>
            </div>
          }
        />
      </div>
      <RevisarTitularesDialog open={revisarOpen} onOpenChange={setRevisarOpen} partidos={jugados} />

      {/* Main layout */}
      <div className={`grid gap-6 min-w-0 ${listCollapsed ? 'lg:grid-cols-[3rem_minmax(0,1fr)]' : 'grid-cols-1 lg:grid-cols-4 lg:[html[data-appearance=cal]_&]:grid-cols-[20rem_minmax(0,1fr)]'}`}>
        {/* Left: match list (collapsible to free the board) */}
        <div className={cn('space-y-2 min-w-0', enDetalle && 'max-lg:hidden', !enDetalle && 'max-md:pb-[calc(4.5rem+env(safe-area-inset-bottom))]')}>
          {listCollapsed && (
            <div className="max-lg:hidden">
              <PartidosCollapsedRail selectedLabel={selectedLabel} onExpand={() => toggleList(false)} />
            </div>
          )}
          <div className={cn('space-y-2 min-w-0', listCollapsed && 'lg:hidden')}>
            <div className="flex justify-end max-lg:hidden">
              <PartidosListCollapseToggle collapsed={false} onToggle={() => toggleList(true)} />
            </div>
            {competicionesPresentes.length > 1 && (
              <div className="tira-chips lg:hidden" role="group" aria-label="Filtrar por competición">
                {(['todas', ...competicionesPresentes] as const).map((c) => {
                  const activo = filtroComp === c
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={activo}
                      onClick={() => setFiltroComp(c)}
                      className={cn(
                        'min-h-11 border-[1.5px] px-4 text-sm font-semibold transition-colors rounded-[var(--radius)]',
                        activo ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground'
                      )}
                    >
                      {c === 'todas' ? 'Todos' : COMPETICION_TEXTO[c]}
                    </button>
                  )
                })}
              </div>
            )}
            <PorAspecto
              cal={
                <PartidosListaCal
                  loading={loading}
                  error={partidosError}
                  allPartidos={allPartidos}
                  proximos={proximos}
                  jugados={jugados}
                  selectedId={selectedId}
                  onSelectMatch={selectMatch}
                />
              }
              resto={
                <PartidosList
                  loading={loading}
                  error={partidosError}
                  allPartidos={allPartidos}
                  proximos={proximos}
                  jugados={jugados}
                  selectedId={selectedId}
                  onSelectMatch={selectMatch}
                />
              }
            />
          </div>
          {/* Móvil: acciones al alcance del pulgar */}
          <div className="acciones-fijas md:hidden">
            <Button
              variant="outline"
              onClick={() => setRevisarOpen(true)}
              disabled={jugados.length === 0}
              data-compacto=""
              aria-label="Revisar titulares"
              className="h-11 w-11 p-0"
            >
              <UserCheck className="h-5 w-5" />
            </Button>
            <Button asChild className="h-11">
              <Link href="/partidos/nuevo">
                <Plus className="h-4 w-4 mr-2" />
                Nuevo partido
              </Link>
            </Button>
          </div>
        </div>

        {/* Right: tabbed content */}
        <div className={cn(listCollapsed ? 'min-w-0' : 'lg:col-span-3 lg:[html[data-appearance=cal]_&]:col-span-1 min-w-0', !enDetalle && 'max-lg:hidden')}>
          <div className="lg:hidden -mt-1 mb-1">
            <FlechaVolver onClick={volverALista} etiqueta="Partidos" aria="Volver a la lista de partidos" />
          </div>
          <MatchDetailPanel
            selectedPartido={selectedPartido}
            convocados={convocados}
            loadingConv={loadingConv}
            estadisticasData={estadisticasData}
            tabParam={tabParam}
            onSetTab={setTab}
            onDeleteSuccess={handleDeleteSuccess}
          />
        </div>
      </div>
    </div>
  )
}

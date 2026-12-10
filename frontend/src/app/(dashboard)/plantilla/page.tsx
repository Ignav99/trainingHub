'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import useSWR, { mutate } from 'swr'
import {
  Plus,
  Search,
  Users,
  Building2,
  MoreHorizontal,
  Edit,
  Trash2,
  Loader2,
  AlertCircle,
  Star,
  Eye,
  UserCog,
  ArrowUpCircle,
  CalendarPlus,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  Jugador,
  jugadoresApi,
  POSICIONES,
  ESTADOS_JUGADOR,
  compareJugadoresPorPosicion,
  jugadorNombreVisible,
} from '@/lib/api/jugadores'
import { equiposApi } from '@/lib/api/equipos'
import { useEquipoStore } from '@/stores/equipoStore'
import { apiKey } from '@/lib/swr'
import { prefetchRecord } from '@/lib/prefetchRecord'
import { CardGridSkeleton } from '@/components/ui/page-skeletons'
import { EmptyState } from '@/components/ui/empty-state'
import { PlayerStatusBadges } from '@/components/player/PlayerStatusBadges'
import { PlayerAvatar } from '@/components/player/PlayerAvatar'
import { FormGuide } from '@/components/player/FormGuide'
import { PorAspecto } from '@/components/appearance/PorAspecto'
import { PlantillaTablaCal } from '@/components/plantilla/PlantillaTablaCal'
import { PlantillaListaMovil } from '@/components/plantilla/PlantillaListaMovil'
import { useAuthStore } from '@/stores/authStore'
import { isClubAdminRole, isSuperadminRole } from '@/lib/roles'
import { soloPlantilla, filtrarPorBusqueda, contadoresPlantilla } from '@/lib/plantillaVista'
import { convocatoriasApi, type JugadorResumenConvocatorias } from '@/lib/api/convocatorias'
import { rfefApi } from '@/lib/api/rfef'
import { fusionarSanciones, type SancionOficial } from '@/lib/plantillaColumnas'
import type { WellnessAggregates } from '@/types'
import {
  FICHA_ESTADO_LABELS,
  TIPO_JUGADOR_COLORS,
  TIPO_JUGADOR_LABELS,
  isPlantilla,
  resolveFichaEstado,
  resolveTipoJugador,
  etiquetaPrograma,
} from '@/lib/jugadorTipo'
import type { CargaEquipoResponse, CargaJugador } from '@/types'

// Badge de posicion
function PosicionBadge({ posicion }: { posicion: string }) {
  const pos = POSICIONES[posicion as keyof typeof POSICIONES]
  if (!pos) return <span className="text-sm text-gray-500">{posicion}</span>

  return (
    <span
      className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium text-white"
      style={{ backgroundColor: pos.color }}
    >
      {posicion}
    </span>
  )
}

// Tarjeta de jugador
function JugadorCard({
  jugador,
  onEdit,
  onDelete,
  onChangeEstado,
  onPromover,
  isCrossTeam,
  cargaData,
  resumen,
}: {
  jugador: Jugador
  onEdit: () => void
  onDelete: () => void
  onChangeEstado: () => void
  onPromover?: () => void
  isCrossTeam?: boolean
  cargaData?: CargaJugador
  resumen?: JugadorResumenConvocatorias
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const router = useRouter()

  const pos = POSICIONES[jugador.posicion_principal as keyof typeof POSICIONES]
  const isNoDisponible = etiquetaPrograma(jugador) !== 'disponible'
  const tipo = resolveTipoJugador(jugador)
  const ficha = resolveFichaEstado(jugador)
  const extraPlantilla = !isPlantilla(jugador)
  const amarillas = resumen?.amarillas ?? cargaData?.tarjetas_amarillas
  const rojas = resumen?.rojas ?? cargaData?.tarjetas_rojas
  const displayName = jugadorNombreVisible(jugador)

  return (
    <div
      className={`relative card-interactive rounded-xl p-4 group overflow-visible ${
        isCrossTeam
          ? 'border-dashed border-gray-400 bg-gray-50/50'
          : tipo === 'prueba'
          ? 'border-2 border-amber-400 bg-amber-50/30'
          : tipo === 'juvenil'
          ? 'border-2 border-blue-300 bg-blue-50/30'
          : tipo === 'invitado'
          ? 'border-2 border-slate-300 bg-slate-50/40'
          : isNoDisponible ? 'border-gray-300 bg-gray-50' : 'hover:border-primary/30'
      }`}
      onClick={() => router.push(`/plantilla/${jugador.id}`)}
      onPointerEnter={() => {
        router.prefetch(`/plantilla/${jugador.id}`)
        prefetchRecord(`/jugadores/${jugador.id}`)
      }}
    >
      {/* Indicador de capitan */}
      {jugador.es_capitan && (
        <div className="absolute -top-2 -right-2 bg-amber-400 rounded-full p-1">
          <Star className="h-4 w-4 text-white fill-white" />
        </div>
      )}

      {/* Header: nombre a todo el ancho, sin recorte */}
      <div className="mb-3 overflow-visible">
        <div className="flex items-start gap-1">
          <h3 className={`flex-1 font-semibold text-sm leading-snug whitespace-normal break-words overflow-visible ${isNoDisponible ? 'text-gray-500' : 'text-gray-900'}`}>
            {displayName}
          </h3>
          <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
          <button
            onClick={() => setMenuOpen(!menuOpen)}
            className="p-1 text-gray-400 hover:text-gray-600 rounded"
          >
            <MoreHorizontal className="h-5 w-5" />
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-8 w-48 bg-white rounded-lg shadow-lg border border-gray-200 py-1 z-20">
              <Link
                href={`/plantilla/${jugador.id}`}
                className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
              >
                <Eye className="h-4 w-4" />
                Ver ficha
              </Link>
              <button
                onClick={() => { onEdit(); setMenuOpen(false) }}
                className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 w-full"
              >
                <Edit className="h-4 w-4" />
                Editar
              </button>
              <button
                onClick={() => { onChangeEstado(); setMenuOpen(false) }}
                className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 w-full"
              >
                <UserCog className="h-4 w-4" />
                Cambiar estado
              </button>
              {onPromover && (
                <button
                  onClick={() => { onPromover(); setMenuOpen(false) }}
                  className="flex items-center gap-2 px-4 py-2 text-sm text-emerald-700 hover:bg-emerald-50 w-full"
                >
                  <ArrowUpCircle className="h-4 w-4" />
                  Promover a plantilla
                </button>
              )}
              <button
                onClick={() => { onDelete(); setMenuOpen(false) }}
                className="flex items-center gap-2 px-4 py-2 text-sm text-red-600 hover:bg-red-50 w-full"
              >
                <Trash2 className="h-4 w-4" />
                Eliminar
              </button>
            </div>
          )}
          </div>
        </div>
        <div className="flex items-start gap-3 mt-2">
          <div className="relative shrink-0">
            <PlayerAvatar player={jugador} size="lg" />
            {jugador.dorsal && (
              <span className="absolute -bottom-1 -right-1 bg-gray-900 text-white text-xs font-bold px-1.5 py-0.5 rounded">
                {jugador.dorsal}
              </span>
            )}
          </div>
          <div className="flex-1 flex items-center gap-2 flex-wrap">
            <PosicionBadge posicion={jugador.posicion_principal} />
            {pos && <span className="text-xs text-gray-500">{pos.nombre}</span>}
            {extraPlantilla && (
              <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium ${TIPO_JUGADOR_COLORS[tipo]}`}>
                {TIPO_JUGADOR_LABELS[tipo]}
              </span>
            )}
            {extraPlantilla && ficha !== 'completa' && (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-gray-100 text-gray-600">
                {FICHA_ESTADO_LABELS[ficha]}
              </span>
            )}
            <PlayerStatusBadges
              estado={jugador.estado}
              disponibilidad={jugador.disponibilidad}
              nivelCarga={cargaData?.nivel_carga}
              tarjetasAmarillas={amarillas}
              tarjetasRojas={rojas}
            />
            {isCrossTeam && jugador.equipos && (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium border border-dashed border-gray-400 text-gray-600 bg-gray-100">
                {jugador.equipos.nombre}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Motivo si no está disponible */}
      {isNoDisponible && (jugador.motivo_baja || jugador.fecha_vuelta_estimada) && (
        <div className="mb-3">
          {jugador.motivo_baja && (
            <p className="text-xs text-gray-500">{jugador.motivo_baja}</p>
          )}
          {jugador.fecha_vuelta_estimada && (
            <p className="text-xs text-gray-400 mt-0.5">
              Vuelta: {new Date(jugador.fecha_vuelta_estimada).toLocaleDateString('es-ES')}
            </p>
          )}
        </div>
      )}

      {/* Resumen de rendimiento */}
      <div className="flex items-center justify-between py-2 border-t border-gray-100 text-xs">
        <div className="flex items-center gap-3">
          <div>
            <span className="font-semibold text-gray-900">{resumen?.minutos_totales ?? 0}</span>
            <span className="text-gray-500 ml-1">min</span>
          </div>
          {(resumen?.goles ?? 0) > 0 && (
            <div>
              <span className="font-semibold text-gray-900">{resumen?.goles}</span>
              <span className="text-gray-500 ml-1">G</span>
            </div>
          )}
          {(resumen?.asistencias ?? 0) > 0 && (
            <div>
              <span className="font-semibold text-gray-900">{resumen?.asistencias}</span>
              <span className="text-gray-500 ml-1">A</span>
            </div>
          )}
        </div>
        <FormGuide racha={resumen?.racha ?? []} />
      </div>

      {/* Stats */}
      <div className="grid grid-cols-4 gap-2 text-center">
        <div>
          <div className="text-lg font-bold text-gray-900">{jugador.nivel_tecnico}</div>
          <div className="text-xs text-gray-500">TEC</div>
        </div>
        <div>
          <div className="text-lg font-bold text-gray-900">{jugador.nivel_tactico}</div>
          <div className="text-xs text-gray-500">TAC</div>
        </div>
        <div>
          <div className="text-lg font-bold text-gray-900">{jugador.nivel_fisico}</div>
          <div className="text-xs text-gray-500">FIS</div>
        </div>
        <div>
          <div className="text-lg font-bold text-gray-900">{jugador.nivel_mental}</div>
          <div className="text-xs text-gray-500">MEN</div>
        </div>
      </div>

      {/* Footer info */}
      <div className="flex items-center justify-between mt-3 pt-3 border-t border-gray-100 text-xs text-gray-500">
        {jugador.edad && <span>{jugador.edad} años</span>}
        {jugador.nivel_global && (
          <span className="font-medium text-primary">
            Media: {jugador.nivel_global}
          </span>
        )}
      </div>
    </div>
  )
}

// Modal de cambio de estado
function EstadoModal({
  jugador,
  onClose,
  onSave,
}: {
  jugador: Jugador
  onClose: () => void
  onSave: (estado: string, motivo?: string, fechaVuelta?: string) => void
}) {
  const [estado, setEstado] = useState(jugador.estado)
  const [motivo, setMotivo] = useState(jugador.motivo_baja || '')
  const [fechaVuelta, setFechaVuelta] = useState(jugador.fecha_vuelta_estimada || '')

  const estados = Object.entries(ESTADOS_JUGADOR)
    .filter(([value]) => !['lesionado', 'en_recuperacion', 'enfermo', 'baja'].includes(value))
    .map(([value, config]) => ({
      value,
      ...config,
    }))

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center max-md:items-end z-50" onClick={onClose}>
      <div className="bg-white rounded-xl p-6 w-full max-w-md max-md:max-w-none max-md:rounded-b-none max-md:max-h-[92dvh] max-md:overflow-y-auto max-md:pb-[calc(1.5rem+env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-lg font-semibold mb-4">
          Cambiar estado de {jugador.nombre}
        </h3>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Estado</label>
            <div className="grid grid-cols-2 gap-2">
              {estados.map((e) => (
                <button
                  key={e.value}
                  onClick={() => setEstado(e.value as any)}
                  className={`p-2 max-md:min-h-12 rounded-lg border text-sm font-medium transition-all ${
                    estado === e.value
                      ? 'border-2 shadow-sm'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                  style={{
                    borderColor: estado === e.value ? e.color : undefined,
                    backgroundColor: estado === e.value ? `${e.color}10` : undefined,
                  }}
                >
                  {e.nombre}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-gray-500">
              Una baja solo existe con una lesión en enfermería: fuera, margen o con el grupo. Sin eso, el jugador está disponible.
            </p>
          </div>

          {estado !== 'activo' && (
            <>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Motivo (opcional)
                </label>
                <input
                  type="text"
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  placeholder="Ej: Rotura fibrilar gemelo derecho"
                  className="w-full px-3 py-2 max-md:min-h-12 max-md:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Fecha vuelta estimada (opcional)
                </label>
                <input
                  type="date"
                  value={fechaVuelta}
                  onChange={(e) => setFechaVuelta(e.target.value)}
                  className="w-full px-3 py-2 max-md:min-h-12 max-md:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent outline-none"
                />
              </div>
            </>
          )}
        </div>

        <div className="flex justify-end gap-3 mt-6">
          <button
            onClick={onClose}
            className="px-4 py-2 max-md:min-h-12 text-gray-700 hover:bg-gray-100 rounded-lg"
          >
            Cancelar
          </button>
          <button
            onClick={() => onSave(estado, motivo || undefined, fechaVuelta || undefined)}
            className="px-4 py-2 max-md:min-h-12 bg-primary text-white rounded-lg hover:bg-primary/90"
          >
            Guardar
          </button>
        </div>
      </div>
    </div>
  )
}

// Modal de nueva temporada
function NuevaTemporadaModal({
  equipoNombre,
  jugadoresPlantilla,
  onClose,
  onConfirm,
}: {
  equipoNombre: string
  jugadoresPlantilla: Jugador[]
  onClose: () => void
  onConfirm: (temporada: string, jugadoresContinuan: string[]) => Promise<void>
}) {
  const [temporada, setTemporada] = useState('')
  const [seleccionados, setSeleccionados] = useState<Set<string>>(
    () => new Set(jugadoresPlantilla.map((j) => j.id))
  )
  const [saving, setSaving] = useState(false)

  const toggle = (id: string) => {
    setSeleccionados((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleConfirm = async () => {
    if (!temporada.trim()) return
    setSaving(true)
    try {
      await onConfirm(temporada.trim(), Array.from(seleccionados))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center max-md:items-end z-50 p-4 max-md:p-0" onClick={onClose}>
      <div className="bg-white rounded-xl p-6 w-full max-w-lg max-h-[85vh] max-md:max-h-[92dvh] max-md:max-w-none max-md:rounded-b-none max-md:pb-[calc(1.5rem+env(safe-area-inset-bottom))] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-lg font-semibold mb-1">Nueva temporada de {equipoNombre}</h3>
        <p className="text-sm text-gray-500 mb-4">
          Se crea un equipo nuevo para la temporada indicada. Los jugadores que marques como
          &ldquo;continúan&rdquo; se mueven al equipo nuevo con toda su ficha e historial intactos;
          el resto se queda en el equipo de esta temporada, que pasa a quedar archivado.
        </p>

        <div className="mb-4">
          <label className="block text-sm font-medium text-gray-700 mb-1">Temporada nueva</label>
          <input
            type="text"
            value={temporada}
            onChange={(e) => setTemporada(e.target.value)}
            placeholder="Ej: 2026/2027"
            className="w-full px-3 py-2 max-md:min-h-12 max-md:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent outline-none"
            autoFocus
          />
        </div>

        <div className="mb-2 flex items-center justify-between">
          <label className="block text-sm font-medium text-gray-700">
            Jugadores que continúan ({seleccionados.size}/{jugadoresPlantilla.length})
          </label>
          <button
            type="button"
            onClick={() =>
              setSeleccionados(
                seleccionados.size === jugadoresPlantilla.length
                  ? new Set()
                  : new Set(jugadoresPlantilla.map((j) => j.id))
              )
            }
            className="text-xs text-primary hover:underline max-md:min-h-11 max-md:px-2"
          >
            {seleccionados.size === jugadoresPlantilla.length ? 'Ninguno' : 'Todos'}
          </button>
        </div>

        <div className="border border-gray-200 rounded-lg divide-y divide-gray-100 mb-6">
          {jugadoresPlantilla.length === 0 && (
            <p className="text-sm text-gray-500 p-3">Este equipo no tiene jugadores en plantilla.</p>
          )}
          {jugadoresPlantilla.map((j) => (
            <label key={j.id} className="flex items-center gap-3 px-3 py-2 max-md:min-h-12 cursor-pointer hover:bg-gray-50">
              <input
                type="checkbox"
                checked={seleccionados.has(j.id)}
                onChange={() => toggle(j.id)}
                className="w-5 h-5 rounded border-gray-300 text-primary focus:ring-primary"
              />
              <span className="text-xs tabular-nums text-gray-400 w-9 shrink-0">{j.posicion_principal}</span>
              <span className="text-sm text-gray-900">
                {j.apodo || `${j.nombre} ${j.apellidos}`}
              </span>
            </label>
          ))}
        </div>

        <div className="flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 max-md:min-h-12 text-gray-700 hover:bg-gray-100 rounded-lg">
            Cancelar
          </button>
          <button
            onClick={handleConfirm}
            disabled={saving || !temporada.trim()}
            className="inline-flex items-center gap-2 px-4 py-2 max-md:min-h-12 bg-primary text-white rounded-lg hover:bg-primary/90 disabled:opacity-50"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Crear nueva temporada
          </button>
        </div>
      </div>
    </div>
  )
}

export default function PlantillaPage() {
  const router = useRouter()
  const { equipos, equipoActivo, setEquipoActivo, loadEquipos, isLoading: equiposLoading } = useEquipoStore()
  const user = useAuthStore((s) => s.user)
  // El selector global del menú lateral no se muestra a la directiva; ahí se conserva uno compacto.
  const esAdminClub = isClubAdminRole(user?.rol) || isSuperadminRole(user?.rol)
  // El entrenador crea solo en su equipo; la directiva crea en cualquier equipo desde Gestión → Jugadores.
  const hrefNuevoJugador = esAdminClub ? '/gestion?tab=jugadores' : '/plantilla/nuevo'
  const etiquetaNuevoJugador = esAdminClub ? 'Crear en Gestión' : 'Nuevo jugador'
  const mostrarSelectorEquipo = equipos.length > 1 && esAdminClub
  const [masOpen, setMasOpen] = useState(false)

  // Búsqueda instantánea (sin filtros de posición/estado — la plantilla es pequeña, no hace falta)
  const [busqueda, setBusqueda] = useState('')

  // Modal estado
  const [estadoModal, setEstadoModal] = useState<Jugador | null>(null)
  const [showNuevaTemporada, setShowNuevaTemporada] = useState(false)

  // Cargar equipos al montar
  useEffect(() => {
    loadEquipos()
  }, [loadEquipos])

  const equipoId = equipoActivo?.id

  // SWR para jugadores
  const { data: jugadoresResponse, isLoading: loading, error: swrError } = useSWR<{ data: Jugador[]; total: number }>(
    apiKey('/jugadores', { equipo_id: equipoId }, ['equipo_id'])
  )

  // SWR para carga (tarjetas + nivel de carga)
  const { data: cargaResponse } = useSWR<CargaEquipoResponse>(
    equipoId ? `/carga/equipo/${equipoId}` : null
  )

  // Build lookup: jugador_id → CargaJugador
  const cargaMap = useMemo(() => {
    const map: Record<string, CargaJugador> = {}
    for (const c of cargaResponse?.data || []) {
      map[c.jugador_id] = c
    }
    return map
  }, [cargaResponse])

  // SWR para resumen de convocatorias (minutos, goles, tarjetas, racha)
  const { data: resumenResponse } = useSWR<{ data: JugadorResumenConvocatorias[] }>(
    equipoId ? `/convocatorias/equipo/${equipoId}/resumen` : null,
    () => convocatoriasApi.resumenEquipo(equipoId!)
  )

  const resumenMap = useMemo(() => {
    const map: Record<string, JugadorResumenConvocatorias> = {}
    for (const r of resumenResponse?.data || []) {
      map[r.jugador_id] = r
    }
    return map
  }, [resumenResponse])

  const { data: wellnessResponse } = useSWR<{ data: WellnessAggregates[] }>(
    equipoId ? `/wellness/equipo/${equipoId}` : null
  )

  const wellnessMap = useMemo(() => {
    const map: Record<string, WellnessAggregates> = {}
    for (const w of wellnessResponse?.data || []) {
      map[w.jugador_id] = w
    }
    return map
  }, [wellnessResponse])

  const { data: competiciones } = useSWR<{ data: { id: string }[] }>(
    equipoId ? apiKey('/rfef/competiciones', { equipo_id: equipoId }, ['equipo_id']) : null,
    () => rfefApi.listCompeticiones({ equipo_id: equipoId! })
  )

  const competicionIds = useMemo(
    () => (competiciones?.data || []).map((c) => c.id).sort(),
    [competiciones]
  )

  const { data: sancionMap } = useSWR<Record<string, SancionOficial> | null>(
    competicionIds.length ? ['plantilla-sancion', ...competicionIds] : null,
    async () => {
      const listas = await Promise.all(
        competicionIds.map((id) =>
          rfefApi.getMiEquipoTarjetas(id).then((res) => res.jugadores).catch(() => null)
        )
      )
      const validas = listas.filter((lista): lista is NonNullable<typeof lista> => lista !== null)
      if (validas.length === 0) return null
      return fusionarSanciones(validas)
    }
  )

  const jugadores = jugadoresResponse?.data || []
  // Con datos en caché se siguen mostrando: el error solo tapa la lista si no hay nada.
  const error = swrError && !jugadoresResponse ? 'Error al cargar la plantilla' : null

  const busquedaLower = busqueda.trim().toLowerCase()

  // Plantilla solo muestra tipo_jugador = 'plantilla'. Filial, prueba e invitados
  // siguen en la base de datos (Base del club, sesiones históricas).
  const plantillaOficial = useMemo(
    () => soloPlantilla(jugadores).sort(compareJugadoresPorPosicion),
    [jugadores],
  )

  const jugadoresTab = useMemo(
    () => filtrarPorBusqueda(plantillaOficial, busqueda),
    [plantillaOficial, busqueda],
  )

  const contadores = useMemo(
    () => (jugadoresResponse ? contadoresPlantilla(jugadores) : null),
    [jugadores, jugadoresResponse],
  )

  const invalidateJugadores = () => {
    mutate((key: string) => typeof key === 'string' && key.includes('/jugadores'))
  }

  const handleDelete = async (id: string) => {
    if (!confirm('¿Estás seguro de que quieres eliminar este jugador?')) return

    try {
      await jugadoresApi.delete(id)
      invalidateJugadores()
      toast.success('Jugador eliminado')
    } catch (err: any) {
      console.error('Error deleting jugador:', err)
      toast.error(err?.message || 'Error al eliminar el jugador')
    }
  }

  const handleChangeEstado = async (estado: string, motivo?: string, fechaVuelta?: string) => {
    if (!estadoModal) return

    try {
      await jugadoresApi.updateEstado(estadoModal.id, estado, motivo, fechaVuelta)
      setEstadoModal(null)
      invalidateJugadores()
      toast.success('Estado actualizado')
    } catch (err: any) {
      console.error('Error updating estado:', err)
      toast.error(err?.message || 'Error al cambiar el estado')
    }
  }

  const handleNuevaTemporada = async (temporada: string, jugadoresContinuan: string[]) => {
    if (!equipoActivo) return
    try {
      const result = await equiposApi.nuevaTemporada(equipoActivo.id, {
        temporada,
        jugadores_continuan: jugadoresContinuan,
      })
      setShowNuevaTemporada(false)
      toast.success(`Temporada ${temporada} creada — ${result.jugadores_movidos} jugador(es) continúan`)
      await loadEquipos()
      setEquipoActivo(result.equipo_nuevo)
    } catch (err: any) {
      toast.error(err?.message || 'Error al crear la nueva temporada')
    }
  }

  // Si no hay equipos cargados, mostrar loading o error
  if (equiposLoading) {
    return <CardGridSkeleton />
  }

  if (equipos.length === 0) {
    return (
      <div className="text-center py-12">
        <Users className="h-12 w-12 text-gray-400 mx-auto mb-4" />
        <h2 className="text-lg font-medium text-gray-900 mb-2">No hay equipos</h2>
        <p className="text-gray-500">Contacta con el administrador para crear equipos</p>
      </div>
    )
  }

  return (
    <div className="space-y-10 max-md:pantalla-movil max-md:space-y-4">
      {/* Cabecera en una sola fila: título, contadores, buscador y acciones */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 max-md:gap-x-3">
        <div className="min-w-0 max-md:flex-1">
          <h1 className="text-xl font-bold tracking-tight max-md:sr-only">Plantilla</h1>
          {mostrarSelectorEquipo && (
            <select
              aria-label="Equipo"
              value={equipoActivo?.id ?? ''}
              onChange={(e) => {
                const eq = equipos.find((x) => x.id === e.target.value)
                if (eq) setEquipoActivo(eq)
              }}
              className="mt-0.5 max-w-full rounded-[var(--radius)] border border-border bg-card px-2 py-0.5 text-xs"
            >
              {equipos.map((eq) => (
                <option key={eq.id} value={eq.id}>
                  {eq.nombre}
                  {eq.categoria ? ` (${eq.categoria})` : ''}
                </option>
              ))}
            </select>
          )}
        </div>
        {contadores && (
          <>
            <p className="text-xs tabular-nums text-muted-foreground md:hidden" aria-label="Resumen de la plantilla">
              {contadores.total} jugadores · {contadores.disponibles} disponibles
            </p>
            <p className="text-xs tabular-nums text-muted-foreground max-md:hidden" aria-label="Resumen de la plantilla">
              {contadores.total} jugadores · {contadores.disponibles} disponibles · {contadores.porZona.porteria || 0} porteros ·{' '}
              {contadores.porZona.defensa || 0} defensas · {contadores.porZona.mediocampo || 0} medios ·{' '}
              {contadores.porZona.ataque || 0} delanteros
            </p>
          </>
        )}
        <div className="relative ml-auto w-full min-w-0 max-md:order-last sm:w-56 max-md:sm:w-full">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar jugador..."
            aria-label="Buscar jugador"
            className="h-10 w-full rounded-[var(--radius)] border border-border bg-card pl-9 pr-3 text-sm outline-none focus:border-transparent focus:ring-2 focus:ring-primary max-md:h-12 max-md:text-base"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 max-md:flex-none">
          <Link
            href="/base-club"
            className="max-md:hidden inline-flex h-10 items-center gap-2 rounded-[var(--radius)] border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-sunken"
          >
            <Building2 className="h-4 w-4" />
            Base del club
          </Link>
          <Link
            href={hrefNuevoJugador}
            className={`max-md:hidden inline-flex h-10 items-center gap-2 rounded-[var(--radius)] bg-primary px-3 text-sm font-medium text-white transition-colors hover:bg-primary/90 ${!equipoActivo ? 'pointer-events-none opacity-50' : ''}`}
          >
            <Plus className="h-4 w-4" />
            {etiquetaNuevoJugador}
          </Link>
          <div className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={masOpen}
              aria-label="Más acciones"
              onClick={() => setMasOpen((v) => !v)}
              className="inline-flex h-10 w-9 items-center justify-center rounded-[var(--radius)] border border-border bg-card text-foreground hover:bg-sunken max-md:h-12 max-md:w-12"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
            {masOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setMasOpen(false)} aria-hidden="true" />
                <div role="menu" className="cal-linea absolute right-0 top-full z-20 mt-1 w-56 bg-card py-1">
                  <Link
                    role="menuitem"
                    href="/base-club"
                    onClick={() => setMasOpen(false)}
                    className="flex h-12 w-full items-center gap-2 px-3 text-left text-sm hover:bg-sunken md:hidden"
                  >
                    <Building2 className="h-4 w-4" />
                    Base del club
                  </Link>
                  <button
                    role="menuitem"
                    type="button"
                    disabled={!equipoActivo}
                    onClick={() => {
                      setMasOpen(false)
                      setShowNuevaTemporada(true)
                    }}
                    className="flex h-10 w-full items-center gap-2 px-3 text-left text-sm hover:bg-sunken disabled:opacity-50 max-md:h-12"
                  >
                    <CalendarPlus className="h-4 w-4" />
                    Nueva temporada
                  </button>
                  {(isClubAdminRole(user?.rol) || isSuperadminRole(user?.rol)) && (
                    <Link
                      role="menuitem"
                      href="/gestion"
                      onClick={() => setMasOpen(false)}
                      className="flex h-10 w-full items-center gap-2 px-3 text-left text-sm hover:bg-sunken"
                    >
                      <Users className="h-4 w-4" />
                      Crear o gestionar equipos
                    </Link>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Lista de jugadores */}
      {loading ? (
        <div className="space-y-2" role="status" aria-label="Cargando plantilla">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="h-[72px] animate-pulse rounded-[var(--radius)] border border-border bg-sunken" />
          ))}
        </div>
      ) : error ? (
        <div className="text-center py-12">
          <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
          <p className="text-red-600 mb-4">{error}</p>
          <button
            onClick={invalidateJugadores}
            className="inline-flex min-h-11 items-center px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90"
          >
            Reintentar
          </button>
        </div>
      ) : jugadoresTab.length === 0 ? (
        <EmptyState
          icon={<Users className="h-12 w-12" />}
          title="No hay jugadores"
          description={
            busquedaLower
              ? 'No se encontraron jugadores con ese nombre'
              : 'Comienza agregando jugadores a tu plantilla'
          }
          action={
            !busquedaLower ? (
              <Link
                href={hrefNuevoJugador}
                className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90"
              >
                <Plus className="h-4 w-4" />
                {etiquetaNuevoJugador}
              </Link>
            ) : undefined
          }
        />
      ) : (
        <PorAspecto
          cal={
            <>
              <div className="hidden md:block">
                <PlantillaTablaCal
              jugadores={jugadoresTab}
              resumenMap={resumenMap}
              cargaMap={cargaMap}
              wellnessMap={wellnessMap}
              sancionMap={sancionMap ?? null}
              onEdit={(j) => router.push(`/plantilla/${j.id}?edit=true`)}
              onDelete={(j) => handleDelete(j.id)}
              onChangeEstado={(j) => setEstadoModal(j)}
            />
              </div>
              <div className="md:hidden">
                <PlantillaListaMovil
                  jugadores={jugadoresTab}
                  resumenMap={resumenMap}
                  cargaMap={cargaMap}
                  wellnessMap={wellnessMap}
                  sancionMap={sancionMap ?? null}
                  onEdit={(j) => router.push(`/plantilla/${j.id}?edit=true`)}
                  onDelete={(j) => handleDelete(j.id)}
                  onChangeEstado={(j) => setEstadoModal(j)}
                />
              </div>
            </>
          }
          resto={
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 gap-3 animate-fade-in">
          {jugadoresTab.map((jugador) => (
            <JugadorCard
              key={jugador.id}
              jugador={jugador}
              onEdit={() => router.push(`/plantilla/${jugador.id}?edit=true`)}
              onDelete={() => handleDelete(jugador.id)}
              onChangeEstado={() => setEstadoModal(jugador)}
              cargaData={cargaMap[jugador.id]}
              resumen={resumenMap[jugador.id]}
            />
          ))}
        </div>
          }
        />
      )}

      {/* Acción principal al alcance del pulgar (solo móvil) */}
      {!loading && !error && (
        <div className="acciones-fijas md:hidden">
          <Link
            href={hrefNuevoJugador}
            className={`inline-flex items-center justify-center gap-2 rounded-[var(--radius)] bg-primary px-4 text-base font-semibold text-white ${!equipoActivo ? 'pointer-events-none opacity-50' : ''}`}
          >
            <Plus className="h-5 w-5" />
            {etiquetaNuevoJugador}
          </Link>
        </div>
      )}

      {/* Modal de estado */}
      {estadoModal && (
        <EstadoModal
          jugador={estadoModal}
          onClose={() => setEstadoModal(null)}
          onSave={handleChangeEstado}
        />
      )}

      {showNuevaTemporada && equipoActivo && (
        <NuevaTemporadaModal
          equipoNombre={equipoActivo.nombre}
          jugadoresPlantilla={plantillaOficial}
          onClose={() => setShowNuevaTemporada(false)}
          onConfirm={handleNuevaTemporada}
        />
      )}
    </div>
  )
}

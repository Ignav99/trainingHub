'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  List,
  Loader2,
  Clock,
  Target,
  X
} from 'lucide-react'
import { Sesion } from '@/types'
import { sesionesApi } from '@/lib/api/sesiones'
import { uniqueById } from '@/lib/uniqueById'
import {
  format,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  isSameMonth,
  isSameDay,
  addMonths,
  subMonths,
  parseISO,
  isToday
} from 'date-fns'
import { es } from 'date-fns/locale'
import { Estado } from '@/components/ui/estado'
import { MD_COLOR, estadoDe } from '@/components/sesiones/SesionesTablaCal'
import { continueHref } from '@/lib/sesionBorrador'

// Colores de Match Day
const matchDayColors: Record<string, { bg: string; border: string; text: string }> = {
  'MD+1': { bg: 'bg-green-100', border: 'border-green-400', text: 'text-green-800' },
  'MD+2': { bg: 'bg-green-50', border: 'border-green-300', text: 'text-green-700' },
  'MD-4': { bg: 'bg-red-100', border: 'border-red-400', text: 'text-red-800' },
  'MD-3': { bg: 'bg-orange-100', border: 'border-orange-400', text: 'text-orange-800' },
  'MD-2': { bg: 'bg-blue-100', border: 'border-blue-400', text: 'text-blue-800' },
  'MD-1': { bg: 'bg-purple-100', border: 'border-purple-400', text: 'text-purple-800' },
  'MD': { bg: 'bg-gray-900', border: 'border-gray-900', text: 'text-white' },
}

// Card de sesión en el calendario
function SesionCard({ sesion, onClick }: { sesion: Sesion; onClick: () => void }) {
  const colors = matchDayColors[sesion.match_day] || { bg: 'bg-gray-100', border: 'border-gray-300', text: 'text-gray-800' }

  return (
    <button
      onClick={onClick}
      className={`w-full text-left p-1.5 rounded border-l-2 ${colors.bg} ${colors.border} hover:opacity-80 transition-opacity`}
    >
      <div className={`text-xs font-bold ${colors.text}`}>
        {sesion.match_day}
      </div>
      <div className="text-xs text-gray-700 truncate">
        {sesion.titulo || 'Sin título'}
      </div>
    </button>
  )
}

// Modal de detalle de sesión
function SesionDetailModal({
  sesion,
  onClose
}: {
  sesion: Sesion | null
  onClose: () => void
}) {
  if (!sesion) return null

  const colors = matchDayColors[sesion.match_day] || { bg: 'bg-gray-100', border: 'border-gray-300', text: 'text-gray-800' }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl max-w-md w-full">
        {/* Header */}
        <div className={`${colors.bg} p-4 rounded-t-xl flex items-center justify-between`}>
          <div>
            <span className={`text-sm font-bold ${colors.text}`}>{sesion.match_day}</span>
            <h3 className="text-lg font-semibold text-gray-900 mt-1">
              {sesion.titulo || 'Sesión sin título'}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 hover:bg-black/10 rounded-full transition-colors"
          >
            <X className="h-5 w-5 text-gray-700" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-4">
          <div className="flex items-center gap-3 text-sm text-gray-600">
            <Clock className="h-4 w-4" />
            <span>
              {format(parseISO(sesion.fecha), "EEEE d 'de' MMMM, yyyy", { locale: es })}
              {sesion.duracion_total && ` • ${sesion.duracion_total} min`}
            </span>
          </div>

          {sesion.objetivo_principal && (
            <div className="flex items-start gap-3 text-sm">
              <Target className="h-4 w-4 text-gray-400 mt-0.5" />
              <div>
                <span className="text-gray-500">Objetivo:</span>
                <p className="text-gray-900">{sesion.objetivo_principal}</p>
              </div>
            </div>
          )}

          {/* Estado */}
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-500">Estado:</span>
            <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
              sesion.estado === 'completada' ? 'bg-green-100 text-green-700' :
              sesion.estado === 'planificada' ? 'bg-blue-100 text-blue-700' :
              sesion.estado === 'cancelada' ? 'bg-red-100 text-red-700' :
              'bg-gray-100 text-gray-700'
            }`}>
              {sesion.estado === 'completada' ? 'Completada' :
               sesion.estado === 'planificada' ? 'Planificada' :
               sesion.estado === 'cancelada' ? 'Cancelada' : 'Borrador'}
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-gray-50 rounded-b-xl flex gap-3">
          <Link
            href={`/sesiones/${sesion.id}`}
            className="flex-1 px-4 py-2 bg-primary text-white text-center rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors"
          >
            Ver detalles
          </Link>
          <button
            onClick={onClose}
            className="px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-100 transition-colors"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  )
}

export default function CalendarioSesionesPage() {
  const [currentMonth, setCurrentMonth] = useState(new Date())
  const [sesiones, setSesiones] = useState<Sesion[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedSesion, setSelectedSesion] = useState<Sesion | null>(null)

  // Cargar sesiones del mes actual
  useEffect(() => {
    loadSesiones()
  }, [currentMonth])

  const loadSesiones = async () => {
    setLoading(true)
    try {
      const start = startOfMonth(currentMonth)
      const end = endOfMonth(currentMonth)

      const response = await sesionesApi.list({
        fecha_desde: format(start, 'yyyy-MM-dd'),
        fecha_hasta: format(end, 'yyyy-MM-dd'),
        limit: 100, // Obtener todas las del mes
      })

      setSesiones(uniqueById(response.data || []))
    } catch (err) {
      console.error('Error loading sesiones:', err)
    } finally {
      setLoading(false)
    }
  }

  // Generar días del calendario
  const calendarDays = useMemo(() => {
    const monthStart = startOfMonth(currentMonth)
    const monthEnd = endOfMonth(currentMonth)
    const calendarStart = startOfWeek(monthStart, { weekStartsOn: 1 }) // Lunes
    const calendarEnd = endOfWeek(monthEnd, { weekStartsOn: 1 })

    return eachDayOfInterval({ start: calendarStart, end: calendarEnd })
  }, [currentMonth])

  // Agrupar sesiones por fecha
  const sesionesByDate = useMemo(() => {
    const map = new Map<string, Sesion[]>()
    sesiones.forEach(sesion => {
      const dateKey = format(parseISO(sesion.fecha), 'yyyy-MM-dd')
      const existing = map.get(dateKey) || []
      map.set(dateKey, [...existing, sesion])
    })
    return map
  }, [sesiones])

  const goToPreviousMonth = () => setCurrentMonth(subMonths(currentMonth, 1))
  const goToNextMonth = () => setCurrentMonth(addMonths(currentMonth, 1))
  const goToToday = () => setCurrentMonth(new Date())

  const weekDays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

  // Móvil: día elegido en la rejilla; debajo, su agenda.
  const [diaMovil, setDiaMovil] = useState<string | null>(null)
  const diaElegido = useMemo(() => {
    if (diaMovil && isSameMonth(parseISO(diaMovil), currentMonth)) return diaMovil
    const hoy = new Date()
    if (isSameMonth(hoy, currentMonth)) return format(hoy, 'yyyy-MM-dd')
    const primero = Array.from(sesionesByDate.keys()).sort().find((k) => isSameMonth(parseISO(k), currentMonth))
    return primero || format(startOfMonth(currentMonth), 'yyyy-MM-dd')
  }, [diaMovil, currentMonth, sesionesByDate])
  const agendaMovil = sesionesByDate.get(diaElegido) || []

  return (
    <div className="space-y-6 max-md:space-y-3 max-md:pb-16">
      {/* ===== Móvil: rejilla compacta con puntos + agenda del día ===== */}
      <div className="space-y-3 md:hidden">
        <div className="flex items-center gap-1">
          <button type="button" onClick={goToPreviousMonth} aria-label="Mes anterior" className="objetivo-44 rounded-[var(--radius)]">
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <h2 className="min-w-0 flex-1 truncate text-center text-lg font-semibold capitalize">
            {format(currentMonth, 'MMMM yyyy', { locale: es })}
          </h2>
          <button type="button" onClick={goToNextMonth} aria-label="Mes siguiente" className="objetivo-44 rounded-[var(--radius)]">
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => { goToToday(); setDiaMovil(format(new Date(), 'yyyy-MM-dd')) }}
            className="inline-flex min-h-11 items-center rounded-[var(--radius)] border border-border px-3 text-sm font-semibold"
          >
            Hoy
          </button>
          <Link href="/sesiones" aria-label="Vista lista" className="objetivo-44 rounded-[var(--radius)] border border-border">
            <List className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>

        <div className="cal-linea bg-card p-1">
          <div className="grid grid-cols-7 text-center text-xs font-semibold text-muted-foreground">
            {weekDays.map((d) => (
              <div key={d} className="py-1.5">{d.charAt(0)}</div>
            ))}
          </div>
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Cargando" />
            </div>
          ) : (
            <div className="grid grid-cols-7">
              {calendarDays.map((day) => {
                const clave = format(day, 'yyyy-MM-dd')
                const del = sesionesByDate.get(clave) || []
                const delMes = isSameMonth(day, currentMonth)
                const elegido = clave === diaElegido
                return (
                  <button
                    key={clave}
                    type="button"
                    disabled={!delMes}
                    onClick={() => setDiaMovil(clave)}
                    aria-pressed={elegido}
                    aria-label={`${format(day, "EEEE d 'de' MMMM", { locale: es })}${del.length ? `, ${del.length} sesión${del.length > 1 ? 'es' : ''}` : ''}`}
                    className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-[var(--radius)] transition-colors active:scale-[.97] ${
                      elegido ? 'bg-primary text-primary-foreground' : delMes ? 'text-foreground' : 'text-muted-foreground/40'
                    }`}
                  >
                    <span className={`text-sm tabular-nums ${isToday(day) && !elegido ? 'font-bold text-primary underline underline-offset-4' : 'font-medium'}`}>
                      {format(day, 'd')}
                    </span>
                    <span className="flex h-1.5 items-center gap-0.5" aria-hidden="true">
                      {del.slice(0, 3).map((s) => (
                        <span key={s.id} className={`h-1.5 w-1.5 ${elegido ? 'bg-primary-foreground' : MD_COLOR[s.match_day] || 'bg-muted-foreground'}`} />
                      ))}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <section aria-label="Agenda del día" className="space-y-2">
          <h3 className="cal-rotulo text-muted-foreground first-letter:uppercase">
            {format(parseISO(diaElegido), "EEEE d 'de' MMMM", { locale: es })}
          </h3>
          {agendaMovil.length === 0 ? (
            <p className="rounded-[var(--radius)] border border-dashed border-border px-4 py-5 text-center text-sm text-muted-foreground">
              Sin sesiones este día.
            </p>
          ) : (
            <ul className="space-y-2">
              {agendaMovil.map((s) => {
                const est = estadoDe(s)
                return (
                  <li key={s.id}>
                    <Link href={continueHref(s.id, s.fase_notas, s.estado)} className="tarjeta-fila">
                      <span aria-hidden="true" className={`h-10 w-1 flex-none ${MD_COLOR[s.match_day] || 'bg-muted-foreground'}`} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 font-mono text-xs tabular-nums text-muted-foreground">
                          <span className="font-semibold text-foreground">{s.match_day}</span>
                          {s.hora ? <span>{s.hora.slice(0, 5)}</span> : null}
                          {s.duracion_total ? <span>{s.duracion_total} min</span> : null}
                        </span>
                        <span className="mt-0.5 block truncate text-sm font-semibold">{s.titulo || 'Sin título'}</span>
                      </span>
                      <Estado tipo={est.tipo} className="flex-none text-xs">{est.texto}</Estado>
                      <ChevronRight className="h-4 w-4 flex-none text-muted-foreground" aria-hidden="true" />
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <div className="acciones-fijas">
          <Link
            href={`/sesiones/nueva?fecha=${diaElegido}`}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius)] bg-primary px-4 text-sm font-semibold text-primary-foreground"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nueva sesión este día
          </Link>
        </div>
      </div>

      {/* ===== Tablet y escritorio: como siempre ===== */}
      <div className="space-y-6 max-md:hidden">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Calendario de Sesiones</h1>
          <p className="text-gray-500">
            Vista mensual de entrenamientos
          </p>
        </div>
        <div className="flex gap-3">
          <Link
            href="/sesiones"
            className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
          >
            <List className="h-4 w-4" />
            Vista Lista
          </Link>
          <Link
            href="/sesiones/nueva"
            className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors"
          >
            <Plus className="h-4 w-4" />
            Nueva Sesión
          </Link>
        </div>
      </div>

      {/* Navegación del calendario */}
      <div className="bg-white rounded-xl border border-gray-200 p-4">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <button
              onClick={goToPreviousMonth}
              className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              onClick={goToNextMonth}
              className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
            <h2 className="text-xl font-semibold text-gray-900 capitalize ml-2">
              {format(currentMonth, 'MMMM yyyy', { locale: es })}
            </h2>
          </div>
          <button
            onClick={goToToday}
            className="px-4 py-2 text-sm font-medium text-primary hover:bg-primary/5 rounded-lg transition-colors"
          >
            Hoy
          </button>
        </div>

        {/* Leyenda de Match Days */}
        <div className="flex flex-wrap gap-2 mb-4 pb-4 border-b border-gray-200">
          {Object.entries(matchDayColors).map(([md, colors]) => (
            <div key={md} className={`flex items-center gap-1.5 px-2 py-1 rounded ${colors.bg}`}>
              <span className={`text-xs font-bold ${colors.text}`}>{md}</span>
            </div>
          ))}
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : (
          <>
            {/* Header de días de la semana */}
            <div className="grid grid-cols-7 gap-px bg-gray-200 rounded-t-lg overflow-hidden">
              {weekDays.map((day) => (
                <div
                  key={day}
                  className="bg-gray-50 px-2 py-3 text-center text-sm font-medium text-gray-700"
                >
                  {day}
                </div>
              ))}
            </div>

            {/* Grid del calendario */}
            <div className="grid grid-cols-7 gap-px bg-gray-200 rounded-b-lg overflow-hidden">
              {calendarDays.map((day, index) => {
                const dateKey = format(day, 'yyyy-MM-dd')
                const daySesiones = sesionesByDate.get(dateKey) || []
                const isCurrentMonth = isSameMonth(day, currentMonth)
                const isCurrentDay = isToday(day)

                return (
                  <div
                    key={index}
                    className={`min-h-[100px] p-2 ${
                      isCurrentMonth ? 'bg-white' : 'bg-gray-50'
                    }`}
                  >
                    {/* Número del día */}
                    <div className={`flex items-center justify-center w-7 h-7 mb-1 rounded-full text-sm font-medium ${
                      isCurrentDay
                        ? 'bg-primary text-white'
                        : isCurrentMonth
                        ? 'text-gray-900'
                        : 'text-gray-400'
                    }`}>
                      {format(day, 'd')}
                    </div>

                    {/* Sesiones del día */}
                    <div className="space-y-1">
                      {daySesiones.slice(0, 2).map((sesion) => (
                        <SesionCard
                          key={sesion.id}
                          sesion={sesion}
                          onClick={() => setSelectedSesion(sesion)}
                        />
                      ))}
                      {daySesiones.length > 2 && (
                        <button
                          onClick={() => setSelectedSesion(daySesiones[0])}
                          className="w-full text-xs text-primary font-medium hover:underline"
                        >
                          +{daySesiones.length - 2} más
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>
      </div>

      {/* Modal de detalle */}
      <SesionDetailModal
        sesion={selectedSesion}
        onClose={() => setSelectedSesion(null)}
      />
    </div>
  )
}

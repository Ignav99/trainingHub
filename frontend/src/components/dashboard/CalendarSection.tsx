'use client'

import { Localia } from '@/components/ui/localia'
import { useMemo, useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import {
  Plus,
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FileText,
  Swords,
  X,
  Clock,
  Moon,
  MoreHorizontal,
  ClipboardList,
  ArrowRight,
  Download,
  Check,
} from 'lucide-react'
import { CalendarYearView } from '@/components/dashboard/calendar/CalendarYearView'
import { CalendarWeekView } from '@/components/dashboard/calendar/CalendarWeekView'
import type { CalendarDayCell, CalendarViewMode } from '@/lib/calendar/types'
import {
  CALENDAR_VIEW_LABELS,
  MONTH_NAMES_SHORT,
  startOfWeekMonday,
  addDays,
  buildMonthWeeks,
  dateToStr,
  isSameDay,
} from '@/lib/calendar/types'
import { formatSeasonLabel } from '@/lib/calendar/season'
import { exportCalendarPDF } from '@/lib/pdf/exportCalendarPDF'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { TeamCrest } from '@/components/ui/team-crest'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { useIsMobile } from '@/hooks/useMediaQuery'
import { useAppearance } from '@/lib/useAppearance'
import type { Sesion, Microciclo, Partido } from '@/types'
import { estadoDeMicrociclo } from '@/lib/microcicloEstado'
import { DiaCal, aspectoDia, FondoDia, NotaDiaCal, semanaDeHoy } from '@/components/dashboard/calendar/DiaCal'
import { BotonLeyendaCal } from '@/components/dashboard/calendar/LeyendaCal'
import { useEstiloCasa } from '@/components/dashboard/calendar/useEstiloCasa'
import { colorLocalia, colorMD, nombreSesion, solido } from '@/lib/calendarioColores'
import { useNumeroMicrociclo } from '@/lib/hooks/useNumeroMicrociclo'
import { etiquetaMC, rangoInicios } from '@/lib/microcicloNumero'
import type { DiaPersonal } from '@/lib/diaPersonal'

// ============ Match Day color palette ============
const MATCH_DAY_COLORS: Record<string, { border: string; bg: string; text: string; label: string }> = {
  'MD+1': { border: 'border-t-green-500', bg: 'bg-green-50', text: 'text-green-700', label: 'Recuperacion' },
  'MD+2': { border: 'border-t-lime-500', bg: 'bg-lime-50', text: 'text-lime-700', label: 'Regeneracion' },
  'MD-4': { border: 'border-t-red-500', bg: 'bg-red-50', text: 'text-red-700', label: 'Fuerza' },
  'MD-3': { border: 'border-t-orange-500', bg: 'bg-orange-50', text: 'text-orange-700', label: 'Resistencia' },
  'MD-2': { border: 'border-t-blue-500', bg: 'bg-blue-50', text: 'text-blue-700', label: 'Velocidad' },
  'MD-1': { border: 'border-t-purple-500', bg: 'bg-purple-50', text: 'text-purple-700', label: 'Activacion' },
  'MD':   { border: 'border-t-amber-500', bg: 'bg-amber-50', text: 'text-amber-700', label: 'PARTIDO' },
}

// ============ Microciclo estado colors ============
const MICRO_ESTADO_COLORS: Record<string, { badge: string; tab: string }> = {
  borrador:    { badge: 'border-gray-300 text-gray-600 bg-gray-50', tab: 'bg-gray-500' },
  planificado: { badge: 'border-blue-300 text-blue-600 bg-blue-50', tab: 'bg-blue-500' },
  en_curso:    { badge: 'border-emerald-300 text-emerald-600 bg-emerald-50', tab: 'bg-emerald-500' },
  completado:  { badge: 'border-violet-300 text-violet-600 bg-violet-50', tab: 'bg-violet-500' },
}

// ============ Weekly structure theory (Juanlu) ============
const WEEKLY_STRUCTURE: Record<string, string[]> = {
  standard: [
    'MD+1 Recuperacion',
    'MD-4 Fuerza',
    'MD-3 Resistencia',
    'MD-2 Velocidad',
    'MD-1 Activacion',
    'MD Partido',
  ],
  double: [
    'MD+1 Recuperacion',
    'MD-2 Velocidad',
    'MD-1 Activacion',
    'MD1 Partido',
    'MD+1 Recuperacion',
    'MD-1 Activacion',
    'MD2 Partido',
  ],
  triple: [
    'MD+1 Recuperacion',
    'MD-1 Activacion',
    'MD1 Partido',
    'MD+1 Recuperacion',
    'MD-1 Activacion',
    'MD2 Partido',
    'MD3 Partido',
  ],
}

function getWeekBounds(week: CalendarDayCell[]) {
  if (week.length === 0) return null
  return {
    fechaInicio: week[0].date,
    fechaFin: week[week.length - 1].date,
  }
}

const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
]

const DAY_NAMES = ['Lun', 'Mar', 'Mie', 'Jue', 'Vie', 'Sab', 'Dom']

interface CalendarSectionProps {
  calYear: number
  calMonth: number
  onPrevMonth: () => void
  onNextMonth: () => void
  onGoToToday: () => void
  viewMode: CalendarViewMode
  onViewModeChange: (mode: CalendarViewMode) => void
  focusDate: string
  onFocusDateChange: (date: string) => void
  seasonStartYear: number
  seasonStartMonth: number
  onSeasonYearChange: (startYear: number) => void
  onSeasonStartMonthChange: (month: number) => void
  seasonLoading?: boolean
  /** Full-season datasets kept mounted for instant year view */
  sesionesTemporada: Sesion[]
  partidosTemporada: Partido[]
  microciclosTemporada: Microciclo[]
  descansosTemporada: Set<string>
  clubName?: string
  equipoName?: string
  sesionesMes: Sesion[]
  partidosMes: Partido[]
  microciclosMes: Microciclo[]
  microcicloActivo: Microciclo | null
  descansos: Set<string>
  descansoIdByDate: Record<string, string>
  equipoId: string | undefined
  addMenuDay: string | null
  setAddMenuDay: (day: string | null) => void
  onSelectDay: (day: string) => void
  onToggleDescanso: (date: string) => void
  onDeleteDescanso: (id: string) => void
  onNavigate: (path: string) => void
  /** Acciones extra (Cal): se pintan en la cabecera del calendario. */
  acciones?: ReactNode
  /** Cal: días personalizados ("Otro…") por fecha. */
  diasPersonales?: Record<string, DiaPersonal>
  onGuardarDiaPersonal?: (date: string, dia: DiaPersonal) => void
  onQuitarDiaPersonal?: (date: string) => void
  onCreateMicrocicloForWeek: (fechaInicio: string, fechaFin: string) => void
}

export function CalendarSection({
  calYear,
  calMonth,
  onPrevMonth,
  onNextMonth,
  onGoToToday,
  viewMode,
  onViewModeChange,
  focusDate,
  onFocusDateChange,
  seasonStartYear,
  seasonStartMonth,
  onSeasonYearChange,
  onSeasonStartMonthChange,
  seasonLoading,
  sesionesTemporada,
  partidosTemporada,
  microciclosTemporada,
  descansosTemporada,
  clubName,
  equipoName,
  sesionesMes,
  partidosMes,
  microciclosMes,
  microcicloActivo,
  descansos,
  descansoIdByDate,
  equipoId,
  addMenuDay,
  setAddMenuDay,
  onSelectDay,
  onToggleDescanso,
  onDeleteDescanso,
  onNavigate,
  onCreateMicrocicloForWeek,
  acciones,
  diasPersonales,
  onGuardarDiaPersonal,
  onQuitarDiaPersonal,
}: CalendarSectionProps) {
  const isMobile = useIsMobile()
  const cal = useAppearance() === 'cal'
  const estiloCasa = useEstiloCasa()
  const rangoMicros = useMemo(
    () => rangoInicios(microcicloActivo ? [...microciclosMes, microcicloActivo] : microciclosMes),
    [microciclosMes, microcicloActivo]
  )
  const numeroMicro = useNumeroMicrociclo(rangoMicros.desde, rangoMicros.hasta, cal)
  const [editorDia, setEditorDia] = useState<string | null>(null)
  const now = new Date()
  const [selectedMicro, setSelectedMicro] = useState<Microciclo | null>(null)
  const [mobileWeekOffset, setMobileWeekOffset] = useState(0)
  const [expandedMobileDay, setExpandedMobileDay] = useState<string | null>(null)

  // Reset week offset when month changes
  useEffect(() => {
    setMobileWeekOffset(0)
    setExpandedMobileDay(null)
  }, [calYear, calMonth])

  // Warm rival crest cache so year view paints instantly
  useEffect(() => {
    for (const p of partidosTemporada) {
      const url = p.rival?.escudo_url
      if (!url || typeof window === 'undefined') continue
      const img = new window.Image()
      img.decoding = 'async'
      img.src = url
    }
  }, [partidosTemporada])

  // Close add menu on outside click
  useEffect(() => {
    if (!addMenuDay) return
    const handleClick = () => setAddMenuDay(null)
    const timer = setTimeout(() => document.addEventListener('click', handleClick), 0)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('click', handleClick)
    }
  }, [addMenuDay, setAddMenuDay])

  const monthWeeks = useMemo(
    () => buildMonthWeeks(calYear, calMonth),
    [calYear, calMonth]
  )

  // Pre-compute which Mondays have microciclos (incluye lunes de mes adyacente)
  const mondayMicrociclos = useMemo(() => {
    const map: Record<string, { microciclo: Microciclo; index: number }> = {}
    monthWeeks.forEach((week) => {
      const monday = week[0]
      if (!monday) return
      microciclosMes.forEach((m, i) => {
        if (monday.date >= m.fecha_inicio.slice(0, 10) && monday.date <= m.fecha_fin.slice(0, 10)) {
          map[monday.date] = { microciclo: m, index: i + 1 }
        }
      })
    })
    return map
  }, [microciclosMes, monthWeeks])

  // Count matches within a microciclo date range
  const getMatchCount = (m: Microciclo) => {
    const start = m.fecha_inicio.slice(0, 10)
    const end = m.fecha_fin.slice(0, 10)
    return partidosMes.filter(
      (p) => p.fecha.slice(0, 10) >= start && p.fecha.slice(0, 10) <= end
    ).length
  }

  const getMicroType = (matchCount: number) => {
    if (matchCount === 0) return { label: 'Sin partido', key: 'standard' }
    if (matchCount === 1) return { label: 'Microciclo estandar (1 partido/semana)', key: 'standard' }
    if (matchCount === 2) return { label: 'Microciclo de doble competicion', key: 'double' }
    return { label: 'Microciclo de triple competicion', key: 'triple' }
  }

  const mobileWeeks = monthWeeks
  const semanaHoy = semanaDeHoy()
  const desktopWeeks = monthWeeks

  const [hoveredWeekIdx, setHoveredWeekIdx] = useState<number | null>(null)

  // Auto-navigate to current week on mobile
  useEffect(() => {
    if (!isMobile || mobileWeeks.length === 0) return
    const todayStr = dateToStr(now.getFullYear(), now.getMonth(), now.getDate())
    const idx = mobileWeeks.findIndex((w) => w.some((c) => c.date === todayStr))
    if (idx >= 0 && mobileWeekOffset === 0 && calMonth === now.getMonth() && calYear === now.getFullYear()) {
      setMobileWeekOffset(idx)
    }
  }, [isMobile, mobileWeeks.length, calMonth, calYear])

  const currentMobileWeek = mobileWeeks[mobileWeekOffset] || mobileWeeks[0] || []

  const handlePrev = () => {
    if (viewMode === 'ano') onSeasonYearChange(seasonStartYear - 1)
    else if (viewMode === 'semana') onFocusDateChange(addDays(startOfWeekMonday(focusDate), -7))
    else onPrevMonth()
  }

  const handleNext = () => {
    if (viewMode === 'ano') onSeasonYearChange(seasonStartYear + 1)
    else if (viewMode === 'semana') onFocusDateChange(addDays(startOfWeekMonday(focusDate), 7))
    else onNextMonth()
  }

  const handleExportPdf = () => {
    exportCalendarPDF({
      viewMode,
      year: calYear,
      month: calMonth,
      focusDate,
      seasonStartYear,
      seasonStartMonth,
      clubName,
      equipoName,
      sesiones: viewMode === 'ano' ? sesionesTemporada : sesionesMes,
      partidos: viewMode === 'ano' ? partidosTemporada : partidosMes,
      microciclos: viewMode === 'ano' ? microciclosTemporada : microciclosMes,
      descansos: viewMode === 'ano' ? descansosTemporada : descansos,
    })
  }

  const periodLabel = (() => {
    if (viewMode === 'ano') {
      return `Temp. ${formatSeasonLabel(seasonStartYear, seasonStartMonth)}`
    }
    if (viewMode === 'semana') {
      const mon = startOfWeekMonday(focusDate)
      const sun = addDays(mon, 6)
      const a = new Date(mon + 'T12:00:00')
      const b = new Date(sun + 'T12:00:00')
      return `${a.getDate()} ${MONTH_NAMES[a.getMonth()].slice(0, 3)} – ${b.getDate()} ${MONTH_NAMES[b.getMonth()].slice(0, 3)} ${b.getFullYear()}`
    }
    return `${MONTH_NAMES[calMonth]} ${calYear}`
  })()


  return (
    <>
      <Card
        className={`overflow-hidden ${cal ? 'lg:flex lg:h-full lg:min-h-0 lg:flex-col' : ''}`}
        style={cal ? estiloCasa : undefined}
      >
        <CardHeader className={`flex flex-col gap-3 max-sm:gap-2 max-sm:p-3 border-b sm:flex-row sm:items-center sm:justify-between ${cal ? 'lg:shrink-0 lg:py-2' : 'pb-3'}`}>
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap max-sm:flex-nowrap">
            <CardTitle className="text-base sm:text-lg flex items-center gap-2 max-sm:hidden">
              <Calendar className="h-5 w-5" />
              <span className="hidden sm:inline">Calendario</span>
            </CardTitle>
            <div className="inline-flex rounded-lg border bg-muted/40 p-0.5 max-sm:min-w-0 max-sm:flex-1">
              {(['semana', 'mes', 'ano'] as CalendarViewMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onViewModeChange(mode)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors max-sm:h-10 max-sm:flex-1 max-sm:text-sm ${
                    viewMode === mode
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {CALENDAR_VIEW_LABELS[mode]}
                </button>
              ))}
            </div>
            {microcicloActivo && viewMode !== 'ano' && cal && (
              <span className="hidden sm:inline-flex items-center rounded-[var(--radius)] border-[1.5px] border-line px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
                Microciclo activo
                {numeroMicro(microcicloActivo) ? (
                  <> · <span className="ml-1 font-mono tabular-nums">{etiquetaMC(numeroMicro(microcicloActivo))}</span></>
                ) : null}
              </span>
            )}
            {microcicloActivo && viewMode !== 'ano' && !cal && (
              <Badge variant="outline" className="text-[10px] border-blue-200 text-blue-700 bg-blue-50 hidden sm:inline-flex">
                Microciclo activo
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-1 min-w-0 flex-wrap justify-end max-sm:w-full max-sm:justify-between">
            <span className="contents max-sm:hidden">{cal && acciones}</span>
            {cal && viewMode !== 'semana' && <span className="max-sm:order-5"><BotonLeyendaCal /></span>}
            <Button variant="ghost" size="sm" className="h-8 text-xs max-sm:border max-sm:h-11 max-sm:px-4 max-sm:text-sm max-sm:order-4" onClick={onGoToToday}>
              Hoy
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8 max-sm:h-11 max-sm:w-11 max-sm:order-1" onClick={handlePrev} aria-label="Anterior">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="text-xs sm:text-sm font-semibold min-w-0 flex-1 sm:flex-none sm:min-w-[160px] text-center truncate max-sm:order-2 max-sm:min-w-[10rem] max-sm:text-base">
              {periodLabel}
            </span>
            <Button variant="ghost" size="icon" className="h-8 w-8 max-sm:h-11 max-sm:w-11 max-sm:order-3" onClick={handleNext} aria-label="Siguiente">
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs ml-1 max-sm:hidden"
              onClick={handleExportPdf}
              title="Exportar PDF"
            >
              <Download className="h-3.5 w-3.5 sm:mr-1.5" />
              <span className="hidden sm:inline">PDF</span>
            </Button>
          </div>
        </CardHeader>
        <CardContent className={`p-0 animate-fade-in ${cal ? 'lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:overflow-y-auto' : ''}`}>
          {/* Year view stays mounted (hidden) so season data + crests stay warm */}
          <div className={viewMode === 'ano' ? 'p-3' : 'hidden'}>
            <CalendarYearView
              seasonStartYear={seasonStartYear}
              seasonStartMonth={seasonStartMonth}
              onSeasonStartMonthChange={onSeasonStartMonthChange}
              sesiones={sesionesTemporada}
              partidos={partidosTemporada}
              microciclos={microciclosTemporada}
              descansos={descansosTemporada}
              diasPersonales={cal ? diasPersonales : undefined}
              loading={seasonLoading}
              onSelectDay={onSelectDay}
              onSelectMonth={(year, month) => {
                onViewModeChange('mes')
                onFocusDateChange(dateToStr(year, month, 1))
              }}
            />
          </div>

          {viewMode === 'semana' ? (
            <div className="p-3">
              <CalendarWeekView
                focusDate={focusDate}
                sesiones={sesionesMes}
                partidos={partidosMes}
                microciclos={microciclosMes}
                descansos={descansos}
                equipoId={equipoId}
                addMenuDay={addMenuDay}
                setAddMenuDay={setAddMenuDay}
                onSelectDay={onSelectDay}
                onToggleDescanso={onToggleDescanso}
                onNavigate={onNavigate}
                diasPersonales={diasPersonales}
                onGuardarDiaPersonal={onGuardarDiaPersonal}
                onQuitarDiaPersonal={onQuitarDiaPersonal}
              />
            </div>
          ) : viewMode === 'mes' ? (
            <>
          {/* Day headers */}
          <div className="flex border-b bg-muted/30 shrink-0">
            <div className={`hidden md:block shrink-0 ${cal ? 'w-8' : 'w-6'}`} />
            <div className="flex-1 grid grid-cols-7">
              {DAY_NAMES.map((d, i) => (
                <div
                  key={d}
                  className={`text-center text-[11px] font-semibold uppercase tracking-wider py-2 ${
                    i >= 5 ? 'text-muted-foreground/60' : 'text-muted-foreground'
                  }`}
                >
                  {isMobile ? d.charAt(0) : d}
                </div>
              ))}
            </div>
          </div>

          {/* ===== MOBILE: Weekly strip view ===== */}
          {isMobile ? (
            <div>
              <div className="grid grid-cols-7">
                {currentMobileWeek.map((cell, i) => {
                  const { day, date, isToday, inMonth } = cell
                  const daySesiones = sesionesMes.filter((s) => isSameDay(s.fecha, date))
                  const dayPartidos = partidosMes.filter((p) => isSameDay(p.fecha, date))
                  const isDescanso = descansos.has(date) && !(cal && diasPersonales?.[date])
                  const hasContent = daySesiones.length > 0 || dayPartidos.length > 0 || isDescanso || !!(cal && diasPersonales?.[date])
                  const isPast = date < dateToStr(now.getFullYear(), now.getMonth(), now.getDate())
                  const isExpanded = expandedMobileDay === date
                  const overflowMonth = MONTH_NAMES_SHORT[Number(date.slice(5, 7)) - 1]

                  // Color dots (casa = ámbar, fuera = violeta)
                  const dots: string[] = []
                  if (dayPartidos.length > 0) {
                    dots.push(dayPartidos[0].localia === 'local' ? 'bg-amber-500' : 'bg-violet-500')
                  }
                  daySesiones.forEach((s) => {
                    if (s.estado === 'completada') dots.push('bg-green-500')
                    else if (s.estado === 'planificada') dots.push('bg-blue-500')
                    else dots.push('bg-gray-400')
                  })
                  if (isDescanso) dots.push('bg-slate-400')

                  const dominantMD = dayPartidos.length > 0 ? 'MD' : (daySesiones[0]?.match_day || null)
                  const mdColors = dominantMD && !cal ? MATCH_DAY_COLORS[dominantMD] : null
                  const aspectoCal = cal ? aspectoDia({ sesiones: daySesiones, partidos: dayPartidos, fecha: date, semana: semanaHoy, personal: diasPersonales?.[date] }) : null

                  return (
                    <div
                      key={date}
                      onClick={() => {
                        if (hasContent) {
                          setExpandedMobileDay(isExpanded ? null : date)
                        } else if (!isPast) {
                          setAddMenuDay(addMenuDay === date ? null : date)
                        }
                      }}
                      className={`min-h-[60px] border-b border-r last:border-r-0 p-1.5 transition-colors relative flex flex-col items-center ${
                        mdColors ? `border-t-[3px] ${mdColors.border}` : ''
                      } ${
                        cal
                          ? !inMonth
                            ? 'bg-sunken'
                            : 'bg-card'
                          : isToday
                            ? 'bg-primary/5 ring-2 ring-inset ring-primary/20'
                            : isDescanso
                              ? 'bg-slate-50'
                              : mdColors
                                ? mdColors.bg + '/40'
                                : !inMonth
                                  ? 'bg-muted/20'
                                  : ''
                      } ${isExpanded ? 'bg-muted/40' : ''} ${hasContent ? 'cursor-pointer' : ''}`}
                    >
                      {aspectoCal && <FondoDia aspecto={aspectoCal} />}
                      <span
                        className={`relative text-sm font-semibold leading-none mb-1 ${
                          isToday
                            ? cal
                              ? 'border-[1.5px] border-line text-foreground font-bold w-7 h-7 rounded-[var(--radius)] flex items-center justify-center'
                              : 'bg-primary text-white w-7 h-7 rounded-full flex items-center justify-center'
                            : !inMonth
                              ? 'text-muted-foreground/45'
                              : isPast
                                ? 'text-muted-foreground/50'
                                : 'text-foreground'
                        }`}
                      >
                        {day}
                      </span>
                      {!inMonth && !isToday && (
                        <span className="text-[8px] font-semibold uppercase tracking-wide text-muted-foreground/50 -mt-0.5 mb-0.5">
                          {overflowMonth}
                        </span>
                      )}
                      {/* Color dots (en Cal la barra y el relleno ya lo dicen) */}
                      {cal ? (
                        <span className="relative mt-auto text-[9px] leading-none text-muted-foreground">
                          {isDescanso ? <Moon aria-hidden className="h-3 w-3" /> : daySesiones.some((s) => s.estado === 'completada') || dayPartidos.some((p) => p.goles_favor != null) ? <Check aria-hidden className="h-3 w-3 text-foreground" /> : null}
                        </span>
                      ) : (
                      <div className="flex gap-0.5 mt-auto">
                        {dots.slice(0, 3).map((color, di) => (
                          <span key={di} className={`w-2 h-2 ${cal ? 'rounded-[1px]' : 'rounded-full'} ${color}`} />
                        ))}
                      </div>
                      )}
                      {/* Add button */}
                      {!isPast && !hasContent && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            setAddMenuDay(addMenuDay === date ? null : date)
                          }}
                          className="p-1.5 rounded transition-all opacity-40 hover:opacity-100 mt-0.5"
                        >
                          <Plus className="h-4 w-4 text-muted-foreground" />
                        </button>
                      )}
                      {/* Add menu on mobile */}
                      {addMenuDay === date && (
                        <div
                          className={`absolute top-full z-50 bg-popover border rounded-lg shadow-lg py-1 w-44 max-w-[calc(100vw-2rem)] animate-in fade-in duration-150 ${
                            i >= 4 ? 'right-0' : 'left-0'
                          }`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button className="flex items-center gap-2 w-full px-3 py-2.5 text-xs row-hover text-left" onClick={() => { setAddMenuDay(null); onNavigate(`/sesiones/nueva?fecha=${date}`) }}>
                            <ClipboardList className="h-4 w-4 text-blue-600" />
                            <span>Nueva sesión</span>
                          </button>
                          <div className="border-t my-1" />
                          <button className="flex items-center gap-2 w-full px-3 py-2.5 text-xs row-hover text-left" onClick={() => { setAddMenuDay(null); onNavigate(`/partidos/nuevo?fecha=${date}`) }}>
                            <Swords className="h-4 w-4 text-amber-600" />
                            <span>Partido</span>
                          </button>
                          <div className="border-t my-1" />
                          <button className="flex items-center gap-2 w-full px-3 py-2.5 text-xs row-hover text-left" onClick={() => { setAddMenuDay(null); if (equipoId) onToggleDescanso(date) }}>
                            <Moon className="h-4 w-4 text-slate-500" />
                            <span>{isDescanso ? 'Quitar descanso' : 'Descanso'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>

              {/* Expanded day detail below strip */}
              {expandedMobileDay && (() => {
                const daySesiones = sesionesMes.filter((s) => isSameDay(s.fecha, expandedMobileDay))
                const dayPartidos = partidosMes.filter((p) => isSameDay(p.fecha, expandedMobileDay))
                const personalMovil = cal ? diasPersonales?.[expandedMobileDay] : undefined
                const isDescanso = descansos.has(expandedMobileDay) && !personalMovil
                const dayNum = parseInt(expandedMobileDay.split('-')[2], 10)
                const dayOfWeek = DAY_NAMES[new Date(expandedMobileDay + 'T12:00:00').getDay() === 0 ? 6 : new Date(expandedMobileDay + 'T12:00:00').getDay() - 1]

                return (
                  <div className="border-t p-3 bg-muted/20 space-y-2 animate-fade-in">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">{dayOfWeek} {dayNum}</span>
                      <button onClick={() => setExpandedMobileDay(null)} className="p-1 rounded hover:bg-muted">
                        <X className="h-4 w-4 text-muted-foreground" />
                      </button>
                    </div>
                    {personalMovil && <NotaDiaCal dia={personalMovil} className="px-1 py-1" />}
                    {isDescanso && (
                      <div className={cal ? 'flex items-center gap-2 px-1 py-1 text-muted-foreground' : 'flex items-center gap-2 p-2 rounded-md bg-slate-100 border border-slate-200'}>
                        <Moon className={cal ? 'h-4 w-4' : 'h-4 w-4 text-slate-500'} />
                        <span className={cal ? 'text-sm' : 'text-sm text-slate-600'}>Descanso</span>
                      </div>
                    )}
                    {dayPartidos.map((p) => {
                      const isLocal = p.localia === 'local'
                      return (
                      <Link
                        key={p.id}
                        href={`/partidos?match=${p.id}`}
                        className={`flex items-center gap-2 p-2.5 ${
                          cal
                            ? 'rounded-[var(--radius)] border border-border border-l-[3px] bg-card'
                            : `rounded-lg border ${isLocal ? 'bg-amber-50 border-amber-200' : 'bg-violet-50 border-violet-200'}`
                        }`}
                        style={cal ? { borderLeftColor: solido(colorLocalia(p.localia)) } : undefined}
                      >
                        <TeamCrest src={p.rival?.escudo_url} name={p.rival?.nombre || 'Rival'} size="sm" />
                        <div className="flex-1 min-w-0">
                          <span className={`text-sm font-bold truncate block ${cal ? 'text-foreground' : isLocal ? 'text-amber-800' : 'text-violet-800'}`}>
                            <Localia valor={p.localia} className="mr-1 align-[-0.125em]" />{p.rival?.nombre_corto || p.rival?.nombre || 'Rival'}
                          </span>
                          {p.hora && (
                            <span className={`text-xs ${cal ? 'text-muted-foreground' : isLocal ? 'text-amber-600' : 'text-violet-600'}`}>{p.hora}</span>
                          )}
                        </div>
                        {p.goles_favor !== undefined && p.goles_favor !== null && (
                          <span className="text-sm font-bold tabular-nums">
                            {p.goles_favor}-{p.goles_contra}
                            {cal && <span className="ml-1 font-mono">{p.goles_favor > (p.goles_contra ?? 0) ? 'V' : p.goles_favor < (p.goles_contra ?? 0) ? 'D' : 'E'}</span>}
                          </span>
                        )}
                      </Link>
                      )
                    })}
                    {daySesiones.map((s) => {
                      const dotColors: Record<string, string> = { completada: 'bg-green-500', planificada: 'bg-blue-500', borrador: 'bg-gray-400', en_curso: 'bg-purple-500' }
                      return (
                        <Link
                          key={s.id}
                          href={`/sesiones/${s.id}`}
                          className={`flex items-center gap-2 p-2.5 bg-card border ${
                            cal ? 'rounded-[var(--radius)] border-border border-l-[3px] text-foreground' : 'rounded-lg'
                          }`}
                          style={cal ? { borderLeftColor: colorMD(s.match_day) ? solido(colorMD(s.match_day) as string) : 'hsl(var(--muted-foreground))' } : undefined}
                        >
                          {!cal && <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotColors[s.estado] || 'bg-gray-400'}`} />}
                          <div className="flex-1 min-w-0">
                            <span className={`text-sm font-medium truncate block ${cal && s.estado === 'cancelada' ? 'line-through text-muted-foreground' : ''}`}>{cal ? nombreSesion(s) : s.titulo}</span>
                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                              {cal && s.estado === 'completada' && <Check aria-hidden className="h-3 w-3 text-foreground" />}
                              {cal && <span>{s.estado}</span>}
                              {s.match_day && <span className="font-bold">{s.match_day}</span>}
                              {s.duracion_total && <span>{s.duracion_total}min</span>}
                            </div>
                          </div>
                          <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0" />
                        </Link>
                      )
                    })}
                    {!isDescanso && !personalMovil && dayPartidos.length === 0 && daySesiones.length === 0 && (
                      <p className="text-sm text-muted-foreground text-center py-2">Sin actividades</p>
                    )}
                  </div>
                )
              })()}

              {/* Week dots indicator */}
              {mobileWeeks.length > 1 && (
                <div className="flex justify-center gap-1.5 py-2 border-t">
                  {mobileWeeks.map((_, i) => (
                    <button
                      key={i}
                      onClick={() => setMobileWeekOffset(i)}
                      className={`w-2 h-2 rounded-full transition-colors ${i === mobileWeekOffset ? 'bg-primary' : 'bg-muted-foreground/20'}`}
                    />
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* ===== DESKTOP/TABLET: Full month grid ===== */
            <>
              {desktopWeeks.map((week, weekIdx) => {
                const weekMicro = microciclosMes.find(m =>
                  week.some(cell => cell.date >= m.fecha_inicio.slice(0, 10) && cell.date <= m.fecha_fin.slice(0, 10))
                ) ?? null
                const isWeekHovered = hoveredWeekIdx === weekIdx && (weekMicro !== null)
                const weekBounds = getWeekBounds(week)
                const weekHasContent = week.some(cell =>
                  sesionesMes.some(s => isSameDay(s.fecha, cell.date)) ||
                  partidosMes.some(p => isSameDay(p.fecha, cell.date))
                )

                return (
                  <div
                    key={weekIdx}
                    className={`flex relative ${cal ? 'lg:min-h-0 lg:flex-1' : ''}`}
                    onMouseEnter={() => !cal && weekMicro && setHoveredWeekIdx(weekIdx)}
                    onMouseLeave={() => !cal && setHoveredWeekIdx(null)}
                  >
                    {/* LEFT SIDEBAR — microciclo bar */}
                    {cal ? (
                      <div className="hidden md:flex w-8 shrink-0 items-stretch border-b border-r border-border bg-card p-[3px]">
                        {weekMicro ? (() => {
                          const estado = estadoDeMicrociclo(weekMicro)
                          const enCurso = estado === 'en_curso'
                          const nMicro = numeroMicro(weekMicro)
                          const nombreMicro = nMicro ? `microciclo ${nMicro}` : 'microciclo'
                          return (
                          <button
                            type="button"
                            className={`group/mc relative flex w-full flex-col items-center justify-center rounded-[var(--radius)] border text-foreground transition-colors duration-150 ease-sale motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring ${
                              enCurso
                                ? 'border-[hsl(var(--casa,var(--primary))/0.55)] bg-[hsl(var(--casa,var(--primary))/0.16)] hover:bg-[hsl(var(--casa,var(--primary))/0.26)]'
                                : 'border-[hsl(var(--casa,var(--primary))/0.25)] bg-[hsl(var(--casa,var(--primary))/0.07)] hover:bg-[hsl(var(--casa,var(--primary))/0.17)]'
                            }`}
                            onClick={(e) => { e.stopPropagation(); onNavigate(`/microciclos/${weekMicro.id}`) }}
                            onMouseEnter={() => setHoveredWeekIdx(weekIdx)}
                            onMouseLeave={() => setHoveredWeekIdx(null)}
                            onFocus={() => setHoveredWeekIdx(weekIdx)}
                            onBlur={() => setHoveredWeekIdx(null)}
                            title={`Abrir ${nombreMicro} (${estado.replace('_', ' ')})`}
                            aria-label={`Abrir ${nombreMicro}, ${estado.replace('_', ' ')}`}
                          >
                            {/* Bloque centrado: "MC" y debajo cada cifra en su línea (12 → 1 / 2). */}
                            <span className="flex flex-col items-center">
                              <span className="cal-rotulo mb-1 text-[8px] leading-none tracking-[0.08em] text-muted-foreground">MC</span>
                              {String(nMicro ?? '·').split('').map((cifra, i) => (
                                <span key={i} className="font-mono text-[14px] font-bold tabular-nums leading-[1.05]">
                                  {cifra}
                                </span>
                              ))}
                            </span>
                            <ChevronRight
                              aria-hidden
                              className="absolute bottom-1 left-1/2 h-3 w-3 -translate-x-1/2 text-muted-foreground opacity-0 transition-opacity duration-150 ease-sale group-hover/mc:opacity-100 group-focus-visible/mc:opacity-100 motion-reduce:transition-none"
                              strokeWidth={2.25}
                            />
                          </button>
                          )
                        })() : weekHasContent && weekBounds ? (
                          <button
                            type="button"
                            className="group/sidebar flex w-full items-center justify-center rounded-[var(--radius)] border-[1.5px] border-dashed border-transparent hover:border-border hover:bg-sunken focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                            onClick={(e) => { e.stopPropagation(); onCreateMicrocicloForWeek(weekBounds.fechaInicio, weekBounds.fechaFin) }}
                            title="Crear microciclo para esta semana"
                            aria-label="Crear microciclo para esta semana"
                          >
                            <Plus aria-hidden className="h-3 w-3 text-muted-foreground/60 group-hover/sidebar:text-foreground" />
                          </button>
                        ) : null}
                      </div>
                    ) : (
                    <div className="hidden md:flex w-6 shrink-0 items-stretch py-0.5 justify-center">
                      {weekMicro ? (
                        <button
                          className={`w-2.5 rounded-sm opacity-70 hover:opacity-100 transition-opacity ${MICRO_ESTADO_COLORS[estadoDeMicrociclo(weekMicro)]?.tab || 'bg-gray-500'}`}
                          onClick={(e) => { e.stopPropagation(); onNavigate(`/microciclos/${weekMicro.id}`) }}
                          title={`Ver microciclo (${estadoDeMicrociclo(weekMicro)})`}
                        />
                      ) : weekHasContent && weekBounds ? (
                        <button
                          className="w-2.5 rounded-sm bg-muted-foreground/15 hover:bg-primary/30 transition-colors flex items-center justify-center group/sidebar"
                          onClick={(e) => { e.stopPropagation(); onCreateMicrocicloForWeek(weekBounds.fechaInicio, weekBounds.fechaFin) }}
                          title="Crear microciclo para esta semana"
                        >
                          <Plus className="h-2 w-2 text-muted-foreground/40 group-hover/sidebar:text-primary/60" />
                        </button>
                      ) : (
                        <div className="w-2.5" />
                      )}
                    </div>
                    )}

                    {/* WEEK GRID */}
                    <div
                      className={`flex-1 grid grid-cols-7 relative ${cal ? 'lg:min-h-0' : ''} ${weekMicro ? 'cursor-pointer' : ''}`}
                      onClick={() => { if (weekMicro) onNavigate(`/microciclos/${weekMicro.id}`) }}
                    >
                    {isWeekHovered && (
                      <div
                        className={
                          cal
                            ? 'pointer-events-none absolute inset-0 z-[4] outline outline-2 outline-offset-[-2px] outline-[hsl(var(--casa,var(--primary)))]'
                            : 'absolute inset-0 border-2 border-primary/40 rounded pointer-events-none z-20 transition-opacity'
                        }
                      />
                    )}

                {week.map((cell) => {
                  const { day, date, isToday, inMonth } = cell
                  const daySesiones = sesionesMes.filter((s) => isSameDay(s.fecha, date))
                  const dayPartidos = partidosMes.filter((p) => isSameDay(p.fecha, date))
                  const isDescanso = descansos.has(date)
                  const hasContent = daySesiones.length > 0 || dayPartidos.length > 0 || isDescanso
                  const isEmpty = !hasContent
                  const isPast = date < dateToStr(now.getFullYear(), now.getMonth(), now.getDate())
                  const showAddMenu = addMenuDay === date
                  const mondayMicro = mondayMicrociclos[date]
                  const overflowMonth = MONTH_NAMES_SHORT[Number(date.slice(5, 7)) - 1]

                  const menuOpensUp = weekIdx >= desktopWeeks.length - 2

                  if (cal) {
                    return (
                      <DiaCal
                        key={date}
                        fecha={date}
                        dia={day}
                        esHoy={isToday}
                        enMes={inMonth}
                        esPasado={isPast}
                        sesiones={daySesiones}
                        partidos={dayPartidos}
                        descanso={isDescanso}
                        personal={diasPersonales?.[date] ?? null}
                        menuAbierto={showAddMenu}
                        menuAbreArriba={menuOpensUp}
                        editorAbierto={editorDia === date}
                        alinearIzquierda={week.indexOf(cell) < 3}
                        semana={semanaHoy}
                        onSelectDay={() => { setEditorDia(null); onSelectDay(date) }}
                        onToggleMenu={() => setAddMenuDay(showAddMenu ? null : date)}
                        onCloseMenu={() => setAddMenuDay(null)}
                        onNavigate={onNavigate}
                        onToggleDescanso={() => { if (equipoId) onToggleDescanso(date) }}
                        onQuitarDescanso={descansoIdByDate[date] ? () => onDeleteDescanso(descansoIdByDate[date]) : undefined}
                        onAbrirEditor={onGuardarDiaPersonal && equipoId ? () => setEditorDia(date) : undefined}
                        onCerrarEditor={() => setEditorDia(null)}
                        onGuardarPersonal={onGuardarDiaPersonal ? (d) => { setEditorDia(null); onGuardarDiaPersonal(date, d) } : undefined}
                        onQuitarPersonal={onQuitarDiaPersonal ? () => { setEditorDia(null); onQuitarDiaPersonal(date) } : undefined}
                      />
                    )
                  }

                  // Determine dominant Match Day for cell coloring
                  const hasMatch = dayPartidos.length > 0
                  const dominantMD = hasMatch ? 'MD' : (daySesiones[0]?.match_day || null)
                  const mdColors = dominantMD ? MATCH_DAY_COLORS[dominantMD] : null
                  const firstMatchLocal = dayPartidos[0]?.localia === 'local'

                  // Activity fill (microciclo se marca con barra lateral / badge lunes, no contorno)
                  const activityBg = cal
                    ? isDescanso || !inMonth
                      ? 'bg-sunken'
                      : 'bg-card'
                    : isDescanso
                    ? 'bg-slate-200/70'
                    : hasMatch
                      ? firstMatchLocal
                        ? 'bg-amber-50'
                        : 'bg-violet-50'
                      : daySesiones.length > 0
                        ? 'bg-emerald-50/70'
                        : !inMonth
                          ? 'bg-muted/15'
                          : ''

                  return (
                    <div
                      key={date}
                      onClick={(e) => {
                        if (hasContent) {
                          e.stopPropagation()
                          onSelectDay(date)
                          setAddMenuDay(null)
                        }
                      }}
                      className={`min-h-[70px] md:min-h-[100px] ${cal ? 'lg:flex lg:min-h-0 lg:flex-col' : ''} border-b border-r last:border-r-0 p-1.5 transition-colors relative group ${
                        mdColors ? `${cal ? 'border-t-[3px]' : 'border-t-4'} ${mdColors.border}` : ''
                      } ${
                        isToday && !cal
                          ? 'ring-2 ring-inset ring-primary/30'
                          : ''
                      } ${activityBg} ${
                        hasContent && !isDescanso ? 'cursor-pointer hover:brightness-[0.98]' : ''
                      }`}
                    >
                      {/* Day number header */}
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex min-w-0 items-center gap-1.5">
                        <span
                          className={`text-xs font-medium leading-none inline-flex items-center gap-0.5 ${
                            isToday
                              ? cal
                                ? 'bg-primary text-primary-foreground w-6 h-6 rounded-[var(--radius)] justify-center'
                                : 'bg-primary text-white w-6 h-6 rounded-full justify-center'
                              : !inMonth
                                ? 'text-muted-foreground/45'
                                : isPast
                                  ? 'text-muted-foreground/50'
                                  : 'text-foreground'
                          }`}
                        >
                          {day}
                          {!inMonth && !isToday && (
                            <span className="text-[8px] font-semibold uppercase tracking-wide">
                              {overflowMonth}
                            </span>
                          )}
                        </span>
                        {/* Monday microciclo indicator (en la fila del numero, nunca solapa el contenido) */}
                        {mondayMicro && <button
                              onClick={(e) => {
                                e.stopPropagation()
                                onNavigate(`/microciclos/${mondayMicro.microciclo.id}`)
                              }}
                              className={`shrink-0 px-1.5 py-0.5 rounded-sm text-[9px] font-bold text-white cursor-pointer hover:opacity-90 transition-opacity ${
                                MICRO_ESTADO_COLORS[estadoDeMicrociclo(mondayMicro.microciclo)]?.tab || 'bg-gray-500'
                              }`}
                              title="Ver microciclo"
                            >
                              MC {mondayMicro.index}
                            </button>}
                        </div>

                        {/* "+" button on any editable day -- opens action menu */}
                        {!isPast && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation()
                              setAddMenuDay(showAddMenu ? null : date)
                            }}
                            className={`p-1 md:p-0.5 rounded transition-all ${
                              showAddMenu
                                ? 'opacity-100 bg-muted'
                                : 'opacity-0 group-hover:opacity-100 hover:bg-muted'
                            }`}
                            title="Anadir al dia"
                          >
                            <Plus className="h-3.5 w-3.5 text-muted-foreground" />
                          </button>
                        )}
                      </div>

                      {/* Action menu dropdown */}
                      {showAddMenu && (
                        <div
                          className={`absolute right-1 z-50 bg-popover border rounded-lg shadow-lg py-1 w-44 max-w-[calc(100vw-2rem)] animate-in fade-in duration-150 ${
                            menuOpensUp
                              ? 'bottom-8 slide-in-from-bottom-1'
                              : 'top-8 slide-in-from-top-1'
                          }`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            className="flex items-center gap-2 w-full px-3 py-2 text-xs row-hover text-left"
                            onClick={() => {
                              setAddMenuDay(null)
                              onNavigate(`/sesiones/nueva?fecha=${date}`)
                            }}
                          >
                            <ClipboardList className="h-3.5 w-3.5 text-blue-600" />
                            <span>Nueva sesión</span>
                          </button>
                          <div className="border-t my-1" />
                          <button
                            className="flex items-center gap-2 w-full px-3 py-2 text-xs row-hover text-left"
                            onClick={() => {
                              setAddMenuDay(null)
                              onNavigate(`/partidos/nuevo?fecha=${date}`)
                            }}
                          >
                            <Swords className="h-3.5 w-3.5 text-amber-600" />
                            <span>Partido</span>
                          </button>
                          <div className="border-t my-1" />
                          <button
                            className="flex items-center gap-2 w-full px-3 py-2 text-xs row-hover text-left"
                            onClick={() => {
                              setAddMenuDay(null)
                              if (equipoId) {
                                onToggleDescanso(date)
                              }
                            }}
                          >
                            <Moon className="h-3.5 w-3.5 text-slate-500" />
                            <span>{isDescanso ? 'Quitar descanso' : 'Descanso'}</span>
                          </button>
                          <button
                            className="flex items-center gap-2 w-full px-3 py-2 text-xs row-hover text-left"
                            onClick={() => {
                              setAddMenuDay(null)
                            }}
                          >
                            <MoreHorizontal className="h-3.5 w-3.5 text-muted-foreground" />
                            <span>Otro</span>
                          </button>
                        </div>
                      )}

                      {/* Day content */}
                      <div className={`space-y-1 ${cal ? 'lg:min-h-0 lg:flex-1 lg:overflow-y-auto' : ''}`}>
                        {/* Descanso marker -- coach-set */}
                        {isDescanso && (
                          <div className="flex items-center gap-1.5 px-1.5 py-1.5 rounded-md bg-slate-100 border border-slate-200">
                            <Moon className="h-3 w-3 text-slate-500" />
                            <span className="text-[10px] font-medium text-slate-600">Descanso</span>
                            {!isPast && (
                              <button
                                className="ml-auto p-0.5 rounded hover:bg-slate-200 opacity-0 group-hover:opacity-100 transition-opacity"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  const did = descansoIdByDate[date]
                                  if (did) {
                                    onDeleteDescanso(did)
                                  }
                                }}
                                title="Quitar descanso"
                              >
                                <X className="h-2.5 w-2.5 text-slate-400" />
                              </button>
                            )}
                          </div>
                        )}

                        {/* Match cards -- prominent (casa ámbar / fuera violeta) */}
                        {dayPartidos.map((p) => {
                          const isLocal = p.localia === 'local'
                          return (
                          <Link
                            key={p.id}
                            href={`/partidos?match=${p.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className={`block px-1.5 py-1 border transition-colors cursor-pointer ${
                              cal
                                ? `rounded-[var(--radius)] border-border border-l-[3px] bg-card text-foreground hover:bg-sunken ${isLocal ? 'border-l-warning' : 'border-l-foreground'}`
                                : `rounded-md ${isLocal
                                  ? 'bg-amber-50 border-amber-200 hover:bg-amber-100'
                                  : 'bg-violet-50 border-violet-200 hover:bg-violet-100'}`
                            }`}
                          >
                            <div className="flex items-center gap-1">
                              <TeamCrest src={p.rival?.escudo_url} name={p.rival?.nombre || 'Rival'} size="sm" />
                              <span className={`text-[10px] font-bold truncate ${cal ? 'text-foreground' : isLocal ? 'text-amber-800' : 'text-violet-800'}`}>
                                <Localia valor={p.localia} className="mr-0.5 align-[-0.125em]" />
                                {p.rival?.nombre_corto || p.rival?.nombre || 'Rival'}
                              </span>
                              {p.jornada && (
                                <span className={`text-[8px] font-medium px-1 rounded ${
                                  cal ? 'bg-sunken text-muted-foreground' : isLocal ? 'bg-amber-100 text-amber-700' : 'bg-violet-100 text-violet-700'
                                }`}>J{p.jornada}</span>
                              )}
                            </div>
                            {p.hora && (
                              <span className={`text-[9px] ml-4 ${cal ? 'text-muted-foreground' : isLocal ? 'text-amber-600' : 'text-violet-600'}`}>{p.hora}</span>
                            )}
                            {p.goles_favor !== undefined && p.goles_favor !== null && (
                              <div className="ml-4 flex items-center gap-1">
                                <span className={`text-[10px] font-bold ${
                                  p.goles_favor > (p.goles_contra || 0)
                                    ? 'text-green-700'
                                    : p.goles_favor < (p.goles_contra || 0)
                                      ? 'text-red-700'
                                      : 'text-muted-foreground'
                                }`}>
                                  {p.goles_favor}-{p.goles_contra}
                                </span>
                                {p.informe_url && (
                                  <FileText className="h-2.5 w-2.5 text-blue-500" />
                                )}
                              </div>
                            )}
                          </Link>
                          )
                        })}

                        {/* Session cards -- with MD tag */}
                        {daySesiones.map((s) => {
                          const estadoColors: Record<string, string> = {
                            completada: 'bg-green-50 border-green-200 hover:bg-green-100',
                            planificada: 'bg-blue-50 border-blue-200 hover:bg-blue-100',
                            borrador: 'bg-gray-50 border-gray-200 hover:bg-gray-100',
                            en_curso: 'bg-purple-50 border-purple-200 hover:bg-purple-100',
                          }
                          const dotColors: Record<string, string> = {
                            completada: 'bg-green-500',
                            planificada: 'bg-blue-500',
                            borrador: 'bg-gray-400',
                            en_curso: 'bg-purple-500',
                          }
                          const barColors: Record<string, string> = {
                            completada: 'border-l-success',
                            planificada: 'border-l-info',
                            borrador: 'border-l-muted-foreground',
                            en_curso: 'border-l-primary',
                          }
                          return (
                            <Link
                              key={s.id}
                              href={`/sesiones/${s.id}`}
                              onClick={(e) => e.stopPropagation()}
                              className={`block px-1.5 py-1 border transition-colors cursor-pointer ${
                                cal
                                  ? `rounded-[var(--radius)] border-border border-l-[3px] bg-card text-foreground hover:bg-sunken ${barColors[s.estado] || 'border-l-muted-foreground'}`
                                  : `rounded-md ${estadoColors[s.estado] || 'bg-muted border-border'}`
                              }`}
                            >
                              <div className="flex items-center gap-1">
                                {!cal && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColors[s.estado] || 'bg-gray-400'}`} />}
                                {s.match_day && (
                                  <span className="text-[9px] font-bold text-muted-foreground bg-muted/80 px-1 rounded">
                                    {s.match_day}
                                  </span>
                                )}
                                <span className="text-[10px] font-medium truncate">
                                  {s.titulo}
                                </span>
                              </div>
                              {s.duracion_total && (
                                <div className="flex items-center gap-1 ml-3 mt-0.5">
                                  <Clock className="h-2.5 w-2.5 text-muted-foreground" />
                                  <span className="text-[9px] text-muted-foreground">{s.duracion_total}min</span>
                                </div>
                              )}
                            </Link>
                          )
                        })}

                        {/* Empty day (no content, not past) -- subtle placeholder */}
                        {isEmpty && !isPast && (
                          <div className="flex items-center justify-center py-3 opacity-0 group-hover:opacity-40 transition-opacity">
                            <span className="text-[9px] text-muted-foreground">Pulsa + para anadir</span>
                          </div>
                        )}

                        {/* Past empty day */}
                        {isEmpty && isPast && (
                          <div className="flex items-center justify-center py-3 opacity-20">
                            <span className="text-[9px]">—</span>
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
                    </div> {/* end WEEK GRID */}
                  </div>
                )
              })}

              {/* Legend bar — hidden on mobile (Cal: botón "Leyenda" en la cabecera) */}
              {cal ? null : (
              <div className={`hidden md:flex flex-wrap items-center gap-x-5 gap-y-1 px-4 py-2.5 border-t bg-muted/20 text-[11px] text-muted-foreground ${cal ? 'lg:shrink-0 lg:py-1.5' : ''}`}>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-3 rounded-sm bg-emerald-500" /> Microciclo
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" /> Sesión
                </span>
                <span className="flex items-center gap-1.5">
                  <Localia valor="local" conTexto /> 
                </span>
                <span className="flex items-center gap-1.5">
                  <Localia valor="visitante" conTexto /> 
                </span>
                <span className="flex items-center gap-1.5">
                  <Moon className="h-3 w-3 text-slate-500" /> Descanso
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-green-500" /> Completada
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-blue-500" /> Planificada
                </span>
                <span className="text-muted-foreground/30">|</span>
                {Object.entries(MATCH_DAY_COLORS).slice(0, 4).map(([md, colors]) => (
                  <span key={md} className="flex items-center gap-1">
                    <span className={`w-2.5 h-1.5 rounded-sm ${colors.bg} border ${colors.border}`} />
                    <span>{md}</span>
                  </span>
                ))}
                <span className="text-muted-foreground/30">...</span>
              </div>
              )}
            </>
          )}
            </>
          ) : null}
        </CardContent>
      </Card>

      {/* Microciclo popup dialog */}
      <Dialog open={!!selectedMicro} onOpenChange={(open) => !open && setSelectedMicro(null)}>
        <DialogContent className="max-w-md">
          {selectedMicro && (() => {
            const matchCount = getMatchCount(selectedMicro)
            const microType = getMicroType(matchCount)
            const estadoStyle = MICRO_ESTADO_COLORS[estadoDeMicrociclo(selectedMicro)] || MICRO_ESTADO_COLORS.borrador
            const startDate = new Date(selectedMicro.fecha_inicio.slice(0, 10) + 'T12:00:00')
            const endDate = new Date(selectedMicro.fecha_fin.slice(0, 10) + 'T12:00:00')
            const dateRange = `${startDate.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} - ${endDate.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}`
            const structure = WEEKLY_STRUCTURE[microType.key] || WEEKLY_STRUCTURE.standard

            return (
              <>
                <DialogHeader>
                  <div className="flex items-center gap-2">
                    <CalendarDays className="h-5 w-5 text-muted-foreground" />
                    <DialogTitle>Microciclo</DialogTitle>
                    <Badge variant="outline" className={`text-[10px] ${estadoStyle.badge}`}>
                      {estadoDeMicrociclo(selectedMicro).replace('_', ' ')}
                    </Badge>
                  </div>
                  <DialogDescription className="text-xs">
                    {dateRange}
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                  {/* Type */}
                  <div>
                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tipo</span>
                    <p className="text-sm mt-0.5">{microType.label}</p>
                  </div>

                  {/* Objectives */}
                  {(selectedMicro.objetivo_principal || selectedMicro.objetivo_tactico || selectedMicro.objetivo_fisico) && (
                    <div className="space-y-2">
                      <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Objetivos</span>
                      {selectedMicro.objetivo_principal && (
                        <p className="text-sm"><span className="font-medium">Principal:</span> {selectedMicro.objetivo_principal}</p>
                      )}
                      {selectedMicro.objetivo_tactico && (
                        <p className="text-sm"><span className="font-medium">Tactico:</span> {selectedMicro.objetivo_tactico}</p>
                      )}
                      {selectedMicro.objetivo_fisico && (
                        <p className="text-sm"><span className="font-medium">Fisico:</span> {selectedMicro.objetivo_fisico}</p>
                      )}
                    </div>
                  )}

                  {/* Weekly structure */}
                  <div>
                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Estructura semanal</span>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {structure.map((step, i) => {
                        const mdKey = step.split(' ')[0]
                        const mdColor = MATCH_DAY_COLORS[mdKey]
                        return (
                          <span
                            key={i}
                            className={`text-[10px] font-medium px-2 py-1 rounded-md border ${
                              mdColor
                                ? `${mdColor.bg} ${mdColor.border} ${mdColor.text}`
                                : 'bg-muted border-border text-muted-foreground'
                            }`}
                          >
                            {step}
                          </span>
                        )
                      })}
                    </div>
                  </div>

                  {/* Link to full microciclo */}
                  <Link
                    href={`/microciclos/${selectedMicro.id}`}
                    className="flex items-center gap-1 text-sm text-primary hover:underline pt-2 border-t"
                    onClick={() => setSelectedMicro(null)}
                  >
                    Ver microciclo completo
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </>
            )
          })()}
        </DialogContent>
      </Dialog>
    </>
  )
}

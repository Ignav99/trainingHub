'use client'

import Link from 'next/link'
import { CalendarPlus, ChevronRight, ClipboardCheck, Moon, Plus, Swords, Users } from 'lucide-react'
import { Estado } from '@/components/ui/estado'
import { Localia } from '@/components/ui/localia'
import { TeamCrest } from '@/components/ui/team-crest'
import { Skeleton } from '@/components/ui/skeleton'
import { esClaveMD, MD_HSL, MD_NOMBRE, numeroSesion } from '@/lib/calendarioColores'
import type { DashboardResumen, DashboardPlantilla } from '@/lib/api/dashboard'
import type { Sesion } from '@/types'

interface HoyMovilProps {
  proximoPartido: DashboardResumen['proximo_partido'] | undefined
  ligaPosition: { posicion: number; puntos: number } | null
  plantilla: DashboardPlantilla | undefined
  loading: boolean
  sesionesHoy: Sesion[]
  descansoHoy: boolean
  onShowDisponibilidad: () => void
}

function diasHasta(fecha: string) {
  const hoy = new Date()
  const a = Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())
  const [y, m, d] = fecha.slice(0, 10).split('-').map(Number)
  return Math.round((Date.UTC(y, m - 1, d) - a) / 86_400_000)
}

function cuenta(dias: number) {
  if (dias === 0) return 'Hoy'
  if (dias === 1) return 'Mañana'
  return dias > 1 ? `En ${dias} días` : null
}

const ESTADO_TXT: Record<string, string> = {
  completada: 'Completada',
  planificada: 'Planificada',
  borrador: 'Borrador',
  cancelada: 'Cancelada',
}

/** Pantalla de «hoy» en móvil/tablet: próximo partido, sesión de hoy, plantilla y accesos rápidos. */
export function HoyMovil({
  proximoPartido: p,
  ligaPosition,
  plantilla,
  loading,
  sesionesHoy,
  descansoHoy,
  onShowDisponibilidad,
}: HoyMovilProps) {
  const rival = p?.rival?.nombre_corto || p?.rival?.nombre || 'Rival'
  const fecha = p
    ? new Date(p.fecha.slice(0, 10) + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })
    : null
  const c = p ? cuenta(diasHasta(p.fecha)) : null

  const cifras = plantilla
    ? [
        { tipo: 'disponible' as const, valor: plantilla.disponibles, rotulo: 'Disponibles' },
        { tipo: 'tratamiento' as const, valor: (plantilla.lesionados || 0) + (plantilla.en_recuperacion || 0), rotulo: 'En tratamiento' },
        { tipo: 'sancionado' as const, valor: plantilla.sancionados, rotulo: 'Sancionados' },
      ]
    : null

  return (
    <div className="grid gap-3 lg:hidden md:grid-cols-2">
      {/* Próximo partido */}
      <section className="cal-linea bg-card p-4" aria-label="Próximo partido">
        <div className="flex items-center justify-between gap-2">
          <span className="cal-rotulo text-muted-foreground">Próximo partido</span>
          {c && <span className="cal-rotulo border-[1.5px] border-line px-2 py-0.5 text-foreground">{c}</span>}
        </div>
        {loading ? (
          <Skeleton className="mt-3 h-16 w-full" />
        ) : p ? (
          <>
            <div className="mt-3 flex items-start gap-3">
              <TeamCrest src={p.rival?.escudo_url} name={rival} size="md" />
              <div className="min-w-0 flex-1">
                <h2 className="cal-titulo truncate text-xl text-foreground">{rival}</h2>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm tabular-nums text-foreground">
                  <Localia valor={p.localia} conTexto className="text-sm font-semibold" />
                  <span>·</span>
                  <span className="first-letter:uppercase">{fecha}</span>
                  {p.hora && <span>{p.hora.slice(0, 5)}</span>}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {p.jornada ? `Jornada ${p.jornada}` : p.competicion}
                  {ligaPosition && ` · ${ligaPosition.posicion}º, ${ligaPosition.puntos} pts`}
                </p>
              </div>
            </div>
            <Link
              href={`/partidos?match=${p.id}`}
              className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-[var(--radius)] bg-primary text-sm font-semibold text-primary-foreground active:opacity-90"
            >
              <Users aria-hidden className="h-4 w-4" />
              Convocar
            </Link>
          </>
        ) : (
          <div className="mt-3">
            <h2 className="cal-titulo text-lg text-foreground">Sin partido programado</h2>
            <Link
              href="/partidos/nuevo"
              className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-[var(--radius)] border-[1.5px] border-line text-sm font-semibold text-foreground active:bg-sunken"
            >
              <Plus aria-hidden className="h-4 w-4" />
              Nuevo partido
            </Link>
          </div>
        )}
      </section>

      {/* Sesión de hoy */}
      <section className="cal-linea bg-card p-4" aria-label="Sesión de hoy">
        <span className="cal-rotulo text-muted-foreground">Hoy</span>
        {sesionesHoy.length > 0 ? (
          <ul className="mt-2 space-y-3">
            {sesionesHoy.slice(0, 2).map((s) => {
              const n = numeroSesion(s)
              const md = s.match_day
              return (
                <li key={s.id}>
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-x-2 text-sm tabular-nums text-muted-foreground">
                        {s.hora && <span className="font-semibold text-foreground">{s.hora.slice(0, 5)}</span>}
                        {esClaveMD(md) && (
                          <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold">
                            <span aria-hidden className="h-2 w-2" style={{ background: `hsl(${MD_HSL[md]})` }} />
                            {md} {MD_NOMBRE[md]}
                          </span>
                        )}
                        <span className="text-xs">{ESTADO_TXT[s.estado] ?? s.estado}</span>
                      </p>
                      <h2 className="cal-titulo mt-1 text-lg text-foreground">
                        {n && <span className="mr-1.5 font-mono text-base">{n}</span>}
                        {s.titulo}
                      </h2>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Link
                      href={`/sesiones/${s.id}?fase=convocatoria`}
                      className="flex h-11 items-center justify-center gap-2 rounded-[var(--radius)] border-[1.5px] border-line text-sm font-semibold text-foreground active:bg-sunken"
                    >
                      <ClipboardCheck aria-hidden className="h-4 w-4" />
                      Pasar lista
                    </Link>
                    <Link
                      href={`/sesiones/${s.id}`}
                      className="flex h-11 items-center justify-center gap-2 rounded-[var(--radius)] bg-primary text-sm font-semibold text-primary-foreground active:opacity-90"
                    >
                      Abrir
                      <ChevronRight aria-hidden className="h-4 w-4" />
                    </Link>
                  </div>
                </li>
              )
            })}
            {sesionesHoy.length > 2 && (
              <li>
                <Link href="/sesiones" className="text-sm text-muted-foreground underline underline-offset-4">
                  +{sesionesHoy.length - 2} más hoy
                </Link>
              </li>
            )}
          </ul>
        ) : (
          <div className="mt-2">
            <h2 className="cal-titulo flex items-center gap-2 text-lg text-foreground">
              {descansoHoy && <Moon aria-hidden className="h-4 w-4" />}
              {descansoHoy ? 'Día de descanso' : 'Hoy no hay sesión'}
            </h2>
            <Link
              href="/sesiones/nueva"
              className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-[var(--radius)] border-[1.5px] border-line text-sm font-semibold text-foreground active:bg-sunken"
            >
              <Plus aria-hidden className="h-4 w-4" />
              Nueva sesión
            </Link>
          </div>
        )}
      </section>

      {/* Estado de la plantilla */}
      <section aria-label="Estado de la plantilla" className="md:col-span-2">
        <div className="grid grid-cols-3 gap-2">
          {(cifras ?? [
            { tipo: 'neutro' as const, valor: '–', rotulo: 'Disponibles' },
            { tipo: 'neutro' as const, valor: '–', rotulo: 'En tratamiento' },
            { tipo: 'neutro' as const, valor: '–', rotulo: 'Sancionados' },
          ]).map((x) => (
            <button
              key={x.rotulo}
              type="button"
              onClick={onShowDisponibilidad}
              disabled={!cifras}
              aria-label={`${x.rotulo}: ${x.valor}. Ver lista`}
              className="cal-linea flex min-h-[5rem] flex-col items-start justify-between bg-card px-3 py-2.5 text-left active:bg-sunken"
            >
              <Estado tipo={x.tipo} className="cal-titulo text-2xl tabular-nums text-foreground">
                {x.valor}
              </Estado>
              <span className="text-xs leading-tight text-muted-foreground">{x.rotulo}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Accesos rápidos */}
      <section aria-label="Accesos rápidos" className="md:col-span-2">
        <div className="grid grid-cols-3 gap-2">
          {[
            { href: '/sesiones/nueva', texto: 'Nueva sesión', Icono: CalendarPlus },
            { href: '/partidos/nuevo', texto: 'Nuevo partido', Icono: Swords },
            { href: '/plantilla', texto: 'Plantilla', Icono: Users },
          ].map(({ href, texto, Icono }) => (
            <Link
              key={texto}
              href={href}
              className="cal-linea flex min-h-[4.25rem] flex-col items-center justify-center gap-1 bg-card px-1 text-center text-xs font-semibold text-foreground active:bg-sunken"
            >
              <Icono aria-hidden className="h-5 w-5" />
              {texto}
            </Link>
          ))}
        </div>
      </section>
    </div>
  )
}

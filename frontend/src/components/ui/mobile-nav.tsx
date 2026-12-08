'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard,
  Swords,
  Calendar,
  Users,
  MoreHorizontal,
  Shield,
  BarChart3,
  Settings,
  HeartPulse,
  Trophy,
  PenTool,
  ScanSearch,
  Activity,
  UtensilsCrossed,
  FileStack,
  Library,
  CalendarRange,
  ClipboardList,
  Film,
  X,
} from 'lucide-react'
import { OpenVideoTabLink } from '@/components/video-analyzer/OpenVideoTabLink'

const mainTabs = [
  { name: 'Inicio', href: '/', icon: LayoutDashboard },
  { name: 'Partidos', href: '/partidos', icon: Swords },
  { name: 'Sesiones', href: '/sesiones', icon: Calendar },
  { name: 'Plantilla', href: '/plantilla', icon: Users },
]

const moreGroups = [
  {
    titulo: 'Equipo',
    items: [
      { name: 'Microciclos', href: '/microciclos', icon: CalendarRange },
      { name: 'Ejercicios', href: '/tareas', icon: ClipboardList },
      { name: 'Enfermería', href: '/enfermeria', icon: HeartPulse },
      { name: 'RPE', href: '/rpe', icon: Activity },
      { name: 'Nutrición', href: '/nutricion', icon: UtensilsCrossed },
      { name: 'Base del club', href: '/base-club', icon: Library },
    ],
  },
  {
    titulo: 'Rivales y competición',
    items: [
      { name: 'Rivales', href: '/rivales', icon: Shield },
      { name: 'Competición', href: '/competicion', icon: Trophy },
      { name: 'Estadísticas', href: '/estadisticas', icon: BarChart3 },
      { name: 'Informes', href: '/informes', icon: FileStack },
    ],
  },
  {
    titulo: 'Vídeo y pizarra',
    items: [
      { name: 'Vídeo', href: '/video-analisis', icon: ScanSearch },
      { name: 'Cortes', href: '/biblioteca-cortes', icon: Film },
      { name: 'Pizarra', href: '/pizarra-tactica', icon: PenTool },
    ],
  },
  {
    titulo: 'Cuenta',
    items: [{ name: 'Configuración', href: '/configuracion', icon: Settings }],
  },
]
const moreTabs = moreGroups.flatMap((g) => g.items)

export function MobileBottomNav() {
  const pathname = usePathname()
  const [moreOpen, setMoreOpen] = useState(false)

  // Al cambiar de pantalla la hoja se cierra sola; con la hoja abierta el fondo no hace scroll.
  useEffect(() => { setMoreOpen(false) }, [pathname])
  useEffect(() => {
    if (!moreOpen) return
    const previo = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previo }
  }, [moreOpen])

  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname.startsWith(href)
  const enMas = moreTabs.some((t) => isActive(t.href))

  return (
    <>
      {moreOpen && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Más opciones">
          <div className="fixed inset-0 bg-black/45" onClick={() => setMoreOpen(false)} />
          <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-50 flex max-h-[78dvh] flex-col rounded-t-2xl border-t bg-card shadow-2xl">
            <div className="relative flex items-center justify-center px-4 pb-1 pt-3">
              <span aria-hidden="true" className="h-1 w-10 rounded-full bg-border" />
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="objetivo-44 absolute right-1 top-0.5 rounded-full text-muted-foreground"
                aria-label="Cerrar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 overflow-y-auto overscroll-contain px-3 pb-4 pt-1">
              {moreGroups.map((g) => (
                <section key={g.titulo} aria-label={g.titulo}>
                  <h3 className="cal-rotulo px-1 pb-1.5 text-muted-foreground">{g.titulo}</h3>
                  <div className="grid grid-cols-3 gap-2">
                    {g.items.map((tab) => (
                      <div key={tab.href} className="flex flex-col items-stretch">
                        <Link
                          href={tab.href}
                          onClick={() => setMoreOpen(false)}
                          className={`flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-xl border px-1 py-2 text-center text-xs leading-tight transition-colors active:scale-[.98] ${
                            isActive(tab.href)
                              ? 'border-primary/40 bg-primary/10 font-semibold text-primary'
                              : 'border-border text-foreground'
                          }`}
                        >
                          <tab.icon className="h-6 w-6 shrink-0" aria-hidden="true" />
                          <span className="max-w-full truncate">{tab.name}</span>
                        </Link>
                        {tab.href === '/video-analisis' ? <OpenVideoTabLink variant="text" /> : null}
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </div>
        </div>
      )}

      <nav
        aria-label="Navegación principal"
        className="fixed bottom-0 left-0 right-0 z-30 max-w-full overflow-x-clip border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="flex min-h-[56px] min-w-0 items-stretch justify-around">
          {mainTabs.map((tab) => {
            const activa = isActive(tab.href)
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={activa ? 'page' : undefined}
                className={`relative flex min-h-[56px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 transition-colors active:bg-muted/60 ${
                  activa ? 'text-primary' : 'text-muted-foreground'
                }`}
              >
                {activa && <span aria-hidden="true" className="absolute inset-x-5 top-0 h-[3px] rounded-b-full bg-primary" />}
                <tab.icon className={`h-6 w-6 shrink-0 ${activa ? 'stroke-[2.4]' : ''}`} aria-hidden="true" />
                <span className="max-w-full truncate text-[11px] font-medium leading-none">
                  {tab.href === '/' ? (<><span className="no-cal">{tab.name}</span><span className="solo-cal">Hoy</span></>) : tab.name}
                </span>
              </Link>
            )
          })}
          <button
            type="button"
            onClick={() => setMoreOpen(!moreOpen)}
            aria-expanded={moreOpen}
            className={`relative flex min-h-[56px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 transition-colors active:bg-muted/60 ${
              moreOpen || enMas ? 'text-primary' : 'text-muted-foreground'
            }`}
          >
            {enMas && !moreOpen && <span aria-hidden="true" className="absolute inset-x-5 top-0 h-[3px] rounded-b-full bg-primary" />}
            <MoreHorizontal className="h-6 w-6" aria-hidden="true" />
            <span className="text-[11px] font-medium leading-none">Más</span>
          </button>
        </div>
      </nav>
    </>
  )
}

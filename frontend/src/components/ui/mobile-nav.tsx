'use client'

import { useState } from 'react'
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
  X,
  ArrowLeftRight,
  Building2,
  MessagesSquare,
} from 'lucide-react'
import { useHayLlamamientos } from '@/components/llamamientos/LlamamientosBadge'
import { useHayMensajes, useTieneCanalClub } from '@/components/comunicacion/ComunicacionBadge'
import { cifraBadge } from '@/lib/comunicacion'
import { OpenVideoTabLink } from '@/components/video-analyzer/OpenVideoTabLink'

const mainTabs = [
  { name: 'Inicio', href: '/', icon: LayoutDashboard },
  { name: 'Partidos', href: '/partidos', icon: Swords },
  { name: 'Sesiones', href: '/sesiones', icon: Calendar },
  { name: 'Plantilla', href: '/plantilla', icon: Users },
]

const moreTabs = [
  { name: 'Llamamientos', href: '/llamamientos', icon: ArrowLeftRight },
  { name: 'Comunicación', href: '/comunicacion', icon: MessagesSquare },
  { name: 'Base del club', href: '/base-club', icon: Building2 },
  { name: 'Rivales', href: '/rivales', icon: Shield },
  { name: 'Competición', href: '/competicion', icon: Trophy },
  { name: 'Enfermería', href: '/enfermeria', icon: HeartPulse },
  { name: 'RPE', href: '/rpe', icon: Activity },
  { name: 'Nutrición', href: '/nutricion', icon: UtensilsCrossed },
  { name: 'Video', href: '/video-analisis', icon: ScanSearch },
  { name: 'Biblioteca', href: '/biblioteca-cortes', icon: Library },
  { name: 'Pizarra', href: '/pizarra-tactica', icon: PenTool },
  { name: 'Estadísticas', href: '/estadisticas', icon: BarChart3 },
  { name: 'Informes', href: '/informes', icon: FileStack },
  { name: 'Configuración', href: '/configuracion', icon: Settings },
]

export function MobileBottomNav() {
  const pathname = usePathname()
  const [moreOpen, setMoreOpen] = useState(false)
  const pendientes = useHayLlamamientos()
  const sinLeer = useHayMensajes()
  const tieneCanal = useTieneCanalClub()

  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname.startsWith(href)

  return (
    <>
      {moreOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMoreOpen(false)} />
          <div className="fixed bottom-16 left-0 right-0 bg-card border-t rounded-t-2xl shadow-2xl z-50 safe-bottom">
            <div className="flex items-center justify-between px-4 py-3 border-b">
              <span className="text-sm font-semibold">Más opciones</span>
              <button onClick={() => setMoreOpen(false)} className="p-1 rounded-full hover:bg-muted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 p-3 max-h-[50vh] overflow-y-auto">
              {moreTabs.filter((tab) => tab.href !== '/comunicacion' || tieneCanal).map((tab) => (
                <div key={tab.href} className="flex flex-col items-center gap-1">
                  <Link
                    href={tab.href}
                    onClick={() => setMoreOpen(false)}
                    className={`flex w-full flex-col items-center gap-1.5 p-3 rounded-xl text-xs min-h-[64px] justify-center transition-colors ${
                      isActive(tab.href)
                        ? 'bg-primary/10 text-primary font-medium'
                        : 'text-muted-foreground hover:bg-muted'
                    }`}
                  >
                    <tab.icon className="h-6 w-6" />
                    {tab.name}
                    {tab.href === '/llamamientos' && pendientes > 0 && (
                      <span className="rounded-[2px] bg-destructive px-1.5 text-[11px] font-bold tabular-nums text-destructive-foreground">{pendientes}</span>
                    )}
                    {tab.href === '/comunicacion' && sinLeer > 0 && (
                      <span className="rounded-[2px] bg-destructive px-1.5 text-[11px] font-bold tabular-nums text-destructive-foreground">{cifraBadge(sinLeer)}</span>
                    )}
                  </Link>
                  {tab.href === '/video-analisis' ? <OpenVideoTabLink variant="text" /> : null}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <nav className="fixed bottom-0 left-0 right-0 z-30 lg:hidden bg-card border-t safe-bottom max-w-full overflow-x-clip">
        <div className="flex items-center justify-around min-h-[52px] min-w-0">
          {mainTabs.map((tab) => (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex flex-1 flex-col items-center justify-center gap-0.5 px-1 py-2 min-w-0 min-h-[48px] transition-colors ${
                isActive(tab.href) ? 'text-primary' : 'text-muted-foreground'
              }`}
            >
              <tab.icon className={`h-5 w-5 shrink-0 ${isActive(tab.href) ? 'stroke-[2.5]' : ''}`} />
              <span className="text-[11px] font-medium truncate max-w-full">
                {tab.href === '/' ? (<><span className="no-cal">{tab.name}</span><span className="solo-cal">Hoy</span></>) : tab.name}
              </span>
            </Link>
          ))}
          <button
            onClick={() => setMoreOpen(!moreOpen)}
            className={`flex flex-1 flex-col items-center justify-center gap-0.5 px-1 py-2 min-w-0 min-h-[48px] transition-colors ${
              moreOpen ? 'text-primary' : 'text-muted-foreground'
            }`}
          >
            <span className="relative">
              <MoreHorizontal className="h-5 w-5" />
              {pendientes + sinLeer > 0 && (
                <span
                  className="absolute -right-1 -top-1 h-2 w-2 rounded-[1px] bg-destructive"
                  aria-label={`${pendientes} llamamientos por responder y ${sinLeer} mensajes sin leer`}
                />
              )}
            </span>
            <span className="text-[11px] font-medium">Más</span>
          </button>
        </div>
      </nav>
    </>
  )
}

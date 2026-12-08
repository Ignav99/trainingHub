'use client'

import { useState, useEffect, useRef, memo, useCallback } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  LayoutDashboard,
  Calendar,
  Settings,
  ChevronDown,
  ChevronRight,
  LogOut,
  Menu,
  X,
  Users,
  Check,
  Swords,
  ScanSearch,
  Shield,
  BarChart3,
  Activity,
  HeartPulse,
  Trophy,
  Flag,
  UtensilsCrossed,
  PenTool,
  FileStack,
  Library,
  Watch,
  Crown,
} from 'lucide-react'
import { NotificationBell } from '@/components/notificaciones/NotificationBell'
import { StaffPanel } from '@/components/tablero/StaffPanel'
import { CentroComunicacion } from '@/components/hub/CentroComunicacion'
import { PinsHost } from '@/components/pins/PinsHost'
import { OpenVideoTabLink } from '@/components/video-analyzer/OpenVideoTabLink'
import { usePersistHydrated } from '@/hooks/usePersistHydrated'
import { preload } from 'swr'
import { apiFetcher } from '@/lib/swr'
import { apiKey } from '@/lib/swr'
import { precargarRuta } from '@/lib/precarga'
import { useAuthStore } from '@/stores/authStore'
import { useEquipoStore } from '@/stores/equipoStore'
import { useClubStore } from '@/stores/clubStore'
import { useSidebarStore } from '@/stores/sidebarStore'
import { ClubAvatar, Avatar } from '@/components/ui/avatar'
import { SplashScreen } from '@/components/ui/splash-screen'
import { LimiteError } from '@/components/errores/LimiteError'
import { SemanaTira } from '@/components/semana/SemanaTira'
import { Toaster } from '@/components/ui/toast'
import { MobileBottomNav } from '@/components/ui/mobile-nav'
import { useIsTablet } from '@/hooks/useMediaQuery'
import { tituloDeRuta } from '@/lib/tituloRuta'
import { InstallPrompt } from '@/components/ui/install-prompt'
import { PaletaComandos, PaletaBoton } from '@/components/comandos/PaletaComandos'
import { registerServiceWorker } from '@/lib/register-sw'
import { isSaludPath } from '@/components/salud/SaludTabs'
import { cn } from '@/lib/utils'
import { useAppearance } from '@/lib/useAppearance'
import { isClubAdminRole, isSuperadminRole } from '@/lib/roles'
import type { Equipo, Usuario } from '@/types'
import { KabineMark } from '@/components/brand/KabineLogo'

// ─── Types ────────────────────────────────────────────────────────────────────

interface ClubTheme {
  colorPrimario: string
  colorSecundario: string
  logoUrl: string | null
}

interface SidebarProps {
  pathname: string
  equipos: Equipo[]
  equipoActivo: Equipo | null
  onSelectEquipo: (equipo: Equipo) => void
  user: Usuario | null
  theme: ClubTheme
  collapsed: boolean
  onClose?: () => void
  onLogout: () => void
}

type NavItem = {
  name: string
  href: string
  icon: React.ComponentType<{ className?: string }>
  match?: (pathname: string) => boolean
}

// ─── Navigation ───────────────────────────────────────────────────────────────

const navigation: NavItem[] = [
  { name: 'Dashboard', href: '/', icon: LayoutDashboard },
  { name: 'Sesiones', href: '/sesiones', icon: Calendar },
  { name: 'Plantilla', href: '/plantilla', icon: Users },
  { name: 'Partidos', href: '/partidos', icon: Swords },
  { name: 'Rivales', href: '/rivales', icon: Shield },
  { name: 'Balón Parado', href: '/abp', icon: Flag },
  { name: 'Competición', href: '/competicion', icon: Trophy },
]

// Directiva del club: no ve las herramientas de un equipo, sí la gestión y los llamamientos.
const clubNavigation: NavItem[] = [
  { name: 'Gestión del club', href: '/gestion', icon: Crown },
]

const saludNavigation: NavItem[] = [
  { name: 'Enfermería', href: '/enfermeria', icon: HeartPulse },
  { name: 'RPE', href: '/rpe', icon: Activity },
  { name: 'Nutrición', href: '/nutricion', icon: UtensilsCrossed },
]

const toolsNavigation: NavItem[] = [
  { name: 'Anotador', href: '/anotador', icon: Watch },
  { name: 'Video Análisis', href: '/video-analisis', icon: ScanSearch },
  { name: 'Biblioteca de cortes', href: '/biblioteca-cortes', icon: Library },
  { name: 'Pizarra Táctica', href: '/pizarra-tactica', icon: PenTool },
  { name: 'Estadísticas', href: '/estadisticas', icon: BarChart3 },
  { name: 'Informes', href: '/informes', icon: FileStack },
]

function isNavActive(item: NavItem, pathname: string) {
  if (item.match) return item.match(pathname)
  if (item.href === '/') return pathname === '/'
  return pathname === item.href || pathname.startsWith(item.href)
}

// ─── Layout ───────────────────────────────────────────────────────────────────

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const router = useRouter()
  const { user, logout, isLoading, isAuthenticated } = useAuthStore()
  const { equipos, equipoActivo, loadEquipos, setEquipoActivo } = useEquipoStore()
  const { theme, isOnboardingComplete } = useClubStore()
  const authHydrated = usePersistHydrated(useAuthStore.persist)
  const clubHydrated = usePersistHydrated(useClubStore.persist)
  const equipoHydrated = usePersistHydrated(useEquipoStore.persist)
  const { collapsed: colapsadaPreferida, toggle: toggleSidebar } = useSidebarStore()
  // Tablet (768–1023): siempre carril compacto; el escritorio respeta la preferencia guardada.
  const esTablet = useIsTablet()
  const collapsed = colapsadaPreferida || esTablet
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const isRevisionSala = pathname.startsWith('/revision/')

  useEffect(() => {
    if (!authHydrated || isRevisionSala) return
    if (!isLoading && !isAuthenticated) {
      router.push('/login')
    }
  }, [authHydrated, isLoading, isAuthenticated, router, isRevisionSala])

  useEffect(() => {
    // Platform superadmin has no club — never show it the regular club
    // dashboard (which would otherwise try to load/display a stale or
    // arbitrary team). Send it to its own control panel instead.
    if (!isRevisionSala && !isLoading && isAuthenticated && isSuperadminRole(user?.rol)) {
      router.replace('/admin')
    }
    // Club admin/coordinator manage the whole club (all teams, staff, roles,
    // invites) from /gestion — never the single-team OPERATIONAL dashboard
    // ("/", the home route with the team calendar/microciclos). Only bounce
    // them off that specific route: a blanket "redirect unless under
    // /gestion" used to fire on every mount (including a hard refresh or
    // direct link to /gestion/equipos/[id], /configuracion, /rivales/[id],
    // etc.) and stomped whatever route the admin was actually on — including
    // pages they're explicitly allowed to use (Configuración, Rivales).
    if (!isLoading && isAuthenticated && isClubAdminRole(user?.rol) && pathname === '/') {
      router.replace('/gestion')
    }
  }, [isLoading, isAuthenticated, user, router, pathname, isRevisionSala])

  const isClubOnlyRole = isSuperadminRole(user?.rol) || isClubAdminRole(user?.rol)

  useEffect(() => {
    if (!equipoHydrated) return
    if (isAuthenticated && !isClubOnlyRole) {
      loadEquipos()
    }
  }, [equipoHydrated, isAuthenticated, isClubOnlyRole, loadEquipos])

  useEffect(() => {
    if (!authHydrated || !clubHydrated) return
    if (isRevisionSala) return
    if (isAuthenticated && !isOnboardingComplete && pathname !== '/onboarding') {
      router.push('/onboarding')
    }
  }, [authHydrated, clubHydrated, isAuthenticated, isOnboardingComplete, pathname, router, isRevisionSala])

  useEffect(() => {
    // The shell used to stay on the splash until every one of these requests
    // finished (up to 15s). Paint as soon as the team is known and warm the
    // lists the pages actually read, in the background.
    if (isClubOnlyRole || !isAuthenticated || !equipoActivo?.id) return
    const eid = equipoActivo.id

    const now = new Date()
    const y = now.getFullYear()
    const m = now.getMonth()
    const fechaDesde = `${y}-${String(m + 1).padStart(2, '0')}-01`
    const lastDay = new Date(y, m + 1, 0).getDate()
    const fechaHasta = `${y}-${String(m + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
    const hoy = `${y}-${String(m + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

    const critical = [
      apiKey('/jugadores', { equipo_id: eid }),
      apiKey('/sesiones', { page: 1, limit: 10 }),
      apiKey('/partidos', { equipo_id: eid, orden: 'fecha', direccion: 'desc', limit: 50 }),
      apiKey('/dashboard/resumen', { equipo_id: eid }),
      apiKey('/dashboard/plantilla', { equipo_id: eid }),
      apiKey('/microciclos', { equipo_id: eid, estado: 'en_curso', limit: 1 }),
      apiKey('/carga/equipo/' + eid),
    ].filter(Boolean) as string[]

    const later = [
      apiKey('/catalogos/categorias-tarea'),
      apiKey('/sesiones', { equipo_id: eid, estado: 'borrador', limit: 1 }),
      apiKey('/partidos', { equipo_id: eid, solo_jugados: true, limit: 1, orden: 'fecha', direccion: 'desc' }),
      apiKey('/rfef/competiciones', { equipo_id: eid }),
      apiKey('/sesiones', { equipo_id: eid, fecha_desde: fechaDesde, fecha_hasta: fechaHasta, limit: 50 }),
      apiKey('/partidos', { equipo_id: eid, fecha_desde: fechaDesde, fecha_hasta: fechaHasta, limit: 20 }),
      apiKey('/microciclos', { equipo_id: eid, fecha_desde: fechaDesde, fecha_hasta: fechaHasta }),
      apiKey('/descansos', { equipo_id: eid, fecha_desde: fechaDesde, fecha_hasta: fechaHasta }),
      apiKey('/partidos', { equipo_id: eid, solo_pendientes: true, orden: 'fecha', direccion: 'asc', limit: 20 }),
      apiKey('/tareas', { page: 1, limit: 20, equipo_id: eid }),
      apiKey('/medico', { equipo_id: eid }),
      apiKey('/nutricion/planes', { equipo_id: eid, fecha: hoy }),
      apiKey('/nutricion/composicion', { equipo_id: eid }),
      apiKey('/nutricion/suplementos', { equipo_id: eid, activo: true }),
      apiKey('/estadisticas/dashboard', { equipo_id: eid, ambito: 'competicion' }),
      apiKey('/dashboard/carga-semanal', { equipo_id: eid, semanas: 12 }),
      apiKey('/abp', { equipo_id: eid }),
      apiKey('/tactical-boards', { equipo_id: eid }),
      apiKey('/game-models', { equipo_id: eid }),
      apiKey('/rivales', { orden: 'nombre', direccion: 'asc' }),
      apiKey('/wellness/equipo/' + eid),
      apiKey('/wellness/equipo/' + eid + '/alertas'),
    ].filter(Boolean) as string[]

    critical.forEach((key) => { preload(key, apiFetcher) })
    const idle = window.requestIdleCallback ?? ((cb: IdleRequestCallback) => window.setTimeout(() => cb({} as IdleDeadline), 400))
    const cancel = window.cancelIdleCallback ?? window.clearTimeout
    const handle = idle(() => {
      later.forEach((key) => { preload(key, apiFetcher) })
    })
    return () => cancel(handle)
  }, [isAuthenticated, equipoActivo?.id, isClubOnlyRole])

  useEffect(() => {
    registerServiceWorker()
  }, [])

  const handleLogout = useCallback(async () => {
    await logout()
    router.push('/login')
  }, [logout, router])

  const handleCloseSidebar = useCallback(() => setSidebarOpen(false), [])
  const handleOpenSidebar = useCallback(() => setSidebarOpen(true), [])

  const activeTeam = equipoActivo ?? equipos[0] ?? null

  // El QR de la sala es la invitación. No espera equipo, login ni onboarding:
  // si no, la tablet se queda en la pantalla de carga y el ordenador esperando.
  if (isRevisionSala) {
    return (
      <div className="min-h-screen bg-black">
        {children}
        <Toaster />
      </div>
    )
  }

  if (!authHydrated || !clubHydrated || !isAuthenticated || (!isClubOnlyRole && (!equipoHydrated || !activeTeam))) {
    return <SplashScreen />
  }

  const sidebarWidth = cn('md:w-[4.5rem]', colapsadaPreferida ? 'lg:w-[4.5rem]' : 'lg:w-72')
  const contentPad = cn('md:pl-[4.5rem]', colapsadaPreferida ? 'lg:pl-[4.5rem]' : 'lg:pl-72')
  const tituloMovil = tituloDeRuta(pathname)

  return (
    <div data-banda={collapsed ? 'plegada' : 'abierta'} className="app-canvas min-h-screen bg-muted/30 max-lg:max-w-full max-lg:overflow-x-clip">
      {/* Mobile sidebar overlay */}
      <div className={cn('fixed inset-0 z-50 md:hidden', sidebarOpen ? '' : 'hidden')}>
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={handleCloseSidebar} />
        <div className="shell fixed inset-y-0 left-0 w-[min(20rem,86vw)] border-r pb-[env(safe-area-inset-bottom)]">
          <SidebarContent
            pathname={pathname}
            equipos={equipos}
            equipoActivo={activeTeam}
            onSelectEquipo={setEquipoActivo}
            user={user}
            theme={theme}
            collapsed={false}
            onClose={handleCloseSidebar}
            onLogout={handleLogout}
          />
        </div>
      </div>

      {/* Desktop sidebar */}
      <div className={cn('hidden md:fixed md:inset-y-0 md:z-30 md:flex md:flex-col transition-[width] duration-200 ease-out', sidebarWidth)}>
        <div className="shell relative flex min-h-0 flex-1 flex-col border-r">
          <SidebarContent
            pathname={pathname}
            equipos={equipos}
            equipoActivo={activeTeam}
            onSelectEquipo={setEquipoActivo}
            user={user}
            theme={theme}
            collapsed={collapsed}
            onLogout={handleLogout}
          />
          {/* Collapse handle on the sidebar edge */}
          <button
            type="button"
            onClick={toggleSidebar}
            className={cn(
              'absolute top-1/2 -translate-y-1/2 -right-3 z-40 max-lg:hidden',
              'flex h-8 w-6 items-center justify-center',
              'rounded-full border bg-card text-muted-foreground shadow-sm',
              'hover:text-foreground hover:border-foreground/20 hover:shadow',
              'transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
            )}
            title={collapsed ? 'Expandir menú' : 'Compactar menú'}
            aria-label={collapsed ? 'Expandir barra lateral' : 'Compactar barra lateral'}
          >
            {collapsed ? (
              <ChevronRight className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 rotate-180" />
            )}
          </button>
        </div>
      </div>

      {/* Main column */}
      <div className={cn('min-w-0 max-lg:max-w-full max-lg:overflow-x-clip transition-[padding] duration-200 ease-out', contentPad)}>
        {/* Barra superior móvil: menú, título de la pantalla, avisos. Compacta (48 px) y con zona de toque de 44 px. */}
        <div
          className="mobile-bar sticky top-0 z-40 flex h-12 shrink-0 items-center gap-x-1 border-b px-2 pt-[env(safe-area-inset-top)] shadow-sm md:hidden"
          style={{ backgroundColor: theme.colorPrimario, height: 'calc(3rem + env(safe-area-inset-top))' }}
        >
          <button
            type="button"
            className="objetivo-44 rounded-lg"
            style={{ color: 'rgba(255,255,255,0.9)' }}
            onClick={handleOpenSidebar}
            aria-label="Abrir menú"
          >
            <Menu className="h-6 w-6" />
          </button>

          <div className="flex min-w-0 flex-1 items-center gap-2 pl-1">
            {tituloMovil ? (
              <span className="truncate text-base font-semibold text-white">{tituloMovil}</span>
            ) : (
              <>
                <ClubAvatar logoUrl={theme.logoUrl} clubName={user?.organizacion?.nombre} size="sm" />
                <span className="truncate text-sm font-semibold text-white">{user?.organizacion?.nombre || 'Kabin-e'}</span>
              </>
            )}
          </div>

          <NotificationBell variant="header" />
          <Link
            href="/configuracion"
            className="objetivo-44 rounded-lg"
            style={{ color: 'rgba(255,255,255,0.9)' }}
            aria-label="Configuración"
          >
            <Settings className="h-5 w-5" />
          </Link>
        </div>

        {/* Tira de la semana: siempre visible (sticky), solo en Cal */}
        {!isClubOnlyRole && (
          <div className="solo-cal">
            <LimiteError zona="la barra de la semana" silencioso>
              <SemanaTira />
            </LimiteError>
          </div>
        )}

        <main className="min-w-0 max-w-full py-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:py-6 md:pb-6 px-4 sm:px-6 lg:px-8 [html[data-appearance=cal]_&]:py-4 [html[data-appearance=cal]_&]:md:pb-4">
          {children}
        </main>
      </div>
      <MobileBottomNav />
      <InstallPrompt />
      <PaletaComandos />
      <StaffPanel />
      <CentroComunicacion />
      <PinsHost />
      <Toaster />
    </div>
  )
}

// ─── Nav link ─────────────────────────────────────────────────────────────────

function NavLink({
  item,
  pathname,
  collapsed,
  onClose,
}: {
  item: NavItem
  pathname: string
  collapsed: boolean
  onClose?: () => void
}) {
  const active = isNavActive(item, pathname)
  const nombre = useAppearance() === 'cal' && item.href === '/' ? 'Hoy' : item.name
  const equipoId = useEquipoStore((s) => s.equipoActivo?.id)
  const precargar = () => precargarRuta(item.href, equipoId, pathname)
  return (
    <Link
      href={item.href}
      onClick={onClose}
      onMouseEnter={precargar}
      onFocus={precargar}
      onTouchStart={precargar}
      title={collapsed ? nombre : undefined}
      data-active={active ? 'true' : 'false'}
      className={cn(
        'kabine-nav group relative flex items-center gap-x-3 text-sm font-medium',
        collapsed ? 'justify-center px-2 py-2.5' : 'px-3 py-2'
      )}
    >
      <item.icon className="h-5 w-5 shrink-0" />
      {!collapsed && <span className="truncate">{nombre}</span>}
    </Link>
  )
}

// ─── Sidebar ──────────────────────────────────────────────────────────────────

const SidebarContent = memo(function SidebarContent({
  pathname,
  equipos,
  equipoActivo,
  onSelectEquipo,
  user,
  theme,
  collapsed,
  onClose,
  onLogout,
}: SidebarProps) {
  const [equipoDropdownOpen, setEquipoDropdownOpen] = useState(false)
  const [saludOpen, setSaludOpen] = useState(() => isSaludPath(pathname))
  const dropdownRef = useRef<HTMLLIElement>(null)
  // Club-admin/superadmin manage the whole club, not a single team's
  // operational tools — hide the per-team nav (Sesiones, Plantilla, etc.),
  // Salud, Herramientas and the team selector entirely.
  const isClubOnlyRole = isSuperadminRole(user?.rol) || isClubAdminRole(user?.rol)

  useEffect(() => {
    if (isSaludPath(pathname)) setSaludOpen(true)
  }, [pathname])

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setEquipoDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  return (
    <div className="flex grow flex-col gap-y-4 overflow-y-auto pb-4 scrollbar-thin">
      {/* Club header */}
      <div
        className={cn('club-banner flex shrink-0 items-center justify-between', collapsed ? 'px-2 py-3' : 'px-5 py-4')}
        style={{ backgroundColor: theme.colorPrimario }}
      >
        <Link href="/" className={cn('flex items-center gap-3 group min-w-0', collapsed && 'justify-center w-full')}>
          <ClubAvatar logoUrl={theme.logoUrl} clubName={user?.organizacion?.nombre} size={collapsed ? 'md' : 'xl'} />
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-white truncate group-hover:opacity-80 transition-opacity">
                {user?.organizacion?.nombre || 'Kabin-e'}
              </p>
              <p className="no-cal text-[10px] text-white/60 uppercase tracking-wider flex items-center gap-1">
                <KabineMark variant="mono" className="h-3.5 w-3.5" />
                Kabin-e
              </p>
            </div>
          )}
        </Link>
        {onClose && (
          <button onClick={onClose} className="objetivo-44 md:hidden rounded-md hover:bg-white/10">
            <X className="h-5 w-5 text-white/80" />
          </button>
        )}
      </div>

      {/* User + config (where Gestión del Club used to sit) */}
      {user && (
        <div className={cn(collapsed ? 'px-2' : 'px-5')}>
          <div
            className={cn(
              'shell-chip flex items-center rounded-md border',
              collapsed ? 'flex-col justify-center gap-1 p-2' : 'gap-2.5 px-3 py-2.5'
            )}
          >
            <Avatar
              src={user.avatar_url}
              fallback={user.nombre?.charAt(0)?.toUpperCase()}
              size="sm"
            />
            {!collapsed && (
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">
                  {user.nombre} {user.apellidos}
                </p>
                <p className="text-[11px] text-muted-foreground truncate capitalize">
                  {user.rol?.replace('_', ' ')}
                </p>
              </div>
            )}
            <div className={cn('flex shrink-0 items-center', collapsed ? 'flex-col gap-1' : 'gap-1.5')}>
              <NotificationBell />
              <Link
                href="/configuracion"
                onClick={onClose}
                title="Configuración"
                aria-label="Configuración"
                className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-background/80 transition-colors shrink-0"
              >
                <Settings className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      )}

      <nav className={cn('flex flex-1 flex-col', collapsed ? 'px-2' : 'px-5')}>
        <ul role="list" className="flex flex-1 flex-col gap-y-5">
          {isClubAdminRole(user?.rol) && (
          <li>
            <ul role="list" className="space-y-0.5">
              {clubNavigation.map((item) => (
                <li key={item.name}>
                  <NavLink item={item} pathname={pathname} collapsed={collapsed} onClose={onClose} />
                </li>
              ))}
            </ul>
          </li>
          )}
          {!isClubOnlyRole && (
          <li>
            <ul role="list" className="space-y-0.5">
              {navigation.map((item) => (
                <li key={item.name}>
                  <NavLink item={item} pathname={pathname} collapsed={collapsed} onClose={onClose} />
                </li>
              ))}
            </ul>
          </li>
          )}

          {/* Salud group */}
          {!isClubOnlyRole && (
          <li>
            {!collapsed && (
              <button
                type="button"
                onClick={() => setSaludOpen((v) => !v)}
                className="kabine-section w-full flex items-center justify-between px-3 mb-2 hover:text-[hsl(var(--shell-foreground))]"
              >
                <span>Salud</span>
                <ChevronRight className={cn('h-3.5 w-3.5 transition-transform', saludOpen && 'rotate-90')} />
              </button>
            )}
            {collapsed && (
              <div className="kabine-section text-center mb-1.5">
                Salud
              </div>
            )}
            {(collapsed || saludOpen) && (
              <ul role="list" className="space-y-0.5">
                {saludNavigation.map((item) => (
                  <li key={item.name}>
                    <NavLink item={item} pathname={pathname} collapsed={collapsed} onClose={onClose} />
                  </li>
                ))}
              </ul>
            )}
          </li>
          )}

          {/* Herramientas */}
          {!isClubOnlyRole && (
          <li>
            {!collapsed && (
              <div className="kabine-section mb-2 px-3">
                Herramientas
              </div>
            )}
            {collapsed && (
              <div className="kabine-section text-center mb-1.5">
                Tools
              </div>
            )}
            <ul role="list" className="space-y-0.5">
              {toolsNavigation.map((item) => (
                <li key={item.name}>
                  {item.href === '/video-analisis' ? (
                    <div className={cn('flex items-center', collapsed ? 'flex-col gap-0.5' : 'gap-0.5')}>
                      <div className="min-w-0 flex-1">
                        <NavLink item={item} pathname={pathname} collapsed={collapsed} onClose={onClose} />
                      </div>
                      <OpenVideoTabLink />
                    </div>
                  ) : (
                    <NavLink item={item} pathname={pathname} collapsed={collapsed} onClose={onClose} />
                  )}
                </li>
              ))}
            </ul>
          </li>
          )}

          {/* Team selector -- only worth showing when there's actually
              something to switch to; a single-team user can never change
              equipo, so the picker is dead weight taking up sidebar space. */}
          {!isClubOnlyRole && equipos.length > 1 && (
          <li className="mt-auto" ref={dropdownRef}>
            {!collapsed && (
              <div className="kabine-section mb-2 px-3">
                Equipo
              </div>
            )}
            <div className="relative">
              <button
                onClick={() => setEquipoDropdownOpen(!equipoDropdownOpen)}
                title={collapsed ? equipoActivo?.nombre : undefined}
                className={cn(
                  'shell-chip flex w-full items-center rounded-md border text-sm font-medium',
                  collapsed ? 'justify-center p-2' : 'gap-x-3 p-2.5'
                )}
              >
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold text-white shrink-0"
                  style={{ backgroundColor: theme.colorPrimario }}
                >
                  {equipoActivo
                    ? equipoActivo.nombre
                        .split(' ')
                        .map((w: string) => w[0])
                        .join('')
                        .toUpperCase()
                        .slice(0, 2)
                    : '??'}
                </div>
                {!collapsed && (
                  <>
                    <div className="flex-1 text-left min-w-0">
                      <span className="block truncate text-sm">
                        {equipoActivo?.nombre || 'Seleccionar equipo'}
                      </span>
                      {equipoActivo?.categoria && (
                        <span className="block text-[10px] text-muted-foreground truncate">
                          {equipoActivo.categoria} - {equipoActivo.temporada || 'Sin temporada'}
                        </span>
                      )}
                    </div>
                    <ChevronDown
                      className={cn('h-4 w-4 text-muted-foreground transition-transform', equipoDropdownOpen && 'rotate-180')}
                    />
                  </>
                )}
              </button>

              {equipoDropdownOpen && (
                <div
                  className={cn(
                    'absolute bottom-full mb-1 bg-popover border rounded-lg shadow-lg overflow-hidden z-50',
                    collapsed ? 'left-0 w-56' : 'left-0 right-0'
                  )}
                >
                  {equipos.length === 0 ? (
                    <div className="px-3 py-3 text-sm text-muted-foreground text-center">
                      No hay equipos disponibles
                    </div>
                  ) : (
                    <ul className="py-1 max-h-52 overflow-y-auto scrollbar-thin">
                      {equipos.map((equipo) => (
                        <li key={equipo.id}>
                          <button
                            onClick={() => {
                              onSelectEquipo(equipo)
                              setEquipoDropdownOpen(false)
                            }}
                            className="flex w-full items-center gap-3 px-3 py-2 text-sm hover:bg-muted transition-colors"
                          >
                            <div
                              className="w-6 h-6 rounded flex items-center justify-center text-[10px] font-bold text-white"
                              style={{ backgroundColor: theme.colorPrimario }}
                            >
                              {equipo.nombre
                                .split(' ')
                                .map((w: string) => w[0])
                                .join('')
                                .toUpperCase()
                                .slice(0, 2)}
                            </div>
                            <div className="flex-1 text-left min-w-0">
                              <span className="block truncate">{equipo.nombre}</span>
                              {equipo.categoria && (
                                <span className="text-[10px] text-muted-foreground">{equipo.categoria}</span>
                              )}
                            </div>
                            {equipoActivo?.id === equipo.id && <Check className="h-4 w-4 text-primary" />}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </li>
          )}

          <li className={cn((isClubOnlyRole || equipos.length <= 1) && 'mt-auto')}>
            {!collapsed && <PaletaBoton className="mb-1 w-full" />}
            <button
              onClick={onLogout}
              title={collapsed ? 'Cerrar sesión' : undefined}
              className={cn(
                'group flex w-full items-center rounded-lg text-sm font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors',
                collapsed ? 'justify-center px-2 py-2' : 'gap-x-3 px-3 py-2'
              )}
            >
              <LogOut className="h-5 w-5 shrink-0" />
              {!collapsed && 'Cerrar sesión'}
            </button>
          </li>
        </ul>
      </nav>
    </div>
  )
})

SidebarContent.displayName = 'SidebarContent'

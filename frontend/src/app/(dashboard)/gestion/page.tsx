'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Building2,
  Crown,
  LayoutDashboard,
  Trophy,
  Users,
  FileText,
  Scale,
  Loader2,
} from 'lucide-react'
import { useAppearance } from '@/lib/useAppearance'
import { useAuthStore } from '@/stores/authStore'
import { isClubAdminRole, isSuperadminRole } from '@/lib/roles'
import { SelectorTemporadaClub } from './components/SelectorTemporadaClub'
import ClubDashboardTab from './components/ClubDashboardTab'
import TeamsTab from './components/TeamsTab'
import JugadoresClubTab from './components/JugadoresClubTab'
import ReglasTab from './components/ReglasTab'
import AuditTab from './components/AuditTab'
import MiCuentaTab from './components/MiCuentaTab'

const TABS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'equipos', label: 'Equipos', icon: Trophy },
  { id: 'jugadores', label: 'Jugadores', icon: Users },
  { id: 'reglas', label: 'Reglas', icon: Scale },
  { id: 'auditoria', label: 'Auditoria', icon: FileText },
  { id: 'mi-cuenta', label: 'Mi cuenta', icon: Crown },
] as const

type TabId = typeof TABS[number]['id']

export default function GestionPage() {
  const cal = useAppearance() === 'cal'
  const router = useRouter()
  const { user, isAuthenticated, isLoading } = useAuthStore()
  const [activeTab, setActiveTab] = useState<TabId>('dashboard')

  useEffect(() => {
    if (isLoading) return
    if (!isAuthenticated) {
      router.push('/login')
      return
    }
    if (user && !isClubAdminRole(user.rol) && !isSuperadminRole(user.rol)) {
      router.push('/')
    }
  }, [isLoading, isAuthenticated, user, router])

  if (isLoading || !user) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (!isClubAdminRole(user.rol) && !isSuperadminRole(user.rol)) return null

  return (
    <div className={cal ? 'min-h-full' : 'min-h-full bg-gray-50/50'}>
      {/* Header */}
      <div className={cal ? 'border-b border-border bg-card px-4 sm:px-6 py-3 md:py-4' : 'bg-white border-b px-4 sm:px-6 py-3 md:py-4'}>
        <div className="max-w-7xl [[data-banda=plegada]_&]:max-w-none mx-auto">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {!cal && (
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center">
                <Crown className="h-5 w-5 text-white" />
              </div>
            )}
            <div>
              <h1 className={cal ? 'text-lg font-bold text-foreground md:text-xl' : 'text-xl font-bold text-gray-900'}>Gestion del Club</h1>
              <p className={cal ? 'text-sm text-muted-foreground' : 'text-sm text-gray-500'}>Panel de administración</p>
            </div>
            <div className="flex w-full items-center gap-2 md:ml-auto md:w-auto">
              <Link
                href="/base-club"
                className={
                  cal
                    ? 'inline-flex h-11 flex-none items-center gap-2 rounded-[var(--radius)] md:h-9 border border-border bg-card px-3 text-sm font-medium text-foreground hover:bg-sunken'
                    : 'inline-flex h-9 items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50'
                }
              >
                <Building2 className="h-4 w-4" aria-hidden="true" />
                Base del club
              </Link>
              <SelectorTemporadaClub />
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className={cal ? 'border-b border-border bg-card tira-chips md:overflow-x-auto' : 'bg-white border-b tira-chips md:overflow-x-auto'}>
        <div className="max-w-7xl [[data-banda=plegada]_&]:max-w-none mx-auto px-4 sm:px-6">
          <nav className="flex w-max gap-0.5 -mb-px md:w-auto">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  ref={(el) => { if (isActive && el) el.scrollIntoView({ inline: 'center', block: 'nearest' }) }}
                  onClick={() => setActiveTab(tab.id)}
                  className={cal
                    ? `flex min-h-11 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 text-sm ${
                        isActive ? 'border-primary font-semibold text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
                      }`
                    : `
                    flex items-center gap-1.5 px-3 py-3 text-sm font-medium whitespace-nowrap
                    border-b-2 transition-colors
                    ${isActive
                      ? 'border-amber-500 text-amber-700'
                      : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                    }
                  `}
                >
                  <tab.icon className="h-4 w-4" />
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </nav>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl [[data-banda=plegada]_&]:max-w-none mx-auto px-4 sm:px-6 py-4 md:py-6">
        {activeTab === 'dashboard' && <ClubDashboardTab />}
        {activeTab === 'equipos' && <TeamsTab />}
        {activeTab === 'jugadores' && <JugadoresClubTab />}
        {activeTab === 'reglas' && <ReglasTab />}
        {activeTab === 'auditoria' && <AuditTab />}
        {activeTab === 'mi-cuenta' && <MiCuentaTab />}
      </div>
    </div>
  )
}

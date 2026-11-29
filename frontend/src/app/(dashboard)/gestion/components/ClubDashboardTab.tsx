'use client'

import { useEffect, useState } from 'react'
import { Users, UserCheck, Calendar, ClipboardList, Swords, HeartPulse, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { KpiFranja } from '@/components/estadisticas/KpiFranja'
import { useAppearance } from '@/lib/useAppearance'
import { cn } from '@/lib/utils'
import { clubAdminApi } from '@/lib/api/clubAdmin'
import { ControlKpis } from './ControlKpis'
import type { ClubDashboard, ClubEquipo, TeamAnalytics, CoachActivity } from './types'
import { formatRole } from './types'

import {
  BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts'

const COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899', '#14B8A6', '#F97316']

export default function ClubDashboardTab() {
  const cal = useAppearance() === 'cal'
  const [dashboard, setDashboard] = useState<ClubDashboard | null>(null)
  const [equipos, setEquipos] = useState<ClubEquipo[]>([])
  const [analytics, setAnalytics] = useState<{ per_team: TeamAnalytics[]; coach_activity: CoachActivity[] } | null>(null)
  const [loading, setLoading] = useState(true)
  const [meses, setMeses] = useState(6)

  useEffect(() => { loadData() }, [meses])

  const loadData = async () => {
    setLoading(true)
    try {
      const [dash, eq, anal] = await Promise.all([
        clubAdminApi.getDashboard(),
        clubAdminApi.getEquipos(),
        clubAdminApi.getAnalytics(meses),
      ])
      setDashboard(dash)
      setEquipos(eq)
      setAnalytics(anal)
    } catch (err: any) {
      toast.error(err.message || 'Error al cargar dashboard')
    } finally {
      setLoading(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (!dashboard) return null

  const kpiCards = [
    { label: 'Jugadores', value: dashboard.total_jugadores, icon: Users, color: 'text-blue-600', bg: 'bg-blue-50' },
    { label: 'Staff', value: dashboard.total_staff, icon: UserCheck, color: 'text-purple-600', bg: 'bg-purple-50' },
    { label: 'Sesiones (30d)', value: dashboard.sesiones_mes, icon: Calendar, color: 'text-green-600', bg: 'bg-green-50' },
    { label: 'Tareas (30d)', value: dashboard.tareas_mes, icon: ClipboardList, color: 'text-amber-600', bg: 'bg-amber-50' },
    { label: 'Partidos', value: dashboard.partidos_temporada, icon: Swords, color: 'text-red-600', bg: 'bg-red-50' },
    { label: 'Lesiones activas', value: dashboard.lesiones_activas, icon: HeartPulse, color: 'text-rose-600', bg: 'bg-rose-50' },
  ]

  // Chart data
  const teamCompareData = equipos.map(e => ({
    name: e.nombre.length > 12 ? e.nombre.slice(0, 12) + '...' : e.nombre,
    Jugadores: e.num_jugadores,
    Sesiones: e.total_sesiones,
    Tareas: e.total_tareas,
    Partidos: e.num_partidos,
  }))

  const coachData = (analytics?.coach_activity || [])
    .sort((a, b) => b.sesiones_creadas - a.sesiones_creadas)
    .slice(0, 10)
    .map(c => ({
      name: c.nombre.length > 15 ? c.nombre.slice(0, 15) + '...' : c.nombre,
      sesiones: c.sesiones_creadas,
    }))

  const teamPieData = (analytics?.per_team || []).map(t => ({
    name: t.equipo_nombre,
    value: t.sesiones + t.tareas,
  }))

  return (
    <div className="space-y-6">
      {/* Period selector */}
      <div className="flex items-center gap-2">
        <span className={cal ? 'text-sm text-muted-foreground' : 'text-sm text-gray-600'}>Periodo analiticas:</span>
        {[1, 3, 6].map(m => (
          <button
            key={m}
            onClick={() => setMeses(m)}
            aria-pressed={cal ? meses === m : undefined}
            className={cal
              ? cn('min-h-10 border-b-2 px-2 text-sm', meses === m ? 'border-primary font-semibold text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')
              : `px-3 py-1 rounded-lg text-sm font-medium transition-colors ${
              meses === m ? 'bg-amber-500 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {m} mes{m > 1 ? 'es' : ''}
          </button>
        ))}
      </div>

      <ControlKpis />

      {/* KPI Cards */}
      {cal ? (
        <KpiFranja
          gridClass="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4"
          items={kpiCards.map((c) => ({ icon: c.icon, value: c.value, label: c.label }))}
        />
      ) : (
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {kpiCards.map((card) => (
          <div key={card.label} className="bg-white rounded-xl border p-4 hover:shadow-sm transition-shadow">
            <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${card.bg} mb-3`}>
              <card.icon className={`h-4.5 w-4.5 ${card.color}`} />
            </div>
            <p className="text-2xl font-bold text-gray-900 tabular-nums">{card.value}</p>
            <p className="text-xs text-gray-500 mt-0.5">{card.label}</p>
          </div>
        ))}
      </div>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Team comparison */}
        <div className={cal ? 'cal-linea bg-card p-5' : 'bg-white rounded-xl border p-5'}>
          <h3 className={cal ? 'cal-rotulo mb-4' : 'text-sm font-semibold text-gray-900 mb-4'}>Comparacion por equipo</h3>
          {teamCompareData.length > 0 ? (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={teamCompareData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="Sesiones" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Tareas" fill="#10B981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Partidos" fill="#F59E0B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className={cal ? 'py-6 text-sm text-muted-foreground' : 'text-sm text-gray-400 text-center py-10'}>Sin datos</p>
          )}
        </div>

        {/* Sessions by coach */}
        <div className={cal ? 'cal-linea bg-card p-5' : 'bg-white rounded-xl border p-5'}>
          <h3 className={cal ? 'cal-rotulo mb-4' : 'text-sm font-semibold text-gray-900 mb-4'}>Sesiones por entrenador</h3>
          {coachData.length > 0 ? (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={coachData} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis dataKey="name" type="category" tick={{ fontSize: 11 }} width={120} />
                <Tooltip />
                <Bar dataKey="sesiones" fill="#10B981" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className={cal ? 'py-6 text-sm text-muted-foreground' : 'text-sm text-gray-400 text-center py-10'}>Sin datos</p>
          )}
        </div>

        {/* Activity distribution */}
        <div className={cal ? 'cal-linea bg-card p-5' : 'bg-white rounded-xl border p-5'}>
          <h3 className={cal ? 'cal-rotulo mb-4' : 'text-sm font-semibold text-gray-900 mb-4'}>Distribucion de actividad por equipo</h3>
          {teamPieData.length > 0 ? (
            <ResponsiveContainer width="100%" height={280}>
              <PieChart>
                <Pie data={teamPieData} cx="50%" cy="50%" innerRadius={60} outerRadius={100} paddingAngle={2} dataKey="value">
                  {teamPieData.map((_, idx) => (
                    <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <p className={cal ? 'py-6 text-sm text-muted-foreground' : 'text-sm text-gray-400 text-center py-10'}>Sin datos</p>
          )}
        </div>

        {/* Team stats table */}
        <div className={cal ? 'cal-linea bg-card p-5' : 'bg-white rounded-xl border p-5'}>
          <h3 className={cal ? 'cal-rotulo mb-4' : 'text-sm font-semibold text-gray-900 mb-4'}>Resumen por equipo</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th className="pb-2 font-medium text-gray-500">Equipo</th>
                  <th className="pb-2 font-medium text-gray-500 text-right">Jugadores</th>
                  <th className="pb-2 font-medium text-gray-500 text-right">Staff</th>
                  <th className="pb-2 font-medium text-gray-500 text-right">Sesiones</th>
                  <th className="pb-2 font-medium text-gray-500 text-right">Tareas</th>
                  <th className="pb-2 font-medium text-gray-500 text-right">Partidos</th>
                </tr>
              </thead>
              <tbody>
                {equipos.map(e => (
                  <tr key={e.id} className="border-b last:border-0">
                    <td className="py-2 font-medium text-gray-900">{e.nombre}</td>
                    <td className="py-2 text-right tabular-nums">{e.num_jugadores}</td>
                    <td className="py-2 text-right tabular-nums">{e.num_staff}</td>
                    <td className="py-2 text-right tabular-nums">{e.total_sesiones}</td>
                    <td className="py-2 text-right tabular-nums">{e.total_tareas}</td>
                    <td className="py-2 text-right tabular-nums">{e.num_partidos}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Coach activity table */}
      <div className={cal ? 'cal-linea bg-card p-5' : 'bg-white rounded-xl border p-5'}>
        <h3 className={cal ? 'cal-rotulo mb-4' : 'text-sm font-semibold text-gray-900 mb-4'}>Actividad por entrenador (ultimos {meses} meses)</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="pb-2 font-medium text-gray-500">Nombre</th>
                <th className="pb-2 font-medium text-gray-500">Rol</th>
                <th className="pb-2 font-medium text-gray-500 text-right">Sesiones creadas</th>
                <th className="pb-2 font-medium text-gray-500 text-right">Ultimo acceso</th>
              </tr>
            </thead>
            <tbody>
              {(analytics?.coach_activity || [])
                .sort((a, b) => b.sesiones_creadas - a.sesiones_creadas)
                .map(c => (
                  <tr key={c.id} className="border-b last:border-0">
                    <td className="py-2.5 font-medium text-gray-900">{c.nombre}</td>
                    <td className="py-2.5 text-gray-600">{formatRole(c.rol)}</td>
                    <td className="py-2.5 text-right tabular-nums font-medium">{c.sesiones_creadas}</td>
                    <td className="py-2.5 text-right text-gray-500 tabular-nums text-xs">
                      {c.last_login ? new Date(c.last_login).toLocaleDateString('es-ES') : 'Nunca'}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

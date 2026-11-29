'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Plus, Loader2, Trophy } from 'lucide-react'
import { toast } from 'sonner'
import { clubAdminApi } from '@/lib/api/clubAdmin'
import { Button } from '@/components/ui/button'
import { puedeCerrarTemporada } from '@/lib/roles'
import { useAuthStore } from '@/stores/authStore'
import type { ClubEquipo } from './types'
import { CierreTemporadaWizard } from './CierreTemporadaWizard'

export default function TeamsTab() {
  const puedeCerrar = puedeCerrarTemporada(useAuthStore((s) => s.user?.rol))
  const [equipos, setEquipos] = useState<ClubEquipo[]>([])
  const [loading, setLoading] = useState(true)

  // Create team
  const [showCreate, setShowCreate] = useState(false)
  const [newName, setNewName] = useState('')
  const [newCat, setNewCat] = useState('')
  const [newTemp, setNewTemp] = useState('')
  const [creating, setCreating] = useState(false)

  // Cierre de temporada (asistente)
  const [cerrando, setCerrando] = useState<ClubEquipo | null>(null)

  useEffect(() => { loadData() }, [])

  const loadData = async () => {
    setLoading(true)
    try {
      const data = await clubAdminApi.getEquipos()
      setEquipos(data)
    } catch (err: any) {
      toast.error(err.message || 'Error')
    } finally {
      setLoading(false)
    }
  }

  const handleCreate = async () => {
    if (!newName.trim()) return
    setCreating(true)
    try {
      await clubAdminApi.createEquipo({
        nombre: newName.trim(),
        categoria: newCat || undefined,
        temporada: newTemp || undefined,
      })
      toast.success('Equipo creado')
      setShowCreate(false)
      setNewName('')
      setNewCat('')
      setNewTemp('')
      loadData()
    } catch (err: any) {
      toast.error(err.message || 'Error al crear equipo')
    } finally {
      setCreating(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider">
          {equipos.length} equipo{equipos.length !== 1 ? 's' : ''}
        </h3>
        <button
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors"
        >
          <Plus className="h-4 w-4" />
          Crear equipo
        </button>
      </div>

      {/* Create form */}
      {showCreate && (
        <div className="bg-white rounded-xl border p-4 space-y-3">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nombre del equipo"
            className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            autoFocus
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              value={newCat}
              onChange={(e) => setNewCat(e.target.value)}
              placeholder="Categoria (ej: Cadete A)"
              className="border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            />
            <input
              value={newTemp}
              onChange={(e) => setNewTemp(e.target.value)}
              placeholder="Temporada (ej: 2025-26)"
              className="border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            />
          </div>
          <div className="flex gap-2 justify-end">
            <button onClick={() => setShowCreate(false)} className="px-3 py-1.5 text-sm text-gray-600 hover:text-gray-900">
              Cancelar
            </button>
            <button
              onClick={handleCreate}
              disabled={creating || !newName.trim()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
            >
              {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Crear
            </button>
          </div>
        </div>
      )}

      {/* Team cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {equipos.map((eq) => (
          <div key={eq.id} className="cal-linea flex flex-col bg-card">
            <Link href={`/gestion/equipos/${eq.id}`} className="block flex-1 p-4 hover:bg-accent/40 transition-colors">
              <div className="mb-3 flex items-center gap-2">
                <Trophy className="h-4 w-4 flex-none text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0">
                  <h4 className="truncate text-sm font-semibold text-foreground">{eq.nombre}</h4>
                  {eq.categoria && <p className="text-xs text-muted-foreground">{eq.categoria}</p>}
                </div>
              </div>
              <dl className="grid grid-cols-3 gap-2 text-center">
                <div><dt className="cal-rotulo text-muted-foreground">Jugadores</dt><dd className="text-lg font-bold tabular-nums text-foreground">{eq.num_jugadores}</dd></div>
                <div><dt className="cal-rotulo text-muted-foreground">Staff</dt><dd className="text-lg font-bold tabular-nums text-foreground">{eq.num_staff}</dd></div>
                <div><dt className="cal-rotulo text-muted-foreground">Sesiones</dt><dd className="text-lg font-bold tabular-nums text-foreground">{eq.total_sesiones}</dd></div>
              </dl>
              <p className="mt-2 text-xs text-muted-foreground">
                {eq.temporada ? `Temporada ${eq.temporada}` : 'Sin temporada'}
                {eq.activo ? '' : ' · cerrado'}
              </p>
            </Link>
            {eq.activo && puedeCerrar && (
              <div className="border-t border-border p-2">
                <Button variant="ghost" className="min-h-10 w-full" onClick={() => setCerrando(eq)}>
                  Cerrar temporada…
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>

      {equipos.length === 0 && (
        <div className="text-center py-12 text-gray-400">
          <Trophy className="h-10 w-10 mx-auto mb-3 opacity-40" />
          <p className="text-sm">No hay equipos. Crea el primero.</p>
        </div>
      )}

      <CierreTemporadaWizard
        equipo={cerrando}
        onCerrar={() => setCerrando(null)}
        onHecho={() => {
          setCerrando(null)
          loadData()
        }}
      />
    </div>
  )
}

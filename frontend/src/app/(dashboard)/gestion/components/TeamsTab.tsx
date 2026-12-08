'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Plus, Loader2, Trophy } from 'lucide-react'
import { toast } from 'sonner'
import { clubAdminApi } from '@/lib/api/clubAdmin'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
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
          className="flex min-h-11 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          Crear equipo
        </button>
      </div>

      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Crear equipo</DialogTitle>
            <DialogDescription>Añade un equipo a la temporada del club.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nombre del equipo"
              aria-label="Nombre del equipo"
              className="min-h-12 w-full rounded-lg border bg-card px-3 text-base outline-none focus:ring-2 focus:ring-blue-500 md:min-h-11 md:text-sm"
              autoFocus
            />
            <input
              value={newCat}
              onChange={(e) => setNewCat(e.target.value)}
              placeholder="Categoría (ej: Cadete A)"
              aria-label="Categoría"
              className="min-h-12 w-full rounded-lg border bg-card px-3 text-base outline-none focus:ring-2 focus:ring-blue-500 md:min-h-11 md:text-sm"
            />
            <input
              value={newTemp}
              onChange={(e) => setNewTemp(e.target.value)}
              placeholder="Temporada (ej: 2025-26)"
              aria-label="Temporada"
              className="min-h-12 w-full rounded-lg border bg-card px-3 text-base outline-none focus:ring-2 focus:ring-blue-500 md:min-h-11 md:text-sm"
            />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" className="min-h-11" onClick={() => setShowCreate(false)}>Cancelar</Button>
            <Button className="min-h-11" onClick={handleCreate} disabled={creating || !newName.trim()}>
              {creating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Crear equipo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
                <Button variant="ghost" className="min-h-11 w-full" onClick={() => setCerrando(eq)}>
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

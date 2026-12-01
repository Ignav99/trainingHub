'use client'

import { useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { toast } from 'sonner'
import useSWR, { mutate } from 'swr'
import { ArrowLeft, Edit3, Trash2, Loader2, AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { BotonVolver } from '@/components/ui/BotonVolver'
import { useNumeroMicrociclo } from '@/lib/hooks/useNumeroMicrociclo'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { apiKey } from '@/lib/swr'
import { DetailPageSkeleton } from '@/components/ui/page-skeletons'
import { microciclosApi } from '@/lib/api/microciclos'
import { useEquipoStore } from '@/stores/equipoStore'
import { formatDate } from '@/lib/utils'
import type { VistaCompletaMicrociclo, Partido, PaginatedResponse, Jugador, Rival } from '@/types'

import { SalaLunes } from '@/components/microciclos/SalaLunes'
import { ExportarInformeButton } from '@/components/informes/ExportarInformeButton'
import {
  estadoDeMicrociclo,
  ESTADO_MICROCICLO_LABEL,
} from '@/lib/microcicloEstado'

// ============ Component ============
export default function MicrocicloDetallePage() {
  const params = useParams()
  const router = useRouter()
  const { equipoActivo } = useEquipoStore()
  const id = params.id as string

  // WAR ROOM — uses VistaCompletaMicrociclo (includes plan_partido, informe_rival, alertas)
  const { data, isLoading: loading, error: swrError } = useSWR<VistaCompletaMicrociclo>(
    apiKey(`/microciclos/${id}/completo`)
  )
  const error = swrError ? (swrError.message || 'Error al cargar microciclo') : null
  const numeroMicro = useNumeroMicrociclo(
    data?.microciclo?.fecha_inicio?.slice(0, 10),
    data?.microciclo?.fecha_fin?.slice(0, 10),
  )

  // Jugadores for SalaLunes
  const { data: jugadoresResponse } = useSWR<PaginatedResponse<Jugador>>(
    data?.microciclo?.equipo_id
      ? apiKey('/jugadores', { equipo_id: data.microciclo.equipo_id, limit: 100 })
      : null
  )
  const jugadores = jugadoresResponse?.data ?? []

  // Upcoming matches for edit dialog
  const { data: matchesResponse } = useSWR<PaginatedResponse<Partido>>(
    equipoActivo?.id
      ? apiKey('/partidos', {
          equipo_id: equipoActivo.id,
          solo_pendientes: true,
          orden: 'fecha',
          direccion: 'asc',
          limit: 20,
        })
      : null
  )
  const upcomingMatches = matchesResponse?.data || []
  const currentPartido = data?.microciclo?.partidos
  const partidoOptions =
    currentPartido && !upcomingMatches.some((m) => m.id === currentPartido.id)
      ? [currentPartido, ...upcomingMatches]
      : upcomingMatches

  // Edit dialog state
  const [showEdit, setShowEdit] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    partido_id: '',
    rival_id: '',
  })

  // Select options for edit dialog
  const { data: rivalesData } = useSWR<PaginatedResponse<Rival>>(
    equipoActivo?.id ? apiKey('/rivales', { limit: 100 }) : null
  )
  const rivales = rivalesData?.data || []

  // Delete dialog
  const [showDelete, setShowDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const openEdit = () => {
    if (!data) return
    const m = data.microciclo
    setForm({
      partido_id: m.partido_id || '',
      rival_id: m.rival_id || '',
    })
    setShowEdit(true)
  }

  const handleSave = async () => {
    if (!data) return
    setSaving(true)
    try {
      const cleared = !form.partido_id
      await microciclosApi.update(data.microciclo.id, {
        // null limpia el FK; undefined no envía el campo
        partido_id: form.partido_id || null,
        rival_id: form.rival_id || null,
        ...(cleared
          ? { plan_ct: { auto_link_partido: false } }
          : {}),
      } as Parameters<typeof microciclosApi.update>[1])
      setShowEdit(false)
      mutate((key: string) => typeof key === 'string' && key.includes('/microciclos'))
    } catch (err: any) {
      toast.error(err.message || 'Error al guardar')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!data) return
    setDeleting(true)
    try {
      await microciclosApi.delete(data.microciclo.id)
      router.replace('/microciclos')
    } catch (err: any) {
      toast.error(err.message || 'Error al eliminar')
    } finally {
      setDeleting(false)
    }
  }

  // Loading
  if (loading) return <DetailPageSkeleton />

  // Error
  if (error || !data) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <AlertCircle className="h-12 w-12 text-destructive" />
        <p className="text-lg font-medium">{error || 'Microciclo no encontrado'}</p>
        <Button variant="outline" onClick={() => router.push('/')}>
          <ArrowLeft className="h-4 w-4 mr-2" /> Volver al Dashboard
        </Button>
      </div>
    )
  }

  const micro = data.microciclo
  const estadoAuto = estadoDeMicrociclo(micro)
  const numero = numeroMicro(micro)

  return (
    <div className="animate-fade-in space-y-3">
      <BotonVolver href="/microciclos" etiqueta="Microciclos" />

      <SalaLunes
        microcicloId={id}
        data={data}
        jugadores={jugadores}
        onOpenEdit={openEdit}
        titulo={numero ? `Microciclo ${numero}` : 'Microciclo'}
        estadoLabel={ESTADO_MICROCICLO_LABEL[estadoAuto]}
        acciones={
          <>
            <ExportarInformeButton tipo="microciclo" microcicloId={id} label="Exportar semana" />
            <Button variant="outline" size="sm" onClick={openEdit}>
              <Edit3 className="mr-1 h-4 w-4" strokeWidth={1.5} /> Editar
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="text-destructive"
              onClick={() => setShowDelete(true)}
              aria-label="Eliminar microciclo"
              title="Eliminar microciclo"
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.5} />
            </Button>
          </>
        }
      />

      {/* ============ EDIT DIALOG ============ */}
      <Dialog open={showEdit} onOpenChange={(open) => !open && setShowEdit(false)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Partido de la semana</DialogTitle>
            <DialogDescription>
              Se asigna solo el partido de estas fechas. Cámbialo únicamente si no es el correcto.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Partido</Label>
              <select
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={form.partido_id}
                onChange={(e) => {
                  const partidoId = e.target.value
                  const match = partidoOptions.find((m) => m.id === partidoId)
                  setForm({
                    partido_id: partidoId,
                    rival_id: match?.rival_id || form.rival_id,
                  })
                }}
              >
                <option value="">Sin partido asignado</option>
                {partidoOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {formatDate(m.fecha)} - {m.localia === 'local' ? 'vs' : '@'} {m.rival?.nombre || 'Rival'} ({m.competicion})
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-muted-foreground">
                Dejar vacío desactiva la asignación automática de esta semana.
              </p>
            </div>

            <div className="space-y-2">
              <Label>Rival</Label>
              <select
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={form.rival_id}
                onChange={(e) => setForm({ ...form, rival_id: e.target.value })}
              >
                <option value="">Sin rival</option>
                {rivales.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nombre_corto || r.nombre}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEdit(false)}>Cancelar</Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ============ DELETE DIALOG ============ */}
      <Dialog open={showDelete} onOpenChange={(open) => !open && setShowDelete(false)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Eliminar microciclo</DialogTitle>
            <DialogDescription>
              Se eliminará el microciclo pero las sesiones asociadas se mantendrán.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDelete(false)}>Cancelar</Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
              {deleting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Eliminar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

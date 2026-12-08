'use client'

import { useState, useRef } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import useSWR, { mutate } from 'swr'
import {
  Edit,
  Save,
  Loader2,
  AlertCircle,
  CheckCircle,
  Clock,
  Calendar,
  User,
  Activity,
  Shield,
  FileText,
  Upload,
  Trash2,
  Download,
  X,
  Plus,
} from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog'
import { DetailPageSkeleton } from '@/components/ui/page-skeletons'
import { PageHeader } from '@/components/ui/page-header'
import { useAuthStore } from '@/stores/authStore'
import { medicoApi } from '@/lib/api/medico'
import { Jugador, POSICIONES } from '@/lib/api/jugadores'
import { PlayerAvatar } from '@/components/player/PlayerAvatar'
import { apiKey } from '@/lib/swr'
import type { PruebaMedica, RegistroMedico } from '@/types'
import { FaseTratamientoStepper, stepperModeForLesion } from '@/components/ficha-clinica/FaseTratamientoStepper'
import { PasarMolestiaALesion } from '@/components/enfermeria/PasarMolestiaALesion'
import { TratamientoCuaderno } from '@/components/ficha-clinica/TratamientoCuaderno'
import { BodyInjuryMap } from '@/components/ficha-clinica/BodyInjuryMap'
import { FASE_TRATAMIENTO_LABELS } from '@/lib/jugadorTipo'
import { cn } from '@/lib/utils'
import { useAppearance } from '@/lib/useAppearance'
import { Ficha, type FichaEstado } from '@/components/ui/ficha'
import { Estado, type EstadoTipo } from '@/components/ui/estado'
import { BarraFina, VacioCal } from '@/components/salud/SaludCal'

const ESTADO_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  activo: { label: 'Activo', color: 'text-red-700', bg: 'bg-red-100' },
  en_recuperacion: { label: 'En recuperación', color: 'text-amber-700', bg: 'bg-amber-100' },
  alta: { label: 'Alta', color: 'text-green-700', bg: 'bg-green-100' },
  cronico: { label: 'Crónico', color: 'text-purple-700', bg: 'bg-purple-100' },
}

/** Estado del caso en Cal: texto + forma. Activo = baja, en recuperación y crónico = duda, alta = disponible. */
const ESTADO_CAL: Record<string, { tipo: EstadoTipo; ficha: FichaEstado; texto: string }> = {
  activo: { tipo: 'baja', ficha: 'baja', texto: 'activo' },
  en_recuperacion: { tipo: 'duda', ficha: 'duda', texto: 'en recuperación' },
  alta: { tipo: 'disponible', ficha: 'disponible', texto: 'alta' },
  cronico: { tipo: 'duda', ficha: 'duda', texto: 'crónico' },
}

const TIPO_LABELS: Record<string, string> = {
  lesion: 'Lesión',
  enfermedad: 'Enfermedad',
  molestias: 'Molestias',
  rehabilitacion: 'Rehabilitación',
  otro: 'Otro',
}

function daysBetween(d1: string, d2: string): number {
  const start = new Date(d1)
  const end = new Date(d2)
  return Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24))
}

function daysSince(dateStr: string): number {
  return daysBetween(dateStr, new Date().toISOString())
}

function getFileName(url: string): string {
  const parts = url.split('/')
  const last = parts[parts.length - 1]
  // Remove timestamp prefix if present (e.g. "1709999999999_report.pdf")
  const underscoreIdx = last.indexOf('_')
  return underscoreIdx > 0 && underscoreIdx < 14 ? last.slice(underscoreIdx + 1) : last
}

export default function EnfermeriaDetailPage() {
  const params = useParams()
  const router = useRouter()
  const cal = useAppearance() === 'cal'
  const user = useAuthStore((s) => s.user)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // SWR: registro medico
  const { data: registro, isLoading: loadingRegistro, error: registroError } = useSWR<RegistroMedico>(
    params.id ? apiKey(`/medico/${params.id}`) : null
  )

  // SWR: jugador data (depends on registro being loaded)
  const { data: jugador } = useSWR<Jugador>(
    registro?.jugador_id ? apiKey(`/jugadores/${registro.jugador_id}`) : null
  )

  // SWR: parent record (if registro_padre_id exists)
  const { data: registroPadre } = useSWR<RegistroMedico>(
    registro?.registro_padre_id ? apiKey(`/medico/${registro.registro_padre_id}`) : null
  )

  const { data: pruebas = [], mutate: mutatePruebas } = useSWR<PruebaMedica[]>(
    params.id ? apiKey(`/medico/${params.id}/pruebas`) : null,
    () => medicoApi.listPruebas(String(params.id))
  )

  const loading = loadingRegistro
  const error = registroError ? 'Error al cargar el registro médico' : null

  // Edit mode
  const [isEditing, setIsEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editForm, setEditForm] = useState<Record<string, any>>({})

  const [nuevaPrueba, setNuevaPrueba] = useState({ tipo: 'funcional', titulo: '', fecha: new Date().toISOString().slice(0, 10), apto: '' as string })
  const [savingPrueba, setSavingPrueba] = useState(false)

  // File upload
  const [uploading, setUploading] = useState(false)

  // Dar alta dialog
  const [showAlta, setShowAlta] = useState(false)
  const [givingAlta, setGivingAlta] = useState(false)

  // Delete dialog
  const [showDelete, setShowDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  // Rehabilitación dialog
  const [showRehab, setShowRehab] = useState(false)
  const [movingToRehab, setMovingToRehab] = useState(false)
  const [diasRecuperacion, setDiasRecuperacion] = useState<number | undefined>(undefined)
  const [faseRehab, setFaseRehab] = useState('fase_1_control_dolor')
  const [dispRehab, setDispRehab] = useState('individual')

  // Initialize edit form when registro is loaded
  const startEditing = () => {
    if (!registro) return
    setEditForm({
      titulo: registro.titulo,
      descripcion: registro.descripcion,
      diagnostico_fisioterapeutico: registro.diagnostico_fisioterapeutico,
      diagnostico: registro.diagnostico,
      tratamiento: registro.tratamiento,
      medicacion: registro.medicacion,
      dias_baja_estimados: registro.dias_baja_estimados,
      fecha_inicio: registro.fecha_inicio,
      fecha_fin: registro.fecha_fin || '',
      fecha_alta: registro.fecha_alta || '',
      severidad: registro.severidad || '',
      zona_corporal: registro.zona_corporal || '',
      lado: registro.lado || '',
      disponibilidad: registro.disponibilidad || '',
      fase_rtp: registro.fase_rtp || '',
      fase_tratamiento: registro.fase_tratamiento || '',
      zonas: registro.zonas || [],
    })
    setIsEditing(true)
  }

  const handleSave = async () => {
    if (!registro) return
    setSaving(true)
    try {
      const payload = { ...editForm }
      for (const k of ['severidad', 'lado', 'disponibilidad', 'fase_rtp', 'zona_corporal', 'fase_tratamiento']) {
        if (payload[k] === '') payload[k] = undefined
      }
      await medicoApi.update(registro.id, payload)
      setIsEditing(false)
      mutate((key: string) => typeof key === 'string' && key.includes('/medico'))
    } catch (err) {
      console.error('Error saving:', err)
      toast.error('Error al guardar los cambios')
    } finally {
      setSaving(false)
    }
  }

  const handleDarAlta = async () => {
    if (!registro) return
    setGivingAlta(true)
    try {
      await medicoApi.darAlta(registro.id, {
        fecha_alta: new Date().toISOString().slice(0, 10),
        dias_baja_reales: daysSince(registro.fecha_inicio),
      })
      setShowAlta(false)
      mutate((key: string) => typeof key === 'string' && key.includes('/medico'))
    } catch (err) {
      console.error('Error giving alta:', err)
      toast.error('Error al dar de alta')
    } finally {
      setGivingAlta(false)
    }
  }

  const handleMoveToRehab = async () => {
    if (!registro) return
    setMovingToRehab(true)
    try {
      await medicoApi.moveToRehab(registro.id, {
        dias_recuperacion_estimados: diasRecuperacion,
        fase_rtp: faseRehab,
        disponibilidad: dispRehab,
      })
      setShowRehab(false)
      setDiasRecuperacion(undefined)
      setFaseRehab('fase_1_control_dolor')
      setDispRehab('individual')
      mutate((key: string) => typeof key === 'string' && key.includes('/medico'))
      toast.success('Jugador pasado a rehabilitación')
    } catch (err) {
      console.error('Error moving to rehab:', err)
      toast.error('Error al pasar a rehabilitación')
    } finally {
      setMovingToRehab(false)
    }
  }

  const handleDelete = async () => {
    if (!registro) return
    setDeleting(true)
    try {
      await medicoApi.delete(registro.id)
      mutate((key: string) => typeof key === 'string' && key.includes('/medico'))
      mutate((key: string) => typeof key === 'string' && key.includes('/jugadores'))
      toast.success('Registro eliminado')
      router.push('/enfermeria')
    } catch (err) {
      console.error('Error deleting:', err)
      toast.error('Error al eliminar el registro')
    } finally {
      setDeleting(false)
    }
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !registro) return

    setUploading(true)
    try {
      await medicoApi.uploadDocument(registro.id, file)
      mutate((key: string) => typeof key === 'string' && key.includes('/medico'))
      toast.success('Documento subido correctamente')
    } catch (err) {
      console.error('Error uploading document:', err)
      toast.error('Error al subir el documento')
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleDeleteDoc = async (urlToRemove: string) => {
    if (!registro) return
    try {
      await medicoApi.deleteDocument(registro.id, urlToRemove)
      mutate((key: string) => typeof key === 'string' && key.includes('/medico'))
      toast.success('Documento eliminado')
    } catch (err) {
      console.error('Error deleting doc:', err)
      toast.error('Error al eliminar documento')
    }
  }

  if (loading) {
    return <DetailPageSkeleton />
  }

  if (error || !registro) {
    if (cal) {
      return (
        <VacioCal texto={error || 'Registro no encontrado'}>
          <Link href="/enfermeria" className="text-primary hover:underline">
            Volver a enfermería
          </Link>
        </VacioCal>
      )
    }
    return (
      <div className="text-center py-20">
        <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
        <p className="text-red-600 mb-4">{error || 'Registro no encontrado'}</p>
        <Link href="/enfermeria" className="text-primary hover:underline">
          Volver a enfermería
        </Link>
      </div>
    )
  }

  const estadoConf = ESTADO_CONFIG[registro.estado] || ESTADO_CONFIG.activo
  const estadoCal = ESTADO_CAL[registro.estado] || ESTADO_CAL.activo
  const dias = daysSince(registro.fecha_inicio)
  const fechaVuelta = registro.dias_baja_estimados
    ? new Date(new Date(registro.fecha_inicio).getTime() + registro.dias_baja_estimados * 86400000)
    : null

  // Timeline progress (0-100)
  const timelineProgress = registro.dias_baja_estimados
    ? Math.min(100, (dias / registro.dias_baja_estimados) * 100)
    : 0

  const pos = jugador
    ? POSICIONES[jugador.posicion_principal as keyof typeof POSICIONES]
    : null

  return (
    <div className="max-w-4xl [[data-banda=plegada]_&]:max-w-none mx-auto space-y-6 max-md:pb-36">
      {/* Header */}
      <PageHeader
        title={registro.titulo}
        breadcrumbs={[
          { label: 'Enfermería', href: '/enfermeria' },
          { label: 'Detalle' },
        ]}
        actions={
          cal ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <Estado tipo={estadoCal.tipo}>{estadoCal.texto}</Estado>
              <span className="text-muted-foreground">
                {[
                  (TIPO_LABELS[registro.tipo] || registro.tipo).toLowerCase(),
                  registro.disponibilidad ? registro.disponibilidad.replace('_', ' ') : null,
                  registro.severidad,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>
          ) : (
          <div className="flex items-center gap-2">
            <Badge className={`${estadoConf.bg} ${estadoConf.color} border-0`}>
              {estadoConf.label}
            </Badge>
            <Badge variant="outline">
              {TIPO_LABELS[registro.tipo] || registro.tipo}
            </Badge>
            {registro.disponibilidad && (
              <Badge variant="outline" className="capitalize">
                {registro.disponibilidad.replace('_', ' ')}
              </Badge>
            )}
            {registro.severidad && (
              <Badge variant="secondary" className="capitalize">{registro.severidad}</Badge>
            )}
          </div>
          )
        }
      />

      {/* Fase de tratamiento */}
      {registro.tipo !== 'molestias' && (registro.estado !== 'alta' || isEditing) && (
        <Card className={cal ? undefined : 'border-amber-200 bg-amber-50/40'}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">
              {registro.tipo === 'lesion' ? 'Fase de la lesión' : 'Fase de tratamiento'}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <FaseTratamientoStepper
              mode={registro.tipo === 'lesion' && !isEditing ? stepperModeForLesion(registro.fase_tratamiento) : 'full'}
              value={registro.fase_tratamiento || undefined}
              onChange={async (fase) => {
                await medicoApi.update(registro.id, { fase_tratamiento: fase })
                mutate(apiKey(`/medico/${registro.id}`))
                mutate((key: string) => typeof key === 'string' && key.includes('/jugadores'))
                toast.success(`Fase: ${FASE_TRATAMIENTO_LABELS[fase]}`)
              }}
            />
            {registro.tipo === 'lesion' && !isEditing && registro.estado !== 'alta' ? (
              <p className="text-xs text-muted-foreground">
                Reposo, margen o inicio grupo. El alta cierra el caso.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                En el resto de la app este jugador cuenta como {registro.disponibilidad === 'pleno' ? 'disponible' : 'en tratamiento'}.
              </p>
            )}
          </CardContent>
        </Card>
      )}
      {registro.tipo === 'molestias' && registro.estado !== 'alta' ? (
        <Card className={cal ? undefined : 'border-amber-200 bg-amber-50/40'}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Molestia</CardTitle>
          </CardHeader>
          <CardContent>
          <p className={cal ? 'text-sm' : 'text-sm text-amber-900'}>
            El jugador sigue disponible en plantilla y microciclo. Si la molestia pasa a lesión,
            elige el tipo y si entra en reposo, margen o inicio grupo.
          </p>
          <div className="mt-3">
            <PasarMolestiaALesion
              registroId={registro.id}
              onDone={() => {
                mutate(apiKey(`/medico/${registro.id}`))
                mutate((key: string) => typeof key === 'string' && key.includes('/jugadores'))
                mutate((key: string) => typeof key === 'string' && key.includes('/medico'))
              }}
            />
          </div>
          </CardContent>
        </Card>
      ) : null}

      <BodyInjuryMap
        value={isEditing ? (editForm.zonas ?? registro.zonas) : registro.zonas}
        readOnly={!isEditing}
        onChange={(zonas) => setEditForm({ ...editForm, zonas })}
      />

      {registro.estado !== 'alta' ? (
        <TratamientoCuaderno
          registroId={registro.id}
          variant={registro.tipo === 'molestias' ? 'molestia' : 'lesion'}
        />
      ) : null}

      {registro.tipo !== 'molestias' && (registro.estado !== 'alta' || isEditing) && (
        <Card className={cal ? undefined : 'border-amber-200 bg-amber-50/40'}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Disponibilidad operativa y RTP</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Disponibilidad</label>
              {isEditing ? (
                <select
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm max-md:h-12 max-md:text-base"
                  value={editForm.disponibilidad || ''}
                  onChange={(e) => setEditForm({ ...editForm, disponibilidad: e.target.value || undefined })}
                >
                  <option value="">—</option>
                  <option value="fuera">Reposo</option>
                  <option value="individual">Margen</option>
                  <option value="grupo_adaptado">Inicio grupo</option>
                  <option value="pleno">Disponible</option>
                </select>
              ) : (
                <p className="text-sm font-medium capitalize">{(registro.disponibilidad || '—').replace('_', ' ')}</p>
              )}
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Fase RTP</label>
              {isEditing ? (
                <select
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm max-md:h-12 max-md:text-base"
                  value={editForm.fase_rtp || ''}
                  onChange={(e) => setEditForm({ ...editForm, fase_rtp: e.target.value || undefined })}
                >
                  <option value="">Sin fase</option>
                  <option value="fase_1_control_dolor">1. Control dolor</option>
                  <option value="fase_2_movilidad">2. Movilidad</option>
                  <option value="fase_3_fuerza_base">3. Fuerza base</option>
                  <option value="fase_4_fuerza_funcional">4. Fuerza funcional</option>
                  <option value="fase_5_carrera_lineal">5. Carrera lineal</option>
                  <option value="fase_6_cambios_direccion">6. Cambios dirección</option>
                  <option value="fase_7_entrenamiento_equipo">7. Entreno equipo</option>
                  <option value="fase_8_competicion">8. Competición</option>
                </select>
              ) : (
                <p className="text-sm font-medium">{registro.fase_rtp?.replace(/fase_\d+_/, '').replace(/_/g, ' ') || '—'}</p>
              )}
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Severidad / zona</label>
              {isEditing ? (
                <div className="space-y-2">
                  <select
                    className="w-full rounded-md border bg-background px-3 py-2 text-sm max-md:h-12 max-md:text-base"
                    value={editForm.severidad || ''}
                    onChange={(e) => setEditForm({ ...editForm, severidad: e.target.value || undefined })}
                  >
                    <option value="">Severidad</option>
                    <option value="leve">Leve</option>
                    <option value="moderada">Moderada</option>
                    <option value="grave">Grave</option>
                  </select>
                  <Input className="max-md:h-12 max-md:text-base"
                    value={editForm.zona_corporal || ''}
                    onChange={(e) => setEditForm({ ...editForm, zona_corporal: e.target.value })}
                    placeholder="Zona corporal"
                  />
                </div>
              ) : (
                <p className="text-sm font-medium">
                  {[registro.severidad, registro.zona_corporal, registro.lado].filter(Boolean).join(' · ') || '—'}
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Parent record link */}
      {registroPadre && (
        <div className={cn('flex items-center gap-2 p-3', cal ? 'cal-linea bg-card' : 'rounded-lg bg-amber-50 border border-amber-200')}>
          {cal ? <Estado tipo="aviso" className="text-sm"><span className="sr-only">Aviso</span></Estado> : <Activity className="h-4 w-4 text-amber-600" />}
          <span className={cn('text-sm', !cal && 'text-amber-800')}>
            Recaída de:{' '}
            <Link href={`/enfermeria/${registroPadre.id}`} className={cn('font-medium underline', !cal && 'hover:text-amber-900')}>
              {registroPadre.titulo}
            </Link>
            {' '}({new Date(registroPadre.fecha_inicio).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: '2-digit' })})
          </span>
        </div>
      )}

      {registro.tipo !== 'lesion' && registro.tipo !== 'molestias' && registro.estado === 'activo' && !isEditing && (
        <Button variant="outline" onClick={() => setShowRehab(true)} className="md:hidden h-11 w-full">
          <Activity className="h-4 w-4 mr-2" />
          Pasar a Rehabilitación
        </Button>
      )}
      <div className="acciones-fijas md:justify-end">
          <Button
            variant="outline"
            data-compacto
            aria-label="Eliminar registro"
            onClick={() => setShowDelete(true)}
            className={cn('max-md:h-11 max-md:w-11 max-md:px-0', isEditing && 'max-md:hidden', cal ? 'text-destructive' : 'text-red-600 border-red-200 hover:bg-red-50')}
          >
            <Trash2 className="h-4 w-4 md:mr-2" />
            <span className="max-md:sr-only">Eliminar</span>
          </Button>
          {registro.tipo !== 'lesion' && registro.tipo !== 'molestias' && registro.estado === 'activo' && (
            <Button variant="outline" onClick={() => setShowRehab(true)} className={cn('max-md:hidden', cal ? undefined : 'text-blue-700 border-blue-300 hover:bg-blue-50')}>
              <Activity className="h-4 w-4 mr-2" />
              Pasar a Rehabilitación
            </Button>
          )}
          {registro.estado !== 'alta' && (
            <Button variant="outline" onClick={() => setShowAlta(true)} className={cn('max-md:h-11', isEditing && 'max-md:hidden', cal ? undefined : 'text-green-700 border-green-300 hover:bg-green-50')}>
              <CheckCircle className="h-4 w-4 mr-2" />
              {registro.tipo === 'molestias' ? 'Finalizar molestia' : 'Dar Alta'}
            </Button>
          )}
          {isEditing ? (
            <>
              <Button variant="outline" className="max-md:h-11" onClick={() => setIsEditing(false)}>Cancelar</Button>
              <Button className="max-md:h-11" onClick={handleSave} disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
                Guardar
              </Button>
            </>
          ) : (
            <Button variant="outline" className="max-md:h-11" onClick={startEditing}>
              <Edit className="h-4 w-4 mr-2" />
              Editar
            </Button>
          )}
      </div>

      <div className="animate-fade-in grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left column - Player info */}
        <div className="space-y-6">
          <Card>
            <CardContent className="p-6 max-md:p-4">
              {jugador ? (
                <div className="text-center">
                  {/* Photo */}
                  {cal ? (
                    <div className="mx-auto mb-4 flex justify-center">
                      <Ficha
                        dorsal={jugador.dorsal}
                        estado={estadoCal.ficha}
                        size="lg"
                        label={jugador.apodo || `${jugador.nombre} ${jugador.apellidos}`}
                      />
                    </div>
                  ) : (
                  <div className="mx-auto w-24 h-24 mb-4">
                    <PlayerAvatar player={jugador} size="2xl" className="w-full h-full" />
                  </div>
                  )}

                  <h3 className="text-lg font-bold">
                    {jugador.apodo || `${jugador.nombre} ${jugador.apellidos}`}
                  </h3>
                  {jugador.apodo && (
                    <p className="text-sm text-muted-foreground">{jugador.nombre} {jugador.apellidos}</p>
                  )}

                  <div className="flex items-center justify-center gap-2 mt-2">
                    {!cal && jugador.dorsal && (
                      <span className="bg-gray-900 text-white text-sm font-bold px-2 py-0.5 rounded">
                        #{jugador.dorsal}
                      </span>
                    )}
                    <span className="text-sm text-muted-foreground">{jugador.posicion_principal}</span>
                  </div>

                  <div className="max-md:grid max-md:grid-cols-2 max-md:gap-3">
                  {/* Days counter */}
                  {cal ? (
                    <div className="mt-4 border-t border-border pt-4">
                      <p className="text-3xl font-bold tabular-nums">{dias}</p>
                      <p className="cal-rotulo text-muted-foreground mt-1">{registro.tipo === 'molestias' ? 'días con molestia' : 'días de baja'}</p>
                    </div>
                  ) : (
                  <div className="mt-4 p-4 rounded-lg bg-red-50 border border-red-100">
                    <p className="text-3xl font-bold text-red-700">{dias}</p>
                    <p className="text-sm text-red-600">{registro.tipo === 'molestias' ? 'días con molestia' : 'días de baja'}</p>
                  </div>
                  )}

                  {/* Estimated return */}
                  {fechaVuelta && registro.estado !== 'alta' && (
                    <div className="mt-3 p-3 rounded-lg bg-muted/50">
                      <p className="text-xs text-muted-foreground">Vuelta estimada</p>
                      <p className="font-medium">
                        {fechaVuelta.toLocaleDateString('es-ES', {
                          day: 'numeric',
                          month: 'long',
                          year: 'numeric',
                        })}
                      </p>
                    </div>
                  )}
                  </div>
                </div>
              ) : (
                <div className="text-center py-4 text-muted-foreground">
                  <User className="h-8 w-8 mx-auto mb-2" />
                  <p className="text-sm">Jugador no disponible</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Dates card */}
          <Card>
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center gap-3">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                <div className="flex-1">
                  <p className="text-xs text-muted-foreground">Fecha inicio</p>
                  {isEditing ? (
                    <Input
                      type="date"
                      className="h-7 text-sm max-md:h-12 max-md:text-base"
                      value={editForm.fecha_inicio || ''}
                      onChange={(e) => setEditForm({ ...editForm, fecha_inicio: e.target.value })}
                    />
                  ) : (
                    <p className="text-sm font-medium">
                      {new Date(registro.fecha_inicio).toLocaleDateString('es-ES', {
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      })}
                    </p>
                  )}
                </div>
              </div>
              {(registro.fecha_alta || isEditing) && (
                <div className="flex items-center gap-3">
                  <CheckCircle className={cn('h-4 w-4', cal ? 'text-success' : 'text-green-500')} />
                  <div className="flex-1">
                    <p className="text-xs text-muted-foreground">Fecha alta</p>
                    {isEditing ? (
                      <Input
                        type="date"
                        className="h-7 text-sm max-md:h-12 max-md:text-base"
                        value={editForm.fecha_alta || ''}
                        onChange={(e) => setEditForm({ ...editForm, fecha_alta: e.target.value })}
                      />
                    ) : (
                      <p className="text-sm font-medium">
                        {new Date(registro.fecha_alta!).toLocaleDateString('es-ES', {
                          day: 'numeric',
                          month: 'long',
                          year: 'numeric',
                        })}
                      </p>
                    )}
                  </div>
                </div>
              )}
              {(registro.fecha_fin || isEditing) && (
                <div className="flex items-center gap-3">
                  <Calendar className="h-4 w-4 text-muted-foreground" />
                  <div className="flex-1">
                    <p className="text-xs text-muted-foreground">Fecha fin estimada</p>
                    {isEditing ? (
                      <Input
                        type="date"
                        className="h-7 text-sm max-md:h-12 max-md:text-base"
                        value={editForm.fecha_fin || ''}
                        onChange={(e) => setEditForm({ ...editForm, fecha_fin: e.target.value })}
                      />
                    ) : (
                      <p className="text-sm font-medium">
                        {new Date(registro.fecha_fin!).toLocaleDateString('es-ES', {
                          day: 'numeric',
                          month: 'long',
                          year: 'numeric',
                        })}
                      </p>
                    )}
                  </div>
                </div>
              )}
              {(registro.dias_baja_estimados || isEditing) && (
                <div className="flex items-center gap-3">
                  <Clock className="h-4 w-4 text-muted-foreground" />
                  <div className="flex-1">
                    <p className="text-xs text-muted-foreground">Días estimados</p>
                    {isEditing ? (
                      <Input
                        type="number"
                        className="h-7 text-sm w-24 max-md:h-12 max-md:text-base"
                        value={editForm.dias_baja_estimados || ''}
                        onChange={(e) => setEditForm({ ...editForm, dias_baja_estimados: parseInt(e.target.value) || undefined })}
                      />
                    ) : (
                      <p className="text-sm font-medium">{registro.dias_baja_estimados} días</p>
                    )}
                  </div>
                </div>
              )}
              {registro.dias_baja_reales && (
                <div className="flex items-center gap-3">
                  <Activity className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <p className="text-xs text-muted-foreground">Días reales</p>
                    <p className="text-sm font-medium">{registro.dias_baja_reales} días</p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right column - Clinical details */}
        <div className="lg:col-span-2 space-y-6">
          {/* Recovery timeline */}
          {registro.dias_baja_estimados && registro.estado !== 'alta' && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Progreso de recuperación</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-3">
                  <div className="flex-1">
                    {cal ? (
                      <BarraFina
                        pct={timelineProgress}
                        tono={timelineProgress >= 100 ? 'success' : timelineProgress >= 75 ? 'warning' : 'info'}
                      />
                    ) : (
                    <div className="h-3 bg-gray-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          timelineProgress >= 100 ? 'bg-green-500' : timelineProgress >= 75 ? 'bg-amber-500' : 'bg-blue-500'
                        }`}
                        style={{ width: `${Math.min(100, timelineProgress)}%` }}
                      />
                    </div>
                    )}
                    <div className="flex justify-between text-xs text-muted-foreground mt-1">
                      <span>{new Date(registro.fecha_inicio).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</span>
                      <span>{dias} / {registro.dias_baja_estimados} días</span>
                      <span>
                        {fechaVuelta?.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}
                      </span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Description */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Descripción</CardTitle>
            </CardHeader>
            <CardContent>
              {isEditing ? (
                <div className="space-y-4">
                  <div>
                    <label className="text-sm font-medium mb-1 block">Título</label>
                    <Input className="max-md:h-12 max-md:text-base"
                      value={editForm.titulo || ''}
                      onChange={(e) => setEditForm({ ...editForm, titulo: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-1 block">Descripción</label>
                    <Textarea className="max-md:text-base"
                      value={editForm.descripcion || ''}
                      onChange={(e) => setEditForm({ ...editForm, descripcion: e.target.value })}
                      rows={3}
                    />
                  </div>
                </div>
              ) : (
                <p className="text-sm text-gray-600">
                  {registro.descripcion || 'Sin descripción'}
                </p>
              )}
            </CardContent>
          </Card>

          {/* Clinical details — visible for all CT members */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <Shield className="h-4 w-4" />
                Diagnóstico fisioterapéutico
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isEditing ? (
                <Textarea className="max-md:text-base"
                  value={editForm.diagnostico_fisioterapeutico || ''}
                  onChange={(e) => setEditForm({ ...editForm, diagnostico_fisioterapeutico: e.target.value })}
                  placeholder="Valoración y diagnóstico del fisioterapeuta..."
                  rows={3}
                />
              ) : (
                <p className="text-sm text-gray-600">
                  {registro.diagnostico_fisioterapeutico || 'No especificado'}
                </p>
              )}
            </CardContent>
          </Card>

          {/* Documentos adjuntos */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <FileText className="h-4 w-4" />
                Documentos adjuntos
              </CardTitle>
            </CardHeader>
            <CardContent>
              {/* File list */}
              {registro.documentos_urls && registro.documentos_urls.length > 0 ? (
                <div className="space-y-2 mb-4">
                  {registro.documentos_urls.map((url, idx) => (
                    <div key={idx} className="flex items-center justify-between p-2 rounded-lg border bg-muted/30">
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2 text-sm text-primary hover:underline truncate flex-1 mr-2"
                      >
                        <Download className="h-4 w-4 flex-shrink-0" />
                        {getFileName(url)}
                      </a>
                      <button
                        onClick={() => handleDeleteDoc(url)}
                        aria-label="Eliminar documento"
                        className="objetivo-44 text-gray-400 hover:text-red-500 p-1"
                        title="Eliminar documento"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground mb-4">No hay documentos adjuntos</p>
              )}

              {/* Upload button */}
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                  className="hidden"
                  onChange={handleFileUpload}
                  disabled={uploading}
                />
                <Button
                  variant="outline"
                  size="sm"
                  className="max-md:h-11 max-md:w-full"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                >
                  {uploading ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  ) : (
                    <Upload className="h-4 w-4 mr-2" />
                  )}
                  Subir documento
                </Button>
                <p className="text-xs text-muted-foreground mt-1">PDF, JPG, PNG, DOC, DOCX</p>
              </div>
            </CardContent>
          </Card>

          {/* Pruebas médicas */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <FileText className="h-4 w-4" />
                Pruebas
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {pruebas.length === 0 ? (
                <p className="text-sm text-muted-foreground">Sin pruebas registradas</p>
              ) : (
                <div className="space-y-2">
                  {pruebas.map((p) => (
                    <div key={p.id} className="flex items-start justify-between gap-2 p-2 rounded-lg border bg-muted/20">
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{p.titulo}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {p.tipo} · {new Date(p.fecha).toLocaleDateString('es-ES')}
                          {p.apto == null ? '' : p.apto ? ' · Apto' : ' · No apto'}
                        </p>
                        {p.resultado && <p className="text-xs mt-1 text-muted-foreground">{p.resultado}</p>}
                      </div>
                      <button
                        type="button"
                        aria-label="Eliminar prueba"
                        className="objetivo-44 shrink-0 text-muted-foreground hover:text-red-600 p-1"
                        onClick={async () => {
                          try {
                            await medicoApi.deletePrueba(registro.id, p.id)
                            mutatePruebas()
                          } catch {
                            toast.error('No se pudo eliminar la prueba')
                          }
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t">
                <Input className="max-md:h-12 max-md:text-base"
                  placeholder="Título de la prueba"
                  value={nuevaPrueba.titulo}
                  onChange={(e) => setNuevaPrueba({ ...nuevaPrueba, titulo: e.target.value })}
                />
                <select
                  className="rounded-md border bg-background px-3 py-2 text-sm max-md:h-12 max-md:text-base"
                  value={nuevaPrueba.tipo}
                  onChange={(e) => setNuevaPrueba({ ...nuevaPrueba, tipo: e.target.value })}
                >
                  <option value="imagen">Imagen</option>
                  <option value="reconocimiento">Reconocimiento</option>
                  <option value="isokinetico">Isocinético</option>
                  <option value="gps_campo">GPS / campo</option>
                  <option value="laboratorio">Laboratorio</option>
                  <option value="funcional">Funcional</option>
                  <option value="otro">Otro</option>
                </select>
                <Input className="max-md:h-12 max-md:text-base"
                  type="date"
                  value={nuevaPrueba.fecha}
                  onChange={(e) => setNuevaPrueba({ ...nuevaPrueba, fecha: e.target.value })}
                />
                <select
                  className="rounded-md border bg-background px-3 py-2 text-sm max-md:h-12 max-md:text-base"
                  value={nuevaPrueba.apto}
                  onChange={(e) => setNuevaPrueba({ ...nuevaPrueba, apto: e.target.value })}
                >
                  <option value="">Resultado aptitud</option>
                  <option value="true">Apto</option>
                  <option value="false">No apto</option>
                </select>
                <Button
                  size="sm"
                  className="sm:col-span-2 max-md:h-11"
                  disabled={savingPrueba || !nuevaPrueba.titulo}
                  onClick={async () => {
                    setSavingPrueba(true)
                    try {
                      await medicoApi.createPrueba(registro.id, {
                        tipo: nuevaPrueba.tipo,
                        titulo: nuevaPrueba.titulo,
                        fecha: nuevaPrueba.fecha,
                        apto: nuevaPrueba.apto === '' ? undefined : nuevaPrueba.apto === 'true',
                      })
                      setNuevaPrueba({ tipo: 'funcional', titulo: '', fecha: new Date().toISOString().slice(0, 10), apto: '' })
                      mutatePruebas()
                      toast.success('Prueba añadida')
                    } catch {
                      toast.error('Error al crear la prueba')
                    } finally {
                      setSavingPrueba(false)
                    }
                  }}
                >
                  {savingPrueba ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Plus className="h-4 w-4 mr-2" />}
                  Añadir prueba
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Meta info */}
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Creado: {new Date(registro.created_at).toLocaleDateString('es-ES')}</span>
                <span>Actualizado: {new Date(registro.updated_at).toLocaleDateString('es-ES')}</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Dar Alta Dialog */}
      <Dialog open={showAlta} onOpenChange={setShowAlta}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Dar de Alta</DialogTitle>
            <DialogDescription>
              Se marcará al jugador como disponible y se cerrará este registro médico.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <p className="text-sm">
              <strong>{jugador?.apodo || (jugador ? `${jugador.nombre} ${jugador.apellidos}` : 'Jugador')}</strong> lleva{' '}
              <strong>{dias} días</strong> de baja
              {registro.dias_baja_estimados && (
                <> (estimados: {registro.dias_baja_estimados} días)</>
              )}.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAlta(false)}>
              Cancelar
            </Button>
            <Button onClick={handleDarAlta} disabled={givingAlta} className="bg-green-600 hover:bg-green-700">
              {givingAlta ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <CheckCircle className="h-4 w-4 mr-2" />}
              Confirmar Alta
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Dialog */}
      <Dialog open={showDelete} onOpenChange={setShowDelete}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Eliminar registro</DialogTitle>
            <DialogDescription>
              Esta acción no se puede deshacer. Se eliminará permanentemente este registro médico.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <p className="text-sm">
              ¿Estás seguro de que quieres eliminar <strong>{registro.titulo}</strong>?
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDelete(false)}>
              Cancelar
            </Button>
            <Button onClick={handleDelete} disabled={deleting} variant="destructive">
              {deleting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Trash2 className="h-4 w-4 mr-2" />}
              Eliminar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rehabilitación Dialog */}
      <Dialog open={showRehab} onOpenChange={setShowRehab}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Pasar a Rehabilitación</DialogTitle>
            <DialogDescription>
              El jugador pasará a estado &quot;en recuperación&quot; y el registro cambiará a tipo rehabilitación.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <p className="text-sm">
              <strong>{jugador?.apodo || (jugador ? `${jugador.nombre} ${jugador.apellidos}` : 'Jugador')}</strong> lleva{' '}
              <strong>{dias} días</strong> de baja.
            </p>
            <div>
              <label className="text-sm font-medium block mb-1">Fase RTP inicial</label>
              <select
                className="w-full rounded-md border bg-background px-3 py-2 text-sm max-md:h-12 max-md:text-base"
                value={faseRehab}
                onChange={(e) => setFaseRehab(e.target.value)}
              >
                <option value="fase_1_control_dolor">1. Control dolor</option>
                <option value="fase_2_movilidad">2. Movilidad</option>
                <option value="fase_3_fuerza_base">3. Fuerza base</option>
                <option value="fase_4_fuerza_funcional">4. Fuerza funcional</option>
                <option value="fase_5_carrera_lineal">5. Carrera lineal</option>
                <option value="fase_6_cambios_direccion">6. Cambios dirección</option>
                <option value="fase_7_entrenamiento_equipo">7. Entreno equipo</option>
                <option value="fase_8_competicion">8. Competición</option>
              </select>
            </div>
            <div>
              <label className="text-sm font-medium block mb-1">Disponibilidad</label>
              <select
                className="w-full rounded-md border bg-background px-3 py-2 text-sm max-md:h-12 max-md:text-base"
                value={dispRehab}
                onChange={(e) => setDispRehab(e.target.value)}
              >
                <option value="fuera">Fuera</option>
                <option value="individual">Individual / margen</option>
                <option value="grupo_adaptado">Grupo adaptado</option>
              </select>
            </div>
            <div>
              <label className="text-sm font-medium block mb-1">Días estimados de recuperación</label>
              <Input className="max-md:h-12 max-md:text-base"
                type="number"
                placeholder="Ej: 15"
                value={diasRecuperacion || ''}
                onChange={(e) => setDiasRecuperacion(parseInt(e.target.value) || undefined)}
              />
              <p className="text-xs text-muted-foreground mt-1">Opcional — días estimados desde hoy hasta el alta</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowRehab(false)}>
              Cancelar
            </Button>
            <Button onClick={handleMoveToRehab} disabled={movingToRehab} className="bg-blue-600 hover:bg-blue-700">
              {movingToRehab ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Activity className="h-4 w-4 mr-2" />}
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

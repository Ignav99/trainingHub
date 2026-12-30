'use client'

import { NumberField } from '@/components/ui/input'
import { useState, useEffect, useMemo } from 'react'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import useSWR, { mutate } from 'swr'
import { BotonVolver } from '@/components/ui/BotonVolver'
import {
  ArrowLeft,
  Edit,
  Trash2,
  Save,
  Loader2,
  User,
  Calendar,
  Star,
  AlertCircle,
  CheckCircle,
  Activity,
  Camera,
  ClipboardList,
  Plus,
  ExternalLink,
  BarChart3,
  X,
  UtensilsCrossed,
  CalendarDays,
  Film,
  History,
} from 'lucide-react'
import { toast } from 'sonner'
import { DetailPageSkeleton } from '@/components/ui/page-skeletons'
import { PageHeader } from '@/components/ui/page-header'
import { PlayerRpeCharts } from '@/components/rpe/PlayerRpeCharts'
import { ExportarInformeButton } from '@/components/informes/ExportarInformeButton'
import { AmbitoToggle } from '@/components/estadisticas/AmbitoToggle'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAppearance } from '@/lib/useAppearance'
import { JugadorCabeceraCal } from '@/components/plantilla/JugadorCabeceraCal'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { TeamCrest } from '@/components/ui/team-crest'
import { Skeleton } from '@/components/ui/skeleton'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { equiposApi } from '@/lib/api/equipos'
import type { ClubEquipo } from '@/lib/api/clubAdmin'
import { aplicarTrasladoEnCache, claveAfectadaPorTraslado } from '@/lib/trasladoCache'
import { jugadoresApi, POSICIONES, ESTADOS_JUGADOR } from '@/lib/api/jugadores'
import type { Jugador, JugadorUpdate } from '@/lib/api/jugadores'
import { PlayerAvatar } from '@/components/player/PlayerAvatar'
import { UltimaAntropometria } from '@/components/ficha-clinica/FichaClinicaPanel'
import { TrabajoIndividualPanel, type SeccionTrabajo } from '@/components/trabajo-individual/TrabajoIndividualPanel'
import { BibliotecaCortesPanel } from '@/components/biblioteca/BibliotecaCortesPanel'
import { cargaApi } from '@/lib/api/carga'
import { wellnessApi } from '@/lib/api/wellness'
import { convocatoriasApi } from '@/lib/api/convocatorias'
import { nutricionApi } from '@/lib/api/nutricion'
import { entrenamientosMargenApi } from '@/lib/api/entrenamientosMargen'
import { AMBITO_AMISTOSOS, AMBITO_COMPETICION, AMBITO_TODOS, enAmbito, esAmistoso, type PartidoAmbito } from '@/lib/partidoAmbito'
import { apiKey, apiFetcher } from '@/lib/swr'
import { ApiError } from '@/lib/api/client'
import { useAuthStore } from '@/stores/authStore'
import { useEquipoStore } from '@/stores/equipoStore'
import { useClubStore } from '@/stores/clubStore'
import { isClubAdminRole, isSuperadminRole } from '@/lib/roles'
import { equipoParaEscritura, equipoParaPermisos } from '@/lib/llamamientos'
import { ProcedenciaBanner } from '@/components/llamamientos/ProcedenciaBanner'
import { FichaSinAcceso } from '@/components/llamamientos/FichaSinAcceso'
import { TrayectoriaClub } from '@/components/plantilla/TrayectoriaClub'
import type { RegistroMedico, CargaDiaria, CargaJugador, WellnessEntry, Convocatoria, ConvocatoriasJugadorStats, NutricionOverview, SuplementacionJugador, EntrenamientoMargenHistory } from '@/types'
import { FASES_RECUPERACION } from '@/types'
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceArea,
  Cell,
} from 'recharts'

export default function JugadorDetailPage() {
  const params = useParams()
  const router = useRouter()
  const searchParams = useSearchParams()
  const cal = useAppearance() === 'cal'
  const [saving, setSaving] = useState(false)
  const [isEditing, setIsEditing] = useState(searchParams.get('edit') === 'true')
  const [activeTab, setActiveTab] = useState<'datos' | 'estadisticas' | 'carga' | 'trabajo' | 'videos' | 'trayectoria'>(
    () => tabDesdeUrl(searchParams.get('tab'))
  )
  const [seccionTrabajo, setSeccionTrabajo] = useState<SeccionTrabajo>(
    () => (searchParams.get('tab') === 'plan' ? 'plan' : 'valoracion')
  )

  useEffect(() => {
    const tab = searchParams.get('tab')
    if (tab) {
      setActiveTab(tabDesdeUrl(tab))
      if (tab === 'plan') setSeccionTrabajo('plan')
    }
  }, [searchParams])

  // Form state
  const [formData, setFormData] = useState<JugadorUpdate>({})
  const [uploadingPhoto, setUploadingPhoto] = useState(false)

  // SWR for jugador detail
  const { data: jugador, isLoading: loading, error: swrError } = useSWR<Jugador>(
    `/jugadores/${params.id}`
  )

  // Jugador de otro equipo (no soy staff del suyo): los endpoints por equipo deciden permisos
  // con MI equipo (el backend comprueba el llamamiento con jugador_id). La directiva no tiene
  // equipo activo y conserva el comportamiento de siempre.
  const rolUsuario = useAuthStore((s) => s.user?.rol)
  const esClubSolo = isClubAdminRole(rolUsuario) || isSuperadminRole(rolUsuario)
  const equipoActivoStore = useEquipoStore((s) => s.equipoActivo?.id)
  const misEquipos = useEquipoStore((s) => s.equipos)
  // Lista fresca nada más abrir la ficha (no al pulsar «editar»): la del store se guarda en el navegador
  // y puede tener un solo equipo. La directiva usa la lista completa del club (/club/equipos), la misma
  // de Gestión → Jugadores; el resto, los equipos a los que pertenece.
  const { data: equiposClub } = useSWR<ClubEquipo[]>(esClubSolo ? '/club/equipos' : null, { revalidateOnMount: true })
  const { data: equiposMios } = useSWR(!esClubSolo ? '/equipos?selector-ficha' : null, () => equiposApi.list(), { revalidateOnMount: true })
  const equiposFrescos = esClubSolo
    ? (equiposClub?.length ? { data: equiposClub as unknown as typeof misEquipos } : undefined)
    : equiposMios
  const obligatorios = useClubStore((s) => s.organizacion?.config?.llamamientos_obligatorios === true)
  const miEquipoId = esClubSolo ? undefined : equipoActivoStore
  const esAjeno =
    !!jugador && !!miEquipoId && jugador.equipo_id !== miEquipoId && !misEquipos.some((e) => e.id === jugador.equipo_id)
  const equipoPermisos = equipoParaPermisos(jugador?.equipo_id, esAjeno ? miEquipoId : undefined)
  // Con el flag apagado (modo heredado) el backend deja editar a todo el club: no se cambia.
  const soloLectura = esAjeno && obligatorios
  const estadoError = swrError instanceof ApiError ? swrError.statusCode : undefined
  useEffect(() => {
    if (soloLectura) setIsEditing(false) // ?edit=true no abre la edición de un jugador llamado
  }, [soloLectura])

  // Tarjetas amarillas para la marca de apercibido de la cabecera Cal
  const [amarillasCabecera, setAmarillasCabecera] = useState<number | undefined>(undefined)
  useEffect(() => {
    if (!cal || !jugador?.equipo_id) return
    let vivo = true
    cargaApi
      .getEquipo(jugador.equipo_id)
      .then((res) => {
        if (!vivo) return
        const fila = res.data.find((p) => p.jugador_id === String(params.id))
        setAmarillasCabecera(fila?.tarjetas_amarillas)
      })
      .catch(() => {})
    return () => {
      vivo = false
    }
  }, [cal, jugador?.equipo_id, params.id])

  // SWR for medical records (dot on Ficha clínica). Roles de club (directiva/superadmin): no se
  // pide, porque cada lectura suya queda auditada y descifra diagnósticos solo por pintar un
  // punto; la ficha clínica carga sus datos al abrirla.
  const { data: registrosMedicos } = useSWR<RegistroMedico[] | { data: RegistroMedico[] }>(
    jugador?.equipo_id && !esClubSolo
      ? apiKey('/medico', { equipo_id: equipoPermisos ?? jugador.equipo_id, jugador_id: String(params.id) }, ['equipo_id', 'jugador_id'])
      : null
  )

  const medicalRecords: RegistroMedico[] = registrosMedicos
    ? Array.isArray(registrosMedicos) ? registrosMedicos : (registrosMedicos as any).data || []
    : []

  const openRecords = medicalRecords.filter(
    (r) => r.estado === 'activo' || r.estado === 'en_recuperacion'
  )
  const activeIncident = openRecords.find((r) => r.tipo !== 'molestias')
  const openMolestias = openRecords.filter((r) => r.tipo === 'molestias')

  const error = swrError ? 'Error al cargar el jugador' : null

  // Sync form data when jugador data loads or changes
  useEffect(() => {
    if (jugador) {
      setFormData({
        nombre: jugador.nombre,
        apellidos: jugador.apellidos,
        apodo: jugador.apodo,
        fecha_nacimiento: jugador.fecha_nacimiento,
        dorsal: jugador.dorsal,
        equipo_id: jugador.equipo_id,
        posicion_principal: jugador.posicion_principal,
        posiciones_secundarias: jugador.posiciones_secundarias,
        pierna_dominante: jugador.pierna_dominante,
        nivel_tecnico: jugador.nivel_tecnico,
        nivel_tactico: jugador.nivel_tactico,
        nivel_fisico: jugador.nivel_fisico,
        nivel_mental: jugador.nivel_mental,
        nivel_tecnico_comentario: jugador.nivel_tecnico_comentario,
        nivel_tactico_comentario: jugador.nivel_tactico_comentario,
        nivel_fisico_comentario: jugador.nivel_fisico_comentario,
        nivel_mental_comentario: jugador.nivel_mental_comentario,
        es_capitan: jugador.es_capitan,
        es_convocable: jugador.es_convocable,
        convocable_superior: jugador.convocable_superior ?? true,
        notas: jugador.notas,
      })
    }
  }, [jugador])

  const invalidateJugadores = () => {
    mutate((key: string) => typeof key === 'string' && key.includes('/jugadores'))
  }

  const handleSave = async () => {
    if (!jugador) return

    setSaving(true)
    try {
      // El equipo va por su propia ruta (la directiva puede moverlo sin editar el resto de la ficha).
      const { equipo_id: equipoNuevo, ...resto } = formData
      const original = jugador as unknown as Record<string, unknown>
      const hayOtrosCambios = Object.keys(resto).some(
        (k) => JSON.stringify((resto as Record<string, unknown>)[k] ?? null) !== JSON.stringify(original[k] ?? null),
      )
      const cambiaEquipo = !!equipoNuevo && equipoNuevo !== jugador.equipo_id
      const destino = cambiaEquipo ? opcionesEquipo.find((e) => e.id === equipoNuevo) : undefined
      // Se pinta el traslado YA (ficha, tablas, contadores, Base del club); el servidor lo confirma después.
      if (cambiaEquipo && destino) {
        await aplicarTrasladoEnCache(mutate as never, {
          jugador: { ...(jugador as unknown as Record<string, unknown>), id: jugador.id, equipo_id: destino.id, equipos: { nombre: destino.nombre, categoria: destino.categoria ?? null } },
          origenId: jugador.equipo_id,
          destino: { id: destino.id, nombre: destino.nombre, categoria: destino.categoria ?? null },
        })
        setIsEditing(false)
      }
      try {
        if (hayOtrosCambios) await jugadoresApi.update(jugador.id, resto)
        if (cambiaEquipo) {
          const movido = await jugadoresApi.moverEquipo(jugador.id, equipoNuevo as string)
          await mutate(`/jugadores/${jugador.id}`, movido, { revalidate: false })
        }
      } catch (err) {
        // Si el servidor lo rechaza se deshace lo pintado: vuelve lo que hay de verdad.
        await mutate(claveAfectadaPorTraslado)
        throw err
      }
      // Confirmación en segundo plano de todo lo que se corrigió a mano.
      if (cambiaEquipo) void mutate(claveAfectadaPorTraslado)
      // La casilla "convocable" cambia a quién ofrece la Base del club.
      if ('convocable_superior' in resto && resto.convocable_superior !== original.convocable_superior) {
        void mutate((k: unknown) => typeof k === 'string' && k.indexOf('/club/base-jugadores') !== -1)
      }
      invalidateJugadores()
      setIsEditing(false)
      toast.success('Cambios guardados')
    } catch (err) {
      console.error('Error saving jugador:', err)
      toast.error('Error al guardar los cambios')
    } finally {
      setSaving(false)
    }
  }

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !jugador) return

    if (!file.type.match(/^image\/(jpeg|jpg|png|webp)$/i)) {
      toast.error('Solo se permiten imágenes JPEG, PNG o WebP')
      e.target.value = ''
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('La foto no puede superar 5MB')
      e.target.value = ''
      return
    }

    setUploadingPhoto(true)
    try {
      const updated = await jugadoresApi.uploadPhoto(jugador.id, file)
      mutate(`/jugadores/${jugador.id}`, updated, false)
      invalidateJugadores()
      toast.success('Foto actualizada')
    } catch (err: any) {
      console.error('Error uploading photo:', err)
      toast.error(err?.message || 'Error al subir la foto')
    } finally {
      setUploadingPhoto(false)
      e.target.value = ''
    }
  }

  const handlePhotoDelete = async () => {
    if (!jugador?.foto_url) return
    if (!confirm('¿Eliminar la foto del jugador?')) return

    setUploadingPhoto(true)
    try {
      const updated = await jugadoresApi.deletePhoto(jugador.id)
      mutate(`/jugadores/${jugador.id}`, updated, false)
      invalidateJugadores()
      toast.success('Foto eliminada')
    } catch (err: any) {
      console.error('Error deleting photo:', err)
      toast.error(err?.message || 'Error al eliminar la foto')
    } finally {
      setUploadingPhoto(false)
    }
  }

  const handleDelete = async () => {
    if (!jugador) return
    if (!confirm('¿Estás seguro de que quieres eliminar este jugador?')) return

    try {
      await jugadoresApi.delete(jugador.id)
      toast.success('Jugador eliminado')
      router.push('/plantilla')
    } catch (err: any) {
      console.error('Error deleting jugador:', err)
      toast.error(err?.message || 'Error al eliminar el jugador')
    }
  }

  if (loading) {
    return <DetailPageSkeleton />
  }

  if (estadoError === 403) {
    return (
      <FichaSinAcceso
        jugadorId={String(params.id)}
        mensaje={swrError instanceof Error && swrError.message ? swrError.message : 'Este jugador es de otro equipo del club.'}
      />
    )
  }

  if (error || !jugador) {
    return (
      <div className="text-center py-20">
        <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
        <p className="text-red-600 mb-4">{error || 'Jugador no encontrado'}</p>
        <Link href="/plantilla" className="text-primary hover:underline">
          Volver a plantilla
        </Link>
      </div>
    )
  }

  const pos = POSICIONES[jugador.posicion_principal as keyof typeof POSICIONES]
  const estadoConfig = ESTADOS_JUGADOR[jugador.estado as keyof typeof ESTADOS_JUGADOR]
  const listaEquipos = equiposFrescos?.data?.length ? equiposFrescos.data : misEquipos
  const equipoActual = listaEquipos.find((e) => e.id === jugador.equipo_id)
  const nombreEquipo = jugador.equipos?.nombre ?? equipoActual?.nombre
  // Equipos a los que se puede mover: los suyos, más el actual aunque no esté en la lista
  const opcionesEquipo = equipoActual
    ? listaEquipos
    : [{ id: jugador.equipo_id, nombre: nombreEquipo ?? 'Equipo actual', categoria: jugador.equipos?.categoria }, ...listaEquipos]
  const caja = cal ? 'cal-linea bg-card p-6 max-md:p-4' : 'bg-white rounded-xl border border-gray-200 p-6 card-hover'

  return (
    <div className="max-w-6xl mx-auto space-y-6 max-md:space-y-0 max-md:pantalla-movil animate-fade-in [[data-banda=plegada]_&]:max-w-none">
      {/* Header */}
      {cal ? (
        <>
          <BotonVolver href="/plantilla" etiqueta="Plantilla" className="mb-1" />
          <JugadorCabeceraCal
            jugador={jugador}
            amarillas={amarillasCabecera}
            isEditing={isEditing}
            saving={saving}
            uploadingPhoto={uploadingPhoto}
            onEdit={() => setIsEditing(true)}
            onCancel={() => setIsEditing(false)}
            onSave={handleSave}
            onDelete={handleDelete}
            onPhotoUpload={handlePhotoUpload}
            onPhotoDelete={handlePhotoDelete}
            soloLectura={soloLectura}
            equipoNombre={nombreEquipo}
          />
          <ProcedenciaBanner jugador={jugador} equipoActivoId={esAjeno ? miEquipoId : undefined} />
        </>
      ) : (
      <PageHeader
        title={jugador.apodo || `${jugador.nombre} ${jugador.apellidos}`}
        description={[jugador.apodo ? `${jugador.nombre} ${jugador.apellidos}` : 'Ficha del jugador', nombreEquipo].filter(Boolean).join(' · ')}
        breadcrumbs={[
          { label: 'Plantilla', href: '/plantilla' },
          { label: jugador.apodo || `${jugador.nombre} ${jugador.apellidos}` },
        ]}
        actions={
          isEditing ? (
            <>
              <button
                onClick={() => setIsEditing(false)}
                className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                Cancelar
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Guardar
              </button>
            </>
          ) : (
            <>
              <ExportarInformeButton tipo="jugador" jugadorId={jugador.id} label="Exportar ficha" />
              <button
                onClick={() => setIsEditing(true)}
                className="inline-flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                <Edit className="h-4 w-4" />
                Editar
              </button>
              <button
                onClick={handleDelete}
                className="inline-flex items-center gap-2 px-4 py-2 border border-red-300 text-red-600 rounded-lg hover:bg-red-50"
              >
                <Trash2 className="h-4 w-4" />
                Eliminar
              </button>
            </>
          )
        }
      />
      )}

      {/* Tabs */}
      {cal ? (
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)}>
          <TabsList className="w-full justify-start overflow-x-auto">
            <TabsTrigger value="datos">Datos generales</TabsTrigger>
            <TabsTrigger value="estadisticas">Estadísticas</TabsTrigger>
            <TabsTrigger value="carga">Carga y RPE</TabsTrigger>
            <TabsTrigger value="trabajo" className="gap-2">
              Trabajo individual
              {activeIncident ? (
                <span className="text-destructive text-xs font-semibold">lesión activa</span>
              ) : openMolestias.length ? (
                <span className="text-warning text-xs font-semibold">molestias</span>
              ) : null}
            </TabsTrigger>
            <TabsTrigger value="videos">Vídeos</TabsTrigger>
            <TabsTrigger value="trayectoria">Trayectoria</TabsTrigger>
          </TabsList>
        </Tabs>
      ) : (
      <div className="flex gap-1 overflow-x-auto bg-gray-100 rounded-lg p-1">
        <button
          onClick={() => setActiveTab('datos')}
          className={`flex-1 px-4 py-2 rounded-md text-sm font-medium transition-colors ${
            activeTab === 'datos'
              ? 'bg-white text-gray-900 shadow-sm'
              : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          Datos generales
        </button>
        <button
          onClick={() => setActiveTab('estadisticas')}
          className={`flex-1 px-4 py-2 rounded-md text-sm font-medium transition-colors flex items-center justify-center gap-2 ${
            activeTab === 'estadisticas'
              ? 'bg-white text-gray-900 shadow-sm'
              : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          <BarChart3 className="h-4 w-4" />
          Estadísticas
        </button>
        <button
          onClick={() => setActiveTab('carga')}
          className={`flex-1 px-4 py-2 rounded-md text-sm font-medium transition-colors flex items-center justify-center gap-2 ${
            activeTab === 'carga'
              ? 'bg-white text-gray-900 shadow-sm'
              : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          <Activity className="h-4 w-4" />
          Carga / RPE
        </button>
        <button
          onClick={() => setActiveTab('trabajo')}
          className={`flex-1 px-4 py-2 rounded-md text-sm font-medium transition-colors flex items-center justify-center gap-2 whitespace-nowrap ${
            activeTab === 'trabajo'
              ? 'bg-white text-gray-900 shadow-sm'
              : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          <ClipboardList className="h-4 w-4" />
          Trabajo individual
          {activeIncident ? (
            <span className="w-2 h-2 rounded-full bg-red-500" aria-label="Lesión activa" />
          ) : openMolestias.length ? (
            <span className="w-2 h-2 rounded-full bg-amber-500" aria-label="Molestias abiertas" />
          ) : null}
        </button>
        <button
          onClick={() => setActiveTab('videos')}
          className={`shrink-0 px-4 py-2 rounded-md text-sm font-medium transition-colors flex items-center justify-center gap-2 ${
            activeTab === 'videos'
              ? 'bg-white text-gray-900 shadow-sm'
              : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          <Film className="h-4 w-4" />
          Vídeos
        </button>
        <button
          onClick={() => setActiveTab('trayectoria')}
          aria-pressed={activeTab === 'trayectoria'}
          className={`shrink-0 px-4 py-2 rounded-md text-sm font-medium transition-colors flex items-center justify-center gap-2 ${
            activeTab === 'trayectoria'
              ? 'bg-card text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <History className="h-4 w-4" aria-hidden="true" />
          Trayectoria
        </button>
      </div>
      )}

      {activeTab === 'trayectoria' && jugador && <TrayectoriaClub jugadorId={String(jugador.id)} />}

      {activeTab === 'videos' && jugador?.equipo_id && (
        <BibliotecaCortesPanel equipoId={jugador.equipo_id} jugadorId={String(jugador.id)} compact />
      )}

      {/* Tab: Datos */}
      {activeTab === 'datos' && (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left column - Photo and basic info */}
        <div className="space-y-6">
          {/* Photo card */}
          {!cal && (
          <div className={caja}>
            <div className="relative mx-auto w-40 h-40 mb-4">
              <PlayerAvatar player={jugador} size="3xl" className="w-full h-full" />
              {jugador.dorsal && (
                <span className="absolute bottom-2 right-2 bg-gray-900 text-white text-xl font-bold px-3 py-1 rounded-lg">
                  {jugador.dorsal}
                </span>
              )}
              {jugador.es_capitan && (
                <div className="absolute top-0 right-0 bg-amber-400 rounded-full p-2">
                  <Star className="h-5 w-5 text-white fill-white" />
                </div>
              )}
              <label
                className="absolute bottom-2 left-2 bg-gray-900/70 text-white rounded-full p-2 cursor-pointer hover:bg-gray-900/90 transition-colors"
                title="Subir o cambiar foto"
              >
                {uploadingPhoto ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Camera className="h-5 w-5" />
                )}
                <input
                  type="file"
                  accept="image/jpeg,image/jpg,image/png,image/webp"
                  className="hidden"
                  onChange={handlePhotoUpload}
                  disabled={uploadingPhoto}
                />
              </label>
              {jugador.foto_url && (
                <button
                  type="button"
                  onClick={handlePhotoDelete}
                  disabled={uploadingPhoto}
                  className="absolute top-0 left-0 bg-red-600/80 text-white rounded-full p-2 hover:bg-red-600 transition-colors disabled:opacity-50"
                  title="Eliminar foto"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <p className="text-center text-xs text-gray-500 mb-3">
              JPEG, PNG o WebP · máx. 5MB
            </p>

            <div className="text-center">
              <h2 className="text-xl font-bold text-gray-900">
                {jugador.apodo || `${jugador.nombre} ${jugador.apellidos}`}
              </h2>
              {jugador.apodo && (
                <p className="text-sm text-gray-500">{jugador.nombre} {jugador.apellidos}</p>
              )}
              <div className="flex items-center justify-center gap-2 mt-2">
                <span
                  className="px-3 py-1 rounded-full text-white text-sm font-medium"
                  style={{ backgroundColor: pos?.color }}
                >
                  {jugador.posicion_principal}
                </span>
                <span className="text-gray-500">{pos?.nombre}</span>
              </div>
              {jugador.convocable_superior === false && (
                <p className="mt-2 inline-block rounded-full border border-gray-200 px-2.5 py-0.5 text-xs text-gray-600">
                  No convocable a categorías superiores
                </p>
              )}
            </div>

            {/* Estado */}
            <div className="mt-4 p-3 rounded-lg" style={{ backgroundColor: `${estadoConfig?.color}15` }}>
              <div className="flex items-center gap-2">
                {jugador.estado === 'activo' ? (
                  <CheckCircle className="h-5 w-5" style={{ color: estadoConfig?.color }} />
                ) : (
                  <Activity className="h-5 w-5" style={{ color: estadoConfig?.color }} />
                )}
                <span className="font-medium" style={{ color: estadoConfig?.color }}>
                  {estadoConfig?.nombre}
                </span>
              </div>
              {jugador.motivo_baja && (
                <p className="text-sm text-gray-600 mt-1">{jugador.motivo_baja}</p>
              )}
              {jugador.fecha_vuelta_estimada && (
                <p className="text-xs text-gray-500 mt-1">
                  Vuelta estimada: {new Date(jugador.fecha_vuelta_estimada).toLocaleDateString('es-ES')}
                </p>
              )}
            </div>
          </div>
          )}

          {/* Personal info */}
          <div className={caja}>
            <h3 className="font-semibold text-gray-900 mb-4">Datos personales</h3>
            <div className="space-y-3">
              {jugador.fecha_nacimiento && (
                <div className="flex items-center gap-3">
                  <Calendar className="h-5 w-5 text-gray-400" />
                  <div>
                    <p className="text-sm text-gray-500">Fecha de nacimiento</p>
                    <p className="font-medium">
                      {new Date(jugador.fecha_nacimiento).toLocaleDateString('es-ES')}
                      {jugador.edad && ` (${jugador.edad} años)`}
                    </p>
                  </div>
                </div>
              )}
              <div className="flex items-center gap-3">
                <User className="h-5 w-5 text-gray-400" />
                <div>
                  <p className="text-sm text-gray-500">Pierna dominante</p>
                  <p className="font-medium capitalize">{jugador.pierna_dominante}</p>
                </div>
              </div>
            </div>
            <div className="mt-4">
              <UltimaAntropometria jugadorId={jugador.id} onOpenClinica={() => { setSeccionTrabajo('valoracion'); setActiveTab('trabajo') }} />
            </div>
          </div>
        </div>

        {/* Right column - Stats and details */}
        <div className="lg:col-span-2 space-y-6">
          {/* Niveles */}
          <div className={caja}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-gray-900">Niveles</h3>
              {jugador.nivel_global && (
                <span className="text-2xl font-bold text-primary">{jugador.nivel_global}</span>
              )}
            </div>

            {isEditing ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {(['tecnico', 'tactico', 'fisico', 'mental'] as const).map((nivel) => {
                  const valueKey = `nivel_${nivel}` as keyof JugadorUpdate
                  const commentKey = `nivel_${nivel}_comentario` as keyof JugadorUpdate
                  return (
                    <div key={nivel}>
                      <label className="block text-sm font-medium text-gray-700 mb-1 capitalize">
                        {nivel === 'tactico' ? 'Táctico' : nivel === 'tecnico' ? 'Técnico' : nivel === 'fisico' ? 'Físico' : 'Mental'}
                      </label>
                      <input
                        type="range"
                        min={1}
                        max={10}
                        value={(formData[valueKey] as number) || 5}
                        onChange={(e) => setFormData({
                          ...formData,
                          [valueKey]: parseInt(e.target.value),
                        })}
                        className="w-full max-md:h-10"
                      />
                      <div className="text-center font-bold text-primary tabular-nums">
                        {(formData[valueKey] as number) || 5}
                      </div>
                      <Textarea
                        className="mt-2"
                        rows={2}
                        placeholder="Comentario de este nivel…"
                        value={(formData[commentKey] as string) || ''}
                        onChange={(e) => setFormData({ ...formData, [commentKey]: e.target.value })}
                      />
                    </div>
                  )
                })}
              </div>
            ) : cal ? (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {[
                  { key: 'nivel_tecnico', comment: 'nivel_tecnico_comentario', label: 'Técnico' },
                  { key: 'nivel_tactico', comment: 'nivel_tactico_comentario', label: 'Táctico' },
                  { key: 'nivel_fisico', comment: 'nivel_fisico_comentario', label: 'Físico' },
                  { key: 'nivel_mental', comment: 'nivel_mental_comentario', label: 'Mental' },
                ].map(({ key, comment, label }) => {
                  const v = jugador[key as keyof Jugador] as number | undefined
                  return (
                    <div key={key} className="min-w-0">
                      <p className="cal-rotulo text-muted-foreground">{label}</p>
                      <p className="cal-titulo mt-1 text-3xl tabular-nums text-foreground">{v ?? '–'}</p>
                      <div className="mt-2 h-[3px] bg-sunken" aria-hidden="true">
                        <div className="h-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, (v ?? 0) * 10))}%` }} />
                      </div>
                      <p className="mt-2 text-xs leading-snug text-muted-foreground">
                        {(jugador[comment as keyof Jugador] as string) || 'Sin comentario. Edita para anotar.'}
                      </p>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  { key: 'nivel_tecnico', comment: 'nivel_tecnico_comentario', label: 'Técnico', color: 'bg-blue-500' },
                  { key: 'nivel_tactico', comment: 'nivel_tactico_comentario', label: 'Táctico', color: 'bg-green-500' },
                  { key: 'nivel_fisico', comment: 'nivel_fisico_comentario', label: 'Físico', color: 'bg-red-500' },
                  { key: 'nivel_mental', comment: 'nivel_mental_comentario', label: 'Mental', color: 'bg-purple-500' },
                ].map(({ key, comment, label, color }) => (
                  <div key={key} className="flex items-start gap-3 rounded-lg border border-slate-100 p-3">
                    <div className="relative h-16 w-16 shrink-0">
                      <svg className="h-full w-full" viewBox="0 0 36 36">
                        <path
                          d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                          fill="none"
                          stroke="#e5e7eb"
                          strokeWidth="3"
                        />
                        <path
                          d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="3"
                          strokeDasharray={`${(jugador[key as keyof Jugador] as number) * 10}, 100`}
                          className={color.replace('bg-', 'text-')}
                        />
                      </svg>
                      <span className="absolute inset-0 flex items-center justify-center text-lg font-bold tabular-nums">
                        {String(jugador[key as keyof Jugador] ?? '')}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-gray-800">{label}</p>
                      <p className="mt-1 text-xs leading-snug text-slate-500">
                        {(jugador[comment as keyof Jugador] as string) || 'Sin comentario. Edita para anotar.'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Posiciones — Campograma */}
          <div className={caja}>
            <h3 className="font-semibold text-gray-900 mb-4">Posiciones</h3>
            <div className="flex flex-row gap-4 items-start">
              <PositionPitchMap
                principal={jugador.posicion_principal}
                secundarias={jugador.posiciones_secundarias || []}
              />
              {cal ? (
                <div className="text-sm sm:pt-2">
                  <p>
                    <span className="font-mono text-xs">{jugador.posicion_principal}</span> {pos?.nombre}
                    <span className="text-muted-foreground"> · principal</span>
                  </p>
                  {!!jugador.posiciones_secundarias?.length && (
                    <p className="mt-1 text-muted-foreground">
                      Secundarias:{' '}
                      {jugador.posiciones_secundarias.map((p, i) => (
                        <span key={p}>
                          {i > 0 && ', '}
                          <span className="font-mono text-xs">{p}</span>
                        </span>
                      ))}
                    </p>
                  )}
                </div>
              ) : (
              <div className="flex flex-wrap gap-2 sm:pt-2">
                <span
                  className="px-3 py-1.5 rounded-lg text-white font-medium text-sm"
                  style={{ backgroundColor: pos?.color }}
                >
                  {jugador.posicion_principal} - Principal
                </span>
                {jugador.posiciones_secundarias?.map((p) => {
                  const secPos = POSICIONES[p as keyof typeof POSICIONES]
                  return (
                    <span
                      key={p}
                      className="px-3 py-1.5 rounded-lg text-sm font-medium border"
                      style={{ borderColor: secPos?.color, color: secPos?.color }}
                    >
                      {p}
                    </span>
                  )
                })}
              </div>
              )}
            </div>
          </div>

          {/* Datos adicionales */}
          {isEditing ? (
            <div className={`${caja} space-y-4`}>
              <h3 className="font-semibold text-gray-900">Datos adicionales</h3>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Nombre</label>
                  <input
                    type="text"
                    value={formData.nombre || ''}
                    onChange={(e) => setFormData({ ...formData, nombre: e.target.value })}
                    className="w-full px-3 py-2 max-md:min-h-12 max-md:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Apellidos</label>
                  <input
                    type="text"
                    value={formData.apellidos || ''}
                    onChange={(e) => setFormData({ ...formData, apellidos: e.target.value })}
                    className="w-full px-3 py-2 max-md:min-h-12 max-md:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Apodo</label>
                  <input
                    type="text"
                    value={formData.apodo || ''}
                    onChange={(e) => setFormData({ ...formData, apodo: e.target.value })}
                    className="w-full px-3 py-2 max-md:min-h-12 max-md:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent outline-none"
                    placeholder="Nombre preferente (opcional)"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="jugador-equipo" className="block text-sm font-medium text-gray-700 mb-1">Equipo</label>
                  <select
                    id="jugador-equipo"
                    value={formData.equipo_id || jugador.equipo_id}
                    disabled={esAjeno || opcionesEquipo.length < 2}
                    onChange={(e) => setFormData({ ...formData, equipo_id: e.target.value })}
                    className="w-full px-3 py-2 max-md:min-h-12 max-md:text-base border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-primary focus:border-transparent outline-none disabled:bg-gray-50 disabled:text-gray-600"
                  >
                    {opcionesEquipo.map((eq) => (
                      <option key={eq.id} value={eq.id}>
                        {eq.nombre}{eq.categoria ? ` (${eq.categoria})` : ''}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-xs text-gray-500">
                    {esAjeno
                      ? 'Este jugador es de otro equipo: solo su equipo puede cambiarlo.'
                      : opcionesEquipo.length < 2
                        ? 'No hay otro equipo al que moverlo. Créalo en Gestión → Equipos.'
                        : 'Si cambia de equipo, queda anotado en su trayectoria.'}
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Dorsal</label>
                  <NumberField
                    type="number"
                    min={1}
                    max={99}
                    value={formData.dorsal || ''}
                    onChange={(e) => setFormData({ ...formData, dorsal: parseInt(e.target.value) || undefined })}
                    className="w-full px-3 py-2 max-md:min-h-12 max-md:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Fecha nacimiento</label>
                  <input
                    type="date"
                    value={formData.fecha_nacimiento || ''}
                    onChange={(e) => setFormData({ ...formData, fecha_nacimiento: e.target.value })}
                    className="w-full px-3 py-2 max-md:min-h-12 max-md:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Posición principal</label>
                  <select
                    value={formData.posicion_principal || ''}
                    onChange={(e) => setFormData({ ...formData, posicion_principal: e.target.value })}
                    className="w-full px-3 py-2 max-md:min-h-12 max-md:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent outline-none bg-white"
                  >
                    {Object.entries(POSICIONES)
                      .sort((a, b) => a[1].orden - b[1].orden)
                      .map(([code, p]) => (
                      <option key={code} value={code}>{code} - {p.nombre}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Pierna dominante</label>
                  <select
                    value={formData.pierna_dominante || 'derecha'}
                    onChange={(e) => setFormData({ ...formData, pierna_dominante: e.target.value as any })}
                    className="w-full px-3 py-2 max-md:min-h-12 max-md:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent outline-none bg-white"
                  >
                    <option value="derecha">Derecha</option>
                    <option value="izquierda">Izquierda</option>
                    <option value="ambas">Ambas</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-x-6 gap-y-1">
                <label className="flex items-center gap-2 max-md:min-h-11">
                  <input
                    type="checkbox"
                    checked={formData.es_capitan || false}
                    onChange={(e) => setFormData({ ...formData, es_capitan: e.target.checked })}
                    className="w-6 h-6 md:w-4 md:h-4 text-primary rounded focus:ring-primary"
                  />
                  <span className="text-sm">Capitán</span>
                </label>
                <label className="flex items-center gap-2 max-md:min-h-11">
                  <input
                    type="checkbox"
                    checked={formData.es_convocable !== false}
                    onChange={(e) => setFormData({ ...formData, es_convocable: e.target.checked })}
                    className="w-6 h-6 md:w-4 md:h-4 text-primary rounded focus:ring-primary"
                  />
                  <span className="text-sm">Convocable</span>
                </label>
              </div>

              <label className="flex items-start gap-2 max-md:min-h-11">
                <input
                  type="checkbox"
                  checked={formData.convocable_superior !== false}
                  onChange={(e) => setFormData({ ...formData, convocable_superior: e.target.checked })}
                  className="mt-0.5 w-6 h-6 md:w-4 md:h-4 text-primary rounded focus:ring-primary"
                />
                <span>
                  <span className="block text-sm">Convocable para categorías superiores</span>
                  <span className="block text-xs text-gray-500">
                    Viene marcada: los equipos de nivel superior pueden llamarle según las normas de Gestión → Reglas. Desmárcala para impedirlo.
                  </span>
                </span>
              </label>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Notas</label>
                <textarea
                  value={formData.notas || ''}
                  onChange={(e) => setFormData({ ...formData, notas: e.target.value })}
                  rows={3}
                  className="w-full px-3 py-2 max-md:min-h-12 max-md:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent outline-none resize-none"
                  placeholder="Notas sobre el jugador..."
                />
              </div>
            </div>
          ) : jugador.notas ? (
            <div className={caja}>
              <h3 className="font-semibold text-gray-900 mb-2">Notas</h3>
              <p className="text-gray-600">{jugador.notas}</p>
            </div>
          ) : null}
        </div>
      </div>
      )}

      {/* Tab: Estadisticas */}
      {activeTab === 'estadisticas' && jugador && (
        <PlayerStatsTab jugadorId={jugador.id} />
      )}

      {/* Tab: Carga / RPE */}
      {activeTab === 'carga' && jugador && (
        <PlayerLoadTab jugadorId={jugador.id} equipoId={equipoPermisos ?? jugador.equipo_id} />
      )}

      {activeTab === 'trabajo' && jugador && (
        <TrabajoIndividualPanel
          key={seccionTrabajo}
          jugador={jugador}
          estadoConfig={estadoConfig}
          seccionInicial={seccionTrabajo}
          nutricion={<PlayerNutritionTab jugadorId={jugador.id} equipoId={equipoPermisos ?? jugador.equipo_id} equipoEscrituraId={equipoParaEscritura(jugador.equipo_id, esAjeno)} />}
        />
      )}
      {isEditing && <div className="h-20 md:hidden" aria-hidden="true" />}
    </div>
  )
}


// ============================================
// Player Nutrition Tab — inline component
// ============================================

const OBJETIVO_LABELS: Record<string, string> = {
  mantenimiento: 'Mantenimiento',
  ganancia_muscular: 'Ganancia muscular',
  perdida_grasa: 'Pérdida de grasa',
  rendimiento: 'Rendimiento',
  recuperacion: 'Recuperación',
}

const DIETA_LABELS: Record<string, string> = {
  omnivora: 'Omnívora',
  vegetariana: 'Vegetariana',
  vegana: 'Vegana',
  sin_gluten: 'Sin gluten',
  sin_lactosa: 'Sin lactosa',
}

function tabDesdeUrl(tab: string | null): 'datos' | 'videos' | 'trabajo' | 'trayectoria' {
  if (tab === 'videos') return 'videos'
  if (tab === 'trayectoria') return 'trayectoria'
  if (tab === 'trabajo' || tab === 'plan' || tab === 'ficha_clinica' || tab === 'nutricion') return 'trabajo'
  return 'datos'
}

function PlayerNutritionTab({ jugadorId, equipoId, equipoEscrituraId }: {
  jugadorId: string
  /** Lectura (puede ser mi equipo si el jugador está llamado). */
  equipoId: string
  /** Escritura: el equipo del propio jugador; sin él (jugador de otro equipo) no hay botones. */
  equipoEscrituraId?: string
}) {
  const [showPerfilDialog, setShowPerfilDialog] = useState(false)
  const [showSupDialog, setShowSupDialog] = useState(false)

  const { data: overview, isLoading, mutate: mutateOverview } = useSWR<NutricionOverview>(
    apiKey(`/nutricion/overview/${jugadorId}`, { equipo_id: equipoId }, ['equipo_id']),
    apiFetcher
  )

  if (isLoading) {
    return <div className="space-y-4"><Skeleton className="h-32" /><Skeleton className="h-48" /><Skeleton className="h-32" /></div>
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Perfil Nutricional</CardTitle>
            {equipoEscrituraId && (
              <Button size="sm" variant="outline" onClick={() => setShowPerfilDialog(true)}>
                <Edit className="h-3.5 w-3.5 mr-1" /> Editar
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {overview?.perfil ? (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {overview.perfil.metabolismo_basal_kcal && (
                <div><span className="text-xs text-gray-500">TMB</span><p className="font-semibold">{overview.perfil.metabolismo_basal_kcal} kcal</p></div>
              )}
              {overview.perfil.objetivo && (
                <div><span className="text-xs text-gray-500">Objetivo</span><p className="font-semibold">{OBJETIVO_LABELS[overview.perfil.objetivo] || overview.perfil.objetivo}</p></div>
              )}
              {overview.perfil.preferencias_dieta && (
                <div><span className="text-xs text-gray-500">Dieta</span><p className="font-semibold">{DIETA_LABELS[overview.perfil.preferencias_dieta] || overview.perfil.preferencias_dieta}</p></div>
              )}
              {overview.perfil.alergias?.length ? (
                <div><span className="text-xs text-gray-500">Alergias</span><p className="font-semibold text-red-600">{overview.perfil.alergias.join(', ')}</p></div>
              ) : null}
              {overview.perfil.intolerancias?.length ? (
                <div><span className="text-xs text-gray-500">Intolerancias</span><p className="font-semibold text-amber-600">{overview.perfil.intolerancias.join(', ')}</p></div>
              ) : null}
            </div>
          ) : (
            <div className="text-center py-4 text-gray-500 text-sm">
              <p>Sin perfil nutricional</p>
              {equipoEscrituraId && (
                <Button size="sm" className="mt-2" onClick={() => setShowPerfilDialog(true)}>
                  <Plus className="h-3.5 w-3.5 mr-1" /> Crear perfil
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-emerald-600" />
            Planes especiales
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8 text-muted-foreground">
            <UtensilsCrossed className="h-10 w-10 mx-auto mb-3 opacity-30" />
            <p className="text-sm font-medium text-gray-700 mb-1">Sin planes especiales activos</p>
            <p className="text-xs max-w-md mx-auto leading-relaxed">
              Aquí aparecerán suplementaciones o dietas especiales (semanales o mensuales)
              asignadas desde esta ficha o al diseñar un microciclo.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Composición corporal</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-slate-600">
            Talla, peso, pliegues y evolución se anotan datados en la ficha clínica (valoración),
            para comparar pretemporada con controles de temporada.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Suplementación Activa</CardTitle>
            {equipoEscrituraId && (
              <Button size="sm" variant="outline" onClick={() => setShowSupDialog(true)}>
                <Plus className="h-3.5 w-3.5 mr-1" /> Agregar
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {overview?.suplementos_activos?.length ? (
            <div className="space-y-2">
              {overview.suplementos_activos.map((s) => (
                <div key={s.id} className="flex items-center justify-between py-1.5 border-b last:border-0">
                  <div>
                    <span className="text-sm font-medium">{s.nombre}</span>
                    {s.dosis && <span className="text-xs text-gray-500 ml-2">{s.dosis}</span>}
                  </div>
                  <div className="text-xs text-gray-400">
                    {s.frecuencia || 'Diaria'}
                    <span className="ml-2">desde {new Date(s.fecha_inicio + 'T00:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-gray-500 text-center py-4">Sin suplementos activos</p>
          )}
        </CardContent>
      </Card>

      {showPerfilDialog && equipoEscrituraId && (
        <PerfilNutricionDialog
          jugadorId={jugadorId}
          equipoId={equipoEscrituraId}
          existing={overview?.perfil || null}
          onClose={() => { setShowPerfilDialog(false); mutateOverview() }}
        />
      )}
      {showSupDialog && equipoEscrituraId && (
        <SuplementoDialog
          jugadorId={jugadorId}
          equipoId={equipoEscrituraId}
          onClose={() => { setShowSupDialog(false); mutateOverview() }}
        />
      )}
    </div>
  )
}

function PerfilNutricionDialog({ jugadorId, equipoId, existing, onClose }: {
  jugadorId: string; equipoId: string; existing: any; onClose: () => void
}) {
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    metabolismo_basal_kcal: existing?.metabolismo_basal_kcal?.toString() || '',
    objetivo: existing?.objetivo || '',
    alergias: existing?.alergias?.join(', ') || '',
    intolerancias: existing?.intolerancias?.join(', ') || '',
    preferencias_dieta: existing?.preferencias_dieta || '',
    notas: existing?.notas || '',
  })

  const handleSave = async () => {
    setSaving(true)
    try {
      await nutricionApi.upsertPerfil({
        jugador_id: jugadorId,
        equipo_id: equipoId,
        metabolismo_basal_kcal: form.metabolismo_basal_kcal ? parseInt(form.metabolismo_basal_kcal) : undefined,
        objetivo: form.objetivo || undefined,
        alergias: form.alergias ? form.alergias.split(',').map((s: string) => s.trim()).filter(Boolean) : undefined,
        intolerancias: form.intolerancias ? form.intolerancias.split(',').map((s: string) => s.trim()).filter(Boolean) : undefined,
        preferencias_dieta: form.preferencias_dieta || undefined,
        notas: form.notas || undefined,
      })
      toast.success('Perfil guardado')
      mutate((key: string) => typeof key === 'string' && key.includes('/nutricion/'))
      onClose()
    } catch { toast.error('Error al guardar perfil') }
    setSaving(false)
  }

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Perfil Nutricional</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs text-gray-500">TMB (kcal)</label><Input type="number" value={form.metabolismo_basal_kcal} onChange={(e) => setForm({ ...form, metabolismo_basal_kcal: e.target.value })} /></div>
            <div>
              <label className="text-xs text-gray-500">Objetivo</label>
              <select value={form.objetivo} onChange={(e) => setForm({ ...form, objetivo: e.target.value })} className="w-full border rounded-md px-3 py-2 text-sm">
                <option value="">Sin objetivo</option>
                <option value="mantenimiento">Mantenimiento</option>
                <option value="ganancia_muscular">Ganancia muscular</option>
                <option value="perdida_grasa">Pérdida de grasa</option>
                <option value="rendimiento">Rendimiento</option>
                <option value="recuperacion">Recuperación</option>
              </select>
            </div>
          </div>
          <div>
            <label className="text-xs text-gray-500">Dieta</label>
            <select value={form.preferencias_dieta} onChange={(e) => setForm({ ...form, preferencias_dieta: e.target.value })} className="w-full border rounded-md px-3 py-2 text-sm">
              <option value="">Sin preferencia</option>
              <option value="omnivora">Omnívora</option>
              <option value="vegetariana">Vegetariana</option>
              <option value="vegana">Vegana</option>
              <option value="sin_gluten">Sin gluten</option>
            </select>
          </div>
          <div><label className="text-xs text-gray-500">Alergias (separar con coma)</label><Input value={form.alergias} onChange={(e) => setForm({ ...form, alergias: e.target.value })} /></div>
          <div><label className="text-xs text-gray-500">Intolerancias (separar con coma)</label><Input value={form.intolerancias} onChange={(e) => setForm({ ...form, intolerancias: e.target.value })} /></div>
          <div><label className="text-xs text-gray-500">Notas</label><Textarea value={form.notas} onChange={(e) => setForm({ ...form, notas: e.target.value })} rows={2} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={handleSave} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Guardar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function SuplementoDialog({ jugadorId, equipoId, onClose }: {
  jugadorId: string; equipoId: string; onClose: () => void
}) {
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    nombre: '', dosis: '', frecuencia: 'diaria',
    fecha_inicio: new Date().toISOString().split('T')[0], notas: '',
  })

  const handleSave = async () => {
    if (!form.nombre.trim()) { toast.error('El nombre es requerido'); return }
    setSaving(true)
    try {
      await nutricionApi.createSuplemento({
        jugador_id: jugadorId,
        equipo_id: equipoId,
        nombre: form.nombre,
        dosis: form.dosis || undefined,
        frecuencia: form.frecuencia || undefined,
        fecha_inicio: form.fecha_inicio,
        notas: form.notas || undefined,
      })
      toast.success('Suplemento agregado')
      mutate((key: string) => typeof key === 'string' && key.includes('/nutricion/'))
      onClose()
    } catch { toast.error('Error al agregar suplemento') }
    setSaving(false)
  }

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Nuevo Suplemento</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div><label className="text-xs text-gray-500">Nombre *</label><Input value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} placeholder="Ej: Creatina, Vitamina D..." /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs text-gray-500">Dosis</label><Input value={form.dosis} onChange={(e) => setForm({ ...form, dosis: e.target.value })} placeholder="5g/día" /></div>
            <div>
              <label className="text-xs text-gray-500">Frecuencia</label>
              <select value={form.frecuencia} onChange={(e) => setForm({ ...form, frecuencia: e.target.value })} className="w-full border rounded-md px-3 py-2 text-sm">
                <option value="diaria">Diaria</option>
                <option value="post_entreno">Post-entreno</option>
                <option value="pre_partido">Pre-partido</option>
                <option value="semanal">Semanal</option>
              </select>
            </div>
          </div>
          <div><label className="text-xs text-gray-500">Fecha inicio</label><Input type="date" value={form.fecha_inicio} onChange={(e) => setForm({ ...form, fecha_inicio: e.target.value })} /></div>
          <div><label className="text-xs text-gray-500">Notas</label><Input value={form.notas} onChange={(e) => setForm({ ...form, notas: e.target.value })} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={handleSave} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Guardar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}


// ============ Constants for plan dialog ============

// ============================================
// Position Pitch Map — campograma
// ============================================

const POSITION_COORDS: Record<string, { x: number; y: number }> = {
  // viewBox 100 x 140 — vertical half-pitch, goal at bottom
  POR: { x: 50, y: 128 },
  DFC: { x: 50, y: 108 },
  LTD: { x: 82, y: 100 },
  LTI: { x: 18, y: 100 },
  CAD: { x: 85, y: 82 },
  CAI: { x: 15, y: 82 },
  MCD: { x: 50, y: 85 },
  MC:  { x: 50, y: 68 },
  MCO: { x: 50, y: 52 },
  MID: { x: 75, y: 65 },
  MII: { x: 25, y: 65 },
  EXD: { x: 85, y: 40 },
  EXI: { x: 15, y: 40 },
  MP:  { x: 50, y: 38 },
  DC:  { x: 50, y: 22 },
  SD:  { x: 50, y: 32 },
}

function PositionPitchMap({ principal, secundarias }: { principal: string; secundarias: string[] }) {
  const allPositions = [
    { code: principal, isPrimary: true },
    ...secundarias.map((s) => ({ code: s, isPrimary: false })),
  ]

  return (
    <div className="rounded-xl overflow-hidden border border-border flex-shrink-0 max-md:!w-28" style={{ width: 180 }}>
      <svg viewBox="0 0 100 140" className="w-full">
        {/* Pitch background */}
        <rect x="0" y="0" width="100" height="140" fill="#2D5016" />
        {/* Grass stripes */}
        {[0, 20, 40, 60, 80, 100, 120].map((y) => (
          <rect key={y} x="0" y={y} width="100" height="10" fill="#3D6B1E" opacity={0.3} />
        ))}
        {/* Field outline */}
        <rect x="5" y="5" width="90" height="130" fill="none" stroke="white" strokeWidth="0.5" opacity={0.35} />
        {/* Halfway line */}
        <line x1="5" y1="5" x2="95" y2="5" stroke="white" strokeWidth="0.5" opacity={0.35} />
        {/* Center circle (half) */}
        <path d="M 40 5 A 10 10 0 0 1 60 5" fill="none" stroke="white" strokeWidth="0.4" opacity={0.3} />
        {/* Penalty area */}
        <rect x="20" y="117" width="60" height="18" fill="none" stroke="white" strokeWidth="0.4" opacity={0.3} />
        {/* Goal area */}
        <rect x="32" y="127" width="36" height="8" fill="none" stroke="white" strokeWidth="0.3" opacity={0.25} />
        {/* Goal */}
        <rect x="38" y="135" width="24" height="3" fill="white" opacity={0.1} />
        {/* Penalty spot */}
        <circle cx="50" cy="123" r="0.6" fill="white" opacity={0.3} />
        {/* Penalty arc */}
        <path d="M 34 117 A 12 12 0 0 0 66 117" fill="none" stroke="white" strokeWidth="0.3" opacity={0.25} />
        {/* Corner arcs */}
        <path d="M 5 8 A 3 3 0 0 1 8 5" fill="none" stroke="white" strokeWidth="0.3" opacity={0.2} />
        <path d="M 92 5 A 3 3 0 0 1 95 8" fill="none" stroke="white" strokeWidth="0.3" opacity={0.2} />
        <path d="M 8 135 A 3 3 0 0 1 5 132" fill="none" stroke="white" strokeWidth="0.3" opacity={0.2} />
        <path d="M 95 132 A 3 3 0 0 1 92 135" fill="none" stroke="white" strokeWidth="0.3" opacity={0.2} />

        {/* Position markers */}
        {allPositions.map(({ code, isPrimary }) => {
          const coord = POSITION_COORDS[code]
          if (!coord) return null
          const posInfo = POSICIONES[code as keyof typeof POSICIONES]
          const color = posInfo?.color || '#94A3B8'
          const r = isPrimary ? 7 : 5

          return (
            <g key={code}>
              {/* Glow */}
              <circle cx={coord.x} cy={coord.y} r={r + 3} fill={color} opacity={isPrimary ? 0.15 : 0.1} />
              {/* Circle */}
              <circle cx={coord.x} cy={coord.y} r={r} fill={color} opacity={isPrimary ? 0.9 : 0.55} stroke="white" strokeWidth={isPrimary ? 0.8 : 0.5} />
              {/* Label */}
              <text
                x={coord.x}
                y={coord.y + (isPrimary ? 1.2 : 1)}
                textAnchor="middle"
                fill="white"
                fontSize={isPrimary ? 4.5 : 3.8}
                fontWeight="bold"
                className="pointer-events-none select-none"
              >
                {code}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}


// ============================================
// Player Load Tab — inline component
// ============================================

function formatDate(d: string) {
  const dt = new Date(d + 'T00:00:00')
  return `${dt.getDate()}/${dt.getMonth() + 1}`
}

function getNivelColor(acwr: number | null): string {
  if (acwr == null) return 'text-muted-foreground'
  if (acwr > 2.0) return 'text-red-600'
  if (acwr > 1.5) return 'text-orange-600'
  if (acwr >= 0.8) return 'text-green-600'
  return 'text-blue-600'
}

function PlayerLoadTab({ jugadorId, equipoId }: { jugadorId: string; equipoId: string }) {
  const [loadData, setLoadData] = useState<CargaDiaria[]>([])
  const [wellnessHistory, setWellnessHistory] = useState<WellnessEntry[]>([])
  const [cargaSnapshot, setCargaSnapshot] = useState<CargaJugador | null>(null)
  const [tarjetas, setTarjetas] = useState<{ amarillas: number; rojas: number }>({ amarillas: 0, rojas: 0 })
  const [loading, setLoading] = useState(true)
  const [margenHistory, setMargenHistory] = useState<EntrenamientoMargenHistory[]>([])
  const [margenLoading, setMargenLoading] = useState(false)
  const [margenExpandedIds, setMargenExpandedIds] = useState<Set<string>>(new Set())

  useEffect(() => {
    const fetchAll = async () => {
      setLoading(true)
      setMargenLoading(true)
      try {
        const [historialRes, wellnessRes, cargaEquipoRes, margenRes] = await Promise.all([
          // Cada llamada cae a vacío por separado: la directiva no tiene equipo activo y
          // /carga/equipo puede negarse sin vaciar el resto de la pestaña.
          cargaApi.getHistorial(jugadorId, 28).catch(() => ({ data: [] as CargaDiaria[] })),
          wellnessApi.getPlayerHistory(jugadorId, { limit: 14 }).catch(() => ({ data: [] as WellnessEntry[] })),
          cargaApi.getEquipo(equipoId).catch(() => ({ data: [] as CargaJugador[] })),
          entrenamientosMargenApi.listByJugador(jugadorId).catch(() => ({ data: [] as EntrenamientoMargenHistory[] })),
        ])
        setLoadData(historialRes.data)
        setWellnessHistory(wellnessRes.data.reverse())
        const playerCarga = cargaEquipoRes.data.find((p) => p.jugador_id === jugadorId) || null
        setCargaSnapshot(playerCarga)
        if (playerCarga) {
          setTarjetas({ amarillas: playerCarga.tarjetas_amarillas, rojas: playerCarga.tarjetas_rojas })
        }
        setMargenHistory(margenRes.data || [])
      } catch {
        // silent
      } finally {
        setLoading(false)
        setMargenLoading(false)
      }
    }
    fetchAll()
  }, [jugadorId, equipoId])

  const chartData = loadData.map((d) => ({ ...d, label: formatDate(d.fecha) }))
  const maxAcwr = Math.max(...loadData.filter((d) => d.acwr != null).map((d) => d.acwr!), 2)

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full rounded-lg" />
        <Skeleton className="h-64 w-full rounded-lg" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-xs text-muted-foreground mb-1">Carga Aguda</p>
            <p className="text-2xl font-bold">{cargaSnapshot?.carga_aguda?.toFixed(0) ?? '-'}</p>
            <p className="text-[10px] text-muted-foreground">EWMA 7d</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-xs text-muted-foreground mb-1">Carga Cronica</p>
            <p className="text-2xl font-bold">{cargaSnapshot?.carga_cronica?.toFixed(0) ?? '-'}</p>
            <p className="text-[10px] text-muted-foreground">EWMA 28d</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-xs text-muted-foreground mb-1">ACWR</p>
            <p className={`text-2xl font-bold ${getNivelColor(cargaSnapshot?.ratio_acwr ?? null)}`}>
              {cargaSnapshot?.ratio_acwr != null ? cargaSnapshot.ratio_acwr.toFixed(2) : '-'}
            </p>
            <p className="text-[10px] text-muted-foreground">{cargaSnapshot?.nivel_carga ?? '-'}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-xs text-muted-foreground mb-1">Wellness</p>
            <p className={`text-2xl font-bold ${
              wellnessHistory.length > 0
                ? wellnessHistory[wellnessHistory.length - 1].total >= 20 ? 'text-green-600'
                : wellnessHistory[wellnessHistory.length - 1].total >= 15 ? 'text-amber-600'
                : 'text-red-600'
                : ''
            }`}>
              {wellnessHistory.length > 0 ? wellnessHistory[wellnessHistory.length - 1].total : '-'}
              {wellnessHistory.length > 0 && <span className="text-sm font-normal text-muted-foreground">/25</span>}
            </p>
            <p className="text-[10px] text-muted-foreground">Ultimo registro</p>
          </CardContent>
        </Card>
      </div>

      {/* Extra metrics row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-3 text-center">
            <p className="text-xs text-muted-foreground">Monotonia</p>
            <p className={`text-lg font-bold ${(cargaSnapshot?.monotonia ?? 0) > 2 ? 'text-orange-600' : ''}`}>
              {cargaSnapshot?.monotonia != null ? cargaSnapshot.monotonia.toFixed(1) : '-'}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 text-center">
            <p className="text-xs text-muted-foreground">Strain</p>
            <p className="text-lg font-bold">{cargaSnapshot?.strain != null ? cargaSnapshot.strain.toFixed(0) : '-'}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 text-center">
            <p className="text-xs text-muted-foreground">T. Amarillas</p>
            <p className="text-[10px] text-muted-foreground">competición</p>
            <p className={`text-lg font-bold ${tarjetas.amarillas >= 4 ? 'text-orange-600' : tarjetas.amarillas > 0 ? 'text-yellow-600' : ''}`}>
              {tarjetas.amarillas}
              {tarjetas.amarillas >= 4 && <AlertCircle className="inline h-4 w-4 ml-1 text-orange-500" />}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 text-center">
            <p className="text-xs text-muted-foreground">T. Rojas</p>
            <p className="text-[10px] text-muted-foreground">competición</p>
            <p className={`text-lg font-bold ${tarjetas.rojas > 0 ? 'text-red-600' : ''}`}>
              {tarjetas.rojas}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Load chart — stacked bars */}
      {loadData.length > 0 && (
        <>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Carga Diaria (UA) — Ultimos 28 dias</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={chartData} barCategoryGap="15%">
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} width={40} />
                  <Tooltip formatter={(value: any, name: any) => [Number(value).toFixed(0) + ' UA', name === 'load_sesion' ? 'Sesion' : name === 'load_partido' ? 'Partido' : 'Manual']} />
                  <Legend formatter={(v) => v === 'load_sesion' ? 'Sesion' : v === 'load_partido' ? 'Partido' : 'Manual'} />
                  <Bar dataKey="load_sesion" stackId="load" fill="#3B82F6" />
                  <Bar dataKey="load_partido" stackId="load" fill="#22C55E" />
                  <Bar dataKey="load_manual" stackId="load" fill="#F97316" radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">EWMA Aguda / Cronica</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={180}>
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} width={40} />
                  <Tooltip formatter={(value: any, name: any) => [Number(value).toFixed(1), name === 'ewma_acute' ? 'Aguda (7d)' : 'Cronica (28d)']} />
                  <Legend formatter={(v) => v === 'ewma_acute' ? 'Aguda (7d)' : 'Cronica (28d)'} />
                  <Line type="monotone" dataKey="ewma_acute" stroke="#3B82F6" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="ewma_chronic" stroke="#22C55E" strokeWidth={2} dot={false} strokeDasharray="5 3" />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">ACWR</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={160}>
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                  <YAxis domain={[0, maxAcwr]} tick={{ fontSize: 10 }} width={35} />
                  <Tooltip formatter={(value: any) => [value != null ? Number(value).toFixed(2) : '-', 'ACWR']} />
                  <ReferenceArea y1={0} y2={0.8} fill="#3B82F6" fillOpacity={0.08} />
                  <ReferenceArea y1={0.8} y2={1.5} fill="#22C55E" fillOpacity={0.1} />
                  <ReferenceArea y1={1.5} y2={2.0} fill="#F97316" fillOpacity={0.1} />
                  <ReferenceArea y1={2.0} y2={maxAcwr} fill="#EF4444" fillOpacity={0.08} />
                  <Line type="monotone" dataKey="acwr" stroke="#8B5CF6" strokeWidth={2} dot={false} connectNulls />
                </LineChart>
              </ResponsiveContainer>
              <div className="flex gap-3 justify-center text-[10px] text-muted-foreground mt-1">
                <span className="flex items-center gap-1"><span className="w-3 h-2 bg-blue-100 rounded" /> {'< 0.8 Bajo'}</span>
                <span className="flex items-center gap-1"><span className="w-3 h-2 bg-green-100 rounded" /> 0.8-1.5 Optimo</span>
                <span className="flex items-center gap-1"><span className="w-3 h-2 bg-orange-100 rounded" /> 1.5-2.0 Alto</span>
                <span className="flex items-center gap-1"><span className="w-3 h-2 bg-red-100 rounded" /> {'> 2.0 Critico'}</span>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      <PlayerRpeCharts jugadorId={jugadorId} />

      {loadData.length === 0 && (
        <Card>
          <CardContent className="p-8 text-center">
            <Activity className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-sm text-muted-foreground">
              Sin datos de carga. Pulsa "Recalcular" en la pagina de RPE para generar datos.
            </p>
          </CardContent>
        </Card>
      )}


      {/* Trabajo al margen (return-to-play) */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <Activity className="h-4 w-4 text-amber-600" />
            Trabajo al margen
          </CardTitle>
        </CardHeader>
        <CardContent>
          {margenLoading ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : margenHistory.length === 0 ? (
            <div className="text-center py-6 text-muted-foreground">
              <p className="text-sm">Sin entrenamientos al margen registrados</p>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-1 mb-4 px-1">
                {FASES_RECUPERACION.map((fase, idx) => {
                  const reached = margenHistory.some(h => h.fase_recuperacion === fase.value)
                  return (
                    <div key={fase.value} className="flex items-center">
                      <div
                        className={`w-5 h-5 rounded-full flex items-center justify-center text-[8px] font-bold ${
                          reached ? 'bg-amber-500 text-white' : 'bg-gray-200 text-gray-400'
                        }`}
                        title={fase.label}
                      >
                        {idx + 1}
                      </div>
                      {idx < FASES_RECUPERACION.length - 1 && (
                        <div className={`w-4 h-0.5 ${reached ? 'bg-amber-400' : 'bg-gray-200'}`} />
                      )}
                    </div>
                  )
                })}
                <span className="text-[9px] text-muted-foreground ml-2">Progresión Return-to-Play</span>
              </div>

              <div className="space-y-2">
                {margenHistory.map((ent) => {
                  const isExpanded = margenExpandedIds.has(ent.id)
                  return (
                    <div key={ent.id} className="border border-amber-200 rounded-lg overflow-hidden">
                      <div
                        className="flex items-center justify-between px-3 py-2 bg-amber-50 cursor-pointer hover:bg-amber-100 transition-colors"
                        onClick={() => setMargenExpandedIds(prev => {
                          const next = new Set(prev)
                          next.has(ent.id) ? next.delete(ent.id) : next.add(ent.id)
                          return next
                        })}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-medium text-gray-700 shrink-0">
                            {ent.sesion?.fecha || ''}
                          </span>
                          {ent.sesion?.match_day && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-gray-200 text-gray-700 shrink-0">
                              {ent.sesion.match_day}
                            </span>
                          )}
                          <span className="text-xs text-gray-600 truncate">
                            {ent.sesion?.titulo || ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {ent.fase_recuperacion && (
                            <span className="px-1.5 py-0.5 rounded-full text-[9px] font-medium bg-amber-200 text-amber-800">
                              {FASES_RECUPERACION.find(f => f.value === ent.fase_recuperacion)?.label || ent.fase_recuperacion}
                            </span>
                          )}
                          {ent.rpe_post != null && (
                            <span className="text-[10px] text-amber-700 font-medium">RPE {ent.rpe_post}</span>
                          )}
                          <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-medium ${
                            ent.estado === 'completado' ? 'bg-green-100 text-green-700' :
                            ent.estado === 'en_curso' ? 'bg-blue-100 text-blue-700' :
                            ent.estado === 'cancelado' ? 'bg-red-100 text-red-700' :
                            'bg-gray-100 text-gray-600'
                          }`}>
                            {ent.estado}
                          </span>
                        </div>
                      </div>
                      {isExpanded && (
                        <div className="px-3 py-2 border-t border-amber-200 bg-white text-xs space-y-1">
                          {ent.objetivo && <p><strong className="text-amber-700">Objetivo:</strong> {ent.objetivo}</p>}
                          {ent.registro_medico && (
                            <p><strong className="text-amber-700">Lesión:</strong> {ent.registro_medico.titulo} ({ent.registro_medico.tipo})</p>
                          )}
                          {ent.duracion_estimada && <p><strong className="text-amber-700">Duración:</strong> {ent.duracion_estimada} min</p>}
                          {ent.rpe_post != null && <p><strong className="text-amber-700">RPE post:</strong> {ent.rpe_post}/10</p>}
                          {ent.notas && <p className="text-gray-500 italic">{ent.notas}</p>}
                          {ent.sesion && (
                            <Link
                              href={`/sesiones/${ent.sesion.id}`}
                              className="text-blue-600 hover:underline text-[10px] flex items-center gap-1"
                            >
                              <ExternalLink className="h-3 w-3" /> Ver sesión
                            </Link>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Wellness history mini-chart */}
      {wellnessHistory.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Wellness (ultimos 14 registros)</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={140}>
              <LineChart data={wellnessHistory}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis dataKey="fecha" tickFormatter={formatDate} tick={{ fontSize: 10 }} />
                <YAxis domain={[0, 25]} tick={{ fontSize: 10 }} width={25} />
                <Tooltip />
                <Line type="monotone" dataKey="total" stroke="#3B82F6" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}
    </div>
  )
}


// ============================================
// Player Stats Tab — inline component
// ============================================

interface ConvocatoriaWithJoins extends Convocatoria {
  partidos?: {
    fecha: string
    localia: string
    competicion: string
    goles_favor?: number
    goles_contra?: number
    resultado?: string
    rivales?: {
      nombre: string
      nombre_corto?: string
      escudo_url?: string
    }
  }
}

const RESULTADO_BADGE: Record<string, { label: string; bg: string; text: string; fill: string }> = {
  victoria: { label: 'V', bg: 'bg-green-100', text: 'text-green-700', fill: '#22C55E' },
  empate: { label: 'E', bg: 'bg-amber-100', text: 'text-amber-700', fill: '#F59E0B' },
  derrota: { label: 'D', bg: 'bg-red-100', text: 'text-red-700', fill: '#EF4444' },
}

function PlayerStatsTab({ jugadorId }: { jugadorId: string }) {
  const [convocatorias, setConvocatorias] = useState<ConvocatoriaWithJoins[]>([])
  const [stats, setStats] = useState<ConvocatoriasJugadorStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [ambito, setAmbito] = useState<PartidoAmbito>(AMBITO_COMPETICION)

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true)
      try {
        const res = await convocatoriasApi.listByJugador(jugadorId, { limit: 100, ambito })
        setConvocatorias(res.data)
        setStats(res.estadisticas)
      } catch {
        // silent
      } finally {
        setLoading(false)
      }
    }
    fetchData()
  }, [jugadorId, ambito])

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full rounded-lg" />
        <Skeleton className="h-64 w-full rounded-lg" />
      </div>
    )
  }

  if (!stats) {
    return (
      <Card>
        <CardContent className="p-8 text-center">
          <BarChart3 className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">
            Sin datos de convocatorias. Las estadísticas aparecerán cuando el jugador sea convocado a partidos.
          </p>
        </CardContent>
      </Card>
    )
  }

  const minPerGoal = stats.goles > 0 ? Math.round(stats.minutos_totales / stats.goles) : null
  const titularPct = stats.total_convocatorias > 0
    ? Math.round((stats.titularidades / stats.total_convocatorias) * 100)
    : 0
  const contribPer90 =
    stats.minutos_totales > 0
      ? ((stats.goles + stats.asistencias) * 90) / stats.minutos_totales
      : null

  const convocatoriasAmbito = convocatorias.filter((c) => enAmbito(c.partidos?.competicion, ambito))

  // Chart data — reversed so oldest first (left to right)
  const chartData = [...convocatoriasAmbito].reverse().map((c) => {
    const rival = c.partidos?.rivales?.nombre_corto || c.partidos?.rivales?.nombre || '?'
    const resultado = c.partidos?.resultado || null
    return {
      rival: rival.length > 8 ? rival.slice(0, 7) + '…' : rival,
      minutos: c.minutos_jugados,
      goles: c.goles || 0,
      asistencias: c.asistencias || 0,
      rendimiento: c.rendimiento_media ?? null,
      fill: resultado ? RESULTADO_BADGE[resultado]?.fill || '#94A3B8' : '#94A3B8',
    }
  })
  const rendimientoSeries = chartData.filter((d) => d.rendimiento != null)

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">
          {ambito === AMBITO_AMISTOSOS
            ? 'Solo amistosos.'
            : ambito === AMBITO_TODOS
              ? 'Competición y amistosos.'
              : 'Solo liga, copa y torneo.'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <AmbitoToggle value={ambito} onChange={setAmbito} />
          <ExportarInformeButton tipo="jugador" jugadorId={jugadorId} ambito={ambito} label="Exportar" />
        </div>
      </div>
      {/* KPI Row 1 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-xs text-muted-foreground mb-1">Convocatorias</p>
            <p className="text-2xl font-bold">{stats.total_convocatorias}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-xs text-muted-foreground mb-1">Titularidades</p>
            <p className="text-2xl font-bold">{stats.titularidades}</p>
            <p className="text-[10px] text-muted-foreground">{titularPct}%</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-xs text-muted-foreground mb-1">Minutos totales</p>
            <p className="text-2xl font-bold">{stats.minutos_totales.toLocaleString()}</p>
          </CardContent>
        </Card>
        <Card className="border-amber-200 bg-amber-50/40">
          <CardContent className="p-4 text-center">
            <p className="text-xs text-muted-foreground mb-1 flex items-center justify-center gap-1">
              <Star className="h-3 w-3 text-amber-500" /> Rendimiento
            </p>
            <p className="text-2xl font-bold text-amber-800">
              {stats.rendimiento_ponderado_minutos ?? stats.rendimiento_medio ?? '—'}
            </p>
            <p className="text-[10px] text-muted-foreground">
              {stats.partidos_con_nota
                ? `${stats.partidos_con_nota} partido${stats.partidos_con_nota === 1 ? '' : 's'} · ponderado min`
                : 'Sin notas aún'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* KPI Row 2 */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Card>
          <CardContent className="p-3 text-center">
            <p className="text-xs text-muted-foreground">Goles</p>
            <p className="text-lg font-bold">{stats.goles}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 text-center">
            <p className="text-xs text-muted-foreground">Asistencias</p>
            <p className="text-lg font-bold">{stats.asistencias}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 text-center">
            <p className="text-xs text-muted-foreground">G+A / 90</p>
            <p className="text-lg font-bold">{contribPer90 != null ? contribPer90.toFixed(2) : '—'}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 text-center">
            <p className="text-xs text-muted-foreground">T. Amarillas</p>
            <p className={`text-lg font-bold ${stats.amarillas >= 4 ? 'text-orange-600' : stats.amarillas > 0 ? 'text-yellow-600' : ''}`}>
              {stats.amarillas}
              {stats.amarillas >= 4 && <AlertCircle className="inline h-4 w-4 ml-1 text-orange-500" />}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 text-center">
            <p className="text-xs text-muted-foreground">Min/Gol</p>
            <p className="text-lg font-bold">{minPerGoal ?? '—'}</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Minutes Per Match Chart */}
        {chartData.length > 0 && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Minutos por partido</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={chartData} barCategoryGap="15%">
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="rival" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} width={35} domain={[0, 'auto']} />
                  <Tooltip formatter={(value: any) => [`${value} min`, 'Minutos']} />
                  <Bar dataKey="minutos" radius={[3, 3, 0, 0]}>
                    {chartData.map((entry, i) => (
                      <Cell key={i} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
              <div className="flex gap-3 justify-center text-[10px] text-muted-foreground mt-1">
                <span className="flex items-center gap-1"><span className="w-3 h-2 bg-green-500 rounded" /> Vic</span>
                <span className="flex items-center gap-1"><span className="w-3 h-2 bg-amber-500 rounded" /> Emp</span>
                <span className="flex items-center gap-1"><span className="w-3 h-2 bg-red-500 rounded" /> Der</span>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Goles + asistencias */}
        {chartData.length > 0 && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Goles y asistencias</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={chartData} barCategoryGap="12%">
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="rival" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} width={28} allowDecimals={false} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="goles" name="Goles" fill="#10B981" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="asistencias" name="Asist." fill="#3B82F6" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Rendimiento CT over time */}
      {rendimientoSeries.length > 0 && (
        <Card className="border-amber-100">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Star className="h-4 w-4 text-amber-500" />
              Rendimiento (media CT) por partido
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={rendimientoSeries}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis dataKey="rival" tick={{ fontSize: 10 }} />
                <YAxis domain={[0, 10]} tick={{ fontSize: 10 }} width={28} />
                <Tooltip formatter={(v: any) => [v, 'Rendimiento']} />
                <Line
                  type="monotone"
                  dataKey="rendimiento"
                  stroke="#D97706"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#F59E0B' }}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* Match History Table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Historial de partidos</CardTitle>
        </CardHeader>
        <CardContent>
          {convocatoriasAmbito.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {ambito === AMBITO_AMISTOSOS
                ? 'Ningún amistoso en el historial.'
                : ambito === AMBITO_TODOS
                  ? 'Sin partidos en el historial.'
                  : 'Ningún partido de competición.'}
            </p>
          ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase">Fecha</th>
                  <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase">Rival</th>
                  <th className="px-3 py-2 text-center text-xs font-medium text-gray-500 uppercase">Res</th>
                  <th className="px-3 py-2 text-center text-xs font-medium text-gray-500 uppercase">Min</th>
                  <th className="px-3 py-2 text-center text-xs font-medium text-gray-500 uppercase">G</th>
                  <th className="px-3 py-2 text-center text-xs font-medium text-gray-500 uppercase">A</th>
                  <th className="px-3 py-2 text-center text-xs font-medium text-gray-500 uppercase">Rend.</th>
                  <th className="px-3 py-2 text-center text-xs font-medium text-gray-500 uppercase">TA</th>
                  <th className="px-3 py-2 text-center text-xs font-medium text-gray-500 uppercase">TR</th>
                  <th className="px-3 py-2 text-center text-xs font-medium text-gray-500 uppercase">Tit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {convocatoriasAmbito.map((c) => {
                  const p = c.partidos
                  const resultado = p?.resultado ? RESULTADO_BADGE[p.resultado] : null
                  const score = p?.goles_favor != null && p?.goles_contra != null
                    ? `${p.goles_favor}-${p.goles_contra}`
                    : '-'

                  return (
                    <tr key={c.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-3 py-2.5 text-sm whitespace-nowrap">
                        {p?.fecha
                          ? new Date(p.fecha).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })
                          : '-'}
                      </td>
                      <td className="px-3 py-2.5 text-sm">
                        {p?.rivales ? (
                          <span className="inline-flex items-center gap-1.5">
                            <TeamCrest src={p.rivales.escudo_url} name={p.rivales.nombre} size="sm" />
                            {p.rivales.nombre_corto || p.rivales.nombre}
                            {esAmistoso(p.competicion) ? (
                              <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                                Amistoso
                              </span>
                            ) : null}
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center whitespace-nowrap">
                        {resultado ? (
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${resultado.bg} ${resultado.text}`}>
                            {resultado.label} {score}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">{score}</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-sm text-center">{c.minutos_jugados}</td>
                      <td className="px-3 py-2.5 text-sm text-center font-medium">
                        {c.goles > 0 ? c.goles : '-'}
                      </td>
                      <td className="px-3 py-2.5 text-sm text-center">
                        {c.asistencias > 0 ? c.asistencias : '-'}
                      </td>
                      <td className="px-3 py-2.5 text-sm text-center font-semibold text-amber-700">
                        {c.rendimiento_media != null ? c.rendimiento_media : '—'}
                        {c.rendimiento_num_notas && c.rendimiento_num_notas > 1 ? (
                          <span className="text-[9px] text-muted-foreground font-normal"> ({c.rendimiento_num_notas})</span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        {c.tarjeta_amarilla && (
                          <span className="inline-block w-3 h-4 bg-yellow-400 rounded-sm" />
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        {c.tarjeta_roja && (
                          <span className="inline-block w-3 h-4 bg-red-500 rounded-sm" />
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        {c.titular ? (
                          <CheckCircle className="h-4 w-4 text-green-500 mx-auto" />
                        ) : (
                          <span className="text-xs text-muted-foreground">Sup</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

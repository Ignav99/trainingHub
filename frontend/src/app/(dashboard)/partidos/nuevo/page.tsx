'use client'

import { NumberField } from '@/components/ui/input'
import { useState, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft,
  Trophy,
  Calendar,
  Clock,
  MapPin,
  Users,
  Save,
  Loader2,
  Plus,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { partidosApi, rivalesApi } from '@/lib/api/partidos'
import { splitCampoArbitro } from '@/lib/convocatoriaCartel'
import { useEquipoStore } from '@/stores/equipoStore'
import { Rival } from '@/types'
import { revalidateKeysContaining } from '@/lib/swrCache'

type Localia = 'local' | 'visitante' | 'neutral'
type Competicion = 'liga' | 'copa' | 'amistoso' | 'torneo' | 'otro'

/** Pasos del alta en móvil. En tablet/escritorio el formulario se ve entero, como siempre. */
const PASOS = ['Rival y competición', 'Fecha y sede', 'Confirmar'] as const
const LOCALIA_TEXTO: Record<Localia, string> = { local: 'En casa', visitante: 'Fuera', neutral: 'Campo neutral' }
const COMPETICION_TEXTO: Record<Competicion, string> = { liga: 'Liga', copa: 'Copa', amistoso: 'Amistoso', torneo: 'Torneo', otro: 'Otro' }
/** Campos: 16 px y 48 px de alto en móvil (iOS no hace zoom). */
const CAMPO = 'max-md:h-12 max-md:text-base'
const esMovil = () => typeof window !== 'undefined' && window.innerWidth < 768

export default function NuevoPartidoPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { equipoActivo } = useEquipoStore()

  const fechaInicial = searchParams.get('fecha') || new Date().toISOString().split('T')[0]

  const [loading, setLoading] = useState(false)
  const [loadingRivales, setLoadingRivales] = useState(true)
  const [rivales, setRivales] = useState<Rival[]>([])
  const [showNewRival, setShowNewRival] = useState(false)
  const [newRivalName, setNewRivalName] = useState('')
  const [paso, setPaso] = useState(0)

  const [formData, setFormData] = useState({
    rival_id: '',
    fecha: fechaInicial,
    hora: '12:00',
    localia: 'local' as Localia,
    competicion: 'liga' as Competicion,
    jornada: '',
    ubicacion: '',
    arbitro: '',
    notas_pre: ''
  })

  useEffect(() => {
    if (equipoActivo?.id) {
      loadRivales()
    }
  }, [equipoActivo?.id])

  const loadRivales = async () => {
    if (!equipoActivo?.id) return
    try {
      const response = await rivalesApi.list({ equipo_id: equipoActivo.id, limit: 100 })
      setRivales(response.data)
    } catch (err) {
      console.error('Error loading rivales:', err)
    } finally {
      setLoadingRivales(false)
    }
  }

  const handleCreateRival = async () => {
    if (!newRivalName.trim()) return

    try {
      const newRival = await rivalesApi.create({
        nombre: newRivalName.trim(),
        nombre_corto: newRivalName.trim().substring(0, 10)
      })
      setRivales([...rivales, newRival])
      setFormData({ ...formData, rival_id: newRival.id })
      setNewRivalName('')
      setShowNewRival(false)
    } catch (err) {
      console.error('Error creating rival:', err)
      toast.error('Error al crear el rival')
    }
  }

  const siguiente = () => {
    if (paso === 0 && !formData.rival_id) {
      toast.error('Selecciona un rival')
      return
    }
    if (paso === 1 && !formData.fecha) {
      toast.error('Pon la fecha del partido')
      return
    }
    setPaso((p) => Math.min(p + 1, PASOS.length - 1))
    window.scrollTo({ top: 0 })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    // Móvil: «Intro» en un paso intermedio avanza en vez de guardar
    if (esMovil() && paso < PASOS.length - 1) {
      siguiente()
      return
    }

    if (!formData.rival_id) {
      toast.error('Selecciona un rival')
      return
    }

    setLoading(true)
    try {
      const campo = splitCampoArbitro(formData.ubicacion)
      const creado = await partidosApi.create({
        ...formData,
        equipo_id: equipoActivo?.id,
        jornada: formData.jornada ? parseInt(formData.jornada) : undefined,
        ubicacion: campo.lugar || undefined,
        arbitro: formData.arbitro.trim() || campo.arbitro || undefined,
      })

      revalidateKeysContaining('/partidos', '/dashboard', '/calendario')
      // Abre el partido recién creado (sin esto se seleccionaba el próximo de una lista que aún no lo traía).
      router.push(creado?.id ? `/partidos?match=${creado.id}` : '/partidos')
    } catch (err) {
      console.error('Error creating partido:', err)
      toast.error('Error al crear el partido')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="max-w-2xl mx-auto max-md:pb-[calc(4.5rem+env(safe-area-inset-bottom))]">
      {/* Header */}
      <div className="mb-6 max-md:mb-4">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700 mb-4 max-md:hidden"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver al dashboard
        </Link>
        <Link
          href="/partidos"
          className="-ml-2 mb-1 inline-flex min-h-11 items-center gap-1 px-2 text-sm text-muted-foreground md:hidden"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Partidos
        </Link>
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2 max-md:text-xl max-md:text-foreground">
          <Trophy className="h-7 w-7 text-amber-500 max-md:hidden" />
          Nuevo Partido
        </h1>
        <p className="text-gray-500 mt-1 max-md:hidden">
          Añade un partido o competición al calendario
        </p>
        {/* Progreso (solo móvil) */}
        <div className="md:hidden mt-3" aria-live="polite">
          <p className="text-sm text-muted-foreground">
            Paso {paso + 1} de {PASOS.length} · <span className="font-semibold text-foreground">{PASOS[paso]}</span>
          </p>
          <div className="mt-2 flex gap-1.5" aria-hidden="true">
            {PASOS.map((t, i) => (
              <span key={t} className={cn('h-1 flex-1 rounded-full', i <= paso ? 'bg-primary' : 'bg-border')} />
            ))}
          </div>
        </div>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-gray-200 p-6 space-y-6 max-md:space-y-5 max-md:border-border max-md:bg-card max-md:p-4">
        {/* ===== Paso 1: rival y competición ===== */}
        <div className={cn('space-y-6 max-md:space-y-5', paso !== 0 && 'max-md:hidden')}>
        {/* Rival */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Rival *
          </label>
          {loadingRivales ? (
            <div className="flex items-center gap-2 text-gray-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Cargando rivales...
            </div>
          ) : showNewRival ? (
            <div className="flex gap-2 max-md:flex-wrap">
              <input
                type="text"
                value={newRivalName}
                onChange={(e) => setNewRivalName(e.target.value)}
                placeholder="Nombre del nuevo rival"
                className="flex-1 min-w-0 px-3 py-2 max-md:h-12 max-md:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
                autoFocus
              />
              <button
                type="button"
                onClick={handleCreateRival}
                className="px-4 py-2 max-md:h-11 max-md:flex-1 bg-primary text-white rounded-lg hover:bg-primary/90"
              >
                Crear
              </button>
              <button
                type="button"
                onClick={() => setShowNewRival(false)}
                className="px-4 py-2 max-md:h-11 max-md:flex-1 border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                Cancelar
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <select
                value={formData.rival_id}
                onChange={(e) => setFormData({ ...formData, rival_id: e.target.value })}
                className="flex-1 min-w-0 max-md:h-12 max-md:text-base px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
              >
                <option value="">Seleccionar rival...</option>
                {rivales.map((rival) => (
                  <option key={rival.id} value={rival.id}>
                    {rival.nombre}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setShowNewRival(true)}
                className="px-3 py-2 max-md:h-12 border border-gray-300 rounded-lg hover:bg-gray-50 flex items-center gap-1"
              >
                <Plus className="h-4 w-4" />
                Nuevo
              </button>
            </div>
          )}
        </div>

        {/* Competición y jornada: en móvil van en el paso 1 */}
        <div className="grid grid-cols-2 gap-4 md:hidden">
          <div>
            <label htmlFor="m-competicion" className="block text-sm font-medium text-foreground mb-2">Competición</label>
            <select
              id="m-competicion"
              value={formData.competicion}
              onChange={(e) => setFormData({ ...formData, competicion: e.target.value as Competicion })}
              className={cn('w-full px-3 border border-input rounded-lg bg-background', CAMPO)}
            >
              <option value="liga">Liga</option>
              <option value="copa">Copa</option>
              <option value="amistoso">Amistoso</option>
              <option value="torneo">Torneo</option>
              <option value="otro">Otro</option>
            </select>
          </div>
          <div>
            <label htmlFor="m-jornada" className="block text-sm font-medium text-foreground mb-2">Jornada</label>
            <NumberField
              id="m-jornada"
              type="number"
              inputMode="numeric"
              value={formData.jornada}
              onChange={(e) => setFormData({ ...formData, jornada: e.target.value })}
              placeholder="Ej: 15"
              min="1"
              className={cn('w-full px-3 border border-input rounded-lg bg-background', CAMPO)}
            />
          </div>
        </div>
        <div className="md:hidden">
          <span className="block text-sm font-medium text-foreground mb-2">Dónde se juega</span>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Localía">
            {(['local', 'visitante', 'neutral'] as Localia[]).map((l) => (
              <button
                key={l}
                type="button"
                role="radio"
                aria-checked={formData.localia === l}
                onClick={() => setFormData({ ...formData, localia: l })}
                className={cn(
                  'min-h-12 rounded-lg border-[1.5px] px-2 text-sm font-semibold',
                  formData.localia === l ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-background text-muted-foreground'
                )}
              >
                {LOCALIA_TEXTO[l]}
              </button>
            ))}
          </div>
        </div>
        </div>

        {/* ===== Paso 2: fecha, sede y detalles ===== */}
        <div className={cn('space-y-6 max-md:space-y-5', paso !== 1 && 'max-md:hidden')}>
        {/* Fecha y Hora */}
        <div className="grid grid-cols-2 gap-4 max-md:gap-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              <Calendar className="h-4 w-4 inline mr-1" />
              Fecha *
            </label>
            <input
              type="date"
              value={formData.fecha}
              onChange={(e) => setFormData({ ...formData, fecha: e.target.value })}
              className="w-full max-md:h-12 max-md:text-base max-md:min-w-0 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              <Clock className="h-4 w-4 inline mr-1" />
              Hora
            </label>
            <input
              type="time"
              value={formData.hora}
              onChange={(e) => setFormData({ ...formData, hora: e.target.value })}
              className="w-full max-md:h-12 max-md:text-base max-md:min-w-0 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
            />
          </div>
        </div>

        {/* Localía y Competición (en móvil están en el paso 1) */}
        <div className="grid grid-cols-2 gap-4 max-md:hidden">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              <MapPin className="h-4 w-4 inline mr-1" />
              Localía
            </label>
            <select
              value={formData.localia}
              onChange={(e) => setFormData({ ...formData, localia: e.target.value as Localia })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
            >
              <option value="local">Local</option>
              <option value="visitante">Visitante</option>
              <option value="neutral">Campo neutral</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              <Trophy className="h-4 w-4 inline mr-1" />
              Competición
            </label>
            <select
              value={formData.competicion}
              onChange={(e) => setFormData({ ...formData, competicion: e.target.value as Competicion })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
            >
              <option value="liga">Liga</option>
              <option value="copa">Copa</option>
              <option value="amistoso">Amistoso</option>
              <option value="torneo">Torneo</option>
              <option value="otro">Otro</option>
            </select>
          </div>
        </div>

        {/* Jornada y Ubicación */}
        <div className="grid grid-cols-2 gap-4 max-md:grid-cols-1">
          <div className="max-md:hidden">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Jornada
            </label>
            <NumberField
              type="number"
              value={formData.jornada}
              onChange={(e) => setFormData({ ...formData, jornada: e.target.value })}
              placeholder="Ej: 15"
              min="1"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Estadio
            </label>
            <input
              type="text"
              value={formData.ubicacion}
              onChange={(e) => setFormData({ ...formData, ubicacion: e.target.value })}
              placeholder="Ej: Estadio Municipal"
              className="w-full max-md:h-12 max-md:text-base px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
            />
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Árbitro
          </label>
          <input
            type="text"
            value={formData.arbitro}
            onChange={(e) => setFormData({ ...formData, arbitro: e.target.value })}
            placeholder="Ej: Pérez García, Juan"
            className="w-full max-md:h-12 max-md:text-base px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
          />
        </div>

        {/* Notas */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Notas previas
          </label>
          <textarea
            value={formData.notas_pre}
            onChange={(e) => setFormData({ ...formData, notas_pre: e.target.value })}
            placeholder="Información adicional sobre el partido..."
            rows={3}
            className="w-full max-md:text-base px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
          />
        </div>

        </div>

        {/* ===== Paso 3: confirmar (solo móvil) ===== */}
        <div className={cn('md:hidden', paso !== 2 && 'hidden')}>
          {(() => {
            const rival = rivales.find((r) => r.id === formData.rival_id)
            const fecha = formData.fecha
              ? new Date(`${formData.fecha}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })
              : '-'
            const filas: [string, string][] = [
              ['Rival', rival?.nombre || '-'],
              ['Competición', `${COMPETICION_TEXTO[formData.competicion]}${formData.jornada ? ` · Jornada ${formData.jornada}` : ''}`],
              ['Dónde', LOCALIA_TEXTO[formData.localia] + (formData.ubicacion ? ` · ${formData.ubicacion}` : '')],
              ['Cuándo', `${fecha}${formData.hora ? `, ${formData.hora}` : ''}`],
            ]
            if (formData.arbitro.trim()) filas.push(['Árbitro', formData.arbitro.trim()])
            return (
              <dl className="divide-y divide-border">
                {filas.map(([k, v], i) => (
                  <div key={k} className="flex items-start justify-between gap-3 py-3 first:pt-0">
                    <dt className="text-sm text-muted-foreground">{k}</dt>
                    <dd className="flex items-start gap-2 text-right text-sm font-semibold text-foreground first-letter:uppercase">
                      <span className="min-w-0 break-words">{v}</span>
                      <button
                        type="button"
                        onClick={() => setPaso(i < 2 ? 0 : 1)}
                        className="-my-2 min-h-9 flex-none px-1 text-xs font-semibold text-primary underline underline-offset-4"
                        aria-label={`Cambiar ${k.toLowerCase()}`}
                      >
                        Cambiar
                      </button>
                    </dd>
                  </div>
                ))}
              </dl>
            )
          })()}
        </div>

        {/* Móvil: Atrás / Siguiente / Guardar en la barra fija del pulgar */}
        <div className="acciones-fijas md:hidden">
          {paso > 0 ? (
            <button
              type="button"
              onClick={() => setPaso((p) => Math.max(p - 1, 0))}
              data-compacto=""
              className="inline-flex min-h-11 items-center justify-center gap-1 rounded-lg border border-input bg-background px-4 text-sm font-medium"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Atrás
            </button>
          ) : (
            <Link
              href="/partidos"
              data-compacto=""
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-input bg-background px-4 text-sm font-medium"
            >
              Cancelar
            </Link>
          )}
          {paso < PASOS.length - 1 ? (
            <button
              type="button"
              onClick={siguiente}
              className="inline-flex min-h-11 items-center justify-center gap-1 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground"
            >
              Siguiente
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {loading ? 'Guardando...' : 'Guardar partido'}
            </button>
          )}
        </div>

        {/* Submit */}
        <div className="flex gap-3 pt-4 max-md:hidden">
          <button
            type="submit"
            disabled={loading}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-amber-500 text-white rounded-lg font-medium hover:bg-amber-600 disabled:opacity-50 transition-colors"
          >
            {loading ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                Guardando...
              </>
            ) : (
              <>
                <Save className="h-5 w-5" />
                Guardar Partido
              </>
            )}
          </button>
          <Link
            href="/"
            className="px-6 py-3 border border-gray-300 rounded-lg font-medium hover:bg-gray-50 transition-colors"
          >
            Cancelar
          </Link>
        </div>
      </form>
    </div>
  )
}

'use client'

import { NumberField } from '@/components/ui/input'
import { useState, useEffect } from 'react'
import useSWR from 'swr'
import type { ClubEquipo } from '@/lib/api/clubAdmin'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useAuthStore } from '@/stores/authStore'
import { isClubAdminRole, isSuperadminRole } from '@/lib/roles'
import {
  ArrowLeft,
  Save,
  Loader2,
  User,
  Upload,
  AlertCircle,
  Users
} from 'lucide-react'
import { BotonVolver } from '@/components/ui/BotonVolver'
import { CardGridSkeleton } from '@/components/ui/page-skeletons'
import { jugadoresApi, JugadorCreate, POSICIONES } from '@/lib/api/jugadores'
import { useEquipoStore } from '@/stores/equipoStore'
import type { TipoJugador } from '@/types'

const PASOS = ['Datos básicos', 'Posición y nivel', 'Confirmar']

export default function NuevoJugadorPage() {
  const router = useRouter()
  const { equipos, equipoActivo: equipoDeTrabajo, loadEquipos, isLoading } = useEquipoStore()
  const user = useAuthStore((st) => st.user)
  const searchParams = useSearchParams()
  // Un entrenador crea jugadores solo en SU equipo. Crear en otro equipo lo hace la directiva desde
  // Gestión → Equipos (el equipo llega en ?equipo=).
  const esAdminClub = isClubAdminRole(user?.rol) || isSuperadminRole(user?.rol)
  const equipoParam = searchParams.get('equipo')
  const [equipoElegido, setEquipoElegido] = useState<string>(equipoParam ?? '')
  // La directiva elige entre TODOS los equipos del club (misma fuente que Gestión → Jugadores y la
  // ficha de edición). La lista del store vive en el navegador y puede quedarse con un solo equipo.
  const { data: equiposClub, isLoading: cargandoEquiposClub } = useSWR<ClubEquipo[]>(esAdminClub ? '/club/equipos' : null)
  const equiposElegibles: Array<{ id: string; nombre: string }> = esAdminClub ? (equiposClub ?? []) : equipos
  const equipoActivo = esAdminClub
    ? (equiposElegibles.find((e) => e.id === equipoElegido) ?? null)
    : equipoDeTrabajo
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [paso, setPaso] = useState(1)

  // Form state - debe estar antes de cualquier return condicional
  const [formData, setFormData] = useState({
    nombre: '',
    apellidos: '',
    fecha_nacimiento: '',
    dorsal: '',
    posicion_principal: 'MC',
    posiciones_secundarias: [] as string[],
    pierna_dominante: 'derecha' as 'derecha' | 'izquierda' | 'ambas',
    nivel_tecnico: 5,
    nivel_tactico: 5,
    nivel_fisico: 5,
    nivel_mental: 5,
    es_capitan: false,
    es_convocable: true,
    tipo_jugador: 'plantilla' as TipoJugador,
    notas: '',
  })

  // Cargar equipos al montar
  useEffect(() => {
    loadEquipos()
  }, [loadEquipos])

  // Si no hay equipo activo, mostrar mensaje
  if (isLoading || (esAdminClub && cargandoEquiposClub)) {
    return <CardGridSkeleton />
  }

  if (!equipoActivo && esAdminClub) {
    return (
      <div className="max-w-md mx-auto py-12 max-md:py-6 space-y-4">
        <BotonVolver href="/gestion?tab=jugadores" etiqueta="Gestión" />
        <h2 className="text-lg font-semibold text-foreground">¿En qué equipo lo creas?</h2>
        <p className="text-sm text-muted-foreground">Desde Gestión puedes crear al jugador en cualquier equipo del club.</p>
        <label className="block">
          <span className="sr-only">Equipo</span>
          <select
            value={equipoElegido}
            onChange={(e) => setEquipoElegido(e.target.value)}
            className="w-full min-h-11 rounded-lg border border-border bg-card px-3 text-sm"
          >
            <option value="">Elige un equipo…</option>
            {equiposElegibles.map((e) => (
              <option key={e.id} value={e.id}>{e.nombre}</option>
            ))}
          </select>
        </label>
      </div>
    )
  }

  if (!equipoActivo) {
    return (
      <div className="max-w-4xl mx-auto text-center py-12">
        <Users className="h-12 w-12 text-amber-500 mx-auto mb-4" />
        <h2 className="text-lg font-medium text-gray-900 mb-2">Selecciona un equipo primero</h2>
        <p className="text-gray-500 mb-4">Debes seleccionar un equipo en la página de plantilla antes de añadir jugadores</p>
        <Link
          href="/plantilla"
          className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90"
        >
          <ArrowLeft className="h-4 w-4" />
          Ir a Plantilla
        </Link>
      </div>
    )
  }

  const avanzar = () => {
    if (paso === 1 && (!formData.nombre.trim() || !formData.apellidos.trim())) {
      setError('Escribe el nombre y los apellidos para continuar')
      return
    }
    setError(null)
    setPaso((p) => Math.min(PASOS.length, p + 1))
    window.scrollTo({ top: 0 })
  }

  const retroceder = () => {
    setError(null)
    setPaso((p) => Math.max(1, p - 1))
    window.scrollTo({ top: 0 })
  }

  const handleChange = (field: string, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
  }

  const handlePosicionSecundaria = (pos: string) => {
    setFormData((prev) => {
      const current = prev.posiciones_secundarias
      if (current.includes(pos)) {
        return { ...prev, posiciones_secundarias: current.filter((p) => p !== pos) }
      } else if (current.length < 3) {
        return { ...prev, posiciones_secundarias: [...current, pos] }
      }
      return prev
    })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    // En móvil el formulario va por pasos: Intro/Enviar en un paso intermedio solo avanza.
    if (paso < PASOS.length && window.matchMedia('(max-width: 767px)').matches) {
      avanzar()
      return
    }

    if (!equipoActivo) {
      setError('Debes seleccionar un equipo primero')
      return
    }

    if (!formData.nombre || !formData.apellidos || !formData.posicion_principal) {
      setError('Los campos nombre, apellidos y posición principal son obligatorios')
      return
    }

    setSaving(true)
    setError(null)

    try {
      const jugadorData: JugadorCreate = {
        equipo_id: equipoActivo.id,
        nombre: formData.nombre,
        apellidos: formData.apellidos,
        fecha_nacimiento: formData.fecha_nacimiento || undefined,
        dorsal: formData.dorsal ? parseInt(formData.dorsal) : undefined,
        posicion_principal: formData.posicion_principal,
        posiciones_secundarias: formData.posiciones_secundarias,
        pierna_dominante: formData.pierna_dominante,
        nivel_tecnico: formData.nivel_tecnico,
        nivel_tactico: formData.nivel_tactico,
        nivel_fisico: formData.nivel_fisico,
        nivel_mental: formData.nivel_mental,
        es_capitan: formData.es_capitan,
        es_convocable: formData.es_convocable,
        tipo_jugador: formData.tipo_jugador,
        notas: formData.notas || undefined,
      }

      const created = await jugadoresApi.create(jugadorData)
      router.push(`/plantilla/${created.id}`)
    } catch (err: any) {
      console.error('Error creating jugador:', err)
      setError(err.message || 'Error al crear el jugador')
    } finally {
      setSaving(false)
    }
  }

  // Agrupar posiciones por zona, con el mismo orden táctico de la plantilla
  const posicionesPorZona = {
    porteria: Object.entries(POSICIONES)
      .filter(([_, p]) => p.zona === 'porteria')
      .sort((a, b) => a[1].orden - b[1].orden),
    defensa: Object.entries(POSICIONES)
      .filter(([_, p]) => p.zona === 'defensa')
      .sort((a, b) => a[1].orden - b[1].orden),
    mediocampo: Object.entries(POSICIONES)
      .filter(([_, p]) => p.zona === 'mediocampo')
      .sort((a, b) => a[1].orden - b[1].orden),
    ataque: Object.entries(POSICIONES)
      .filter(([_, p]) => p.zona === 'ataque')
      .sort((a, b) => a[1].orden - b[1].orden),
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 max-md:space-y-4 max-md:pantalla-movil">
      {/* Header */}
      <div>
        <BotonVolver href="/plantilla" />
        <h1 className="text-2xl font-bold text-gray-900 max-md:text-xl">Nuevo Jugador</h1>
        <p className="text-gray-500 max-md:hidden">Añade un jugador a tu plantilla</p>
      </div>

      {/* Progreso (solo móvil) */}
      <div className="md:hidden" aria-label="Progreso">
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-semibold">{PASOS[paso - 1]}</span>
          <span className="tabular-nums text-muted-foreground">Paso {paso} de {PASOS.length}</span>
        </div>
        <div className="mt-2 flex gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={PASOS.length} aria-valuenow={paso}>
          {PASOS.map((t, i) => (
            <span key={t} className={`h-1.5 flex-1 rounded-full ${i < paso ? 'bg-primary' : 'bg-border'}`} />
          ))}
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-center gap-3">
          <AlertCircle className="h-5 w-5 text-red-500 shrink-0" />
          <p className="text-red-700">{error}</p>
        </div>
      )}

      {/* Formulario */}
      <p className="mb-3 text-sm text-muted-foreground">
        Se crea en <span className="font-semibold text-foreground">{equipoActivo.nombre}</span>
        {!esAdminClub && ' — tu equipo'}
        {esAdminClub && (
          <button type="button" onClick={() => setEquipoElegido('')} className="ml-2 underline text-primary">
            cambiar equipo
          </button>
        )}
      </p>

      <form onSubmit={handleSubmit} className="space-y-6 max-md:space-y-4">
        {/* Datos básicos */}
        <div className={`bg-white rounded-xl border border-gray-200 p-6 max-md:p-4 ${paso === 1 ? '' : 'max-md:hidden'}`}>
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Datos básicos</h2>
          <div className="grid grid-cols-2 gap-4 md:gap-6">
            <div className="col-span-2 md:col-span-1">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Nombre *
              </label>
              <input
                type="text"
                value={formData.nombre}
                onChange={(e) => handleChange('nombre', e.target.value)}
                className="w-full px-3 py-2 max-md:min-h-12 max-md:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent outline-none"
                placeholder="Ej: Juan"
                required
              />
            </div>
            <div className="col-span-2 md:col-span-1">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Apellidos *
              </label>
              <input
                type="text"
                value={formData.apellidos}
                onChange={(e) => handleChange('apellidos', e.target.value)}
                className="w-full px-3 py-2 max-md:min-h-12 max-md:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent outline-none"
                placeholder="Ej: García López"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Fecha de nacimiento
              </label>
              <input
                type="date"
                value={formData.fecha_nacimiento}
                onChange={(e) => handleChange('fecha_nacimiento', e.target.value)}
                className="w-full px-3 py-2 max-md:min-h-12 max-md:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Dorsal
              </label>
              <NumberField
                type="number"
                min="1"
                max="99"
                value={formData.dorsal}
                onChange={(e) => handleChange('dorsal', e.target.value)}
                className="w-full px-3 py-2 max-md:min-h-12 max-md:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent outline-none"
                placeholder="Ej: 10"
              />
            </div>
          </div>
        </div>

        {/* Posición */}
        <div className={`bg-white rounded-xl border border-gray-200 p-6 max-md:p-4 ${paso === 2 ? '' : 'max-md:hidden'}`}>
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Posición</h2>

          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Posición principal *
            </label>
            <div className="space-y-4">
              {Object.entries(posicionesPorZona).map(([zona, posiciones]) => (
                <div key={zona}>
                  <span className="text-xs font-medium text-gray-500 uppercase">
                    {zona === 'porteria' ? 'Portería' : zona.charAt(0).toUpperCase() + zona.slice(1)}
                  </span>
                  <div className="flex flex-wrap gap-2 mt-1">
                    {posiciones.map(([code, pos]) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => handleChange('posicion_principal', code)}
                        className={`px-3 py-1.5 max-md:min-h-11 max-md:min-w-12 rounded-lg text-sm font-medium transition-all ${
                          formData.posicion_principal === code
                            ? 'text-white shadow-sm'
                            : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                        }`}
                        style={{
                          backgroundColor: formData.posicion_principal === code ? pos.color : undefined,
                        }}
                      >
                        {code}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Posiciones secundarias (máx. 3)
            </label>
            <div className="flex flex-wrap gap-2">
              {Object.entries(POSICIONES)
                .sort((a, b) => a[1].orden - b[1].orden)
                .filter(([code]) => code !== formData.posicion_principal)
                .map(([code, pos]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => handlePosicionSecundaria(code)}
                    className={`px-3 py-1.5 max-md:min-h-11 max-md:min-w-12 rounded-lg text-sm font-medium transition-all ${
                      formData.posiciones_secundarias.includes(code)
                        ? 'text-white'
                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                    style={{
                      backgroundColor: formData.posiciones_secundarias.includes(code)
                        ? pos.color
                        : undefined,
                    }}
                  >
                    {code}
                  </button>
                ))}
            </div>
          </div>
        </div>

        {/* Identificación */}
        <div className={`bg-white rounded-xl border border-gray-200 p-6 max-md:p-4 ${paso === 2 ? '' : 'max-md:hidden'}`}>
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Pierna dominante</h2>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Pierna dominante
            </label>
            <select
              value={formData.pierna_dominante}
              onChange={(e) => handleChange('pierna_dominante', e.target.value)}
              className="w-full max-w-xs px-3 py-2 max-md:min-h-12 max-md:max-w-none max-md:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent outline-none bg-white"
            >
              <option value="derecha">Derecha</option>
              <option value="izquierda">Izquierda</option>
              <option value="ambas">Ambas</option>
            </select>
            <p className="mt-2 text-xs text-slate-500">
              Talla y peso se anotan datados en la ficha clínica, no aquí.
            </p>
          </div>
        </div>

        {/* Niveles */}
        <div className={`bg-white rounded-xl border border-gray-200 p-6 max-md:p-4 ${paso === 2 ? '' : 'max-md:hidden'}`}>
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Niveles (1-10)</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[
              { key: 'nivel_tecnico', label: 'Técnico', description: 'Control, pase, regate, tiro' },
              { key: 'nivel_tactico', label: 'Táctico', description: 'Posicionamiento, visión de juego' },
              { key: 'nivel_fisico', label: 'Físico', description: 'Velocidad, resistencia, fuerza' },
              { key: 'nivel_mental', label: 'Mental', description: 'Concentración, liderazgo, personalidad' },
            ].map(({ key, label, description }) => (
              <div key={key}>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {label}
                </label>
                <p className="text-xs text-gray-500 mb-2">{description}</p>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min="1"
                    max="10"
                    value={formData[key as keyof typeof formData] as number}
                    onChange={(e) => handleChange(key, parseInt(e.target.value))}
                    className="flex-1 h-2 max-md:h-10 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-primary"
                  />
                  <span className="w-8 text-center font-bold text-primary">
                    {formData[key as keyof typeof formData]}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Resumen (solo móvil, paso 3) */}
        {paso === 3 && (
          <div className="rounded-xl border border-gray-200 bg-white p-4 md:hidden">
            <h2 className="mb-2 text-base font-semibold text-gray-900">Resumen</h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-gray-500">Jugador</dt>
              <dd className="font-medium">{formData.nombre} {formData.apellidos}</dd>
              <dt className="text-gray-500">Dorsal</dt>
              <dd>{formData.dorsal || 'Sin asignar'}</dd>
              <dt className="text-gray-500">Posición</dt>
              <dd>
                {formData.posicion_principal}
                {formData.posiciones_secundarias.length > 0 && ` (+ ${formData.posiciones_secundarias.join(', ')})`}
              </dd>
              <dt className="text-gray-500">Niveles</dt>
              <dd className="tabular-nums">
                TEC {formData.nivel_tecnico} · TAC {formData.nivel_tactico} · FIS {formData.nivel_fisico} · MEN {formData.nivel_mental}
              </dd>
            </dl>
          </div>
        )}

        {/* Opciones */}
        <div className={`bg-white rounded-xl border border-gray-200 p-6 max-md:p-4 ${paso === 3 ? '' : 'max-md:hidden'}`}>
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Opciones</h2>
          <div className="space-y-4">
            <label className="flex items-center gap-3 cursor-pointer max-md:min-h-12">
              <input
                type="checkbox"
                checked={formData.es_capitan}
                onChange={(e) => handleChange('es_capitan', e.target.checked)}
                className="w-6 h-6 md:w-5 md:h-5 rounded border-gray-300 text-primary focus:ring-primary"
              />
              <div>
                <span className="text-sm font-medium text-gray-900">Es capitán</span>
                <p className="text-xs text-gray-500">Marcar como capitán del equipo</p>
              </div>
            </label>

            <label className="flex items-center gap-3 cursor-pointer max-md:min-h-12">
              <input
                type="checkbox"
                checked={formData.es_convocable}
                onChange={(e) => handleChange('es_convocable', e.target.checked)}
                className="w-6 h-6 md:w-5 md:h-5 rounded border-gray-300 text-primary focus:ring-primary"
              />
              <div>
                <span className="text-sm font-medium text-gray-900">Es convocable</span>
                <p className="text-xs text-gray-500">Puede ser convocado para partidos</p>
              </div>
            </label>
          </div>
        </div>

        {/* Notas */}
        <div className={`bg-white rounded-xl border border-gray-200 p-6 max-md:p-4 ${paso === 3 ? '' : 'max-md:hidden'}`}>
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Notas</h2>
          <textarea
            value={formData.notas}
            onChange={(e) => handleChange('notas', e.target.value)}
            rows={3}
            className="w-full px-3 py-2 max-md:min-h-12 max-md:text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent outline-none resize-none"
            placeholder="Añade notas sobre el jugador..."
          />
        </div>

        {/* Botones: móvil por pasos, fijos abajo */}
        <div className="acciones-fijas md:hidden">
          {paso > 1 && (
            <button
              type="button"
              onClick={retroceder}
              className="rounded-[var(--radius)] border-[1.5px] border-gray-300 px-4 text-base font-semibold text-gray-700"
            >
              Atrás
            </button>
          )}
          {paso < PASOS.length ? (
            <button
              type="button"
              onClick={avanzar}
              className="rounded-[var(--radius)] bg-primary px-4 text-base font-semibold text-white"
            >
              Siguiente
            </button>
          ) : (
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 rounded-[var(--radius)] bg-primary px-4 text-base font-semibold text-white disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Save className="h-5 w-5" />}
              {saving ? 'Guardando...' : 'Crear jugador'}
            </button>
          )}
        </div>
        <div className="flex justify-end gap-3 max-md:hidden">
          <Link
            href="/plantilla"
            className="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
          >
            Cancelar
          </Link>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-6 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-50"
          >
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Guardando...
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                Crear Jugador
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  )
}

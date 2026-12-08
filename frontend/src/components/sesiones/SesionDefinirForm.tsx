'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { Plus } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { apiKey } from '@/lib/swr'
import { useEquipoStore } from '@/stores/equipoStore'
import { rivalIdDesdeNombre } from '@/lib/sesionContextoRival'
import type { PaginatedResponse, Rival } from '@/types'
import {
  FASES_JUEGO,
  SUBFASES_ATAQUE,
  SUBFASES_DEFENSA,
  TIPOS_ABP,
  CONTENIDOS_OFENSIVOS,
  CONTENIDOS_DEFENSIVOS,
  MATCH_DAYS,
  DIAS_CARGA,
  CONTEXTOS_PERIODO,
} from '@/lib/catalogos/canonico'
import { MultiSelect } from '@/components/ui/multi-select'
import { synthesizeKeywords } from '@/lib/keywords'
import type { SesionAbpConfig, SesionSubfaseItem } from '@/types'
import { TIPO_MICROCICLO_LABEL } from '@/lib/sesionMicrociclo'

/** Normaliza abp_config legacy (lado/lados+tipos) → ofensivo/defensivo. */
function normalizeAbp(raw: SesionAbpConfig | null | undefined): SesionAbpConfig {
  const base = raw || { activo: false }
  let ofensivo = [...(base.ofensivo || [])]
  let defensivo = [...(base.defensivo || [])]
  if (!ofensivo.length && !defensivo.length) {
    const tipos = base.tipos || []
    const lados =
      base.lados && base.lados.length
        ? base.lados
        : base.lado
          ? [base.lado]
          : []
    if (tipos.length && lados.length) {
      if (lados.includes('ofensivo')) ofensivo = [...tipos]
      if (lados.includes('defensivo')) defensivo = [...tipos]
    }
  }
  const activo = ofensivo.length > 0 || defensivo.length > 0
  return {
    activo,
    ofensivo,
    defensivo,
    lados: [
      ...(ofensivo.length ? (['ofensivo'] as const) : []),
      ...(defensivo.length ? (['defensivo'] as const) : []),
    ],
    lado: ofensivo.length ? 'ofensivo' : defensivo.length ? 'defensivo' : null,
    tipos: Array.from(new Set([...ofensivo, ...defensivo])),
  }
}

function buildAbp(ofensivo: string[], defensivo: string[]): SesionAbpConfig | null {
  const next = normalizeAbp({ activo: false, ofensivo, defensivo })
  return next.activo ? next : null
}

type CatalogChip = { codigo: string; nombre: string }

function resolveCustomTag(raw: string, catalog: readonly CatalogChip[]): string {
  const t = raw.trim()
  if (!t) return ''
  const lower = t.toLowerCase()
  const hit = catalog.find(
    (c) => c.codigo.toLowerCase() === lower || c.nombre.toLowerCase() === lower
  )
  return hit?.codigo ?? t
}

function extrasNotInCatalog(selected: string[], catalog: readonly CatalogChip[]): string[] {
  const codes = new Set(catalog.map((c) => c.codigo))
  return selected.filter((s) => !codes.has(s))
}

export type SesionDefinirValues = {
  titulo: string
  fecha: string
  hora?: string
  lugar?: string
  match_day: string
  dia_carga?: string
  contexto_periodo?: string
  es_pretemporada?: boolean
  numero_sesion?: number | null
  rival?: string
  rival_id?: string
  competicion?: string
  partido_id?: string | null
  fases_juego: string[]
  subfases: SesionSubfaseItem[]
  abp_config: SesionAbpConfig | null
  contenidos_tecnicos_of: string[]
  contenidos_tecnicos_def: string[]
  objetivo_principal: string
  keywords: string[]
  objetivo_fisico?: string
  objetivo_psicologico?: string
}

export type LinkedMicrocicloHint = {
  id: string
  fecha_inicio: string
  fecha_fin: string
  tipo?: string | null
  rival_id?: string | null
  rival_nombre?: string | null
}

function ChipToggle({
  active,
  label,
  onClick,
}: {
  active: boolean
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'rounded-lg border px-2.5 py-1 text-xs transition-colors max-md:min-h-11 max-md:px-3 max-md:text-sm',
        active
          ? 'bg-foreground text-background border-foreground'
          : 'bg-card text-muted-foreground hover:text-foreground hover:bg-muted'
      )}
    >
      {label}
    </button>
  )
}

export function SesionDefinirForm({
  value,
  onChange,
  rivalLocked = false,
  linkedMicrociclo = null,
  className,
  pasoMovil,
}: {
  value: SesionDefinirValues
  onChange: (patch: Partial<SesionDefinirValues>) => void
  rivalLocked?: boolean
  linkedMicrociclo?: LinkedMicrocicloHint | null
  className?: string
  /** Móvil: muestra solo el paso 1 (qué y cuándo), 2 (contenido) o 3 (objetivos). Sin valor, todo. */
  pasoMovil?: 1 | 2 | 3
}) {
  const oculta = (paso: 1 | 2 | 3) => (pasoMovil && pasoMovil !== paso ? 'max-md:hidden' : undefined)
  const [ofDraft, setOfDraft] = useState('')
  const [defDraft, setDefDraft] = useState('')
  const { equipoActivo } = useEquipoStore()
  const equipoId = equipoActivo?.id

  const { data: rivalesRes } = useSWR<PaginatedResponse<Rival>>(
    equipoId ? apiKey('/rivales', { equipo_id: equipoId, limit: 100, orden: 'nombre' }) : null
  )
  const rivales = rivalesRes?.data || []

  const selectedRivalId =
    value.rival_id || rivalIdDesdeNombre(value.rival, rivales) || ''
  const legacyRival =
    (value.rival || '').trim() && !selectedRivalId ? value.rival!.trim() : ''

  useEffect(() => {
    if (!value.rival_id || (value.rival || '').trim() || !rivales.length) return
    const r = rivales.find((x) => x.id === value.rival_id)
    if (!r?.nombre) return
    onChange({ rival_id: r.id, rival: r.nombre })
    // Rellena el nombre cuando el microciclo solo trae rival_id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.rival_id, value.rival, rivales])

  /** Keywords solo internas (búsqueda NL); no se muestran en el diseño. */
  const syncKeywordsFromObjetivo = (objetivo_principal: string) => {
    onChange({
      objetivo_principal,
      keywords: synthesizeKeywords(objetivo_principal),
    })
  }

  const isPretemporada =
    value.es_pretemporada ||
    value.contexto_periodo === 'pretemporada' ||
    value.contexto_periodo === 'transicion'

  const subfaseCatalog = useMemo(() => {
    const map: Record<string, typeof SUBFASES_ATAQUE | typeof SUBFASES_DEFENSA> = {
      ataque_organizado: SUBFASES_ATAQUE,
      defensa_organizada: SUBFASES_DEFENSA,
    }
    return map
  }, [])

  const toggleFase = (codigo: string) => {
    const has = value.fases_juego.includes(codigo)
    const fases = has
      ? value.fases_juego.filter((f) => f !== codigo)
      : [...value.fases_juego, codigo]
    const subfases = value.subfases.filter((s) => fases.includes(s.fase))
    onChange({ fases_juego: fases, subfases })
  }

  const toggleSubfase = (fase: string, subfase: string) => {
    const has = value.subfases.some((s) => s.fase === fase && s.subfase === subfase)
    if (has) {
      onChange({
        subfases: value.subfases.filter((s) => !(s.fase === fase && s.subfase === subfase)),
      })
      return
    }
    onChange({ subfases: [...value.subfases, { fase, subfase, opcion: null }] })
  }

  const toggleOpcion = (fase: string, subfase: string, opcion: string) => {
    const match = (s: SesionSubfaseItem) =>
      s.fase === fase && s.subfase === subfase && s.opcion === opcion
    const hasOpcion = value.subfases.some(match)
    if (hasOpcion) {
      const next = value.subfases.filter((s) => !match(s))
      const stillParent = next.some((s) => s.fase === fase && s.subfase === subfase)
      onChange({
        subfases: stillParent ? next : [...next, { fase, subfase, opcion: null }],
      })
      return
    }
    const withoutBare = value.subfases.filter(
      (s) => !(s.fase === fase && s.subfase === subfase && !s.opcion)
    )
    onChange({ subfases: [...withoutBare, { fase, subfase, opcion }] })
  }

  const abp = normalizeAbp(value.abp_config)

  return (
    <div className={cn('space-y-6', className)}>
      <section className={cn('space-y-3 rounded-2xl border bg-card p-4 sm:p-5', oculta(1))}>
        <h3 className="text-sm font-semibold">Identidad</h3>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-1.5">
            <Label>Nombre de la sesión</Label>
            <Input
              value={value.titulo}
              onChange={(e) => onChange({ titulo: e.target.value })}
              placeholder="Presión alta"
            />
            <p className="text-[11px] text-muted-foreground">
              Solo el nombre. El MD, el nº y si es pretemporada van en el contexto, no en el título.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label>Fecha</Label>
            <Input
              type="date"
              value={value.fecha}
              onChange={(e) => onChange({ fecha: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Nº de sesión</Label>
            <Input
              type="number"
              min={1}
              value={value.numero_sesion ?? ''}
              onChange={(e) =>
                onChange({
                  numero_sesion: e.target.value ? Number(e.target.value) : null,
                })
              }
              placeholder="Auto"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Hora</Label>
            <Input
              type="time"
              value={value.hora || ''}
              onChange={(e) => onChange({ hora: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Lugar</Label>
            <Input
              value={value.lugar || ''}
              onChange={(e) => onChange({ lugar: e.target.value })}
              placeholder="Campo, instalación…"
            />
          </div>
        </div>

        {linkedMicrociclo ? (
          <p className="text-xs rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sky-900">
            Se enlaza al microciclo del{' '}
            {linkedMicrociclo.fecha_inicio.slice(0, 10)} – {linkedMicrociclo.fecha_fin.slice(0, 10)}
            {linkedMicrociclo.tipo
              ? ` · ${TIPO_MICROCICLO_LABEL[linkedMicrociclo.tipo] || linkedMicrociclo.tipo}`
              : ''}
            .
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Al guardar se enlaza sola al microciclo que cubra esta fecha.
          </p>
        )}

        <div className="space-y-1.5">
          <Label>Periodo / tipo</Label>
          <div className="flex flex-wrap gap-1.5">
            {CONTEXTOS_PERIODO.map((c) => (
              <ChipToggle
                key={c.codigo}
                active={(value.contexto_periodo || 'competicion') === c.codigo}
                label={c.nombre}
                onClick={() =>
                  onChange({
                    contexto_periodo: c.codigo,
                    es_pretemporada: c.codigo === 'pretemporada',
                  })
                }
              />
            ))}
          </div>
          {linkedMicrociclo?.tipo &&
            linkedMicrociclo.tipo !== 'competicion' &&
            linkedMicrociclo.tipo !== 'pretemporada' && (
              <p className="text-[11px] text-muted-foreground">
                Tipo de la semana:{' '}
                {TIPO_MICROCICLO_LABEL[linkedMicrociclo.tipo] || linkedMicrociclo.tipo}
              </p>
            )}
        </div>

        <div className="space-y-1.5">
          <Label>Match day</Label>
          <div className="flex flex-wrap gap-1.5">
            {MATCH_DAYS.map((d) => (
              <ChipToggle
                key={d.codigo}
                active={value.match_day === d.codigo}
                label={`${d.codigo} — ${d.nombre}`}
                onClick={() => onChange({ match_day: d.codigo })}
              />
            ))}
          </div>
        </div>

        {isPretemporada ? (
          <div className="space-y-1.5">
            <Label>Día de carga (pretemporada)</Label>
            <div className="flex flex-wrap gap-1.5">
              {DIAS_CARGA.map((d) => (
                <ChipToggle
                  key={d.codigo}
                  active={value.dia_carga === d.codigo}
                  label={`${d.codigo} — ${d.nombre}`}
                  onClick={() => onChange({ dia_carga: d.codigo })}
                />
              ))}
            </div>
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="sesion-rival">
            Rival {rivalLocked && !isPretemporada ? '(desde partido)' : ''}
          </Label>
          <select
            id="sesion-rival"
            className="w-full rounded-md border bg-background px-3 py-2 text-sm max-md:h-11 max-md:text-base disabled:cursor-not-allowed disabled:opacity-60"
            value={selectedRivalId || (legacyRival ? '__legacy' : '')}
            disabled={rivalLocked && !isPretemporada}
            onChange={(e) => {
              const id = e.target.value
              if (id === '__legacy') return
              const r = rivales.find((x) => x.id === id)
              onChange({
                rival_id: id || undefined,
                rival: r?.nombre || '',
              })
            }}
          >
            <option value="">Sin rival</option>
            {legacyRival ? <option value="__legacy">{legacyRival}</option> : null}
            {selectedRivalId &&
            !rivales.some((r) => r.id === selectedRivalId) &&
            !legacyRival ? (
              <option value={selectedRivalId}>
                {value.rival || linkedMicrociclo?.rival_nombre || 'Rival de la semana'}
              </option>
            ) : null}
            {rivales.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nombre_corto || r.nombre}
              </option>
            ))}
          </select>
          {linkedMicrociclo?.rival_id && selectedRivalId === linkedMicrociclo.rival_id ? (
            <p className="text-[11px] text-muted-foreground">
              Mismo rival que Sala del Lunes
              {linkedMicrociclo.rival_nombre ? ` (${linkedMicrociclo.rival_nombre})` : ''}.
            </p>
          ) : (
            <p className="text-[11px] text-muted-foreground">
              Rivales del equipo, como en el microciclo.{' '}
              <Link href="/rivales" className="underline underline-offset-2 hover:text-foreground">
                Gestionar rivales
              </Link>
            </p>
          )}
        </div>
      </section>

      <section className={cn('space-y-3 rounded-2xl border bg-card p-4 sm:p-5', oculta(2))}>
        <h3 className="text-sm font-semibold">Fases de juego</h3>
        <div className="flex flex-wrap gap-1.5">
          {FASES_JUEGO.filter((f) =>
            ['ataque_organizado', 'defensa_organizada', 'transicion_defensa_ataque', 'transicion_ataque_defensa'].includes(f.codigo)
          ).map((f) => (
            <ChipToggle
              key={f.codigo}
              active={value.fases_juego.includes(f.codigo)}
              label={f.nombre}
              onClick={() => toggleFase(f.codigo)}
            />
          ))}
        </div>

        {value.fases_juego.map((fase) => {
          const catalog = subfaseCatalog[fase]
          if (!catalog) return null
          return (
            <div key={fase} className="rounded-xl border border-dashed p-3 space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                Subfases · {FASES_JUEGO.find((f) => f.codigo === fase)?.nombre}
              </p>
              {fase === 'defensa_organizada' ? (
                <p className="text-[11px] text-muted-foreground">
                  Puedes marcar varios bloques a la vez (alto y medio, por ejemplo).
                </p>
              ) : null}
              <div className="flex flex-wrap gap-1.5">
                {catalog.map((sf) => {
                  const active = value.subfases.some((s) => s.fase === fase && s.subfase === sf.codigo)
                  return (
                    <ChipToggle
                      key={sf.codigo}
                      active={active}
                      label={sf.nombre}
                      onClick={() => toggleSubfase(fase, sf.codigo)}
                    />
                  )
                })}
              </div>
              {catalog.map((sf) => {
                if (!sf.opciones?.length) return null
                const parentOn = value.subfases.some((s) => s.fase === fase && s.subfase === sf.codigo)
                if (!parentOn) return null
                return (
                  <div key={`${sf.codigo}-opts`} className="flex flex-wrap gap-1.5 pl-1">
                    <span className="text-[10px] text-muted-foreground self-center">{sf.nombre}:</span>
                    {sf.opciones.map((op) => (
                      <ChipToggle
                        key={op.codigo}
                        active={value.subfases.some(
                          (s) => s.fase === fase && s.subfase === sf.codigo && s.opcion === op.codigo
                        )}
                        label={op.nombre}
                        onClick={() => toggleOpcion(fase, sf.codigo, op.codigo)}
                      />
                    ))}
                  </div>
                )
              })}
            </div>
          )
        })}
      </section>

      <section className={cn('space-y-3 rounded-2xl border bg-card p-4 sm:p-5', oculta(2))}>
        <div>
          <h3 className="text-sm font-semibold">ABP (opcional)</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Elige tipos por lado; puedes usar uno, los dos o ninguno.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Ofensivo</Label>
            <MultiSelect
              options={TIPOS_ABP}
              value={abp.ofensivo || []}
              onChange={(ofensivo) =>
                onChange({
                  abp_config: buildAbp(ofensivo, abp.defensivo || []),
                })
              }
              placeholder="Tipos ofensivos…"
              maxChips={3}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Defensivo</Label>
            <MultiSelect
              options={TIPOS_ABP}
              value={abp.defensivo || []}
              onChange={(defensivo) =>
                onChange({
                  abp_config: buildAbp(abp.ofensivo || [], defensivo),
                })
              }
              placeholder="Tipos defensivos…"
              maxChips={3}
            />
          </div>
        </div>
      </section>

      <section className={cn('space-y-3 rounded-2xl border bg-card p-4 sm:p-5', oculta(2))}>
        <div>
          <h3 className="text-sm font-semibold">Etiquetas técnicas</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Catálogo y etiquetas libres. Se guardan al añadirlas.
          </p>
        </div>
        <div className="space-y-2">
          <Label className="text-xs text-muted-foreground">Ofensivos</Label>
          <div className="flex flex-wrap gap-1.5">
            {CONTENIDOS_OFENSIVOS.map((c) => {
              const on = value.contenidos_tecnicos_of.includes(c.codigo)
              return (
                <ChipToggle
                  key={c.codigo}
                  active={on}
                  label={c.nombre}
                  onClick={() =>
                    onChange({
                      contenidos_tecnicos_of: on
                        ? value.contenidos_tecnicos_of.filter((x) => x !== c.codigo)
                        : [...value.contenidos_tecnicos_of, c.codigo],
                    })
                  }
                />
              )
            })}
            {extrasNotInCatalog(value.contenidos_tecnicos_of, CONTENIDOS_OFENSIVOS).map((code) => (
              <ChipToggle
                key={`extra-of-${code}`}
                active
                label={`${code} ×`}
                onClick={() =>
                  onChange({
                    contenidos_tecnicos_of: value.contenidos_tecnicos_of.filter((x) => x !== code),
                  })
                }
              />
            ))}
          </div>
          <div className="flex gap-2">
            <Input
              value={ofDraft}
              onChange={(e) => setOfDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return
                e.preventDefault()
                const t = resolveCustomTag(ofDraft, CONTENIDOS_OFENSIVOS)
                if (!t) return
                if (!value.contenidos_tecnicos_of.includes(t)) {
                  onChange({ contenidos_tecnicos_of: [...value.contenidos_tecnicos_of, t] })
                }
                setOfDraft('')
              }}
              placeholder="Etiqueta técnica ofensiva"
              className="h-8 max-md:h-11 max-md:text-base"
              data-writing-assist="off"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="max-md:min-h-11"
              onClick={() => {
                const t = resolveCustomTag(ofDraft, CONTENIDOS_OFENSIVOS)
                if (!t) return
                if (!value.contenidos_tecnicos_of.includes(t)) {
                  onChange({ contenidos_tecnicos_of: [...value.contenidos_tecnicos_of, t] })
                }
                setOfDraft('')
              }}
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              Añadir
            </Button>
          </div>
        </div>
        <div className="space-y-2">
          <Label className="text-xs text-muted-foreground">Defensivos</Label>
          <div className="flex flex-wrap gap-1.5">
            {CONTENIDOS_DEFENSIVOS.map((c) => {
              const on = value.contenidos_tecnicos_def.includes(c.codigo)
              return (
                <ChipToggle
                  key={c.codigo}
                  active={on}
                  label={c.nombre}
                  onClick={() =>
                    onChange({
                      contenidos_tecnicos_def: on
                        ? value.contenidos_tecnicos_def.filter((x) => x !== c.codigo)
                        : [...value.contenidos_tecnicos_def, c.codigo],
                    })
                  }
                />
              )
            })}
            {extrasNotInCatalog(value.contenidos_tecnicos_def, CONTENIDOS_DEFENSIVOS).map((code) => (
              <ChipToggle
                key={`extra-def-${code}`}
                active
                label={`${code} ×`}
                onClick={() =>
                  onChange({
                    contenidos_tecnicos_def: value.contenidos_tecnicos_def.filter((x) => x !== code),
                  })
                }
              />
            ))}
          </div>
          <div className="flex gap-2">
            <Input
              value={defDraft}
              onChange={(e) => setDefDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return
                e.preventDefault()
                const t = resolveCustomTag(defDraft, CONTENIDOS_DEFENSIVOS)
                if (!t) return
                if (!value.contenidos_tecnicos_def.includes(t)) {
                  onChange({ contenidos_tecnicos_def: [...value.contenidos_tecnicos_def, t] })
                }
                setDefDraft('')
              }}
              placeholder="Etiqueta técnica defensiva"
              className="h-8 max-md:h-11 max-md:text-base"
              data-writing-assist="off"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="max-md:min-h-11"
              onClick={() => {
                const t = resolveCustomTag(defDraft, CONTENIDOS_DEFENSIVOS)
                if (!t) return
                if (!value.contenidos_tecnicos_def.includes(t)) {
                  onChange({ contenidos_tecnicos_def: [...value.contenidos_tecnicos_def, t] })
                }
                setDefDraft('')
              }}
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              Añadir
            </Button>
          </div>
        </div>
      </section>

      <section className={cn('space-y-3 rounded-2xl border bg-card p-4 sm:p-5', oculta(3))}>
        <h3 className="text-sm font-semibold">Objetivos</h3>
        <div className="space-y-1.5">
          <Label>Objetivo principal</Label>
          <Textarea
            value={value.objetivo_principal}
            onChange={(e) => syncKeywordsFromObjetivo(e.target.value)}
            rows={3}
            placeholder="Qué queremos conseguir hoy…"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Objetivo físico (opcional)</Label>
            <Input
              value={value.objetivo_fisico || ''}
              onChange={(e) => onChange({ objetivo_fisico: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Objetivo psicológico (opcional)</Label>
            <Input
              value={value.objetivo_psicologico || ''}
              onChange={(e) => onChange({ objetivo_psicologico: e.target.value })}
            />
          </div>
        </div>
      </section>
    </div>
  )
}

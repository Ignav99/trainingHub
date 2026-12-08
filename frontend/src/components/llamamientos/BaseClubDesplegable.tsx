'use client'

import { useCallback, useMemo, useState, type ComponentProps } from 'react'
import { ChevronDown } from 'lucide-react'
import { useBaseClub } from '@/lib/hooks/useLlamamientos'
import { equiposDeLaBase, esConvocableParaEquipo, type BaseJugadorItem } from '@/lib/llamamientos'
import { cn } from '@/lib/utils'
import { OtrosEquiposPicker } from './OtrosEquiposPicker'

type Props = ComponentProps<typeof OtrosEquiposPicker>

/**
 * "Base del club" bajo la lista de jugadores del equipo: se despliega, se elige de qué equipo
 * coger jugadores y se les llama (llamamiento) o se les convoca si ya tienen uno aceptado.
 */
export function BaseClubDesplegable({ admite, ...picker }: Props) {
  const [abierto, setAbierto] = useState(() => (picker.seleccionados?.size ?? 0) > 0)
  const [equipo, setEquipo] = useState('')
  const base = useBaseClub()
  const equipos = useMemo(() => equiposDeLaBase(base.data, picker.equipoId), [base.data, picker.equipoId])
  const admiteEquipo = useCallback(
    (j: BaseJugadorItem) => (!equipo || j.equipo?.id === equipo) && esConvocableParaEquipo(j, picker.equipoId) && (!admite || admite(j)),
    [equipo, admite, picker.equipoId],
  )

  const hayNormas = useMemo(() => (base.data ?? []).some((j) => Array.isArray(j.convocable_para)), [base.data])

  return (
    <section aria-label="Base del club" className="border-t-[1.5px] border-line pt-3">
      <button
        type="button"
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
        className="flex min-h-11 w-full items-center justify-between gap-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span>
          <span className="cal-rotulo block">Base del club</span>
          <span className="block text-xs text-muted-foreground">Llamar a jugadores de otros equipos</span>
        </span>
        <ChevronDown
          className={cn('h-5 w-5 flex-none text-muted-foreground transition-transform duration-rapido', abierto && 'rotate-180')}
          aria-hidden="true"
        />
      </button>

      {abierto && (
        <div className="mt-3 space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">Equipo</span>
            <select
              value={equipo}
              onChange={(e) => setEquipo(e.target.value)}
              className="min-h-11 w-full rounded-md border border-input bg-card px-3 text-base md:min-h-10 md:text-sm"
            >
              <option value="">Todos los equipos</option>
              {equipos.map((e) => (
                <option key={e.id} value={e.id}>{e.nombre}</option>
              ))}
            </select>
          </label>
          <OtrosEquiposPicker {...picker} admite={admiteEquipo} />
          {hayNormas && (
            <p className="text-xs text-muted-foreground">
              Solo se ofrecen los jugadores que las normas del club permiten convocar.
            </p>
          )}
        </div>
      )}
    </section>
  )
}

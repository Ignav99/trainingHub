'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { Jugador } from '@/lib/api/jugadores'
import { useBandejaLlamamientos } from '@/lib/hooks/useLlamamientos'
import { TIPO_TEXTO, hoyISO, llamamientoParaFicha, rangoFechas } from '@/lib/llamamientos'
import { PedirLlamamientoDialog } from './PedirLlamamientoDialog'
import { Procedencia } from './Procedencia'

interface Props {
  jugador: Pick<Jugador, 'id' | 'equipo_id' | 'nombre' | 'apellidos' | 'apodo' | 'foto_url' | 'dorsal'>
  /** Equipo activo del staff cuando el jugador es de otro equipo. Sin él (directiva, o jugador mío) no hay banner. */
  equipoActivoId: string | undefined
}

export function ProcedenciaBanner({ jugador, equipoActivoId }: Props) {
  const ajeno = !!equipoActivoId && jugador.equipo_id !== equipoActivoId
  const { data } = useBandejaLlamamientos(ajeno)
  const [pidiendo, setPidiendo] = useState(false)
  if (!ajeno || !equipoActivoId) return null

  const ll = llamamientoParaFicha(data?.enviados ?? [], jugador.id, equipoActivoId, hoyISO())
  const equipo = ll?.equipo_origen ?? { id: jugador.equipo_id, nombre: null, categoria: null }

  return (
    <section aria-label="Procedencia" className="cal-linea flex flex-wrap items-center gap-3 bg-card px-4 py-3 text-sm">
      <Procedencia equipo={equipo} className="text-sm font-semibold text-foreground" />
      {ll ? (
        <span className="text-muted-foreground">
          Llamado · {TIPO_TEXTO[ll.tipo]} · <span className="tabular-nums">{rangoFechas(ll.fecha_desde, ll.fecha_hasta)}</span>
        </span>
      ) : (
        <span className="text-muted-foreground">Jugador de otro equipo del club, sin llamamiento vigente.</span>
      )}
      <span className="flex-1" />
      {!ll && (
        <Button size="sm" variant="outline" className="min-h-10" onClick={() => setPidiendo(true)}>
          Pedir llamamiento
        </Button>
      )}
      <PedirLlamamientoDialog
        abierto={pidiendo}
        onCerrar={() => setPidiendo(false)}
        jugador={{
          id: jugador.id,
          nombre: jugador.nombre ?? null,
          apellidos: jugador.apellidos ?? null,
          apodo: jugador.apodo ?? null,
          foto_url: jugador.foto_url ?? null,
          dorsal: jugador.dorsal ?? null,
          equipo,
        }}
        tipoInicial="periodo"
      />
    </section>
  )
}

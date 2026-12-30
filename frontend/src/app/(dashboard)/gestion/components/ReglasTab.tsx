'use client'

import { NumberField } from '@/components/ui/input'
import { useState } from 'react'
import useSWR, { mutate as globalMutate } from 'swr'
import { Loader2, Trophy } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/lib/api/client'
import {
  conRegla,
  estadoCasilla,
  etiquetaEquipo,
  hayRegla,
  parseNivel,
  NIVEL_MAX,
  NIVEL_MIN,
  type EquipoRegla,
  type ReglasConvocatoriaData,
} from '@/lib/reglasConvocatoria'

const KEY = '/club/reglas-convocatoria'

/** La Base del club depende de las normas: tras cualquier cambio se vuelve a pedir. */
const refrescarBase = () =>
  void globalMutate((k: unknown) => typeof k === 'string' && k.indexOf('/club/base-jugadores') !== -1)

function msg(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback
}

function NivelInput({ equipo, onGuardar }: { equipo: EquipoRegla; onGuardar: (e: EquipoRegla, n: number | null) => Promise<void> }) {
  const inicial = equipo.nivel == null ? '' : String(equipo.nivel)
  const [valor, setValor] = useState(inicial)
  const [previo, setPrevio] = useState(inicial)
  if (previo !== inicial) {
    setPrevio(inicial)
    setValor(inicial)
  }

  const guardar = async () => {
    const n = parseNivel(valor)
    if (n === undefined) {
      toast.error(`El nivel debe ser un número entero entre ${NIVEL_MIN} y ${NIVEL_MAX}.`)
      setValor(inicial)
      return
    }
    if (n === equipo.nivel) return
    await onGuardar(equipo, n)
  }

  return (
    <NumberField
      type="number"
      inputMode="numeric"
      min={NIVEL_MIN}
      max={NIVEL_MAX}
      step={1}
      value={valor}
      placeholder="—"
      aria-label={`Nivel de ${etiquetaEquipo(equipo)}`}
      onChange={(e) => setValor(e.target.value)}
      onBlur={guardar}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
      className="min-h-11 w-24 rounded-md border border-input bg-card px-3 text-base tabular-nums md:text-sm"
    />
  )
}

export default function ReglasTab() {
  const { data, error, isLoading, mutate } = useSWR<ReglasConvocatoriaData>(KEY, () => api.get<ReglasConvocatoriaData>(KEY), {
    revalidateOnFocus: false,
  })

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }
  if (error || !data) {
    return (
      <div role="alert" className="space-y-3 py-12 text-center text-sm text-muted-foreground">
        <p>No se han podido cargar las normas.</p>
        <button type="button" onClick={() => mutate()} className="min-h-11 rounded-md border border-border bg-card px-4 font-medium text-foreground">Reintentar</button>
      </div>
    )
  }

  const { activas, equipos, reglas } = data

  const cambiarActivas = async (valor: boolean) => {
    try {
      await mutate(
        async () => {
          await api.put(`${KEY}/activas`, { activas: valor })
          return { ...data, activas: valor }
        },
        { optimisticData: { ...data, activas: valor }, rollbackOnError: true, revalidate: false },
      )
      refrescarBase()
    } catch (err) {
      toast.error(msg(err, 'No se ha podido cambiar el interruptor.'))
    }
  }

  const guardarNivel = async (equipo: EquipoRegla, nivel: number | null) => {
    try {
      const res = await api.put<{ reglas_eliminadas: number }>(`/club/equipos/${equipo.id}/nivel`, { nivel })
      await mutate()
      refrescarBase()
      if (res.reglas_eliminadas > 0) {
        toast.info(
          res.reglas_eliminadas === 1
            ? 'Se ha quitado 1 regla que pasaba a bajar de nivel.'
            : `Se han quitado ${res.reglas_eliminadas} reglas que pasaban a bajar de nivel.`,
        )
      }
    } catch (err) {
      toast.error(msg(err, 'No se ha podido guardar el nivel.'))
      await mutate()
    }
  }

  const alternar = async (origen: EquipoRegla, destino: EquipoRegla) => {
    const permitida = !hayRegla(reglas, origen.id, destino.id)
    const optimista = { ...data, reglas: conRegla(reglas, origen.id, destino.id, permitida) }
    try {
      await mutate(
        async () => {
          await api.put(`${KEY}/regla`, { origen_id: origen.id, destino_id: destino.id, permitida })
          return optimista
        },
        { optimisticData: optimista, rollbackOnError: true, revalidate: false },
      )
      refrescarBase()
    } catch (err) {
      toast.error(msg(err, 'No se ha podido guardar la regla.'))
    }
  }

  const casilla = (origen: EquipoRegla, destino: EquipoRegla) => {
    const estado = estadoCasilla(origen, destino)
    return (
      <label
        title={estado.motivo ?? `${origen.nombre} puede subir a ${destino.nombre}`}
        className={`flex min-h-11 min-w-11 items-center justify-center ${estado.habilitada ? 'cursor-pointer' : 'cursor-not-allowed opacity-40'}`}
      >
        <input
          type="checkbox"
          disabled={!estado.habilitada}
          checked={hayRegla(reglas, origen.id, destino.id)}
          onChange={() => alternar(origen, destino)}
          aria-label={`${etiquetaEquipo(origen)} puede subir a ${etiquetaEquipo(destino)}`}
          className="h-5 w-5 rounded"
        />
      </label>
    )
  }

  return (
    <div className="space-y-6">
      <section className="cal-linea bg-card p-4">
        <label className="flex min-h-11 items-start gap-3">
          <input
            type="checkbox"
            checked={activas}
            onChange={(e) => cambiarActivas(e.target.checked)}
            className="mt-1 h-5 w-5 flex-none rounded"
          />
          <span>
            <span className="block text-sm font-semibold text-foreground">Exigir estas normas al convocar</span>
            <span className="block text-xs text-muted-foreground">
              Si lo apagas, cualquier jugador del club se puede convocar como hasta ahora.
            </span>
          </span>
        </label>
      </section>

      {equipos.length < 2 ? (
        <div className="py-12 text-center text-muted-foreground">
          <Trophy className="mx-auto mb-3 h-10 w-10 opacity-40" aria-hidden="true" />
          <p className="text-sm">Necesitas al menos dos equipos para definir normas.</p>
        </div>
      ) : (
        <>
          <section className="cal-linea bg-card p-4">
            <h3 className="cal-rotulo">Nivel de cada equipo</h3>
            <p className="mb-3 text-xs text-muted-foreground">
              1 = el equipo más alto (por ejemplo, el primer equipo). Se guarda al salir del campo.
            </p>
            <ul className="divide-y divide-border">
              {equipos.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 truncate text-sm text-foreground">{etiquetaEquipo(e)}</span>
                  <NivelInput equipo={e} onGuardar={guardarNivel} />
                </li>
              ))}
            </ul>
          </section>

          <section className="cal-linea bg-card p-4">
            <h3 className="cal-rotulo">Quién puede subir a dónde</h3>
            <p className="mb-3 text-xs text-muted-foreground">
              Marca los equipos a los que puede subir cada equipo. Nunca se puede bajar de nivel.
            </p>

            {/* Pantallas anchas: matriz */}
            <div className="hidden md:block">
              <table className="w-full table-fixed border-collapse text-sm">
                <thead>
                  <tr>
                    <th className="w-1/4 p-1 text-left text-xs font-semibold text-muted-foreground">Origen \ Destino</th>
                    {equipos.map((d) => (
                      <th key={d.id} className="break-words p-1 text-center text-xs font-semibold text-muted-foreground">
                        {etiquetaEquipo(d)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {equipos.map((o) => (
                    <tr key={o.id} className="border-t border-border">
                      <th scope="row" className="break-words p-1 text-left text-sm font-medium text-foreground">
                        {etiquetaEquipo(o)}
                      </th>
                      {equipos.map((d) => (
                        <td key={d.id} className="p-0">{casilla(o, d)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pantallas estrechas: lista por origen */}
            <div className="space-y-4 md:hidden">
              {equipos.map((o) => (
                <div key={o.id}>
                  <p className="text-sm font-semibold text-foreground">{etiquetaEquipo(o)} puede subir a</p>
                  <ul className="divide-y divide-border">
                    {equipos.filter((d) => d.id !== o.id).map((d) => (
                      <li key={d.id} className="flex items-center justify-between gap-2">
                        <span className="min-w-0 text-sm text-foreground">
                          <span className="block break-words">{etiquetaEquipo(d)}</span>
                          {!estadoCasilla(o, d).habilitada && <span className="block text-xs text-muted-foreground">{estadoCasilla(o, d).motivo}</span>}
                        </span>
                        {casilla(o, d)}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  )
}

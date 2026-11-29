'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { PlayerAvatar } from '@/components/player/PlayerAvatar'
import { useBaseClub } from '@/lib/hooks/useLlamamientos'
import { nombreJugador } from '@/lib/llamamientos'
import { PedirLlamamientoDialog } from './PedirLlamamientoDialog'
import { Procedencia } from './Procedencia'

/** Ficha de un jugador de otro equipo sin llamamiento (403): quién es y cómo pedirlo. */
export function FichaSinAcceso({ jugadorId, mensaje }: { jugadorId: string; mensaje: string }) {
  const { data } = useBaseClub()
  const jugador = data?.find((j) => j.id === jugadorId) ?? null
  const [pidiendo, setPidiendo] = useState(false)
  return (
    <div className="mx-auto max-w-xl space-y-4 py-10">
      <nav className="text-sm text-muted-foreground" aria-label="Ruta">
        <Link href="/plantilla" className="hover:text-foreground">Plantilla</Link>
      </nav>
      <div className="cal-linea space-y-4 bg-card p-6">
        {jugador && (
          <div className="flex items-center gap-3">
            <PlayerAvatar player={jugador} size="lg" preferDorsalFallback />
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold">{nombreJugador(jugador)}</p>
              <Procedencia equipo={jugador.equipo} className="text-sm" />
            </div>
          </div>
        )}
        <p className="text-sm">{mensaje}</p>
        <div className="flex flex-wrap gap-2">
          {jugador && <Button className="min-h-10" onClick={() => setPidiendo(true)}>Pedir llamamiento</Button>}
          <Button variant="outline" className="min-h-10" asChild>
            <Link href="/base-club">Ir a la base del club</Link>
          </Button>
        </div>
      </div>
      <PedirLlamamientoDialog abierto={pidiendo} onCerrar={() => setPidiendo(false)} jugador={jugador} tipoInicial="periodo" />
    </div>
  )
}

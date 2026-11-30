'use client'

import { useMemo } from 'react'
import { ClipboardList, Hash, Megaphone, MessageSquare, User } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { VistaConversacion } from '@/components/comunicacion/VistaConversacion'
import { textoErrorCanal } from '@/components/comunicacion/avisos'
import { cifraBadge } from '@/lib/comunicacion'
import { useCanales } from '@/lib/hooks/useComunicacion'
import { agruparConversaciones, type GrupoHub, type ItemConversacion } from '@/lib/hubPosicion'
import { isClubAdminRole } from '@/lib/roles'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/authStore'
import { useEquipoStore } from '@/stores/equipoStore'
import { useHub } from '@/stores/hubStore'
import { useStaffPanel } from '@/stores/staffPanelStore'
import { useDirectos, VistaDirecta } from './VistaDirecta'

/** Color de identidad por grupo (tokens --cal-grupo-*): barra de 3px, punto y fondo tenue. */
const COLOR: Record<GrupoHub, string> = {
  club: 'var(--cal-grupo-club)',
  equipo: 'var(--cal-grupo-equipo)',
  directo: 'var(--cal-grupo-directo)',
}

function icono(i: ItemConversacion) {
  if (i.origen === 'tablero') return ClipboardList
  if (i.origen === 'directo') return User
  return i.ambito === 'avisos' ? Megaphone : i.ambito === 'general' ? Hash : MessageSquare
}

function Fila({ item, onElegir }: { item: ItemConversacion; onElegir: (i: ItemConversacion) => void }) {
  const Icono = icono(item)
  return (
    <li>
      <button
        type="button"
        onClick={() => onElegir(item)}
        className="relative flex min-h-11 w-full items-center gap-2 pl-4 pr-3 text-left text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        style={{ backgroundColor: `hsl(${COLOR[item.grupo]} / 0.06)` }}
      >
        <span aria-hidden className="absolute inset-y-0 left-0 w-[3px]" style={{ backgroundColor: `hsl(${COLOR[item.grupo]})` }} />
        <Icono className="h-4 w-4 flex-none" aria-hidden />
        <span className={cn('min-w-0 flex-1 truncate', item.noLeidos > 0 && 'font-semibold text-foreground')}>{item.nombre}</span>
        {item.noLeidos > 0 &&
          (item.origen === 'directo' ? (
            <span className="h-2 w-2 flex-none rounded-[1px]" style={{ backgroundColor: `hsl(${COLOR[item.grupo]})` }} aria-label="Con mensajes nuevos" />
          ) : (
            <span
              className="rounded-[2px] bg-destructive px-1.5 text-[11px] font-bold tabular-nums text-destructive-foreground"
              aria-label={`${item.noLeidos} sin leer`}
            >
              {cifraBadge(item.noLeidos)}
            </span>
          ))}
      </button>
    </li>
  )
}

export function PanelMensajes() {
  const usuario = useAuthStore((s) => s.user)
  const equipo = useEquipoStore((s) => s.equipoActivo)
  const conversacion = useHub((s) => s.conversacion)
  const elegir = useHub((s) => s.elegirConversacion)
  const { data, error, isLoading, mutate, noDisponible } = useCanales()
  const { directos } = useDirectos(true)

  const grupos = useMemo(
    () =>
      agruparConversaciones({
        canales: (data?.canales ?? []).map((c) => ({ id: c.id, nombre: c.nombre, no_leidos: c.no_leidos, ambito: c.ambito })),
        equipoNombre: equipo && !isClubAdminRole(usuario?.rol) ? equipo.nombre : null,
        directos,
        yoId: usuario?.id ?? '',
      }),
    [data, equipo, usuario, directos],
  )

  function elegirItem(i: ItemConversacion) {
    if (i.origen === 'tablero') {
      useHub.getState().cerrar()
      useStaffPanel.getState().abrir('tablero')
      return
    }
    elegir({ id: i.id, origen: i.origen })
  }

  if (conversacion?.origen === 'directo') {
    const titulo = directos.find((d) => d.id === conversacion.id)?.nombre?.trim() || 'Conversación'
    return <VistaDirecta key={conversacion.id} conversacionId={conversacion.id} titulo={titulo} onVolver={() => elegir(null)} />
  }
  if (conversacion) {
    return (
      <div className="flex min-h-0 flex-1">
        <VistaConversacion key={conversacion.id} conversacionId={conversacion.id} onVolver={() => elegir(null)} volverSiempre />
      </div>
    )
  }

  if (isLoading && !data) {
    return (
      <div className="space-y-2 p-3" aria-busy="true">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    )
  }
  if (error && !data && !noDisponible) {
    return (
      <div role="alert" className="space-y-3 p-4 text-sm">
        <p>{textoErrorCanal(error)}</p>
        <Button variant="outline" className="min-h-10" onClick={() => mutate()}>
          Reintentar
        </Button>
      </div>
    )
  }

  return (
    <nav aria-label="Conversaciones" className="min-h-0 flex-1 overflow-y-auto pb-4">
      {noDisponible && <p className="px-3 py-2 text-sm text-muted-foreground">El canal del club aún no está disponible.</p>}
      {grupos.length === 0 && !noDisponible && <p className="p-4 text-sm text-muted-foreground">No hay conversaciones.</p>}
      {grupos.map((g) => (
        <section key={g.grupo}>
          <h3 className="flex items-center gap-2 px-3 pb-1 pt-4 text-xs font-semibold text-muted-foreground [font-stretch:75%]">
            <span aria-hidden className="h-2 w-2 rounded-[1px]" style={{ backgroundColor: `hsl(${COLOR[g.grupo]})` }} />
            {g.titulo}
          </h3>
          <ul>
            {g.items.map((i) => (
              <Fila key={i.origen + i.id} item={i} onElegir={elegirItem} />
            ))}
          </ul>
        </section>
      ))}
    </nav>
  )
}

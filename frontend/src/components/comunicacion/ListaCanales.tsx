'use client'

import { ClipboardList, Hash, Megaphone, MessageSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cifraBadge, type ListaCanalesRespuesta, type ResumenConversacion } from '@/lib/comunicacion'
import { isClubAdminRole } from '@/lib/roles'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/authStore'
import { useEquipoStore } from '@/stores/equipoStore'
import { useStaffPanel } from '@/stores/staffPanelStore'
import { textoErrorCanal } from './avisos'

interface Props {
  datos: ListaCanalesRespuesta | undefined
  cargando: boolean
  error: unknown
  onReintentar: () => void
  /** Migración 095 sin aplicar en el servidor: es un estado, no un error. */
  noDisponible?: boolean
  seleccion: string | null
  onElegir: (id: string) => void
}

const TITULO = 'px-3 pb-1 pt-4 text-xs font-semibold text-muted-foreground [font-stretch:75%]'

function Fila({ c, activa, onElegir }: { c: ResumenConversacion; activa: boolean; onElegir: (id: string) => void }) {
  const Icono = c.ambito === 'avisos' ? Megaphone : c.ambito === 'general' ? Hash : MessageSquare
  return (
    <li>
      <button
        type="button"
        onClick={() => onElegir(c.id)}
        aria-current={activa ? 'true' : undefined}
        className={cn(
          'flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm',
          activa ? 'bg-sunken font-semibold text-foreground' : 'text-muted-foreground hover:bg-sunken hover:text-foreground',
        )}
      >
        <Icono className="h-4 w-4 flex-none" aria-hidden />
        <span className={cn('min-w-0 flex-1 truncate', c.no_leidos > 0 && 'font-semibold text-foreground')}>{c.nombre}</span>
        {c.no_leidos > 0 && (
          <span
            className="rounded-[2px] bg-destructive px-1.5 text-[11px] font-bold tabular-nums text-destructive-foreground"
            aria-label={`${c.no_leidos} sin leer`}
          >
            {cifraBadge(c.no_leidos)}
          </span>
        )}
      </button>
    </li>
  )
}

export function ListaCanales({ datos, cargando, error, onReintentar, noDisponible = false, seleccion, onElegir }: Props) {
  const rol = useAuthStore((s) => s.user?.rol)
  const equipo = useEquipoStore((s) => s.equipoActivo)
  const conTablero = !!equipo && !isClubAdminRole(rol)

  if (cargando) {
    return (
      <div className="space-y-2 p-3" aria-busy="true">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    )
  }
  if (error && !noDisponible) {
    return (
      <div role="alert" className="space-y-3 p-4 text-sm">
        <p>{textoErrorCanal(error)}</p>
        <Button variant="outline" className="min-h-10" onClick={onReintentar}>
          Reintentar
        </Button>
      </div>
    )
  }

  return (
    <nav aria-label="Canales">
      <h2 className={TITULO}>Club</h2>
      {noDisponible && <p className="px-3 py-2 text-sm text-muted-foreground">El canal del club aún no está disponible.</p>}
      <ul>
        {(datos?.canales ?? []).map((c) => (
          <Fila key={c.id} c={c} activa={c.id === seleccion} onElegir={onElegir} />
        ))}
      </ul>

      {conTablero && (
        <>
          <h2 className={TITULO}>Equipo</h2>
          <button
            type="button"
            onClick={() => useStaffPanel.getState().abrir('tablero')}
            className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm text-muted-foreground hover:bg-sunken hover:text-foreground"
          >
            <ClipboardList className="h-4 w-4 flex-none" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block truncate">Tablero de {equipo?.nombre}</span>
              <span className="block truncate text-xs">Comentarios y tareas del cuerpo técnico</span>
            </span>
          </button>
        </>
      )}

      {(datos?.hilos.length ?? 0) > 0 && (
        <>
          <h2 className={TITULO}>Llamamientos</h2>
          <ul>
            {(datos?.hilos ?? []).map((c) => (
              <Fila key={c.id} c={c} activa={c.id === seleccion} onElegir={onElegir} />
            ))}
          </ul>
        </>
      )}
    </nav>
  )
}

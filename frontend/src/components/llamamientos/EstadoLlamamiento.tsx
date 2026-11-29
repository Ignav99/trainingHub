import { Estado } from '@/components/ui/estado'
import { ESTADO_TEXTO, marcaEstado, type EstadoLlamamiento as Valor } from '@/lib/llamamientos'

export function EstadoLlamamiento({ estado, className }: { estado: Valor; className?: string }) {
  return (
    <Estado tipo={marcaEstado(estado)} className={className}>
      {ESTADO_TEXTO[estado]}
    </Estado>
  )
}

'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Check, Loader2, Sparkles, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { bibliotecaCortesApi, type BibliotecaCorte } from '@/lib/api/bibliotecaCortes'
import { FASES_JUEGO, subfasesForFase } from '@/lib/catalogos/canonico'

function nombreFase(fase?: string | null, subfase?: string | null): string {
  if (!fase) return 'Sin fase'
  const f = FASES_JUEGO.find((item) => item.codigo === fase)?.nombre ?? fase
  const s = subfase ? subfasesForFase(fase)?.find((item) => item.codigo === subfase)?.nombre : null
  return s ? `${f} · ${s}` : f
}

/** Propuesta de la IA para un corte: se revisa y se aplica o se descarta; nunca se aplica sola. */
export function PropuestaIABloque({
  equipoId,
  corte,
  onChange,
}: {
  equipoId: string
  corte: BibliotecaCorte
  onChange: (corte: BibliotecaCorte) => void
}) {
  const [busy, setBusy] = useState<'analizar' | 'aplicar' | 'descartar' | null>(null)
  const propuesta = corte.ia_propuesta

  const run = async (kind: 'analizar' | 'aplicar' | 'descartar') => {
    setBusy(kind)
    try {
      const next = kind === 'analizar'
        ? await bibliotecaCortesApi.analizarIA(corte.id, equipoId)
        : await bibliotecaCortesApi.resolverPropuestaIA(corte.id, equipoId, kind)
      onChange(next)
      if (kind === 'aplicar') toast.success('Propuesta aplicada al corte')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo completar la acción')
    } finally {
      setBusy(null)
    }
  }

  if (!propuesta) {
    return (
      <Button type="button" size="sm" variant="outline" onClick={() => { void run('analizar') }} disabled={busy !== null}>
        {busy === 'analizar' ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1 h-3.5 w-3.5" />}
        {busy === 'analizar' ? 'Analizando el vídeo…' : 'Analizar con IA'}
      </Button>
    )
  }

  const baja = propuesta.confianza < 0.5
  return (
    <div className="space-y-2 rounded-md border border-primary/30 bg-primary/5 p-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1 font-semibold text-primary">
          <Sparkles className="h-3.5 w-3.5" /> Propuesta de la IA
        </p>
        <span className={baja ? 'text-warning' : 'text-muted-foreground'}>
          Confianza {Math.round(propuesta.confianza * 100)}%{baja ? ' · revisa con cuidado' : ''}
        </span>
      </div>
      <p className="whitespace-pre-line leading-relaxed">{propuesta.descripcion}</p>
      <p><span className="text-muted-foreground">Fase: </span>{nombreFase(propuesta.fase, propuesta.subfase)}
        {corte.fase && (corte.fase !== propuesta.fase || (corte.subfase || null) !== (propuesta.subfase || null)) && (
          <span className="text-warning"> (ahora: {nombreFase(corte.fase, corte.subfase)})</span>
        )}
      </p>
      {propuesta.etiquetas.length > 0 && (
        <p className="flex flex-wrap gap-1">
          {propuesta.etiquetas.map((tag) => (
            <span key={tag} className="rounded bg-muted px-1.5 py-0.5">{tag}</span>
          ))}
        </p>
      )}
      {propuesta.observaciones && <p className="text-muted-foreground">Limitaciones: {propuesta.observaciones}</p>}
      <p className="text-[10px] text-muted-foreground">
        Modelo: {propuesta.modelo_real || propuesta.modelo}
        {propuesta.modelo_real && propuesta.modelo_real !== propuesta.modelo ? ` (pedido: ${propuesta.modelo})` : ''}
        {propuesta.tokens_entrada ? ` · ${propuesta.tokens_entrada.toLocaleString('es-ES')} tokens de entrada` : ''}
        {propuesta.segundos ? ` · ${propuesta.segundos} s` : ''}
      </p>
      <div className="flex gap-2 pt-1">
        <Button type="button" size="sm" onClick={() => { void run('aplicar') }} disabled={busy !== null}>
          {busy === 'aplicar' ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Check className="mr-1 h-3.5 w-3.5" />}
          Aplicar
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => { void run('descartar') }} disabled={busy !== null}>
          <X className="mr-1 h-3.5 w-3.5" /> Descartar
        </Button>
      </div>
    </div>
  )
}

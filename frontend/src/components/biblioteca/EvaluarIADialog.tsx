'use client'

import { useMemo, useState } from 'react'
import { Loader2, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { bibliotecaCortesApi, type BibliotecaCorte, type PropuestaIA } from '@/lib/api/bibliotecaCortes'
import { FASES_JUEGO, subfasesForFase } from '@/lib/catalogos/canonico'

const MAX = 20

type Fila = { corte: BibliotecaCorte; propuesta?: PropuestaIA; error?: string }

function etiqueta(fase?: string | null, subfase?: string | null): string {
  if (!fase) return '—'
  const f = FASES_JUEGO.find((item) => item.codigo === fase)?.nombre ?? fase
  const s = subfase ? subfasesForFase(fase)?.find((item) => item.codigo === subfase)?.nombre : null
  return s ? `${f} · ${s}` : f
}

const pct = (n: number, d: number) => (d === 0 ? '—' : `${Math.round((n / d) * 100)}%`)

/**
 * Mide cuánto coincide la IA con las etiquetas que ya puso la persona (fase y subfase).
 * Analiza sin guardar nada, así que se puede repetir con otro modelo para compararlos.
 */
export function EvaluarIADialog({
  open,
  onOpenChange,
  equipoId,
  cortes,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  equipoId: string
  cortes: BibliotecaCorte[]
}) {
  const etiquetados = useMemo(() => cortes.filter((c) => c.fase).slice(0, MAX), [cortes])
  const [modelo, setModelo] = useState('')
  const [filas, setFilas] = useState<Fila[]>([])
  const [progreso, setProgreso] = useState<string | null>(null)
  const [modeloUsado, setModeloUsado] = useState<string | null>(null)

  const run = async () => {
    setFilas([])
    const out: Fila[] = []
    for (let i = 0; i < etiquetados.length; i += 1) {
      setProgreso(`Analizando ${i + 1}/${etiquetados.length}…`)
      const corte = etiquetados[i]
      try {
        const res = await bibliotecaCortesApi.evaluarIA(corte.id, equipoId, modelo.trim() || undefined)
        out.push({ corte, propuesta: res.ia_propuesta })
        setModeloUsado(res.ia_propuesta.modelo)
      } catch (err) {
        const error = err instanceof Error ? err.message : 'Error'
        out.push({ corte, error })
        setFilas([...out])
        if (/límite|no está configurado/i.test(error)) break
      }
      setFilas([...out])
    }
    setProgreso(null)
  }

  const hechas = filas.filter((f) => f.propuesta)
  const faseOk = hechas.filter((f) => f.propuesta!.fase === f.corte.fase).length
  const conSub = hechas.filter((f) => f.corte.subfase)
  const subOk = conSub.filter((f) => f.propuesta!.subfase === f.corte.subfase).length
  const seguras = hechas.filter((f) => f.propuesta!.confianza >= 0.7)
  const segurasOk = seguras.filter((f) => f.propuesta!.fase === f.corte.fase).length

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Medir el acierto de la IA</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">
          Compara lo que dice la IA con la fase y subfase que pusiste tú en {etiquetados.length} corte{etiquetados.length === 1 ? '' : 's'} (máximo {MAX}).
          No se guarda nada en los cortes.
        </p>
        <div className="flex items-end gap-2">
          <div className="flex-1 space-y-1">
            <Label>Modelo (vacío = el del servidor)</Label>
            <Input value={modelo} onChange={(e) => setModelo(e.target.value)} placeholder="p. ej. gemini-2.5-pro" />
          </div>
          <Button onClick={() => { void run() }} disabled={Boolean(progreso) || etiquetados.length === 0}>
            {progreso ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1 h-3.5 w-3.5" />}
            {progreso || 'Medir'}
          </Button>
        </div>
        {etiquetados.length === 0 && (
          <p className="text-xs text-warning">Selecciona cortes que ya tengan fase puesta por ti.</p>
        )}

        {hechas.length > 0 && (
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <div className="rounded-md border p-2"><p className="text-[11px] text-muted-foreground">Fase</p><p className="font-semibold">{faseOk}/{hechas.length} · {pct(faseOk, hechas.length)}</p></div>
            <div className="rounded-md border p-2"><p className="text-[11px] text-muted-foreground">Subfase</p><p className="font-semibold">{subOk}/{conSub.length} · {pct(subOk, conSub.length)}</p></div>
            <div className="rounded-md border p-2"><p className="text-[11px] text-muted-foreground">Fase si confía ≥70%</p><p className="font-semibold">{segurasOk}/{seguras.length} · {pct(segurasOk, seguras.length)}</p></div>
            <div className="rounded-md border p-2"><p className="text-[11px] text-muted-foreground">Modelo</p><p className="truncate font-semibold">{modeloUsado}</p></div>
          </div>
        )}

        {filas.length > 0 && (
          <ul className="divide-y text-xs">
            {filas.map(({ corte, propuesta, error }) => {
              const ok = propuesta && propuesta.fase === corte.fase && (!corte.subfase || propuesta.subfase === corte.subfase)
              return (
                <li key={corte.id} className="grid grid-cols-[1.2rem_1fr] gap-2 py-2">
                  <span className={ok ? 'text-success' : 'text-warning'}>{error ? '!' : ok ? '✓' : '✗'}</span>
                  <div className="space-y-0.5">
                    <p className="font-medium">{corte.titulo}</p>
                    {error
                      ? <p className="text-warning">{error}</p>
                      : (
                        <>
                          <p><span className="text-muted-foreground">Tú: </span>{etiqueta(corte.fase, corte.subfase)}</p>
                          <p><span className="text-muted-foreground">IA: </span>{etiqueta(propuesta!.fase, propuesta!.subfase)} · {Math.round(propuesta!.confianza * 100)}%</p>
                          <p className="text-muted-foreground">{propuesta!.descripcion}</p>
                        </>
                      )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}

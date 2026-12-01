import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { planParaGuardarSala, MAX_IDEAS_CLAVE, anadirIdeaClave } from './microcicloSalaPlan.ts'

describe('planParaGuardarSala', () => {
  it('solo manda lo que la sala edita; el resto se queda en el servidor', () => {
    const plan = {
      tipo_microciclo: 'competicion',
      modo_partido: 'oficial',
      fase_temporada: 'competicion',
      auto_link_partido: true,
      objetivos_semana: ['Presión'],
      olfato_ct: 'Grupo fresco',
      observaciones_ct: 'antiguo',
      dias: { 'MD-3': { objetivo_dia: 'x', tipo_sesion: [], notas: '', descanso: false } },
      dias_calendario: {},
      rival_scout: { sistema: '1-4-4-2' },
      plan_partido: { fases: [] },
      once_probable: { sistema: '1-4-3-3' },
      nutricion: { notas: 'n' },
    }
    const out = planParaGuardarSala(plan as never)
    assert.deepEqual(Object.keys(out).sort(), [
      'auto_link_partido',
      'dias',
      'dias_calendario',
      'fase_temporada',
      'modo_partido',
      'objetivos_semana',
      'olfato_ct',
      'tipo_microciclo',
    ])
  })

  it('no inventa claves vacías', () => {
    assert.deepEqual(planParaGuardarSala({ olfato_ct: 'x' } as never), { olfato_ct: 'x' })
  })
})

describe('anadirIdeaClave', () => {
  it('añade recortando y sin repetir', () => {
    assert.deepEqual(anadirIdeaClave(['A'], '  B '), ['A', 'B'])
    assert.deepEqual(anadirIdeaClave(['A'], 'a'), ['A'])
    assert.deepEqual(anadirIdeaClave(['A'], '   '), ['A'])
  })
  it('máximo de ideas', () => {
    const llenas = Array.from({ length: MAX_IDEAS_CLAVE }, (_, i) => `I${i}`)
    assert.deepEqual(anadirIdeaClave(llenas, 'otra'), llenas)
  })
})

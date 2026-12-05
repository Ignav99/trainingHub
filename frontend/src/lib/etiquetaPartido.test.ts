import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { etiquetaPartido } from './etiquetaPartido.ts'

describe('etiquetaPartido', () => {
  it('rival, fecha y amistoso', () => {
    const t = etiquetaPartido({ fecha: '2026-12-03', competicion: 'amistoso', rival: { nombre: 'SamCam' } })
    assert.match(t, /^SamCam · /)
    assert.match(t, /3/)
    assert.ok(t.endsWith('amistoso'))
  })
  it('liga no lleva etiqueta de tipo y sin rival cae a "Rival"', () => {
    const t = etiquetaPartido({ fecha: '2026-12-05', competicion: 'liga', rival: null })
    assert.ok(t.startsWith('Rival · '))
    assert.ok(!t.includes('amistoso'))
  })
  it('sin partido o fecha rota no revienta', () => {
    assert.equal(etiquetaPartido(null), '')
    assert.equal(etiquetaPartido({ fecha: 'xx', rival: { nombre: 'A' } }), 'A')
  })
})

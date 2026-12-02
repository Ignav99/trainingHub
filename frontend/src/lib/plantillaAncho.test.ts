import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { ANCHO_COLUMNA, ANCHO_FIJO, ORDEN_DE_BAJA, columnasVisibles, totalColumnas } from './plantillaAncho.ts'

const todas = Object.keys(ANCHO_COLUMNA) as (keyof typeof ANCHO_COLUMNA)[]
const anchoTotal = ANCHO_FIJO + todas.reduce((s, c) => s + ANCHO_COLUMNA[c], 0)

describe('columnasVisibles', () => {
  it('con sitio de sobra muestra todas', () => {
    const v = columnasVisibles(anchoTotal)
    assert.ok(todas.every((c) => v[c]))
    assert.equal(totalColumnas(v), 14)
  })

  it('quita primero la menos importante', () => {
    const v = columnasVisibles(anchoTotal - 1)
    assert.equal(v[ORDEN_DE_BAJA[0]], false)
    assert.deepEqual(todas.filter((c) => !v[c]), [ORDEN_DE_BAJA[0]])
  })

  it('lo que se muestra siempre cabe', () => {
    for (let ancho = ANCHO_FIJO; ancho <= anchoTotal; ancho += 25) {
      const v = columnasVisibles(ancho)
      const usado = ANCHO_FIJO + todas.filter((c) => v[c]).reduce((s, c) => s + ANCHO_COLUMNA[c], 0)
      // Solo puede pasarse si ya no queda nada que quitar
      assert.ok(usado <= ancho || todas.filter((c) => v[c]).length === 0)
    }
  })

  it('en una pantalla estrecha deja solo lo esencial y nunca falla', () => {
    const v = columnasVisibles(300)
    assert.ok(todas.every((c) => !v[c]))
    assert.equal(totalColumnas(v), 3)
  })
})

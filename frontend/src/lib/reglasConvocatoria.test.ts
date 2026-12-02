import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { conRegla, estadoCasilla, hayRegla, parseNivel, type EquipoRegla } from './reglasConvocatoria.ts'

const eq = (id: string, nivel: number | null): EquipoRegla => ({ id, nombre: id, categoria: null, nivel })

describe('estadoCasilla', () => {
  it('deshabilita el mismo equipo', () => {
    assert.equal(estadoCasilla(eq('a', 2), eq('a', 2)).habilitada, false)
  })
  it('deshabilita si falta algún nivel', () => {
    assert.equal(estadoCasilla(eq('a', null), eq('b', 1)).habilitada, false)
    assert.equal(estadoCasilla(eq('a', 2), eq('b', null)).habilitada, false)
  })
  it('deshabilita bajar (destino con número mayor)', () => {
    const r = estadoCasilla(eq('a', 1), eq('b', 2))
    assert.equal(r.habilitada, false)
    assert.ok(r.motivo)
  })
  it('permite subir y mismo nivel', () => {
    assert.equal(estadoCasilla(eq('a', 3), eq('b', 1)).habilitada, true)
    assert.equal(estadoCasilla(eq('a', 2), eq('b', 2)).habilitada, true)
  })
})

describe('reglas', () => {
  it('conRegla añade sin duplicar y quita', () => {
    const a = conRegla([], 'a', 'b', true)
    assert.equal(conRegla(a, 'a', 'b', true).length, 1)
    assert.equal(hayRegla(a, 'a', 'b'), true)
    assert.equal(hayRegla(a, 'b', 'a'), false)
    assert.equal(conRegla(a, 'a', 'b', false).length, 0)
  })
})

describe('parseNivel', () => {
  it('valida el rango', () => {
    assert.equal(parseNivel(''), null)
    assert.equal(parseNivel(' 5 '), 5)
    assert.equal(parseNivel('0'), undefined)
    assert.equal(parseNivel('100'), undefined)
    assert.equal(parseNivel('1.5'), undefined)
    assert.equal(parseNivel('a'), undefined)
  })
})

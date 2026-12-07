import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { conId, extrasResueltos, partidosSugeridos, rivalDe, sinId, type PartidoSemana } from './partidosSemana.ts'

const p = (id: string, fecha: string, rival = 'X'): PartidoSemana => ({ id, fecha, rival: { nombre: rival } })
const todos = [p('mie', '2026-12-09', 'SamCam'), p('dom', '2026-12-13', 'Herrera'), p('sig', '2026-12-20'), p('ant', '2026-12-05')]

describe('partidosSugeridos', () => {
  it('solo los de la semana que no están vinculados, por fecha', () => {
    const r = partidosSugeridos(todos, { inicio: '2026-12-07', fin: '2026-12-13', principalId: 'dom', extraIds: [] })
    assert.deepEqual(r.map((x) => x.id), ['mie'])
  })
  it('con el principal y un extra ya vinculados no sugiere nada', () => {
    assert.deepEqual(partidosSugeridos(todos, { inicio: '2026-12-07', fin: '2026-12-13', principalId: 'dom', extraIds: ['mie'] }), [])
  })
})

describe('extrasResueltos / ids', () => {
  it('descarta ids que ya no existen y ordena por fecha', () => {
    assert.deepEqual(extrasResueltos(['dom', 'fantasma', 'mie'], todos).map((x) => x.id), ['mie', 'dom'])
  })
  it('añadir no repite y quitar funciona', () => {
    assert.deepEqual(conId(['a'], 'a'), ['a'])
    assert.deepEqual(conId(['a'], 'b'), ['a', 'b'])
    assert.deepEqual(sinId(['a', 'b'], 'a'), ['b'])
  })
  it('nombre del rival con respaldo', () => {
    assert.equal(rivalDe(p('x', '2026-12-01', 'Real')), 'Real')
    assert.equal(rivalDe({ id: 'y', fecha: '2026-12-01' }), 'Rival')
  })
})

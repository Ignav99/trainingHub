import test from 'node:test'
import assert from 'node:assert/strict'
import { estadoAlCrear } from './sesionEstadoInicial.ts'

const ahora = new Date(2026, 11, 15, 10, 0)

test('a menos de 48 h → planificada', () => {
  assert.equal(estadoAlCrear('2026-12-16', '18:00', ahora), 'planificada')
  assert.equal(estadoAlCrear('2026-12-17', '10:00', ahora), 'planificada')
})
test('a más de 48 h → sigue borrador', () => {
  assert.equal(estadoAlCrear('2026-12-17', '10:01', ahora), null)
  assert.equal(estadoAlCrear('2026-12-20', '18:00', ahora), null)
})
test('pasada o sin fecha → no se toca', () => {
  assert.equal(estadoAlCrear('2026-12-14', '18:00', ahora), null)
  assert.equal(estadoAlCrear(null, '18:00', ahora), null)
})
test('sin hora se asume 00:00', () => {
  assert.equal(estadoAlCrear('2026-12-16', null, ahora), 'planificada')
})

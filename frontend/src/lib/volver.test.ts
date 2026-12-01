import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decidirVolver } from './volver.ts'

const origen = 'https://app.example.com'

test('retrocede si venimos del propio sitio', () => {
  assert.equal(decidirVolver({ referrer: `${origen}/plantilla`, origen, longitudHistorial: 3 }), 'atras')
})

test('va al destino si el referrer es de otro origen', () => {
  assert.equal(decidirVolver({ referrer: 'https://otro.com/x', origen, longitudHistorial: 5 }), 'destino')
})

test('va al destino sin referrer (pestaña nueva, enlace directo)', () => {
  assert.equal(decidirVolver({ referrer: '', origen, longitudHistorial: 4 }), 'destino')
})

test('va al destino si no hay historial', () => {
  assert.equal(decidirVolver({ referrer: `${origen}/plantilla`, origen, longitudHistorial: 1 }), 'destino')
})

test('va al destino con referrer inválido', () => {
  assert.equal(decidirVolver({ referrer: 'no-es-url', origen, longitudHistorial: 3 }), 'destino')
})

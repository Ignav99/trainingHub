import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { claveAfectadaPorTraslado } from './trasladoCache.ts'

describe('claveAfectadaPorTraslado', () => {
  it('refresca lo que muestra el equipo del jugador', () => {
    for (const k of [
      '/jugadores/abc', '/jugadores/abc/historial-club', '/jugadores?equipo_id=1',
      '/club/equipos', '/club/equipos/1', '/club/base-jugadores?todos=1', '/club/jugadores?page=1',
      '/club/control', '/equipos', '/llamamientos?x=1',
    ]) assert.equal(claveAfectadaPorTraslado(k), true, k)
  })
  it('no toca lo ajeno ni claves que no son texto', () => {
    assert.equal(claveAfectadaPorTraslado('/sesiones?page=1'), false)
    assert.equal(claveAfectadaPorTraslado(['/jugadores']), false)
    assert.equal(claveAfectadaPorTraslado(undefined), false)
  })
})

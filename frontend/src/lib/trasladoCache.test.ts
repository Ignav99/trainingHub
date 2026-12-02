import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { aplicarTrasladoEnCache, claveAfectadaPorTraslado, parchearTraslado, type Traslado } from './trasladoCache.ts'

const t: Traslado = {
  jugador: { id: 'b', equipo_id: 'B', nombre: 'Bryan', equipos: { nombre: 'Juvenil CAC', categoria: 'J' } },
  origenId: 'A',
  destino: { id: 'B', nombre: 'Juvenil CAC', categoria: 'J' },
}
const datos = (p: ReturnType<typeof parchearTraslado>) => (p.tipo === 'parche' ? p.datos : null) as any

describe('claveAfectadaPorTraslado', () => {
  it('detecta lo que muestra el equipo del jugador', () => {
    for (const k of ['/jugadores/abc', '/jugadores?equipo_id=1', '/club/equipos', '/club/base-jugadores?todos=1', '/club/control', '/equipos']) {
      assert.equal(claveAfectadaPorTraslado(k), true, k)
    }
    assert.equal(claveAfectadaPorTraslado('/sesiones?page=1'), false)
    assert.equal(claveAfectadaPorTraslado(['/jugadores']), false)
  })
})

describe('parchearTraslado', () => {
  it('la ficha pasa a tener el equipo nuevo', () => {
    assert.equal(datos(parchearTraslado('/jugadores/b', { equipo_id: 'A' }, t)).equipo_id, 'B')
  })
  it('lo saca de la tabla del equipo de origen y lo mete en la del destino', () => {
    const origen = datos(parchearTraslado('/jugadores?equipo_id=A', { data: [{ id: 'b' }, { id: 'x' }], total: 2 }, t))
    assert.deepEqual(origen.data.map((j: any) => j.id), ['x'])
    assert.equal(origen.total, 1)
    const destino = datos(parchearTraslado('/jugadores?equipo_id=B', { data: [{ id: 'y' }], total: 1 }, t))
    assert.deepEqual(destino.data.map((j: any) => j.id), ['b', 'y'])
    assert.equal(destino.total, 2)
  })
  it('no lo duplica si ya estaba en el destino', () => {
    const d = datos(parchearTraslado('/jugadores?equipo_id=B', { data: [{ id: 'b' }], total: 1 }, t))
    assert.equal(d.data.length, 1)
  })
  it('ajusta los contadores de Equipos sin bajar de cero', () => {
    const d = datos(parchearTraslado('/club/equipos', [
      { id: 'A', num_jugadores: 0 }, { id: 'B', num_jugadores: 0 }, { id: 'C', num_jugadores: 5 },
    ], t))
    assert.deepEqual(d.map((e: any) => e.num_jugadores), [0, 1, 5])
  })
  it('cambia el equipo en la Base del club', () => {
    const d = datos(parchearTraslado('/club/base-jugadores?todos=1', [{ id: 'b', equipo: { id: 'A', nombre: 'Filial' } }], t))
    assert.equal(d[0].equipo.id, 'B')
  })
  it('descarta lo que no se puede corregir a mano y no toca lo ajeno', () => {
    assert.equal(parchearTraslado('/club/equipos/A', {}, t).tipo, 'descartar')
    assert.equal(parchearTraslado('/jugadores/b/historial-club', {}, t).tipo, 'descartar')
    assert.equal(parchearTraslado('/jugadores?equipo_id=Z', { data: [] }, t).tipo, 'nada')
    assert.equal(parchearTraslado('/sesiones', {}, t).tipo, 'nada')
  })
})

describe('aplicarTrasladoEnCache', () => {
  it('parchea cada clave afectada de la caché', async () => {
    const cache: Record<string, unknown> = {
      '/club/equipos': [{ id: 'A', num_jugadores: 3 }, { id: 'B', num_jugadores: 0 }],
      '/jugadores/b': { id: 'b', equipo_id: 'A' },
      '/sesiones': { x: 1 },
    }
    const mutate = async (clave: unknown, nuevo?: unknown) => {
      if (typeof clave === 'function') {
        for (const k of Object.keys(cache)) (clave as (k: string) => boolean)(k)
        return
      }
      cache[clave as string] = typeof nuevo === 'function' ? (nuevo as (a: unknown) => unknown)(cache[clave as string]) : nuevo
    }
    await aplicarTrasladoEnCache(mutate, t)
    assert.deepEqual((cache['/club/equipos'] as any[]).map((e) => e.num_jugadores), [2, 1])
    assert.equal((cache['/jugadores/b'] as any).equipo_id, 'B')
    assert.deepEqual(cache['/sesiones'], { x: 1 })
  })
})

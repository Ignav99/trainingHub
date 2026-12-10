import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { contadoresPlantilla, filtrarPorBusqueda, soloPlantilla } from './plantillaVista.ts'
import { TIPOS_ALTA_PLANTILLA } from './jugadorTipo.ts'

type J = Parameters<typeof contadoresPlantilla>[0][number] & { nombre: string; apellidos: string; apodo?: string }

const j = (over: Partial<J>): J => ({
  nombre: 'Ana',
  apellidos: 'Pérez',
  tipo_jugador: 'plantilla',
  es_invitado: false,
  estado: 'activo',
  disponibilidad: 'pleno',
  posicion_principal: 'DC',
  ...over,
} as J)

describe('soloPlantilla', () => {
  it('descarta juvenil, prueba e invitado pero conserva plantilla', () => {
    const lista = [
      j({ nombre: 'a', tipo_jugador: 'plantilla' }),
      j({ nombre: 'b', tipo_jugador: 'juvenil' }),
      j({ nombre: 'c', tipo_jugador: 'prueba' }),
      j({ nombre: 'd', tipo_jugador: 'invitado', es_invitado: true }),
    ]
    assert.deepEqual(soloPlantilla(lista).map((x) => x.nombre), ['a'])
  })

  it('sin tipo_jugador, es_invitado decide', () => {
    const lista = [
      j({ nombre: 'a', tipo_jugador: undefined }),
      j({ nombre: 'b', tipo_jugador: undefined, es_invitado: true }),
    ]
    assert.deepEqual(soloPlantilla(lista).map((x) => x.nombre), ['a'])
  })
})

describe('contadoresPlantilla', () => {
  it('cuenta solo plantilla y reparte por zona', () => {
    const c = contadoresPlantilla([
      j({ posicion_principal: 'POR' }),
      j({ posicion_principal: 'DFC' }),
      j({ posicion_principal: 'DFC', estado: 'sancionado' }),
      j({ tipo_jugador: 'juvenil', posicion_principal: 'DFC' }),
    ])
    assert.equal(c.total, 3)
    assert.equal(c.disponibles, 2)
    assert.equal(c.porZona.porteria, 1)
    assert.equal(c.porZona.defensa, 2)
  })
})

describe('filtrarPorBusqueda', () => {
  it('sin texto devuelve todo y con texto filtra por nombre, apellidos o apodo', () => {
    const lista = [j({ nombre: 'Luis', apellidos: 'Gómez' }), j({ nombre: 'Pedro', apellidos: 'Ruiz', apodo: 'Pipo' })]
    assert.equal(filtrarPorBusqueda(lista, '  ').length, 2)
    assert.deepEqual(filtrarPorBusqueda(lista, 'gómez').map((x) => x.nombre), ['Luis'])
    assert.deepEqual(filtrarPorBusqueda(lista, 'pipo').map((x) => x.nombre), ['Pedro'])
  })
})

describe('TIPOS_ALTA_PLANTILLA', () => {
  it('solo se crea como plantilla (sin filial, prueba ni invitado)', () => {
    assert.deepEqual(TIPOS_ALTA_PLANTILLA, ['plantilla'])
  })
})

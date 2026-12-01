import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { estadoPlanPartido, puntosClaveInforme, rachaRival, resumenPlanLineas } from './microcicloPartido.ts'

describe('resumenPlanLineas', () => {
  it('una línea por fase con texto, también los campos antiguos', () => {
    const out = resumenPlanLineas({
      fases: [
        { fase: 'ataque_organizado', comentario_general: 'Salir por dentro\nsegunda línea' },
        { fase: 'defensa_organizada', subfases: { bloque_alto: { notas: '' }, bloque_medio: { notas: 'Cerrar pasillo' } } },
        { fase: 'transicion_ofensiva' },
      ],
      abp_ofensiva: 'Córner al primer palo',
    } as never)
    assert.deepEqual(out, [
      { fase: 'Ataque', texto: 'Salir por dentro' },
      { fase: 'Defensa', texto: 'Cerrar pasillo' },
      { fase: 'ABP ofensiva', texto: 'Córner al primer palo' },
    ])
  })

  it('más puntos clave cuando se pide el resumen completo', () => {
    const out = puntosClaveInforme({ fortalezas: ['a', 'b', 'c', 'd', 'e'] } as never, 4)
    assert.equal(out.fortalezas.length, 4)
  })
})

describe('rachaRival', () => {
  it('usa la racha del contexto si existe', () => {
    const intel = { contexto_stats: { racha: { ultimos_5: ['V', 'E', 'D'] } } }
    assert.deepEqual(rachaRival(intel as never, 'Rival'), ['V', 'E', 'D'])
  })

  it('si no, la clasificación y normaliza letras', () => {
    const intel = { clasificacion: { ultimos_5: ['G', 'P', 'e', 'W', 'L', '?'] } }
    assert.deepEqual(rachaRival(intel as never, 'Rival'), ['V', 'D', 'E', 'V', 'D'])
  })

  it('si no, calcula desde los últimos resultados del rival', () => {
    const intel = {
      ultimos_resultados: [
        { jornada: 3, local: 'CD Rival', visitante: 'Otro', goles_local: 2, goles_visitante: 0 },
        { jornada: 2, local: 'Otro', visitante: 'CD Rival', goles_local: 1, goles_visitante: 1 },
        { jornada: 1, local: 'Otro', visitante: 'CD Rival', goles_local: 3, goles_visitante: 1 },
      ],
    }
    assert.deepEqual(rachaRival(intel as never, 'cd rival'), ['V', 'E', 'D'])
  })

  it('sin datos devuelve lista vacía', () => {
    assert.deepEqual(rachaRival(null, 'x'), [])
    assert.deepEqual(rachaRival({} as never, 'x'), [])
  })

  it('máximo cinco resultados', () => {
    const intel = { clasificacion: { ultimos_5: ['V', 'V', 'V', 'V', 'V', 'D', 'D'] } }
    assert.equal(rachaRival(intel as never, 'x').length, 5)
  })
})

describe('puntosClaveInforme', () => {
  it('toma sistema, dos fortalezas y dos debilidades de arriba', () => {
    const out = puntosClaveInforme({
      sistema: '1-4-4-2',
      fortalezas: ['Balón parado', 'Transiciones', 'Tercera'],
      debilidades: ['Espalda de laterales', ' ', 'Juego aéreo', 'Otra'],
    } as never)
    assert.equal(out.sistema, '1-4-4-2')
    assert.deepEqual(out.fortalezas, ['Balón parado', 'Transiciones'])
    assert.deepEqual(out.debilidades, ['Espalda de laterales', 'Juego aéreo'])
    assert.equal(out.tieneContenido, true)
  })

  it('si arriba no hay, busca en las fases y en la estrategia', () => {
    const out = puntosClaveInforme({
      estrategia: { sistema: '1-3-5-2' },
      fases: [
        { fase: 'ataque_organizado', fortalezas: [], debilidades: ['Pierde balones'], subfases: { creacion: { notas: '', fortalezas: ['Salida limpia'] } } },
      ],
    } as never)
    assert.equal(out.sistema, '1-3-5-2')
    assert.deepEqual(out.fortalezas, ['Salida limpia'])
    assert.deepEqual(out.debilidades, ['Pierde balones'])
  })

  it('recorta textos largos a una línea', () => {
    const largo = 'a'.repeat(200)
    const out = puntosClaveInforme({ fortalezas: [largo] } as never)
    assert.ok(out.fortalezas[0].length <= 90)
  })

  it('vacío', () => {
    const out = puntosClaveInforme(undefined)
    assert.equal(out.tieneContenido, false)
    assert.equal(out.sistema, '')
  })
})

describe('estadoPlanPartido', () => {
  it('vacío sin fases ni textos', () => {
    assert.equal(estadoPlanPartido(undefined), 'vacio')
    assert.equal(estadoPlanPartido({ fases: [] } as never), 'vacio')
  })

  it('en curso con alguna fase', () => {
    assert.equal(
      estadoPlanPartido({ fases: [{ fase: 'ataque_organizado', subfases: { creacion: { notas: 'Salir por dentro' } } }] } as never),
      'en_curso',
    )
    assert.equal(estadoPlanPartido({ ataque_organizado: 'Texto' } as never), 'en_curso')
  })

  it('listo con las cuatro fases de juego', () => {
    const plan = {
      fases: [
        { fase: 'ataque_organizado', comentario_general: 'a' },
        { fase: 'defensa_organizada', subfases: { bloque_alto: { notas: 'b' } } },
        { fase: 'transicion_ofensiva', texto: 'c' },
        { fase: 'transicion_defensiva', roles: [{ id: '1', jugador: 'x', rol: 'y' }] },
      ],
    }
    assert.equal(estadoPlanPartido(plan as never), 'listo')
  })
})

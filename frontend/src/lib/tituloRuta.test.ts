import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { tituloDeRuta } from './tituloRuta.ts'

describe('tituloDeRuta', () => {
  it('la raíz no tiene título (muestra el club)', () => {
    assert.equal(tituloDeRuta('/'), null)
    assert.equal(tituloDeRuta(undefined), null)
  })
  it('secciones', () => {
    assert.equal(tituloDeRuta('/plantilla'), 'Plantilla')
    assert.equal(tituloDeRuta('/base-club'), 'Base del club')
    assert.equal(tituloDeRuta('/rpe?x=1'), 'RPE')
  })
  it('pantallas de alta', () => {
    assert.equal(tituloDeRuta('/sesiones/nueva'), 'Nueva sesión')
    assert.equal(tituloDeRuta('/plantilla/nuevo'), 'Nuevo jugador')
  })
  it('fichas por id', () => {
    assert.equal(tituloDeRuta('/plantilla/00000000-0000-4000-8000-00000000b000'), 'Ficha del jugador')
    assert.equal(tituloDeRuta('/partidos/12'), 'Partido')
  })
  it('subrutas conocidas y desconocidas', () => {
    assert.equal(tituloDeRuta('/sesiones/calendario'), 'Sesiones · Calendario')
    assert.equal(tituloDeRuta('/rutaquenoexiste'), null)
  })
})

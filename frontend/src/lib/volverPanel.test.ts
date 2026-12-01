import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { decidirVolverPanel } from './volverPanel.ts'

const base = { subvista: false, desdeRedireccion: false, ruta: '/plantilla', hayPaginaPrevia: true }

describe('decidirVolverPanel', () => {
  it('en una subvista vuelve a la lista', () => {
    assert.equal(decidirVolverPanel({ ...base, subvista: true }), 'subvista')
    assert.equal(decidirVolverPanel({ ...base, subvista: true, desdeRedireccion: true, ruta: '/', hayPaginaPrevia: false }), 'subvista')
  })
  it('en la raíz cierra y deja al usuario donde estaba', () => {
    assert.equal(decidirVolverPanel(base), 'cerrar')
  })
  it('redirección a «/» sin página previa: cierra y va a plantilla', () => {
    assert.equal(decidirVolverPanel({ ...base, desdeRedireccion: true, ruta: '/', hayPaginaPrevia: false }), 'cerrar-y-plantilla')
  })
  it('redirección con página previa útil: solo cierra', () => {
    assert.equal(decidirVolverPanel({ ...base, desdeRedireccion: true, ruta: '/', hayPaginaPrevia: true }), 'cerrar')
  })
  it('abierto con el botón estando en «/»: no se mueve', () => {
    assert.equal(decidirVolverPanel({ ...base, ruta: '/', hayPaginaPrevia: false }), 'cerrar')
  })
  it('redirección pero ya en otra ruta: solo cierra', () => {
    assert.equal(decidirVolverPanel({ ...base, desdeRedireccion: true, ruta: '/equipos', hayPaginaPrevia: false }), 'cerrar')
  })
})

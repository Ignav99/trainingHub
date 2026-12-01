import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { accionBoton, hubVisible, insigniaTotal, pestanaActiva, pestanasVisibles } from './hubPestanas.ts'

describe('pestanasVisibles', () => {
  it('staff con todo: las tres en orden', () => {
    assert.deepEqual(pestanasVisibles({ canal: true, llamamientos: true, pagina: true }), ['mensajes', 'llamamientos', 'pagina'])
  })
  it('sin canal: sin Mensajes', () => {
    assert.deepEqual(pestanasVisibles({ canal: false, llamamientos: true, pagina: true }), ['llamamientos', 'pagina'])
  })
  it('rol sin hub pero con comentarios: solo Esta página', () => {
    assert.deepEqual(pestanasVisibles({ canal: false, llamamientos: false, pagina: true }), ['pagina'])
  })
  it('jugador/tutor: nada y el hub se oculta', () => {
    const c = { canal: false, llamamientos: false, pagina: false }
    assert.deepEqual(pestanasVisibles(c), [])
    assert.equal(hubVisible(c), false)
  })
  it('ruta sin comentarios: no hay pestaña de página', () => {
    assert.equal(pestanasVisibles({ canal: true, llamamientos: true, pagina: false }).indexOf('pagina'), -1)
  })
})

describe('pestanaActiva', () => {
  it('respeta la elegida si existe', () => {
    assert.equal(pestanaActiva('pagina', ['mensajes', 'pagina']), 'pagina')
  })
  it('cae a la primera si la elegida desaparece', () => {
    assert.equal(pestanaActiva('mensajes', ['pagina']), 'pagina')
  })
  it('null sin pestañas', () => {
    assert.equal(pestanaActiva('mensajes', []), null)
  })
})

describe('insigniaTotal', () => {
  it('suma las tres fuentes', () => {
    assert.equal(insigniaTotal(2, 3, 4), 9)
  })
  it('ignora negativos y NaN', () => {
    assert.equal(insigniaTotal(-5, Number.NaN, 2), 2)
  })
})

describe('accionBoton', () => {
  it('colocando cancela el anclaje', () => {
    assert.equal(accionBoton('colocando', false), 'cancelar-colocando')
  })
  it('comentando cancela el compositor', () => {
    assert.equal(accionBoton('idle', true), 'cancelar-comentando')
  })
  it('reposo abre el panel', () => {
    assert.equal(accionBoton('idle', false), 'abrir')
    assert.equal(accionBoton('viendo', false), 'abrir')
  })
})

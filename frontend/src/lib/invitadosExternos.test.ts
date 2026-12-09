import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  MAX_NOMBRE_INVITADO,
  MAX_POSICION_INVITADO,
  conInvitado,
  etiquetaInvitado,
  prepararInvitado,
  sinInvitado,
} from './invitadosExternos.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const leer = (rel: string) => readFileSync(join(root, rel), 'utf8')

describe('prepararInvitado', () => {
  it('limpia espacios y deja la posición opcional', () => {
    assert.deepEqual(prepararInvitado('  Pedro   Gómez  ', '  Pivote '), { ok: true, nombre: 'Pedro Gómez', posicion: 'Pivote' })
    assert.deepEqual(prepararInvitado('Luis', '   '), { ok: true, nombre: 'Luis', posicion: null })
    assert.deepEqual(prepararInvitado('Luis'), { ok: true, nombre: 'Luis', posicion: null })
  })

  it('exige nombre', () => {
    for (const vacio of ['', '   ', '\n\t']) {
      const r = prepararInvitado(vacio)
      assert.equal(r.ok, false)
    }
  })

  it('respeta los límites del backend (80 y 40)', () => {
    assert.equal(prepararInvitado('x'.repeat(MAX_NOMBRE_INVITADO)).ok, true)
    assert.equal(prepararInvitado('x'.repeat(MAX_NOMBRE_INVITADO + 1)).ok, false)
    assert.equal(prepararInvitado('Ok', 'p'.repeat(MAX_POSICION_INVITADO)).ok, true)
    assert.equal(prepararInvitado('Ok', 'p'.repeat(MAX_POSICION_INVITADO + 1)).ok, false)
  })
})

describe('lista de invitados', () => {
  const a = { id: '1', nombre: 'Ana', posicion: 'POR' }
  const b = { id: '2', nombre: 'Beto', posicion: null }

  it('añade sin duplicar y sin mutar', () => {
    const base = [a]
    const con = conInvitado(base, b)
    assert.deepEqual(con.map((i) => i.id), ['1', '2'])
    assert.deepEqual(base.map((i) => i.id), ['1'])
    assert.deepEqual(conInvitado(con, b).map((i) => i.id), ['1', '2'])
  })

  it('quita por id', () => {
    assert.deepEqual(sinInvitado([a, b], '1'), [b])
    assert.deepEqual(sinInvitado([a], 'no-existe'), [a])
  })

  it('etiqueta con posición solo si existe', () => {
    assert.equal(etiquetaInvitado(a), 'Ana · POR')
    assert.equal(etiquetaInvitado(b), 'Beto')
  })
})

describe('cableado de invitados externos', () => {
  it('el partido ya no crea jugadores invitados', () => {
    const panel = leer('components/partidos/MatchDetailPanel.tsx')
    assert.doesNotMatch(panel, /handleQuickAddInvitado/)
    assert.doesNotMatch(panel, /Nuevo invitado/)
    assert.doesNotMatch(panel, /tipo_jugador: 'invitado'/)
    assert.match(panel, /Pruebas \/ invitados/) // los invitados antiguos ya convocados se siguen viendo
    assert.match(panel, /OtrosEquiposPicker/)
  })

  it('la sesión crea y quita invitados solo por la API de invitados externos', () => {
    const api = leer('lib/api/sesiones.ts')
    assert.match(api, /invitados\/quick-add/)
    assert.match(api, /invitados-externos\/\$\{invitadoId\}/)
    const pagina = leer('app/(dashboard)/sesiones/[id]/page.tsx')
    assert.match(pagina, /sesionesApi\.quickAddGuest\(sesionId, \{ nombre: datos\.nombre, posicion: datos\.posicion \}\)/)
    assert.match(pagina, /sesionesApi\.removeGuest/)
    assert.doesNotMatch(pagina, /result\.jugador/)
  })

  it('la lista muestra la insignia Invitado, sin enlace a ficha y con botón de quitar', () => {
    const lista = leer('components/sesiones/InvitadosExternosLista.tsx')
    assert.match(lista, /Invitado/)
    assert.match(lista, /rounded-none/)
    assert.doesNotMatch(lista, /next\/link|href=/)
    assert.match(lista, /onQuitar/)
  })

  it('la convocatoria ofrece una opción discreta "Añadir invitado"', () => {
    const cal = leer('components/sesiones/ConvocatoriaSesionCal.tsx')
    assert.match(cal, /Añadir invitado/)
    assert.doesNotMatch(cal, /Jugador manual/)
    // Los invitados salen dentro de su grupo de posición, con botón para quitarlos
    assert.match(cal, /invitadosPorPos/)
    assert.match(cal, /onQuitarInvitado/)
  })
})

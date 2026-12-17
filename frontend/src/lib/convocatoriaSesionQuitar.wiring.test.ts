import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const page = readFileSync(join(here, '..', 'app/(dashboard)/sesiones/[id]/page.tsx'), 'utf8')

describe('convocatoria de sesión: quitar a alguien de otro equipo', () => {
  const i = page.indexOf('const handleRemoveFromSession')
  const cuerpo = page.slice(i, page.indexOf('const handleRemoveAllFilial'))

  it('un jugador de otro equipo sale de la lista aunque sea «plantilla» de su equipo', () => {
    assert.ok(cuerpo.includes('esDeOtroEquipo'))
    assert.match(cuerpo, /salenDeLaLista\s*=\s*!!jugador && \(esDeOtroEquipo \|\|/)
  })

  it('si el servidor falla se deshace el cambio en pantalla', () => {
    const iCatch = cuerpo.indexOf('.catch(')
    assert.ok(iCatch > 0)
    assert.ok(cuerpo.indexOf('setJugadores', iCatch) > iCatch)
    assert.ok(cuerpo.indexOf('setAsistencias', iCatch) > iCatch)
  })
})

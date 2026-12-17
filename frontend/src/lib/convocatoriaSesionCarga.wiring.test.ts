import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const page = readFileSync(join(here, '..', 'app/(dashboard)/sesiones/[id]/page.tsx'), 'utf8')

describe('convocatoria de sesión: nadie guardado desaparece al abrirla', () => {
  const i = page.indexOf('const loadAsistencias')
  const cuerpo = page.slice(i, page.indexOf('// ============ Entrenamientos al Margen'))

  it('no carga la convocatoria hasta conocer el equipo de la sesión', () => {
    // Sin equipo, los jugadores de otro equipo (Base del club) se descartaban y la carga
    // quedaba marcada como hecha: seguían en la base pero no se veían.
    assert.match(cuerpo, /if \(asistenciasLoaded \|\| !sesion\?\.equipo_id\) return/)
  })

  it('vuelve a intentarlo cuando llega la sesión', () => {
    assert.match(page, /\}, \[sesionId, sesion\?\.equipo_id\]\)/)
  })

  it('red de seguridad: quien tiene asistencia sin ficha en pantalla se recupera', () => {
    assert.ok(page.includes('fichasRecuperadasRef'))
    assert.match(page, /jugadoresApi\.get\(id\)\.catch\(\(\) => null\)/)
  })
})

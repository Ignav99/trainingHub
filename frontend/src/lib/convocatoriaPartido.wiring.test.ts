import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const panel = readFileSync(join(here, '..', 'components/partidos/MatchDetailPanel.tsx'), 'utf8')

describe('convocatoria de partido', () => {
  it('la X roja del campo quita solo del once; la convocatoria se quita desde el banquillo', () => {
    const iCampo = panel.indexOf('Quitar del once (sigue convocado)')
    assert.ok(iCampo > 0)
    const trozo = panel.slice(iCampo - 400, iCampo)
    assert.match(trozo, /handleRemoveFromSlot\(slot\.id\)/)
    assert.doesNotMatch(trozo, /handleRemoveConvocado/)
  })

  it('la Base del club sale arriba del diálogo y usa el equipo del partido (no solo el activo)', () => {
    assert.match(panel, /const equipoPartidoId = selectedPartido\?\.equipo_id \?\? equipoActivo\?\.id/)
    assert.ok(panel.indexOf('<BaseClubDesplegable') < panel.indexOf('{loadingJug ? ('))
  })
})

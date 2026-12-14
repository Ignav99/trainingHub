import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const grid = readFileSync(join(here, '..', 'components/microciclos/MorfocicloGrid.tsx'), 'utf8')

describe('días del microciclo ampliables', () => {
  it('cada día y el de partido se amplían y reducen, con transición suave y accesible', () => {
    assert.match(grid, /function BotonAmpliar/)
    assert.match(grid, /aria-expanded=\{ampliado\}/)
    assert.match(grid, /grid-rows-\[1fr\]/)
    assert.match(grid, /motion-reduce:transition-none/)
    assert.equal((grid.match(/<BotonAmpliar/g) ?? []).length, 2)
    assert.match(grid, /col-span-full/)
  })
})

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ROLES_DIRECTIVA_DEPORTIVA, puedeCerrarTemporada } from './roles.ts'

describe('cerrar temporada (espejo de CONFIG_TEAM o directiva en el backend)', () => {
  it('la directiva deportiva, el admin heredado y el superadmin pueden', () => {
    for (const rol of ROLES_DIRECTIVA_DEPORTIVA) assert.equal(puedeCerrarTemporada(rol), true, rol)
    assert.equal(puedeCerrarTemporada('admin'), true)
    assert.equal(puedeCerrarTemporada('superadmin_plataforma'), true)
  })
  it('el cuerpo técnico con CONFIG_TEAM puede (el backend comprueba su equipo)', () => {
    assert.equal(puedeCerrarTemporada('entrenador_principal'), true)
    assert.equal(puedeCerrarTemporada('tecnico_principal'), true)
  })
  it('secretaría, jugador, tutor o sin rol no', () => {
    for (const rol of ['secretario', 'jugador', 'tutor', undefined, null, '']) {
      assert.equal(puedeCerrarTemporada(rol), false, String(rol))
    }
  })
  it('la directiva deportiva no incluye secretaría', () => {
    assert.deepEqual([...ROLES_DIRECTIVA_DEPORTIVA].sort(), ['administrador_club', 'coordinador_club', 'director_deportivo', 'presidente'])
  })
})

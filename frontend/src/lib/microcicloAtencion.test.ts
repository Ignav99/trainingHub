import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { jugadoresAtencion, resumenDisponibilidad } from './microcicloAtencion.ts'

const j = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  nombre: `N${id}`,
  apellidos: `A${id}`,
  dorsal: Number(id) || null,
  ...extra,
})

describe('resumenDisponibilidad', () => {
  const plantilla = {
    total: 22,
    disponibles: 17,
    lesionados: 1,
    en_recuperacion: 2,
    sancionados: 1,
    por_disponibilidad: { pleno: 17, grupo_adaptado: 1, individual: 1, fuera: 3 },
    jugadores_lesionados: [j('1', { estado: 'lesionado', disponibilidad: 'fuera', fecha_vuelta_estimada: '2026-12-20', motivo_baja: 'Isquio' })],
    jugadores_en_recuperacion: [
      j('2', { estado: 'en_recuperacion', disponibilidad: 'individual', fecha_vuelta_estimada: '2026-12-04' }),
      j('3', { estado: 'en_recuperacion', disponibilidad: 'grupo_adaptado' }),
      j('1', { estado: 'lesionado', disponibilidad: 'fuera' }),
    ],
    jugadores_sancionados: [j('9', { estado: 'sancionado' })],
    jugadores_apercibidos: [j('10'), j('11')],
  }

  it('cuenta disponibles, tratamiento, apercibidos y sancionados', () => {
    const r = resumenDisponibilidad({ plantilla: plantilla as never, jugadores: [], fechaInicio: '2026-11-30', fechaFin: '2026-12-06' })
    assert.equal(r.disponibles, 17)
    assert.equal(r.enTratamiento, 5)
    assert.equal(r.apercibidos, 2)
    assert.equal(r.sancionados, 1)
  })

  it('lista lesionados sin repetir, con fase y vuelta, el que vuelve antes primero', () => {
    const r = resumenDisponibilidad({ plantilla: plantilla as never, jugadores: [], fechaInicio: '2026-11-30', fechaFin: '2026-12-06' })
    assert.deepEqual(r.lesionados.map((x) => x.id), ['2', '1', '3'])
    assert.equal(r.lesionados[0].fase, 'fisio')
    assert.equal(r.lesionados[0].vuelveEstaSemana, true)
    assert.equal(r.lesionados[1].fase, 'reposo')
    assert.equal(r.lesionados[1].motivo, 'Isquio')
    assert.equal(r.lesionados[2].fase, 'reintegro')
    assert.equal(r.lesionados[2].vuelta, null)
    assert.equal(r.vuelvenEstaSemana, 1)
  })

  it('otros no disponibles salen de la plantilla con su motivo', () => {
    const jugadores = [
      j('20', { estado: 'seleccion' }),
      j('21', { estado: 'permiso', motivo_baja: 'Boda' }),
      j('22', { estado: 'activo' }),
      j('1', { estado: 'lesionado' }),
      j('9', { estado: 'sancionado' }),
      j('23', { estado: 'invitado' }),
    ]
    const r = resumenDisponibilidad({ plantilla: plantilla as never, jugadores: jugadores as never, fechaInicio: '2026-11-30', fechaFin: '2026-12-06' })
    assert.deepEqual(r.otros.map((x) => [x.id, x.motivo]), [['20', 'Selección'], ['21', 'Boda']])
  })

  it('pone la foto si la plantilla la tiene', () => {
    const r = resumenDisponibilidad({
      plantilla: plantilla as never,
      jugadores: [j('2', { estado: 'en_recuperacion', foto_url: 'f.jpg' })] as never,
      fechaInicio: '2026-11-30',
      fechaFin: '2026-12-06',
    })
    assert.equal(r.lesionados[0].foto_url, 'f.jpg')
  })
})

describe('jugadoresAtencion', () => {
  it('solo críticos, altos, sancionados y apercibidos; uno por jugador', () => {
    const cargas = [
      { jugador_id: 'a', nombre: 'Ana', apellidos: 'Uno', dorsal: 4, nivel_carga: 'critico', ratio_acwr: 2.3 },
      { jugador_id: 'b', nombre: 'Bea', apellidos: 'Dos', dorsal: 5, nivel_carga: 'alto', ratio_acwr: 1.7 },
      { jugador_id: 'c', nombre: 'Cris', apellidos: 'Tres', dorsal: 6, nivel_carga: 'optimo', ratio_acwr: 1.1 },
      { jugador_id: 'd', nombre: 'Dani', apellidos: 'Cuatro', dorsal: 7, nivel_carga: 'bajo', ratio_acwr: 0.5 },
    ]
    const out = jugadoresAtencion({
      cargas: cargas as never,
      sancionados: [j('s')] as never,
      apercibidos: [j('b'), j('e')] as never,
    })
    assert.deepEqual(out.map((x) => x.id), ['a', 's', 'b', 'e'])
    assert.deepEqual(out[0].motivos.map((m) => m.tipo), ['carga_critica'])
    assert.equal(out[0].motivos[0].detalle, 'ACWR 2.30')
    assert.deepEqual(out[2].motivos.map((m) => m.tipo), ['carga_alta', 'apercibido'])
  })

  it('sin datos, lista vacía', () => {
    assert.deepEqual(jugadoresAtencion({ cargas: [], sancionados: [], apercibidos: [] }), [])
  })
})

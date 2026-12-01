import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  alternarTipo,
  conEntrena,
  diaEntrena,
  diasDeLaSemana,
  estadoDia,
  hrefNuevaSesion,
  sesionDelDia,
  tiposDelDia,
} from './microcicloDias.ts'

describe('entrena', () => {
  it('un día sin datos entrena', () => {
    assert.equal(diaEntrena(undefined), true)
    assert.equal(diaEntrena({ descanso: false } as never), true)
  })

  it('descanso true significa que no entrena', () => {
    assert.equal(diaEntrena({ descanso: true } as never), false)
  })

  it('apagar entrena guarda descanso y conserva el resto del día', () => {
    const dia = { objetivo_dia: 'Presión', notas: 'n', tipo_sesion: ['tactico'], descanso: false, objetivo_tactico: 'x' }
    const out = conEntrena(dia as never, false)
    assert.equal(out.descanso, true)
    assert.equal(out.objetivo_dia, 'Presión')
    assert.equal(out.objetivo_tactico, 'x')
    assert.deepEqual(out.tipo_sesion, ['tactico'])
  })

  it('crea un día vacío válido si no existía', () => {
    const out = conEntrena(undefined, true)
    assert.equal(out.descanso, false)
    assert.deepEqual(out.tipo_sesion, [])
    assert.equal(out.objetivo_dia, '')
  })
})

describe('tipos de trabajo', () => {
  it('técnico-táctico antiguo se ve como Técnico', () => {
    assert.deepEqual(tiposDelDia({ tipo_sesion: ['tecnico_tactico', 'fisico'] } as never), ['tecnico', 'fisico'])
  })

  it('no repite tipos', () => {
    assert.deepEqual(tiposDelDia({ tipo_sesion: ['tecnico', 'tecnico_tactico'] } as never), ['tecnico'])
  })

  it('ignora valores desconocidos sin romper', () => {
    assert.deepEqual(tiposDelDia({ tipo_sesion: ['raro', 'tactico'] } as never), ['tactico'])
  })

  it('activar añade y apagar quita, sin borrar los textos del día', () => {
    const dia = { tipo_sesion: ['tactico'], objetivo_tactico: 'Salida', descanso: false, objetivo_dia: '', notas: '' }
    const on = alternarTipo(dia as never, 'fisico')
    assert.deepEqual(on.tipo_sesion, ['tactico', 'fisico'])
    const off = alternarTipo(on, 'tactico')
    assert.deepEqual(off.tipo_sesion, ['fisico'])
    assert.equal(off.objetivo_tactico, 'Salida')
  })

  it('apagar Técnico quita también el técnico-táctico antiguo', () => {
    const dia = { tipo_sesion: ['tecnico_tactico', 'psicologico'], descanso: false, objetivo_dia: '', notas: '' }
    const off = alternarTipo(dia as never, 'tecnico')
    assert.deepEqual(off.tipo_sesion, ['psicologico'])
  })

  it('cognitivo se guarda en el mismo array', () => {
    const on = alternarTipo(undefined, 'cognitivo')
    assert.deepEqual(on.tipo_sesion, ['cognitivo'])
    assert.deepEqual(tiposDelDia(on), ['cognitivo'])
  })
})

describe('diasDeLaSemana', () => {
  it('modo MD: seis días editables con fecha desde el partido y el partido destacado', () => {
    const slots = diasDeLaSemana({
      modo: 'md',
      fechaInicio: '2026-11-30',
      fechaFin: '2026-12-06',
      fechaPartido: '2026-12-06',
    })
    assert.deepEqual(
      slots.map((s) => s.key),
      ['MD+1', 'MD+2', 'MD-4', 'MD-3', 'MD-2', 'MD-1', 'MD'],
    )
    assert.equal(slots[0].fecha, '2026-11-30')
    assert.equal(slots[1].fecha, '2026-12-01')
    assert.equal(slots[2].fecha, '2026-12-02')
    assert.equal(slots[5].fecha, '2026-12-05')
    const md = slots[6]
    assert.equal(md.esPartido, true)
    assert.equal(md.editable, false)
    assert.equal(slots.filter((s) => s.editable).length, 6)
  })

  it('modo MD sin partido: no añade la tarjeta MD y usa el fin de semana', () => {
    const slots = diasDeLaSemana({ modo: 'md', fechaInicio: '2026-11-30', fechaFin: '2026-12-06' })
    assert.equal(slots.length, 6)
    assert.equal(slots[5].fecha, '2026-12-05')
  })

  it('modo calendario: siete días de lunes a domingo y marca el día de partido', () => {
    const slots = diasDeLaSemana({
      modo: 'calendario',
      fechaInicio: '2026-12-02',
      fechaFin: '2026-12-08',
      fechaPartido: '2026-12-05',
    })
    assert.deepEqual(slots.map((s) => s.key), ['lun', 'mar', 'mie', 'jue', 'vie', 'sab', 'dom'])
    assert.equal(slots[0].fecha, '2026-11-30')
    assert.equal(slots[5].esPartido, true)
    assert.equal(slots[5].editable, true)
    assert.equal(slots.filter((s) => s.esPartido).length, 1)
  })
})

describe('sesionDelDia', () => {
  const sesiones = [
    { id: 'a', titulo: 'A', match_day: 'MD-3', fecha: '2026-12-03' },
    { id: 'b', titulo: 'B', match_day: null, fecha: '2026-12-01' },
  ]

  it('en modo MD busca por match day', () => {
    const slot = { key: 'MD-3', fecha: '2026-12-03', modo: 'md' as const }
    assert.equal(sesionDelDia(slot, sesiones)?.id, 'a')
  })

  it('si no hay match day usa la fecha', () => {
    const slot = { key: 'MD+2', fecha: '2026-12-01', modo: 'md' as const }
    assert.equal(sesionDelDia(slot, sesiones)?.id, 'b')
  })

  it('en calendario busca por fecha', () => {
    const slot = { key: 'jue', fecha: '2026-12-03', modo: 'calendario' as const }
    assert.equal(sesionDelDia(slot, sesiones)?.id, 'a')
  })
})

describe('estadoDia', () => {
  it('descanso', () => {
    assert.equal(estadoDia({ descanso: true } as never, false), 'descanso')
  })
  it('vacío, en curso y listo', () => {
    assert.equal(estadoDia(undefined, false), 'vacio')
    assert.equal(estadoDia({ objetivo_dia: 'x', descanso: false } as never, false), 'en_curso')
    assert.equal(estadoDia({ tipo_sesion: ['tactico'], descanso: false } as never, true), 'en_curso')
    assert.equal(estadoDia({ objetivo_dia: 'x', descanso: false } as never, true), 'listo')
  })
})

describe('hrefNuevaSesion', () => {
  it('lleva microciclo, fecha y match day', () => {
    const href = hrefNuevaSesion('m1', { key: 'MD-3', fecha: '2026-12-03', modo: 'md' })
    assert.equal(href, '/sesiones/nueva?microciclo_id=m1&fecha=2026-12-03&match_day=MD-3')
  })
  it('en calendario no manda match day', () => {
    const href = hrefNuevaSesion('m1', { key: 'jue', fecha: '2026-12-03', modo: 'calendario' })
    assert.equal(href, '/sesiones/nueva?microciclo_id=m1&fecha=2026-12-03')
  })
})

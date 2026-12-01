import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { avisosVisibles, derivarAvisos, type AvisosInput } from './microcicloAvisos.ts'

const base = (extra: Partial<AvisosInput> = {}): AvisosInput => ({
  partidoId: 'p1',
  esperaPartido: true,
  partidoVinculado: true,
  conPlanRival: true,
  informeConContenido: true,
  estadoPlan: 'listo',
  dias: [],
  vuelvenEstaSemana: 0,
  apercibidos: 0,
  sancionados: 0,
  reflexion: null,
  ...extra,
})

describe('derivarAvisos', () => {
  it('semana completa: sin avisos', () => {
    assert.deepEqual(derivarAvisos(base()), [])
  })

  it('sin informe y plan vacío llevan a las pestañas del partido', () => {
    const avisos = derivarAvisos(base({ informeConContenido: false, estadoPlan: 'vacio' }))
    const informe = avisos.find((a) => a.id === 'sin_informe')
    const plan = avisos.find((a) => a.id === 'plan_vacio')
    assert.equal(informe?.href, '/partidos?match=p1&tab=informe-rival')
    assert.equal(plan?.href, '/partidos?match=p1&tab=plan-partido')
    assert.equal(informe?.tono, 'alerta')
  })

  it('mientras carga el informe no avisa', () => {
    const avisos = derivarAvisos(base({ informeConContenido: null, estadoPlan: null }))
    assert.equal(avisos.length, 0)
  })

  it('sin plan de rival (pretemporada) no pide informe ni plan', () => {
    const avisos = derivarAvisos(base({ conPlanRival: false, informeConContenido: false, estadoPlan: 'vacio' }))
    assert.equal(avisos.length, 0)
  })

  it('partido no vinculado abre la edición', () => {
    const avisos = derivarAvisos(base({ partidoVinculado: false, partidoId: null }))
    const a = avisos.find((x) => x.id === 'partido_no_vinculado')
    assert.equal(a?.accion, 'editar_partido')
    assert.equal(avisos.some((x) => x.id === 'sin_informe'), false)
  })

  it('cuenta días sin objetivo y días de entreno sin sesión, ignorando descansos', () => {
    const avisos = derivarAvisos(
      base({
        dias: [
          { key: 'MD+1', etiqueta: 'MD+1', entrena: false, conObjetivo: false, conSesion: false, hrefSesion: '/s1' },
          { key: 'MD-4', etiqueta: 'MD-4', entrena: true, conObjetivo: false, conSesion: false, hrefSesion: '/s2' },
          { key: 'MD-3', etiqueta: 'MD-3', entrena: true, conObjetivo: false, conSesion: true, hrefSesion: '/s3' },
          { key: 'MD-2', etiqueta: 'MD-2', entrena: true, conObjetivo: true, conSesion: false, hrefSesion: '/s4' },
        ],
      }),
    )
    const obj = avisos.find((a) => a.id === 'dias_sin_objetivo')
    const ses = avisos.find((a) => a.id === 'dias_sin_sesion')
    assert.equal(obj?.texto, '2 días sin objetivo')
    assert.equal(obj?.href, '#dia-MD-4')
    assert.equal(ses?.texto, '2 días de entreno sin sesión')
    assert.equal(ses?.href, '/s2')
  })

  it('singular', () => {
    const avisos = derivarAvisos(
      base({ dias: [{ key: 'lun', etiqueta: 'LUN', entrena: true, conObjetivo: false, conSesion: true, hrefSesion: '' }] }),
    )
    assert.equal(avisos[0].texto, '1 día sin objetivo')
  })

  it('lesionados que vuelven, apercibidos, sancionados y reflexión', () => {
    const avisos = derivarAvisos(
      base({
        vuelvenEstaSemana: 2,
        apercibidos: 3,
        sancionados: 1,
        reflexion: { texto: 'Defender mejor el segundo palo', partido_id: 'p0', rival_nombre: 'CD Antes' },
      }),
    )
    const ids = avisos.map((a) => a.id)
    assert.deepEqual(ids, ['sancionados', 'apercibidos', 'vuelven', 'reflexion'])
    assert.equal(avisos.find((a) => a.id === 'vuelven')?.texto, '2 lesionados vuelven esta semana')
    assert.equal(avisos.find((a) => a.id === 'reflexion')?.href, '/partidos?match=p0&tab=informe-partido')
    assert.equal(avisos.find((a) => a.id === 'reflexion')?.detalle, 'Defender mejor el segundo palo')
  })

  it('ordena alertas antes que avisos e info', () => {
    const avisos = derivarAvisos(
      base({
        apercibidos: 1,
        estadoPlan: 'vacio',
        reflexion: { texto: 'x', rival_nombre: 'R' },
      }),
    )
    assert.deepEqual(avisos.map((a) => a.tono), ['alerta', 'aviso', 'info'])
  })
})

describe('avisosVisibles', () => {
  it('máximo cuatro y el resto en +N', () => {
    const lista = [1, 2, 3, 4, 5, 6].map((n) => ({ id: String(n), texto: String(n), tono: 'aviso' as const }))
    const { visibles, ocultos } = avisosVisibles(lista)
    assert.equal(visibles.length, 4)
    assert.equal(ocultos.length, 2)
  })
  it('con pocos no oculta nada', () => {
    const { visibles, ocultos } = avisosVisibles([{ id: 'a', texto: 'a', tono: 'info' }])
    assert.equal(visibles.length, 1)
    assert.equal(ocultos.length, 0)
  })
})

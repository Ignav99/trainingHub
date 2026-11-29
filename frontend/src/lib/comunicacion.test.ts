import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  CANALES_KEY,
  MAX_CARACTERES,
  NO_LEIDOS_KEY,
  aTokens,
  agruparPorDia,
  canalNoDisponible,
  cifraBadge,
  claveDetalle,
  claveDia,
  claveHistorial,
  claveHiloLlamamiento,
  claveMensajes,
  desdeTokens,
  detectarEntidad,
  etiquetaDia,
  fechaHoraCanal,
  fusionarMensajes,
  horaCorta,
  hrefEntidad,
  marcarBorrado,
  mensajeErrorCanal,
  mensajeProvisional,
  nombreCompleto,
  nombreCorto,
  nuevoMensaje,
  puedeBorrar,
  puedeEditar,
  reemplazarEnPagina,
  tieneCanalClub,
  textoPlano,
  textoVisto,
  trocear,
  vistoPor,
  type MensajeCanal,
  type PaginaMensajes,
  type ParticipanteCanal,
} from './comunicacion.ts'
import { isPersistableKey } from './swrPersistCore.ts'

const A = '0c000000-0000-4000-8000-0000000000a1'
const B = '0c000000-0000-4000-8000-0000000000b1'
const C = '0c000000-0000-4000-8000-0000000000c1'

function msg(id: string, iso: string | null, extra: Partial<MensajeCanal> = {}): MensajeCanal {
  return {
    id,
    conversacion_id: 'c',
    autor_id: A,
    autor: null,
    contenido: 'x',
    tipo: 'texto',
    fijado: false,
    editado: false,
    editado_en: null,
    borrado: false,
    borrado_en: null,
    borrado_por: null,
    entidad: null,
    created_at: iso,
    ...extra,
  }
}

function local(y: number, m: number, d: number, h = 10, min = 0): string {
  return new Date(y, m - 1, d, h, min).toISOString()
}

describe('detectarEntidad', () => {
  it('encuentra el primer enlace de jugador, sesión o partido', () => {
    assert.deepEqual(detectarEntidad(`Mirad https://app.kabin-e.com/sesiones/${B.toUpperCase()} y /plantilla/${A}`), {
      entidad_tipo: 'sesion',
      entidad_id: B,
    })
    assert.deepEqual(detectarEntidad(`/partidos/${C}?tab=video`), { entidad_tipo: 'partido', entidad_id: C })
  })
  it('ignora rutas que no son de una entidad o con id roto', () => {
    assert.equal(detectarEntidad('/plantilla/nuevo'), null)
    assert.equal(detectarEntidad(`/plantilla/${A}0`), null)
    assert.equal(detectarEntidad('sin enlaces'), null)
  })
  it('construye el enlace de vuelta', () => {
    assert.equal(hrefEntidad({ tipo: 'jugador', id: A }), `/plantilla/${A}`)
    assert.equal(hrefEntidad({ tipo: 'partido', id: C }), `/partidos/${C}`)
  })
  it('un tipo desconocido del servidor no rompe el enlace', () => {
    assert.equal(hrefEntidad({ tipo: 'otra-cosa', id: A }), null)
  })
})

describe('menciones', () => {
  it('trocea texto y menciones', () => {
    assert.deepEqual(trocear(`Hola @[Ana López](${A}), mira`), [
      { tipo: 'texto', texto: 'Hola ' },
      { tipo: 'mencion', nombre: 'Ana López', id: A },
      { tipo: 'texto', texto: ', mira' },
    ])
  })
  it('ida y vuelta entre texto visible y marcas', () => {
    const elegidas = [{ id: A, nombre: 'Ana López' }]
    const marcado = aTokens('@Ana López revisa', elegidas)
    assert.equal(marcado, `@[Ana López](${A}) revisa`)
    assert.deepEqual(desdeTokens(marcado), { texto: '@Ana López revisa', elegidas })
    assert.equal(textoPlano(marcado), '@Ana López revisa')
  })
  it('una mención borrada del texto no se envía', () => {
    assert.equal(aTokens('ya no la nombro', [{ id: A, nombre: 'Ana' }]), 'ya no la nombro')
  })
  it('nombres', () => {
    assert.equal(nombreCorto({ nombre: 'Ana', apellidos: 'López [GK] Pérez' }), 'Ana López')
    assert.equal(nombreCompleto({ nombre: 'Ana', apellidos: 'López Pérez' }), 'Ana López Pérez')
    assert.equal(nombreCompleto({ nombre: null, apellidos: null }), 'Alguien')
    assert.equal(nombreCompleto(null), 'Alguien')
  })
})

describe('nuevoMensaje', () => {
  it('recorta, marca menciones y adjunta el enlace', () => {
    assert.deepEqual(nuevoMensaje(`  @Ana mira /plantilla/${A}  `, [{ id: B, nombre: 'Ana' }]), {
      contenido: `@[Ana](${B}) mira /plantilla/${A}`,
      entidad_tipo: 'jugador',
      entidad_id: A,
    })
    assert.deepEqual(nuevoMensaje('hola'), { contenido: 'hola' })
  })
  it('vacío o demasiado largo no se envía', () => {
    assert.equal(nuevoMensaje('   '), null)
    assert.equal(nuevoMensaje('a'.repeat(MAX_CARACTERES + 1)), null)
  })
})

describe('visto', () => {
  const partes: ParticipanteCanal[] = [
    { id: A, nombre: 'Ana', apellidos: null, avatar_url: null, rol: null, ultimo_leido: '2026-11-29T12:00:00Z' },
    { id: B, nombre: 'Bea', apellidos: null, avatar_url: null, rol: null, ultimo_leido: '2026-11-29T10:30:00Z' },
    { id: C, nombre: 'Carla', apellidos: null, avatar_url: null, rol: null, ultimo_leido: null },
  ]
  it('cuenta a los demás que leyeron después del mensaje', () => {
    const r = vistoPor(msg('m', '2026-11-29T10:00:00Z'), partes)
    assert.deepEqual(
      r.vistos.map((p) => p.id),
      [B],
    )
    assert.equal(r.total, 2)
    assert.equal(textoVisto(r.vistos.length, r.total), 'Visto por 1 de 2')
  })
  it('textos', () => {
    assert.equal(textoVisto(0, 3), 'Enviado')
    assert.equal(textoVisto(3, 3), 'Visto por todos')
    assert.equal(textoVisto(0, 0), '')
  })
  it('provisional o borrado no cuenta como visto', () => {
    assert.equal(vistoPor(msg('m', '2026-11-29T10:00:00Z', { provisional: true }), partes).vistos.length, 0)
    assert.equal(vistoPor(msg('m', '2026-11-29T10:00:00Z', { borrado: true }), partes).vistos.length, 0)
  })
})

describe('días y horas', () => {
  const hoy = new Date(2026, 10, 29, 18, 0)
  it('etiquetas de día', () => {
    assert.equal(etiquetaDia(claveDia(local(2026, 11, 29)), hoy), 'Hoy')
    assert.equal(etiquetaDia(claveDia(local(2026, 11, 28, 23, 59)), hoy), 'Ayer')
    assert.equal(etiquetaDia(claveDia(local(2026, 11, 3)), hoy), '3 de noviembre')
    assert.equal(etiquetaDia(claveDia(local(2025, 12, 31)), hoy), '31 de diciembre de 2025')
    assert.equal(etiquetaDia('', hoy), 'Enviando')
  })
  it('hora y fecha completa', () => {
    assert.equal(horaCorta(local(2026, 11, 29, 9, 5)), '09:05')
    assert.equal(fechaHoraCanal(local(2026, 11, 29, 9, 5)), '29 de noviembre de 2026, 09:05')
    assert.equal(horaCorta(null), '')
  })
  it('agrupa por día en orden', () => {
    const g = agruparPorDia([msg('1', local(2026, 11, 28)), msg('2', local(2026, 11, 29)), msg('3', local(2026, 11, 29, 11))])
    assert.deepEqual(
      g.map((x) => x.mensajes.map((m) => m.id)),
      [['1'], ['2', '3']],
    )
  })
})

describe('caché de mensajes', () => {
  it('fusiona sin duplicar y ordena por fecha (sin fecha al final)', () => {
    const r = fusionarMensajes(
      [msg('b', '2026-11-29T10:01:00Z'), msg('a', '2026-11-29T10:00:00Z')],
      [msg('b', '2026-11-29T10:01:00Z', { contenido: 'nuevo' }), msg('tmp-1', null)],
    )
    assert.deepEqual(
      r.map((m) => m.id),
      ['a', 'b', 'tmp-1'],
    )
    assert.equal(r[1].contenido, 'nuevo')
  })
  it('fijar y borrar actualizan la lista de fijados', () => {
    const m = msg('a', '2026-11-29T10:00:00Z')
    const p: PaginaMensajes = { data: [m], fijados: [], hay_mas: false, siguiente_antes: null }
    const fijado = reemplazarEnPagina(p, { ...m, fijado: true })
    assert.deepEqual(
      fijado.fijados.map((x) => x.id),
      ['a'],
    )
    const borrado = reemplazarEnPagina(fijado, marcarBorrado({ ...m, fijado: true }, B, '2026-11-29T11:00:00Z'))
    assert.equal(borrado.fijados.length, 0)
    assert.equal(borrado.data[0].contenido, null)
    assert.equal(borrado.data[0].borrado_por, B)
  })
  it('mensaje provisional', () => {
    const t = mensajeProvisional(
      { id: A, nombre: 'Ana', apellidos: null, avatar_url: null, rol: null },
      'c',
      { contenido: 'hola' },
      '2026-11-29T10:00:00Z',
      7,
    )
    assert.equal(t.id, 'tmp-7')
    assert.equal(t.provisional, true)
    assert.equal(puedeEditar(t, A), false)
  })
  it('un mensaje borrado conserva su hueco y nunca enseña el texto', () => {
    const b = marcarBorrado(msg('a', '2026-11-29T10:00:00Z', { contenido: 'secreto' }), B, '2026-11-29T11:00:00Z')
    assert.equal(b.borrado, true)
    assert.equal(b.contenido, null)
    assert.equal(b.entidad, null)
  })
  it('la respuesta del servidor sustituye al provisional sin duplicar', () => {
    const prov = msg('tmp-1', '2026-11-29T10:00:00Z', { provisional: true })
    const real = msg('real', '2026-11-29T10:00:01Z')
    const r = fusionarMensajes([prov].filter((x) => x.id !== 'tmp-1'), [real])
    assert.deepEqual(
      r.map((m) => m.id),
      ['real'],
    )
  })
})

describe('permisos de mensaje', () => {
  const m = msg('a', '2026-11-29T10:00:00Z')
  it('edita solo el autor; borra el autor o la directiva', () => {
    assert.equal(puedeEditar(m, A), true)
    assert.equal(puedeEditar(m, B), false)
    assert.equal(puedeBorrar(m, B, false), false)
    assert.equal(puedeBorrar(m, B, true), true)
    assert.equal(puedeBorrar({ ...m, borrado: true }, A, true), false)
  })
})

describe('contador, errores y caché en disco', () => {
  it('cifra del contador', () => {
    assert.equal(cifraBadge(5), '5')
    assert.equal(cifraBadge(120), '99+')
  })
  it('errores en español', () => {
    assert.match(mensajeErrorCanal(503, ''), /todavía no está activo/)
    assert.equal(mensajeErrorCanal(403, 'En avisos solo escribe la directiva'), 'En avisos solo escribe la directiva')
    assert.equal(mensajeErrorCanal(403, 'Permisos insuficientes. Requiere: club.canal'), 'No tienes acceso a esta conversación.')
    assert.equal(mensajeErrorCanal(undefined, ''), 'Sin conexión. Inténtalo cuando vuelva la red.')
  })
  it('503 se reconoce como canal no disponible', () => {
    assert.equal(canalNoDisponible(503), true)
    assert.equal(canalNoDisponible(500), false)
    assert.equal(canalNoDisponible(undefined), false)
  })
  it('nada de la comunicación interna se guarda en disco', () => {
    assert.equal(isPersistableKey('/comunicacion/canales'), false)
    assert.equal(isPersistableKey('/comunicacion/canales/abc/mensajes'), false)
    assert.equal(isPersistableKey('/comunicacion/llamamiento/abc'), false)
  })
  it('ninguna clave real del chat es persistible', () => {
    const claves = [
      CANALES_KEY,
      NO_LEIDOS_KEY,
      claveDetalle(A),
      claveMensajes(A),
      claveHistorial(A, B),
      claveHiloLlamamiento(C),
      `${claveMensajes(A)}?antes=2026-11-29T10:00:00Z&limit=50`,
    ]
    for (const k of claves) assert.equal(isPersistableKey(k), false, k)
  })
})

describe('tieneCanalClub (quién sondea el contador del menú)', () => {
  it('cuerpo técnico, directiva y administración sí', () => {
    for (const rol of [
      'entrenador_principal', 'segundo_entrenador', 'preparador_fisico', 'entrenador_porteros',
      'analista', 'fisio', 'nutricionista', 'delegado', 'delegado_equipo',
      'presidente', 'administrador_club', 'coordinador_club', 'director_deportivo', 'secretario',
      'admin', 'superadmin_plataforma', 'tecnico_principal', 'tecnico_asistente',
    ]) {
      assert.equal(tieneCanalClub(rol), true, rol)
    }
  })
  it('jugador, tutor, visualizador, roles desconocidos y sin sesión no', () => {
    for (const rol of ['jugador', 'tutor', 'visualizador', 'otro', '', null, undefined]) {
      assert.equal(tieneCanalClub(rol), false, String(rol))
    }
  })
})

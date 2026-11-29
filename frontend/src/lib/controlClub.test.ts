import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  celdaCsv,
  csvJugadoresClub,
  fechaLarga,
  lineaTiempo,
  marcaJugador,
  normalizarTemporada,
  planCierre,
  resumenCierre,
  siguienteTemporada,
  temporadaPorFecha,
  validarCierre,
  validarDestinos,
  errorCierre,
  estadoTrasFallo,
  avisoMovimientos,
  temporadaPorDefecto,
  resolverTemporada,
  valorTemporada,
  type ClubJugadorControl,
  type HistorialClub,
} from './controlClub.ts'

describe('temporadas', () => {
  it('normaliza igual que el backend', () => {
    assert.equal(normalizarTemporada('2025-2026'), '2025/26')
    assert.equal(normalizarTemporada('2025/26'), '2025/26')
    assert.equal(normalizarTemporada('2025-27'), '2025-27')
    assert.equal(normalizarTemporada(''), 'Sin temporada')
  })
  it('siguiente temporada', () => {
    assert.equal(siguienteTemporada('2026/27'), '2027/28')
    assert.equal(siguienteTemporada('2099-2100'), '2100/01')
    assert.equal(siguienteTemporada('Liga'), '')
  })
  it('temporada por fecha (julio a junio)', () => {
    assert.equal(temporadaPorFecha('2026-07-01'), '2026/27')
    assert.equal(temporadaPorFecha('2027-06-30'), '2026/27')
  })
  it('fecha larga con año', () => {
    assert.equal(fechaLarga('2026-12-02'), '2 dic 2026')
  })
})

describe('estado del jugador', () => {
  it('forma según estado', () => {
    assert.equal(marcaJugador('lesionado'), 'lesion')
    assert.equal(marcaJugador('en_recuperacion'), 'tratamiento')
    assert.equal(marcaJugador('enfermo'), 'tratamiento')
    assert.equal(marcaJugador('sancionado'), 'sancionado')
    assert.equal(marcaJugador('baja'), 'baja')
    assert.equal(marcaJugador('activo'), null)
  })
})

describe('CSV', () => {
  it('escapa separador, comillas y fórmulas', () => {
    assert.equal(celdaCsv('Díaz; Pérez'), '"Díaz; Pérez"')
    assert.equal(celdaCsv('El "Niño"'), '"El ""Niño"""')
    assert.equal(celdaCsv('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"')
    assert.equal(celdaCsv('+34600'), '"\'+34600"')
    assert.equal(celdaCsv('@cmd'), '"\'@cmd"')
    assert.equal(celdaCsv('-1+1'), '"\'-1+1"')
    assert.equal(celdaCsv('\tx'), '"\'\tx"')
    assert.equal(celdaCsv('\rx'), '"\'\rx"')
    assert.equal(celdaCsv(null), '')
    assert.equal(celdaCsv(7), '7')
  })
  it('cabecera, BOM y una fila por jugador', () => {
    const fila: ClubJugadorControl = {
      id: 'j1', nombre: 'Ana', apellidos: 'Alonso', apodo: null, foto_url: null, dorsal: 7,
      posicion_principal: 'MC', fecha_nacimiento: '2008-03-10', estado: 'lesionado', disponibilidad: 'fuera',
      tipo_jugador: 'plantilla', equipo_id: 'eA',
      equipos: { id: 'eA', nombre: 'Juvenil A', categoria: 'Juvenil', temporada: '2026/27', activo: true },
    }
    const csv = csvJugadoresClub([fila])
    assert.ok(csv.startsWith('﻿'))
    const [cab, linea] = csv.slice(1).split('\r\n')
    assert.equal(cab, 'Apellidos;Nombre;Apodo;Dorsal;Posición;Año;Equipo;Categoría;Temporada;Estado;Disponibilidad')
    assert.equal(linea, 'Alonso;Ana;;7;MC;2008;Juvenil A;Juvenil;2026/27;Lesionado;fuera')
  })
})

describe('cierre de temporada', () => {
  const ids = ['a', 'b', 'c', 'd']
  it('por defecto todos siguen; sube va a promociones; sale no viaja', () => {
    const plan = planCierre(ids, { b: { tipo: 'promociona', equipoId: 'eB' }, c: { tipo: 'sale' } })
    assert.deepEqual(plan, { jugadores_continuan: ['a', 'd'], promociones: [{ jugador_id: 'b', equipo_id: 'eB' }] })
    assert.deepEqual(resumenCierre(ids, { b: { tipo: 'promociona', equipoId: 'eB' }, c: { tipo: 'sale' } }), { siguen: 2, promocionan: 1, salen: 1 })
  })
  it('valida antes de un paso que no se deshace', () => {
    assert.equal(validarCierre('2026/27', '', {}), 'Indica la nueva temporada.')
    assert.equal(validarCierre('2026/27', '2026-2027', {}), 'La nueva temporada debe ser distinta de la actual.')
    assert.equal(validarCierre('2026/27', '2027/28', { a: { tipo: 'promociona', equipoId: '' } }), 'Elige a qué equipo sube cada jugador promocionado.')
    assert.equal(validarCierre('2026/27', '2027/28', {}), null)
    assert.match(validarCierre('2026/27', 'x', {}) ?? '', /entre 2 y 20/)
    assert.match(validarCierre('2026/27', '2027/28 temporada larga', {}) ?? '', /entre 2 y 20/)
  })
  it('solo promociona a equipos activos del club y nunca al que se cierra', () => {
    const dest = ['eB', 'eC']
    assert.equal(validarDestinos(ids, { b: { tipo: 'promociona', equipoId: 'eB' } }, dest, 'eA'), null)
    assert.match(validarDestinos(ids, { b: { tipo: 'promociona', equipoId: 'eX' } }, dest, 'eA') ?? '', /de tu club/)
    assert.match(validarDestinos(ids, { b: { tipo: 'promociona', equipoId: 'eA' } }, ['eA', 'eB'], 'eA') ?? '', /de tu club/)
    assert.match(validarDestinos(ids, { b: { tipo: 'promociona', equipoId: '' } }, dest, 'eA') ?? '', /Elige/)
    // Decisiones de jugadores que ya no están en la lista no bloquean.
    assert.equal(validarDestinos(ids, { z: { tipo: 'promociona', equipoId: 'eX' } }, dest, 'eA'), null)
  })
  it('errores en castellano; sin respuesta y 5xx son inciertos', () => {
    assert.deepEqual(errorCierre(undefined), { mensaje: 'Se perdió la conexión mientras se cerraba la temporada.', incierto: true })
    assert.equal(errorCierre(503).incierto, true)
    assert.equal(errorCierre(500).incierto, true)
    assert.deepEqual(errorCierre(400, 'La nueva temporada debe ser distinta de la actual'), {
      mensaje: 'La nueva temporada debe ser distinta de la actual', incierto: false,
    })
    assert.equal(errorCierre(403, 'Permisos insuficientes: config_team').mensaje, 'No tienes permiso para cerrar la temporada de este equipo.')
    assert.equal(errorCierre(403, 'Has alcanzado el límite de equipos de tu plan').mensaje, 'Has alcanzado el límite de equipos de tu plan')
    assert.deepEqual(errorCierre(409, 'Esta temporada ya se cerró'), {
      mensaje: 'Ya se cerró o quedó a medias; revisa Equipos y Jugadores antes de repetir.', incierto: false, bloquea: true,
    })
    assert.equal(errorCierre(400).bloquea, undefined)
    assert.deepEqual(errorCierre(404, 'Equipo no encontrado'), { mensaje: 'Este equipo ya no existe o no es de tu club. Recarga Equipos.', incierto: false })
  })
  it('tras un fallo incierto distingue cerrado, a medias y sin cambios', () => {
    const antes = ['eA', 'eB']
    assert.equal(estadoTrasFallo([{ id: 'eB' }, { id: 'eN', temporada: '2027/28' }], 'eA', antes, '2027-28'), 'cerrado')
    assert.equal(estadoTrasFallo([{ id: 'eA' }, { id: 'eB' }, { id: 'eN', temporada: '2027-2028' }], 'eA', antes, '2027/28'), 'a_medias')
    assert.equal(estadoTrasFallo([{ id: 'eA' }, { id: 'eB', temporada: '2027/28' }], 'eA', antes, '2027/28'), 'sin_cambios')
  })
  it('avisa si se movieron menos jugadores de los pedidos', () => {
    const plan = { jugadores_continuan: ['a', 'b'], promociones: [{}] }
    assert.equal(avisoMovimientos(plan, { jugadores_movidos: 2, jugadores_promocionados: 1 }), null)
    assert.equal(
      avisoMovimientos(plan, { jugadores_movidos: 1, jugadores_promocionados: 0 }),
      'No se movieron 1 de los que seguían ni 1 de los que cambiaban de equipo: ya no estaban en el equipo. Revísalos en Jugadores.',
    )
  })
})

describe('línea de tiempo', () => {
  const h: HistorialClub = {
    jugador_id: 'j1',
    equipo_principal: { id: 'eB', nombre: 'Senior', categoria: 'Senior' },
    pertenencias: [
      { equipo: { id: 'eA', nombre: 'Juvenil A', categoria: 'Juvenil' }, temporada: '2025/26', rol: 'principal', dorsal: 7, categoria: 'Juvenil', fecha_alta: '2025-07-01', fecha_baja: '2026-06-30' },
      { equipo: { id: 'eB', nombre: 'Senior', categoria: 'Senior' }, temporada: '2026/27', rol: 'principal', dorsal: 9, categoria: 'Senior', fecha_alta: '2026-07-01', fecha_baja: null },
    ],
    llamamientos: [{ id: 'l1', estado: 'aceptado', tipo: 'periodo', fecha_desde: '2026-03-01', fecha_hasta: '2026-03-15', motivo: null, equipo_origen: { id: 'eA', nombre: 'Juvenil A', categoria: null }, equipo_destino: { id: 'eB', nombre: 'Senior', categoria: null } }],
    lesiones: [{ id: 'r1', tipo: 'lesion', estado: 'alta', fecha_inicio: '2026-01-10', fecha_alta: '2026-02-01', equipo: null }],
    evaluaciones: [{ id: 'e1', bloque: 'valoracion', fecha: '2025-09-01' }],
    temporadas: [],
  }
  it('mezcla todo y ordena del más reciente al más antiguo', () => {
    const ev = lineaTiempo(h)
    assert.deepEqual(ev.map((e) => [e.fecha, e.tipo]), [
      ['2026-07-01', 'equipo'],
      ['2026-06-30', 'equipo'],
      ['2026-03-01', 'llamamiento'],
      ['2026-01-10', 'lesion'],
      ['2025-09-01', 'valoracion'],
      ['2025-07-01', 'equipo'],
    ])
    assert.equal(ev[0].titulo, 'Alta en Senior')
    assert.equal(ev[1].titulo, 'Sale de Juvenil A')
    assert.equal(ev[2].titulo, 'Llamado por Senior')
    assert.equal(ev[2].detalle, 'Periodo · 1 mar – 15 mar · desde Juvenil A')
    assert.equal(ev[2].estadoLlamamiento, 'aceptado')
    assert.equal(ev[3].detalle, 'Alta médica 1 feb 2026')
  })
})

describe('selector de temporada del club', () => {
  const T = [
    { id: 't27', nombre: '2026/27', fecha_inicio: null, fecha_fin: null, activa: true },
    { id: 't26', nombre: '2025/26', fecha_inicio: null, fecha_fin: null, activa: false },
  ]
  const LEGADO = [{ id: null, nombre: '2026/27', fecha_inicio: null, fecha_fin: null, activa: true }]
  it('el valor es el id, o el nombre si el club no tiene ids (sin migración 094)', () => {
    assert.equal(valorTemporada(T[0]), 't27')
    assert.equal(valorTemporada(LEGADO[0]), '2026/27')
  })
  it('por defecto la activa; si no se resuelve, todas', () => {
    assert.equal(temporadaPorDefecto(T), 't27')
    assert.equal(temporadaPorDefecto(T.map((t) => ({ ...t, activa: false }))), 'todas')
    assert.equal(temporadaPorDefecto([]), 'todas')
    assert.equal(temporadaPorDefecto(undefined), 'todas')
  })
  it('filtra por temporada_id; nombre solo en clubes sin ids', () => {
    assert.deepEqual(resolverTemporada('t26', T), { filtro: { temporada_id: 't26' }, nombre: '2025/26' })
    assert.deepEqual(resolverTemporada('2026/27', LEGADO), { filtro: { temporada: '2026/27' }, nombre: '2026/27' })
    assert.deepEqual(resolverTemporada('todas', T), { filtro: {} })
  })
  it('un valor que no es de este club (otra organización, temporada borrada) cae a todas', () => {
    assert.deepEqual(resolverTemporada('otro-club', T), { filtro: {} })
    assert.deepEqual(resolverTemporada('2025/26', T), { filtro: {} })
    assert.deepEqual(resolverTemporada('t27', undefined), { filtro: {} })
  })
})

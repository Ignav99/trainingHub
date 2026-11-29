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

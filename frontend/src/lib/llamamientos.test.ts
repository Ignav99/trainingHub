import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  ESTADO_TEXTO,
  TIPO_TEXTO,
  abierto,
  accionesDisponibles,
  cubre,
  diasEntre,
  esDirectivaResolutora,
  etiquetaAccion,
  fechaCorta,
  hoyISO,
  marcaEstado,
  mensajeErrorLlamamiento,
  nombreJugador,
  payloadPeticion,
  rangoFechas,
  validarPeticion,
  type FormPeticion,
  type Llamamiento,
} from './llamamientos.ts'

export function ll(over: Partial<Llamamiento> = {}): Llamamiento {
  return {
    id: 'l1',
    organizacion_id: 'o1',
    jugador_id: 'j1',
    equipo_origen_id: 'eA',
    equipo_destino_id: 'eB',
    tipo: 'periodo',
    sesion_id: null,
    partido_id: null,
    fecha_desde: '2026-11-28',
    fecha_hasta: '2026-12-05',
    motivo: null,
    estado: 'pendiente',
    solicitado_por: 'u1',
    resuelto_por: null,
    resuelto_en: null,
    respuesta_motivo: null,
    created_at: '2026-11-27T10:00:00+00:00',
    updated_at: null,
    jugador: { id: 'j1', nombre: 'Ana', apellidos: 'Alonso', foto_url: null },
    equipo_origen: { id: 'eA', nombre: 'Juvenil A', categoria: 'Juvenil' },
    equipo_destino: { id: 'eB', nombre: 'Senior', categoria: 'Senior' },
    puedo_resolver: false,
    ...over,
  }
}

describe('fechas', () => {
  it('fecha corta en castellano', () => {
    assert.equal(fechaCorta('2026-12-02'), '2 dic')
    assert.equal(fechaCorta('2026-01-15T10:00:00Z'), '15 ene')
  })
  it('rango: un día o desde–hasta', () => {
    assert.equal(rangoFechas('2026-11-29', '2026-11-29'), '29 nov')
    assert.equal(rangoFechas('2026-11-28', '2026-12-05'), '28 nov – 5 dic')
  })
  it('hoy en hora local y días entre fechas', () => {
    assert.equal(hoyISO(new Date(2026, 10, 9, 23, 30)), '2026-11-09')
    assert.equal(diasEntre('2026-11-29', '2027-11-30'), 366)
    assert.equal(diasEntre('2026-11-29', '2026-11-28'), -1)
  })
})

describe('estados y textos', () => {
  it('cada estado tiene texto y forma', () => {
    assert.equal(ESTADO_TEXTO.pendiente, 'Esperando confirmación')
    assert.equal(ESTADO_TEXTO.expirado, 'Caducado')
    assert.equal(marcaEstado('pendiente'), 'aviso')
    assert.equal(marcaEstado('aceptado'), 'disponible')
    assert.equal(marcaEstado('rechazado'), 'baja')
    assert.equal(marcaEstado('cancelado'), 'neutro')
    assert.equal(marcaEstado('expirado'), 'neutro')
    assert.equal(TIPO_TEXTO.sesion, 'Entreno')
  })
  it('abierto = pendiente o aceptado', () => {
    assert.equal(abierto('pendiente'), true)
    assert.equal(abierto('aceptado'), true)
    assert.equal(abierto('rechazado'), false)
  })
  it('directiva que resuelve (secretaría solo ve)', () => {
    assert.equal(esDirectivaResolutora('presidente'), true)
    assert.equal(esDirectivaResolutora('coordinador_club'), true)
    assert.equal(esDirectivaResolutora('secretario'), false)
    assert.equal(esDirectivaResolutora(undefined), false)
  })
  it('nombre visible del jugador', () => {
    assert.equal(nombreJugador({ apodo: 'Pipi', nombre: 'Ana', apellidos: 'Alonso' }), 'Pipi')
    assert.equal(nombreJugador({ nombre: 'Ana', apellidos: 'Alonso' }), 'Ana Alonso')
    assert.equal(nombreJugador(null), 'Jugador')
  })
})

describe('cubre (espejo de acceso_jugador.cubre)', () => {
  it('periodo cubre cualquier evento dentro de las fechas', () => {
    assert.equal(cubre(ll(), { fecha: '2026-12-01', sesionId: 's9' }), true)
    assert.equal(cubre(ll(), { fecha: '2026-12-06' }), false)
    assert.equal(cubre(ll(), { fecha: '2026-11-27' }), false)
  })
  it('sesión y partido solo cubren su evento', () => {
    const s = ll({ tipo: 'sesion', sesion_id: 's1', fecha_desde: '2026-12-01', fecha_hasta: '2026-12-01' })
    assert.equal(cubre(s, { fecha: '2026-12-01', sesionId: 's1' }), true)
    assert.equal(cubre(s, { fecha: '2026-12-01', sesionId: 's2' }), false)
    assert.equal(cubre(s, { fecha: '2026-12-01', partidoId: 'p1' }), false)
    assert.equal(cubre(s, { fecha: '2026-12-01' }), true)
    const p = ll({ tipo: 'partido', partido_id: 'p1', fecha_desde: '2026-12-01', fecha_hasta: '2026-12-01' })
    assert.equal(cubre(p, { fecha: '2026-12-01', partidoId: 'p1' }), true)
    assert.equal(cubre(p, { fecha: '2026-12-01', partidoId: 'p2' }), false)
  })
})

describe('máquina de estados: acciones disponibles', () => {
  const sinDir = { directivaResolutora: false }
  it('pendiente que puedo resolver: aceptar y rechazar', () => {
    assert.deepEqual(accionesDisponibles(ll({ puedo_resolver: true }), 'recibidos', sinDir), ['aceptar', 'rechazar'])
  })
  it('pendiente que no puedo resolver en recibidos: nada', () => {
    assert.deepEqual(accionesDisponibles(ll(), 'recibidos', sinDir), [])
  })
  it('enviados abiertos: cancelar', () => {
    assert.deepEqual(accionesDisponibles(ll(), 'enviados', sinDir), ['cancelar'])
    assert.deepEqual(accionesDisponibles(ll({ estado: 'aceptado' }), 'enviados', sinDir), ['cancelar'])
  })
  it('recibidos aceptado: el origen puede retirarlo', () => {
    assert.deepEqual(accionesDisponibles(ll({ estado: 'aceptado' }), 'recibidos', sinDir), ['cancelar'])
  })
  it('club: solo directiva que resuelve', () => {
    assert.deepEqual(accionesDisponibles(ll({ estado: 'aceptado' }), 'club', sinDir), [])
    assert.deepEqual(accionesDisponibles(ll({ estado: 'aceptado' }), 'club', { directivaResolutora: true }), ['cancelar'])
    assert.deepEqual(
      accionesDisponibles(ll({ puedo_resolver: true }), 'club', { directivaResolutora: true }),
      ['aceptar', 'rechazar', 'cancelar'],
    )
  })
  it('cerrados: ninguna', () => {
    for (const estado of ['rechazado', 'cancelado', 'expirado'] as const) {
      assert.deepEqual(accionesDisponibles(ll({ estado, puedo_resolver: true }), 'enviados', sinDir), [])
    }
  })
  it('etiquetas', () => {
    assert.equal(etiquetaAccion('aceptar', 'recibidos', 'pendiente'), 'Aceptar')
    assert.equal(etiquetaAccion('rechazar', 'recibidos', 'pendiente'), 'Rechazar')
    assert.equal(etiquetaAccion('cancelar', 'enviados', 'pendiente'), 'Retirar petición')
    assert.equal(etiquetaAccion('cancelar', 'recibidos', 'aceptado'), 'Cancelar llamamiento')
  })
})

describe('errores amables', () => {
  it('503 sin migración no asusta al mister', () => {
    assert.match(mensajeErrorLlamamiento(503, 'Falta aplicar la migración 094'), /todavía no están activos/)
  })
  it('403 y 404 usan el detalle del backend si es útil', () => {
    assert.equal(mensajeErrorLlamamiento(403, 'Solo el cuerpo técnico del equipo que llama puede pedir el llamamiento'),
      'Solo el cuerpo técnico del equipo que llama puede pedir el llamamiento')
    assert.equal(mensajeErrorLlamamiento(403, 'Permisos insuficientes. Requiere: llamamiento.read'),
      'No tienes permiso para hacer esto en ese equipo.')
    assert.equal(mensajeErrorLlamamiento(403, 'No tenés permiso para realizar esta acción'),
      'No tienes permiso para hacer esto en ese equipo.')
    assert.equal(mensajeErrorLlamamiento(404, 'Llamamiento no encontrado'), 'Llamamiento no encontrado')
    assert.equal(mensajeErrorLlamamiento(404, undefined), 'Ya no existe: puede que lo hayan borrado.')
  })
  it('409, red y resto', () => {
    assert.equal(mensajeErrorLlamamiento(409, 'Otra persona ya respondió a este llamamiento'),
      'Otra persona ya respondió a este llamamiento')
    assert.equal(mensajeErrorLlamamiento(undefined, 'Failed to fetch'), 'Sin conexión. Inténtalo cuando vuelva la red.')
    assert.equal(mensajeErrorLlamamiento(400, 'Esa fecha ya ha pasado'), 'Esa fecha ya ha pasado')
    assert.equal(mensajeErrorLlamamiento(0, ''), 'No se pudo completar. Inténtalo de nuevo.')
  })
})

describe('petición', () => {
  const hoy = '2026-11-29'
  const base: FormPeticion = { tipo: 'periodo', sesionId: '', partidoId: '', fechaDesde: hoy, fechaHasta: hoy, motivo: '' }
  it('valida cada tipo', () => {
    assert.equal(validarPeticion({ ...base, tipo: 'sesion' }, hoy), 'Elige el entreno.')
    assert.equal(validarPeticion({ ...base, tipo: 'partido' }, hoy), 'Elige el partido.')
    assert.equal(validarPeticion({ ...base, fechaDesde: '' }, hoy), 'Indica desde y hasta.')
    assert.equal(validarPeticion({ ...base, fechaHasta: '2026-11-28' }, hoy), 'La fecha final no puede ser anterior a la inicial.')
    assert.equal(validarPeticion({ ...base, fechaDesde: '2026-11-20', fechaHasta: '2026-11-28' }, hoy), 'Esa fecha ya ha pasado.')
    assert.equal(validarPeticion({ ...base, fechaHasta: '2027-12-01' }, hoy), 'Un llamamiento por periodo no puede pasar de un año.')
    assert.equal(validarPeticion({ ...base, motivo: 'x'.repeat(1001) }, hoy), 'El motivo no puede pasar de 1000 caracteres.')
    assert.equal(validarPeticion({ ...base, fechaHasta: '2027-11-30' }, hoy), null)
    assert.equal(validarPeticion({ ...base, tipo: 'sesion', sesionId: 's1' }, hoy), null)
  })
  it('payload exacto para el backend', () => {
    assert.deepEqual(payloadPeticion({ ...base, tipo: 'sesion', sesionId: 's1', motivo: '  falta un MC  ' }, 'j1', 'eB'), {
      jugador_id: 'j1', equipo_destino_id: 'eB', tipo: 'sesion', sesion_id: 's1', motivo: 'falta un MC',
    })
    assert.deepEqual(payloadPeticion({ ...base, tipo: 'partido', partidoId: 'p1' }, 'j1', 'eB'), {
      jugador_id: 'j1', equipo_destino_id: 'eB', tipo: 'partido', partido_id: 'p1',
    })
    assert.deepEqual(payloadPeticion({ ...base, fechaHasta: '2026-12-05' }, 'j1', 'eB'), {
      jugador_id: 'j1', equipo_destino_id: 'eB', tipo: 'periodo', fecha_desde: hoy, fecha_hasta: '2026-12-05',
    })
  })
})

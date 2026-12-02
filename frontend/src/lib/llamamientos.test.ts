import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  ESTADO_TEXTO,
  equiposDeLaBase,
  esConvocableParaEquipo,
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
  accionBase,
  aplicarEnBandeja,
  cambiosOptimistas,
  clasificarOtrosEquipos,
  equipoParaPermisos,
  equipoParaEscritura,
  equiposDeBase,
  filtrarBaseClub,
  FILTROS_VACIOS,
  fusionarEnBandeja,
  llamamientoParaFicha,
  localizar,
  ordenarBandeja,
  pendientesDeResponder,
  posicionesDeBase,
  type BandejaLlamamientos,
  type BaseJugadorItem,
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

function base(over: Partial<BaseJugadorItem> = {}): BaseJugadorItem {
  return {
    id: 'j1',
    nombre: 'Ana',
    apellidos: 'Alonso',
    apodo: null,
    foto_url: null,
    dorsal: 7,
    posicion_principal: 'MC',
    anio_nacimiento: 2008,
    tipo_jugador: 'plantilla',
    disponible: true,
    equipo: { id: 'eA', nombre: 'Juvenil A', categoria: 'Juvenil' },
    es_de_mi_equipo: false,
    llamamiento: null,
    ...over,
  }
}

function bandeja(over: Partial<BandejaLlamamientos> = {}): BandejaLlamamientos {
  return { enviados: [], recibidos: [], club: [], ...over }
}

describe('bandeja: optimista y fusión', () => {
  it('aplica el cambio en todas las listas donde aparece', () => {
    const l = ll({ puedo_resolver: true })
    const b = aplicarEnBandeja(bandeja({ recibidos: [l], club: [l] }), 'l1', cambiosOptimistas('aceptar', 'ok'))
    assert.equal(b.recibidos[0].estado, 'aceptado')
    assert.equal(b.club[0].estado, 'aceptado')
    assert.equal(b.recibidos[0].respuesta_motivo, 'ok')
    assert.equal(b.recibidos[0].puedo_resolver, false)
  })
  it('cambios optimistas por acción', () => {
    assert.deepEqual(cambiosOptimistas('rechazar'), { estado: 'rechazado', respuesta_motivo: null, puedo_resolver: false })
    assert.equal(cambiosOptimistas('cancelar').estado, 'cancelado')
  })
  it('la fila del servidor (sin enriquecer) no borra jugador ni equipos', () => {
    const previo = ll({ puedo_resolver: true })
    const fila = ll({ estado: 'rechazado', jugador: null, equipo_origen: null, equipo_destino: null, respuesta_motivo: 'examen', resuelto_por: 'u9' })
    const b = fusionarEnBandeja(bandeja({ recibidos: [previo] }), fila)
    assert.equal(b.recibidos[0].estado, 'rechazado')
    assert.equal(b.recibidos[0].jugador?.nombre, 'Ana')
    assert.equal(b.recibidos[0].equipo_origen?.nombre, 'Juvenil A')
    assert.equal(b.recibidos[0].respuesta_motivo, 'examen')
    assert.equal(b.recibidos[0].resuelto_por, 'u9')
    assert.equal(b.recibidos[0].puedo_resolver, false)
  })
  it('pendientes por responder sin duplicar recibidos y club', () => {
    const a = ll({ id: 'a', puedo_resolver: true })
    const c = ll({ id: 'c', puedo_resolver: true })
    const noMio = ll({ id: 'x' })
    const hecho = ll({ id: 'h', estado: 'aceptado', puedo_resolver: false })
    assert.equal(pendientesDeResponder(bandeja({ recibidos: [a, noMio, hecho], club: [a, c] })), 2)
    assert.equal(pendientesDeResponder(undefined), 0)
  })
  it('localiza un llamamiento para el enlace ?id=', () => {
    const b = bandeja({ enviados: [ll({ id: 'e' })], club: [ll({ id: 'e' }), ll({ id: 'k' })] })
    assert.equal(localizar(b, 'e')?.lado, 'enviados')
    assert.equal(localizar(b, 'k')?.lado, 'club')
    assert.equal(localizar(b, 'z'), null)
  })
  it('ordena: pendientes, aceptados y el resto; más recientes primero', () => {
    const lista = [
      ll({ id: 'r', estado: 'rechazado', created_at: '2026-11-29T00:00:00Z' }),
      ll({ id: 'a1', estado: 'aceptado', created_at: '2026-11-20T00:00:00Z' }),
      ll({ id: 'p1', estado: 'pendiente', created_at: '2026-11-21T00:00:00Z' }),
      ll({ id: 'p2', estado: 'pendiente', created_at: '2026-11-25T00:00:00Z' }),
    ]
    assert.deepEqual(ordenarBandeja(lista).map((l) => l.id), ['p2', 'p1', 'a1', 'r'])
  })
})

describe('base del club: filtros', () => {
  const items = [
    base({ id: 'j1', nombre: 'Diana', apellidos: 'Díaz', posicion_principal: 'DC' }),
    base({ id: 'j2', nombre: 'Bea', apellidos: 'Blanco', equipo: { id: 'eB', nombre: 'Senior', categoria: 'Senior' }, disponible: false }),
    base({ id: 'j3', nombre: 'Carla', apellidos: 'Cano', apodo: 'Kaka', llamamiento: { id: 'l', estado: 'pendiente', tipo: 'periodo', fecha_desde: '2026-11-28', fecha_hasta: '2026-12-05' } }),
  ]
  it('texto sin acentos, también por apodo', () => {
    assert.deepEqual(filtrarBaseClub(items, { ...FILTROS_VACIOS, texto: 'diaz' }).map((j) => j.id), ['j1'])
    assert.deepEqual(filtrarBaseClub(items, { ...FILTROS_VACIOS, texto: 'KAKA' }).map((j) => j.id), ['j3'])
  })
  it('equipo, posición, disponibles y estado del llamamiento', () => {
    assert.deepEqual(filtrarBaseClub(items, { ...FILTROS_VACIOS, equipoId: 'eB' }).map((j) => j.id), ['j2'])
    assert.deepEqual(filtrarBaseClub(items, { ...FILTROS_VACIOS, posicion: 'DC' }).map((j) => j.id), ['j1'])
    assert.deepEqual(filtrarBaseClub(items, { ...FILTROS_VACIOS, soloDisponibles: true }).map((j) => j.id), ['j1', 'j3'])
    assert.deepEqual(filtrarBaseClub(items, { ...FILTROS_VACIOS, llamamiento: 'pendiente' }).map((j) => j.id), ['j3'])
    assert.deepEqual(filtrarBaseClub(items, { ...FILTROS_VACIOS, llamamiento: 'sin' }).map((j) => j.id), ['j1', 'j2'])
  })
  it('opciones de equipo y posición sin repetir', () => {
    assert.deepEqual(equiposDeBase(items).map((e) => e.id), ['eA', 'eB'])
    assert.deepEqual(posicionesDeBase(items), ['DC', 'MC'])
  })
  it('acción de cada fila según mi equipo y el llamamiento', () => {
    assert.equal(accionBase(base(), 'eA'), 'propio')
    assert.equal(accionBase(base(), 'eB'), 'pedir')
    assert.equal(accionBase(base({ llamamiento: { id: 'l', estado: 'aceptado', tipo: 'periodo', fecha_desde: 'x', fecha_hasta: 'y' } }), 'eB'), 'llamado')
    assert.equal(accionBase(base({ llamamiento: { id: 'l', estado: 'pendiente', tipo: 'periodo', fecha_desde: 'x', fecha_hasta: 'y' } }), undefined), 'pedido')
  })
})

describe('convocatoria: jugadores de otros equipos', () => {
  const items = [
    base({ id: 'jAcept' }),
    base({ id: 'jPend' }),
    base({ id: 'jNada' }),
    base({ id: 'jPropio', equipo: { id: 'eB', nombre: 'Senior', categoria: 'Senior' } }),
    base({ id: 'jYa' }),
    base({ id: 'jOtraSesion' }),
  ]
  const enviados = [
    ll({ id: 'a', jugador_id: 'jAcept', estado: 'aceptado' }),
    ll({ id: 'p', jugador_id: 'jPend', estado: 'pendiente' }),
    ll({ id: 'o', jugador_id: 'jOtraSesion', estado: 'aceptado', tipo: 'sesion', sesion_id: 's2', fecha_desde: '2026-12-01', fecha_hasta: '2026-12-01' }),
    ll({ id: 'z', jugador_id: 'jNada', estado: 'aceptado', equipo_destino_id: 'eC' }),
  ]
  const ctx = { equipoId: 'eB', fecha: '2026-12-01', sesionId: 's1', obligatorios: true, excluir: new Set(['jYa']) }
  it('con llamamientos obligatorios: convocable, pendiente o pedir', () => {
    const g = clasificarOtrosEquipos(items, enviados, ctx)
    assert.deepEqual(g.convocable.map((c) => c.jugador.id), ['jAcept'])
    assert.equal(g.convocable[0].llamamiento?.id, 'a')
    assert.deepEqual(g.pendiente.map((c) => c.jugador.id), ['jPend'])
    assert.deepEqual(g.pedir.map((c) => c.jugador.id), ['jNada', 'jOtraSesion'])
  })
  it('sin flag: todos entran como hasta ahora, con procedencia y aviso de pendiente', () => {
    const g = clasificarOtrosEquipos(items, enviados, { ...ctx, obligatorios: false })
    assert.deepEqual(g.convocable.map((c) => c.jugador.id), ['jAcept', 'jPend', 'jNada', 'jOtraSesion'])
    assert.equal(g.convocable[1].llamamiento?.estado, 'pendiente')
    assert.equal(g.pendiente.length + g.pedir.length, 0)
  })
})

describe('ficha de un jugador de otro equipo', () => {
  const enviados = [
    ll({ id: 'futuro', estado: 'aceptado', fecha_desde: '2026-12-10', fecha_hasta: '2026-12-12' }),
    ll({ id: 'vigente', estado: 'aceptado', fecha_desde: '2026-11-28', fecha_hasta: '2026-12-05' }),
    ll({ id: 'otro', estado: 'aceptado', equipo_destino_id: 'eC' }),
    ll({ id: 'pend', estado: 'pendiente' }),
  ]
  it('vigente primero; si no, el próximo aceptado', () => {
    assert.equal(llamamientoParaFicha(enviados, 'j1', 'eB', '2026-11-29')?.id, 'vigente')
    assert.equal(llamamientoParaFicha(enviados, 'j1', 'eB', '2026-12-06')?.id, 'futuro')
    assert.equal(llamamientoParaFicha(enviados, 'j1', 'eB', '2026-12-13'), null)
    assert.equal(llamamientoParaFicha(enviados, 'j9', 'eB', '2026-11-29'), null)
  })
  it('equipo_id para permisos: el mío si el jugador es de otro equipo', () => {
    assert.equal(equipoParaPermisos('eA', 'eB'), 'eB')
    assert.equal(equipoParaPermisos('eA', 'eA'), 'eA')
    assert.equal(equipoParaPermisos('eA', undefined), 'eA')
    assert.equal(equipoParaPermisos(undefined, 'eB'), undefined)
  })
  it('equipo_id para escribir: siempre el del jugador y nunca si es de otro equipo', () => {
    assert.equal(equipoParaEscritura('eA', false), 'eA')
    assert.equal(equipoParaEscritura('eA', true), undefined)
    assert.equal(equipoParaEscritura(undefined, false), undefined)
  })
})

describe('equiposDeLaBase', () => {
  const j = (id: string, eq: string | null, nombre: string, categoria: string | null = null) =>
    ({ id, equipo: { id: eq ?? '', nombre, categoria } }) as never

  it('lista los equipos sin repetir, sin el propio y ordenados', () => {
    const r = equiposDeLaBase(
      [j('1', 'B', 'Juvenil', 'Liga'), j('2', 'B', 'Juvenil', 'Liga'), j('3', 'A', 'Filial'), j('4', 'P', 'Mío')],
      'P',
    )
    assert.deepEqual(r.map((e) => e.id), ['A', 'B'])
    assert.equal(r[1].nombre, 'Juvenil · Liga')
  })
  it('sin base devuelve vacío', () => {
    assert.deepEqual(equiposDeLaBase(undefined, 'P'), [])
  })
})

describe('esConvocableParaEquipo', () => {
  it('sin lista (null/ausente) no restringe', () => {
    assert.equal(esConvocableParaEquipo({}, 'e1'), true)
    assert.equal(esConvocableParaEquipo({ convocable_para: null }, 'e1'), true)
  })
  it('con lista exige que incluya el equipo', () => {
    assert.equal(esConvocableParaEquipo({ convocable_para: ['e1', 'e2'] }, 'e2'), true)
    assert.equal(esConvocableParaEquipo({ convocable_para: ['e1'] }, 'e2'), false)
    assert.equal(esConvocableParaEquipo({ convocable_para: [] }, 'e1'), false)
  })
})

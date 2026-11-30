import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  MARGEN,
  POSICION_INICIAL,
  TAM_BOTON,
  UMBRAL_CLIC,
  acotarArrastre,
  agruparConversaciones,
  aPixeles,
  clamp,
  directoSinLeer,
  esClic,
  esquinaMasCercana,
  posicionGuardada,
  resolverSuelta,
  totalInsignia,
  type Viewport,
} from './hubPosicion.ts'
import { destinoHubDeUrl, esNotificacionDeLlamamiento } from './hubNavegacion.ts'

const V: Viewport = { ancho: 1000, alto: 800, superior: 0, inferior: 0 }
const MOVIL: Viewport = { ancho: 390, alto: 800, superior: 0, inferior: 80 }

describe('clamp', () => {
  it('acota y tolera rangos invertidos', () => {
    assert.equal(clamp(5, 0, 10), 5)
    assert.equal(clamp(-1, 0, 10), 0)
    assert.equal(clamp(11, 0, 10), 10)
    assert.equal(clamp(5, 10, 0), 10)
  })
})

describe('esquinaMasCercana', () => {
  it('elige la esquina del cuadrante', () => {
    assert.deepEqual(esquinaMasCercana(100, 100, V), { lado: 'izq', fy: 0 })
    assert.deepEqual(esquinaMasCercana(900, 100, V), { lado: 'der', fy: 0 })
    assert.deepEqual(esquinaMasCercana(100, 700, V), { lado: 'izq', fy: 1 })
    assert.deepEqual(esquinaMasCercana(900, 700, V), { lado: 'der', fy: 1 })
  })
})

describe('resolverSuelta', () => {
  it('pega al borde lateral más cercano conservando la altura', () => {
    const p = resolverSuelta(20, 100, V)
    assert.equal(p.lado, 'izq')
    assert.ok(p.fy > 0 && p.fy < 0.3)
    assert.equal(resolverSuelta(950, 100, V).lado, 'der')
  })

  it('en el 40% central empuja a la esquina más próxima', () => {
    assert.deepEqual(resolverSuelta(440, 340, V), { lado: 'izq', fy: 0 })
    assert.deepEqual(resolverSuelta(520, 420, V), { lado: 'der', fy: 1 })
  })

  it('fuera de pantalla queda acotado entre 0 y 1', () => {
    const p = resolverSuelta(-500, 5000, V)
    assert.equal(p.lado, 'izq')
    assert.equal(p.fy, 1)
    assert.equal(resolverSuelta(5000, -500, V).fy, 0)
  })
})

describe('aPixeles', () => {
  it('respeta márgenes y la bottom-nav en móvil', () => {
    const abajoDer = aPixeles({ lado: 'der', fy: 1 }, MOVIL)
    assert.equal(abajoDer.x, MOVIL.ancho - MARGEN - TAM_BOTON)
    assert.equal(abajoDer.y, MOVIL.alto - MOVIL.inferior - MARGEN - TAM_BOTON)
    const arribaIzq = aPixeles({ lado: 'izq', fy: 0 }, MOVIL)
    assert.deepEqual(arribaIzq, { x: MARGEN, y: MARGEN })
  })

  it('pantalla diminuta no produce posiciones negativas ni NaN', () => {
    const p = aPixeles({ lado: 'der', fy: 1 }, { ancho: 40, alto: 40, superior: 0, inferior: 0 })
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y))
    assert.ok(p.x >= MARGEN && p.y >= MARGEN)
  })
})

describe('acotarArrastre', () => {
  it('no deja salir el botón', () => {
    assert.deepEqual(acotarArrastre(-50, -50, V), { x: MARGEN, y: MARGEN })
    const max = acotarArrastre(5000, 5000, V)
    assert.equal(max.x, V.ancho - MARGEN - TAM_BOTON)
    assert.equal(max.y, V.alto - MARGEN - TAM_BOTON)
  })
})

describe('esClic', () => {
  it('menos de 6px es clic', () => {
    assert.equal(esClic(0, 0), true)
    assert.equal(esClic(3, 3), true)
    assert.equal(esClic(UMBRAL_CLIC, 0), false)
    assert.equal(esClic(10, 0), false)
  })
})

describe('posicionGuardada', () => {
  it('lee JSON válido y descarta lo raro', () => {
    assert.deepEqual(posicionGuardada('{"lado":"izq","fy":0.25}'), { lado: 'izq', fy: 0.25 })
    assert.deepEqual(posicionGuardada('{"lado":"izq","fy":9}'), { lado: 'izq', fy: 1 })
    assert.deepEqual(posicionGuardada(null), POSICION_INICIAL)
    assert.deepEqual(posicionGuardada('no es json'), POSICION_INICIAL)
    assert.deepEqual(posicionGuardada('{"lado":"arriba","fy":0}'), POSICION_INICIAL)
    assert.deepEqual(posicionGuardada({ lado: 'der', fy: NaN }), POSICION_INICIAL)
  })
})

describe('agruparConversaciones', () => {
  const canales = [
    { id: 'g', nombre: '#general', no_leidos: 2, ambito: 'general' },
    { id: 'a', nombre: '#avisos', no_leidos: 0, ambito: 'avisos' },
  ]
  const directos = [
    { id: 'd1', nombre: 'Ana', updated_at: '2026-01-01T10:00:00Z', conversacion_participantes: [{ usuario_id: 'yo', ultimo_leido: '2026-01-01T09:00:00Z' }] },
    { id: 'd2', nombre: null, updated_at: '2026-02-01T10:00:00Z', conversacion_participantes: [{ usuario_id: 'yo', ultimo_leido: '2026-02-01T10:00:00Z' }] },
  ]

  it('devuelve club, equipo y directos en ese orden con directos recientes primero', () => {
    const g = agruparConversaciones({ canales, equipoNombre: 'Juvenil A', directos, yoId: 'yo' })
    assert.deepEqual(g.map((x) => x.grupo), ['club', 'equipo', 'directo'])
    assert.deepEqual(g[2].items.map((i) => i.id), ['d2', 'd1'])
    assert.equal(g[2].items[0].nombre, 'Conversación')
    assert.equal(g[1].items[0].origen, 'tablero')
  })

  it('omite los grupos vacíos', () => {
    const g = agruparConversaciones({ canales: [], equipoNombre: null, directos: [], yoId: 'yo' })
    assert.deepEqual(g, [])
    const soloClub = agruparConversaciones({ canales, equipoNombre: null, directos: [], yoId: 'yo' })
    assert.deepEqual(soloClub.map((x) => x.grupo), ['club'])
  })

  it('marca sin leer los directos con actividad posterior a mi lectura', () => {
    assert.equal(directoSinLeer(directos[0], 'yo'), true)
    assert.equal(directoSinLeer(directos[1], 'yo'), false)
    assert.equal(directoSinLeer({ id: 'x', updated_at: '2026-01-01T00:00:00Z' }, 'yo'), false)
    assert.equal(
      directoSinLeer({ id: 'x', updated_at: '2026-01-01T00:00:00Z', conversacion_participantes: [{ usuario_id: 'yo', ultimo_leido: null }] }, 'yo'),
      true,
    )
  })
})

describe('totalInsignia', () => {
  it('suma mensajes y llamamientos sin negativos', () => {
    assert.equal(totalInsignia(2, 3), 5)
    assert.equal(totalInsignia(-1, 3), 3)
    assert.equal(totalInsignia(0, 0), 0)
  })
})

describe('destinoHubDeUrl', () => {
  it('traduce los enlaces antiguos al hub', () => {
    assert.deepEqual(destinoHubDeUrl('/llamamientos?id=abc'), { tab: 'llamamientos', llamamientoId: 'abc' })
    assert.deepEqual(destinoHubDeUrl('/llamamientos?id=abc&hilo=1'), { tab: 'llamamientos', llamamientoId: 'abc', hilo: true })
    assert.deepEqual(destinoHubDeUrl('/llamamientos'), { tab: 'llamamientos' })
    assert.deepEqual(destinoHubDeUrl('/comunicacion?c=xyz'), { tab: 'mensajes', conversacionId: 'xyz' })
    assert.deepEqual(destinoHubDeUrl('/comunicacion/'), { tab: 'mensajes' })
  })

  it('ignora otras rutas', () => {
    assert.equal(destinoHubDeUrl('/plantilla'), null)
    assert.equal(destinoHubDeUrl('/llamamientos-x'), null)
    assert.equal(destinoHubDeUrl(null), null)
    assert.equal(destinoHubDeUrl('https://x.com/llamamientos'), null)
  })
})

describe('esNotificacionDeLlamamiento', () => {
  it('por entidad o por url', () => {
    assert.equal(esNotificacionDeLlamamiento({ entidad_tipo: 'llamamiento_jugador' }), true)
    assert.equal(esNotificacionDeLlamamiento({ url: '/llamamientos?id=1' }), true)
    assert.equal(esNotificacionDeLlamamiento({ entidad_tipo: 'sesion', url: '/sesiones/1' }), false)
  })
})

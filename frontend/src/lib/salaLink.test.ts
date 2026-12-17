import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  acceptSeq,
  dropPendingByKey,
  nextFrameSlow,
  parseIceServers,
  salaSeqGroup,
  newSalaSid,
  type SalaSeqTracker,
  pushPending,
  shouldRetryNow,
  smoothRtt,
  SALA_PENDING_MAX,
  orderVideoCodecs,
  reconnectDelay,
  salaLinkLabel,
  salaSendTargets,
  salaSocketMode,
  sameSalaCode,
  shouldApplySeq,
  wrapSalaEnvelope,
  SALA_DC_BUFFER_LIMIT,
  SALA_RECONNECT_MAX_MS,
} from './salaLink.ts'
import { trainingHubSalaGuestUrl } from './wsUrl.ts'

describe('sala link helpers', () => {
  it('applies a newer seq and ignores an older one so a delayed tap cannot rewind the TV', () => {
    assert.equal(shouldApplySeq(0, 1), true)
    assert.equal(shouldApplySeq(4, 5), true)
    assert.equal(shouldApplySeq(5, 5), false)
    assert.equal(shouldApplySeq(5, 3), false)
    assert.equal(shouldApplySeq(5, undefined), true)
  })

  it('backs off reconnects without waiting forever', () => {
    assert.equal(reconnectDelay(0), 400)
    assert.ok(reconnectDelay(3) > reconnectDelay(1))
    assert.equal(reconnectDelay(20), SALA_RECONNECT_MAX_MS)
  })

  it('puts H.264 first so the tablet can decode the computer video', () => {
    const ordered = orderVideoCodecs([
      { mimeType: 'video/VP8' },
      { mimeType: 'video/H264' },
      { mimeType: 'video/VP9' },
    ])
    assert.deepEqual(ordered.map((codec) => codec.mimeType), ['video/H264', 'video/VP8', 'video/VP9'])
  })

  it('labels the transport the coach sees', () => {
    assert.equal(salaLinkLabel('offline'), 'reconectando…')
    assert.equal(salaLinkLabel('cloud'), 'en vivo')
    assert.equal(salaLinkLabel('direct'), 'enlace directo')
  })

  it('wraps control envelopes with the sala code', () => {
    const env = wrapSalaEnvelope('sala_sync', 'ab12cd', 'tablet', { slide: 2, seq: 9 })
    assert.equal(env.type, 'sala_sync')
    assert.equal(env.session_code, 'AB12CD')
    assert.equal(env.role, 'tablet')
    assert.equal(env.slide, 2)
    assert.equal(env.seq, 9)
  })

  it('keeps the tablet on the QR guest socket even when a login is already stored', () => {
    assert.equal(salaSocketMode({
      role: 'tablet',
      accessToken: 'expired-jwt',
      equipoId: 'equipo-1',
      code: 'AB12CD',
    }), 'guest')
    assert.equal(salaSocketMode({
      role: 'tablet',
      accessToken: 'jwt',
      code: 'AB12CD',
    }), 'guest')
    assert.equal(salaSocketMode({ role: 'tablet', code: '' }), 'off')
  })

  it('lets the computer fall back to the sala code when the team is not ready', () => {
    assert.equal(salaSocketMode({
      role: 'host',
      accessToken: 'jwt',
      equipoId: 'equipo-1',
      code: 'AB12CD',
    }), 'jwt')
    assert.equal(salaSocketMode({
      role: 'host',
      accessToken: 'jwt',
      code: 'AB12CD',
    }), 'guest')
    assert.equal(salaSocketMode({
      role: 'host',
      guestPass: 'pase',
      accessToken: 'jwt',
      equipoId: 'equipo-1',
      code: 'AB12CD',
    }), 'guest')
    assert.equal(sameSalaCode('ab12cd', 'AB12CD'), true)
    assert.equal(sameSalaCode('OTRA', 'AB12CD'), false)
    assert.equal(sameSalaCode('', 'AB12CD'), true)
  })

  it('sends a reliable slide on the direct link and the cloud socket', () => {
    assert.deepEqual(salaSendTargets({
      reliable: true,
      dcOpen: true,
      dcBuffered: 0,
      wsOpen: true,
    }), ['dc', 'ws'])
  })

  it('skips a direct link that is open but stuck on mobile data', () => {
    assert.deepEqual(salaSendTargets({
      reliable: true,
      dcOpen: true,
      dcBuffered: SALA_DC_BUFFER_LIMIT,
      wsOpen: true,
    }), ['ws'])
    assert.deepEqual(salaSendTargets({
      reliable: true,
      dcOpen: true,
      dcBuffered: SALA_DC_BUFFER_LIMIT,
      wsOpen: false,
    }), ['dc'])
  })

  it('keeps playhead ticks on one healthy channel', () => {
    assert.deepEqual(salaSendTargets({
      reliable: false,
      dcOpen: true,
      dcBuffered: 0,
      wsOpen: true,
    }), ['dc'])
    assert.deepEqual(salaSendTargets({
      reliable: false,
      dcOpen: true,
      dcBuffered: SALA_DC_BUFFER_LIMIT + 1,
      wsOpen: true,
    }), ['ws'])
    assert.deepEqual(salaSendTargets({
      reliable: true,
      dcOpen: false,
      dcBuffered: 0,
      wsOpen: false,
    }), [])
  })

  it('opens the sala websocket with the QR code and without a user token', () => {
    const url = trainingHubSalaGuestUrl('ab12cd', null, 'https://api.example.com/v1')
    assert.equal(url, 'wss://api.example.com/v1/ws?token=sala%3AAB12CD')
  })
})


describe('sala link: control fiable aunque la red falle', () => {
  it('tras recargar la tablet (otro sid, cuenta desde 1) el ordenador aplica sus órdenes', () => {
    const t: SalaSeqTracker = new Map()
    assert.equal(acceptSeq(t, 'viejo', 57, 'reproduccion'), true)
    // Antes: seq 1 <= 57 se descartaba y se confirmaba: la pausa se perdía en silencio.
    assert.equal(acceptSeq(t, 'nuevo', 1, 'reproduccion'), true)
    assert.equal(acceptSeq(t, 'nuevo', 2, 'reproduccion'), true)
  })

  it('un repetido no se aplica dos veces', () => {
    const t: SalaSeqTracker = new Map()
    assert.equal(acceptSeq(t, 'a', 5), true)
    assert.equal(acceptSeq(t, 'a', 5), false)
    assert.equal(acceptSeq(t, 'a', undefined), true)
  })

  it('una orden de estado vieja que llega tarde no deshace la nueva, pero un fotograma sí se aplica', () => {
    const t: SalaSeqTracker = new Map()
    assert.equal(acceptSeq(t, 'a', 2, 'reproduccion'), true) // play, llegó primero
    assert.equal(acceptSeq(t, 'a', 1, 'reproduccion'), false) // pausa anterior, retrasada: gana la última
    assert.equal(acceptSeq(t, 'a', 3), true) // fotograma sin grupo: no lo tapa nada
    assert.equal(acceptSeq(t, 'a', 0), true) // salto retrasado: acumulativo, se aplica
  })

  it('cada tipo de mensaje cae en su grupo', () => {
    assert.equal(salaSeqGroup({ action: 'play' }), 'reproduccion')
    assert.equal(salaSeqGroup({ action: 'pause' }), 'reproduccion')
    assert.equal(salaSeqGroup({ action: 'select' }), 'diapositiva')
    assert.equal(salaSeqGroup({ action: 'frame' }), undefined)
    assert.equal(salaSeqGroup({ action: 'jog' }), undefined)
    assert.equal(salaSeqGroup({ type: 'sala_sync' }), 'estado')
    // El show lleva la lista de diapositivas: si se pierde, el reintento no puede tirarse por «llegó tarde».
    assert.equal(salaSeqGroup({ type: 'sala_sync', show: { slides: [] } }), undefined)
    const t: SalaSeqTracker = new Map()
    assert.equal(acceptSeq(t, 'h', 6, salaSeqGroup({ type: 'sala_sync' })), true) // diapositiva
    assert.equal(acceptSeq(t, 'h', 5, salaSeqGroup({ type: 'sala_sync', show: {} })), true) // show reintentado
  })

  it('el sid es distinto en cada enlace', () => {
    assert.notEqual(newSalaSid(), newSalaSid())
    assert.match(newSalaSid(), /^[0-9a-f]{12}$/)
  })

  it('las órdenes sin confirmar se guardan por separado y la cola tiene tope', () => {
    const pending = new Map<number, string>()
    for (let i = 1; i <= SALA_PENDING_MAX + 5; i += 1) pushPending(pending, i, `o${i}`)
    assert.equal(pending.size, SALA_PENDING_MAX)
    assert.equal(pending.has(1), false)
    assert.equal(pending.has(SALA_PENDING_MAX + 5), true)
  })

  it('reintenta rápido y luego espaciado', () => {
    assert.equal(shouldRetryNow(0, 3), true)
    assert.equal(shouldRetryNow(11, 3), true)
    assert.equal(shouldRetryNow(12, 3), false)
    assert.equal(shouldRetryNow(40, 8), true)
  })

  it('el retraso se suaviza y se muestra', () => {
    assert.equal(smoothRtt(null, 100), 100)
    assert.equal(Math.round(smoothRtt(100, 400)), 190)
    assert.equal(smoothRtt(100, -5), 100)
    assert.equal(salaLinkLabel('cloud', 143.4), 'en vivo · 143 ms')
    assert.equal(salaLinkLabel('direct', null), 'enlace directo')
    assert.equal(salaLinkLabel('offline', 50), 'reconectando…')
  })

  it('simulación: con un enlace que pierde el 60 % no se pierde ni se duplica ninguna orden, ni recargando', () => {
    let seed = 42
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      return seed / 4294967296
    }
    const llega = () => rnd() > 0.6

    type Msg = { sid: string; seq: number; accion: string }
    const enviar = (acciones: string[], sid: string, tracker: SalaSeqTracker, aplicadas: string[]) => {
      const pending = new Map<number, { msg: Msg; tries: number }>()
      acciones.forEach((accion, i) => pushPending(pending, i + 1, { msg: { sid, seq: i + 1, accion }, tries: 0 }))
      let ciclo = 0
      while (pending.size > 0 && ciclo < 3000) {
        ciclo += 1
        pending.forEach((p, k) => {
          if (!shouldRetryNow(p.tries, ciclo)) return
          p.tries += 1
          if (!llega()) return
          const grupo = salaSeqGroup({ action: p.msg.accion })
          if (acceptSeq(tracker, p.msg.sid, p.msg.seq, grupo)) aplicadas.push(p.msg.accion)
          if (llega()) pending.delete(k) // el ack también puede perderse: se reintenta y el repetido se ignora
        })
      }
      assert.equal(pending.size, 0, 'quedaron órdenes sin confirmar')
    }

    // Órdenes acumulativas (fotograma/salto): todas, una sola vez, aunque se recargue la tablet.
    const tracker: SalaSeqTracker = new Map()
    const aplicadas: string[] = []
    enviar(['frame', 'jog', 'frame'], 'tablet-1', tracker, aplicadas)
    enviar(['jog', 'frame'], 'tablet-2', tracker, aplicadas) // recarga: otro sid, vuelve a contar desde 1
    assert.deepEqual([...aplicadas].sort(), ['frame', 'frame', 'frame', 'jog', 'jog'])

    // Play/pausa: la última orden de la tablet manda, pase lo que pase por el camino.
    for (let ronda = 0; ronda < 30; ronda += 1) {
      const t: SalaSeqTracker = new Map()
      const ap: string[] = []
      enviar(['pause', 'play', 'pause'], `r${ronda}`, t, ap)
      assert.equal(ap[ap.length - 1], 'pause', `ronda ${ronda}: acabó en ${ap.join(',')}`)
    }
  })
})

describe('sala link: dibujos y fotogramas con enlace justo', () => {
  it('los dibujos tienen su propia cola y no los tapa un empuje de estado', () => {
    assert.equal(salaSeqGroup({ type: 'sala_sync', overlay: [{ id: 1 }], t: null, paused: null }), 'overlay')
    assert.equal(salaSeqGroup({ type: 'sala_sync', overlay: [], t: 0, paused: true }), 'estado')
    const t: SalaSeqTracker = new Map()
    assert.equal(acceptSeq(t, 'h', 20, 'estado'), true) // empuje de estado, llegó antes
    assert.equal(acceptSeq(t, 'h', 19, 'overlay'), true) // dibujo reintentado: no es «más viejo» que un estado
    assert.equal(acceptSeq(t, 'h', 18, 'overlay'), false) // dibujo anterior retrasado: gana el último
  })

  it('solo se reintenta la última versión de los dibujos', () => {
    const pending = new Map<number, { key?: string }>()
    pending.set(1, { key: 'overlay' })
    pending.set(2, {})
    pending.set(3, { key: 'overlay' })
    dropPendingByKey(pending, 'overlay')
    assert.deepEqual([...pending.keys()], [2])
  })

  it('el ritmo de fotogramas se frena con el enlace saturado y se recupera', () => {
    let slow = 0
    slow = nextFrameSlow(slow, false)
    assert.equal(slow, 300)
    slow = nextFrameSlow(slow, false)
    assert.equal(slow, 480)
    for (let i = 0; i < 20; i += 1) slow = nextFrameSlow(slow, false)
    assert.equal(slow, 2000)
    for (let i = 0; i < 25; i += 1) slow = nextFrameSlow(slow, true)
    assert.equal(slow, 0)
  })
})

describe('sala link: servidores ICE', () => {
  it('acepta stun/turn bien formados y descarta lo raro', () => {
    const out = parseIceServers([
      { urls: ['stun:a:3478'] },
      { urls: 'turn:b:3478?transport=udp', username: 'u', credential: 'c' },
      { urls: ['javascript:alert(1)'] },
      { urls: [] },
      { urls: ['turns:c:443', 5] },
      null,
      'x',
    ])
    assert.equal(out.length, 2)
    assert.deepEqual(out[1], { urls: ['turn:b:3478?transport=udp'], username: 'u', credential: 'c' })
  })

  it('una respuesta que no es lista da vacío (se queda el STUN de siempre)', () => {
    assert.deepEqual(parseIceServers(undefined), [])
    assert.deepEqual(parseIceServers({ urls: 'stun:a' }), [])
  })
})

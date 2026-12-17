'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { trainingHubSalaGuestUrl, trainingHubWsUrl } from '@/lib/wsUrl'
import {
  SALA_ICE_SERVERS,
  SALA_FRAME_BUFFER_LIMIT,
  SALA_PENDING_TTL_MS,
  SALA_PING_MS,
  SALA_VIDEO_MAX_BITRATE,
  SALA_RETRY_MS,
  acceptSeq,
  dropPendingByKey,
  newSalaSid,
  orderVideoCodecs,
  parseIceServers,
  pushPending,
  reconnectDelay,
  salaSendTargets,
  salaSocketMode,
  sameSalaCode,
  salaSeqGroup,
  shouldRetryNow,
  smoothRtt,
  wrapSalaEnvelope,
  type SalaLinkStatus,
  type SalaSeqTracker,
} from '@/lib/salaLink'

function attachSendOnlyVideo(pc: RTCPeerConnection, track: MediaStreamTrack, stream: MediaStream) {
  const transceiver = pc.addTransceiver(track, { direction: 'sendonly', streams: [stream] })
  const caps = typeof RTCRtpSender !== 'undefined' ? RTCRtpSender.getCapabilities?.('video') : null
  if (!caps || typeof transceiver.setCodecPreferences !== 'function') return
  try {
    transceiver.setCodecPreferences(orderVideoCodecs(caps.codecs))
  } catch {
    /* el navegador se queda con su orden */
  }
}

type SignalMsg = {
  kind: 'offer' | 'answer' | 'ice'
  sdp?: string
  candidate?: RTCIceCandidateInit
}

interface UseSalaLinkParams {
  code: string
  role: 'host' | 'tablet'
  accessToken: string | null | undefined
  equipoId: string | undefined
  onMessage: (msg: Record<string, unknown>) => void
  onPeerJoined?: (peers: number) => void
  onSyncRequest?: () => void
  disabled?: boolean
  /** Sala de vídeo: ordenador y tablet entran con el pase del QR, sin equipo ni fila en revisión. */
  guestPass?: string | null
  /** Ordenador: el vídeo local que hay que mandar a la tablet. */
  getLocalStream?: () => MediaStream | null
  /** Tablet: llega la imagen del ordenador. */
  onRemoteStream?: (stream: MediaStream) => void
  /** Ordenador: la tablet avisa de si le llega el vídeo directo (y se mueve). */
  onVideoOk?: (ok: boolean) => void
}

export function useSalaLink({
  code,
  role,
  accessToken,
  equipoId,
  onMessage,
  onPeerJoined,
  onSyncRequest,
  disabled = false,
  guestPass,
  getLocalStream,
  onRemoteStream,
  onVideoOk,
}: UseSalaLinkParams) {
  const [status, setStatus] = useState<SalaLinkStatus>('offline')
  const [jwtRejected, setJwtRejected] = useState(false)
  const statusRef = useRef<SalaLinkStatus>('offline')
  const wsRef = useRef<WebSocket | null>(null)
  const pcRef = useRef<RTCPeerConnection | null>(null)
  const dcRef = useRef<RTCDataChannel | null>(null)
  const iceQueueRef = useRef<RTCIceCandidateInit[]>([])
  const seqRef = useRef(0)
  const lastRemoteSeqRef = useRef<SalaSeqTracker>(new Map())
  const iceServersRef = useRef<RTCIceServer[]>(SALA_ICE_SERVERS)
  const sidRef = useRef<string>('')
  if (!sidRef.current) sidRef.current = newSalaSid()
  const pendingRef = useRef<Map<number, { envelope: Record<string, unknown>; tries: number; at: number; key?: string }>>(new Map())
  const [rttMs, setRttMs] = useState<number | null>(null)
  const rttRef = useRef<number | null>(null)
  const unmountedRef = useRef(false)
  const attemptRef = useRef(0)
  const reconnectTimer = useRef<number | null>(null)
  const retryTimer = useRef<number | null>(null)
  const pingTimer = useRef<number | null>(null)
  const offeringRef = useRef(false)
  const videoPendingRef = useRef(false)
  const offerRestartsRef = useRef(0)
  const publishLocalVideoRef = useRef<() => Promise<void>>(async () => {})
  const startOfferRef = useRef<() => Promise<void>>(async () => {})
  const incomingRef = useRef<(msg: Record<string, unknown>, viaDc: boolean) => void>(() => {})
  const codeRef = useRef(code)
  codeRef.current = code
  const roleRef = useRef(role)
  roleRef.current = role

  const onMessageRef = useRef(onMessage)
  onMessageRef.current = onMessage
  const onPeerJoinedRef = useRef(onPeerJoined)
  onPeerJoinedRef.current = onPeerJoined
  const onSyncRequestRef = useRef(onSyncRequest)
  onSyncRequestRef.current = onSyncRequest
  const getLocalStreamRef = useRef(getLocalStream)
  getLocalStreamRef.current = getLocalStream
  const guestPassRef = useRef(guestPass)
  guestPassRef.current = guestPass
  const onRemoteStreamRef = useRef(onRemoteStream)
  onRemoteStreamRef.current = onRemoteStream
  const onVideoOkRef = useRef(onVideoOk)
  onVideoOkRef.current = onVideoOk
  const [videoFlowing, setVideoFlowing] = useState(false)

  const setLinkStatus = useCallback((next: SalaLinkStatus) => {
    statusRef.current = next
    setStatus(next)
  }, [])

  const teardownRtc = useCallback(() => {
    iceQueueRef.current = []
    try { dcRef.current?.close() } catch { /* ignore */ }
    try { pcRef.current?.close() } catch { /* ignore */ }
    dcRef.current = null
    pcRef.current = null
  }, [])

  const transmit = useCallback((envelope: Record<string, unknown>, reliable = false): boolean => {
    const raw = JSON.stringify(envelope)
    const dc = dcRef.current
    const ws = wsRef.current
    const targets = salaSendTargets({
      reliable,
      dcOpen: !!dc && dc.readyState === 'open',
      dcBuffered: dc?.bufferedAmount ?? 0,
      wsOpen: !!ws && ws.readyState === WebSocket.OPEN,
    })
    let sent = false
    for (const target of targets) {
      try {
        if (target === 'dc') dc?.send(raw)
        else ws?.send(raw)
        sent = true
      } catch {
        /* el otro canal sigue */
      }
    }
    return sent
  }, [])

  const flushPending = useCallback((tick = 0) => {
    const now = Date.now()
    pendingRef.current.forEach((pending, seq) => {
      if (now - pending.at > SALA_PENDING_TTL_MS) {
        pendingRef.current.delete(seq)
        return
      }
      if (!shouldRetryNow(pending.tries, tick)) return
      pending.tries += 1
      transmit(pending.envelope, true)
    })
  }, [transmit])

  const send = useCallback((
    payload: Record<string, unknown>,
    opts?: { reliable?: boolean; replaceKey?: string },
  ) => {
    if (disabled) return
    const reliable = opts?.reliable === true
    const extra: Record<string, unknown> = { ...payload, sid: sidRef.current }
    if (reliable) {
      seqRef.current += 1
      extra.seq = seqRef.current
    }
    const envelope = wrapSalaEnvelope('sala_sync', codeRef.current, roleRef.current, extra)
    // Cada orden espera su propia confirmación: una nueva ya no pisa a la anterior sin confirmar.
    if (reliable) {
      // Una versión nueva sustituye a la anterior sin confirmar de su clase (p. ej. dibujos): solo vale la última.
      if (opts?.replaceKey) dropPendingByKey(pendingRef.current, opts.replaceKey)
      pushPending(pendingRef.current, seqRef.current, { envelope, tries: 0, at: Date.now(), key: opts?.replaceKey })
    }
    transmit(envelope, reliable)
  }, [disabled, transmit])

  const requestSync = useCallback(() => {
    if (disabled) return
    transmit(wrapSalaEnvelope('sala_sync_request', codeRef.current, roleRef.current, {}), true)
  }, [disabled, transmit])

  /** Devuelve false si el fotograma se descartó (sin enlace o cola de salida llena). */
  const sendFrame = useCallback((jpeg: string, t: number, slide: number): boolean => {
    if (disabled || !jpeg) return false
    const ws = wsRef.current
    if (ws?.readyState !== WebSocket.OPEN) return false
    // Si el último fotograma aún no ha salido, otro solo lo retrasaría (y a las órdenes que van detrás).
    if (ws.bufferedAmount > SALA_FRAME_BUFFER_LIMIT) return false
    ws.send(JSON.stringify({
      type: 'sala_frame',
      session_code: codeRef.current.trim().toUpperCase(),
      role: roleRef.current,
      jpeg,
      t,
      slide,
    }))
    return true
  }, [disabled])

  const sendVideoOk = useCallback((ok: boolean) => {
    if (disabled) return
    transmit(wrapSalaEnvelope('sala_video', codeRef.current, roleRef.current, { ok }), false)
  }, [disabled, transmit])

  const sendSignal = useCallback((signal: SignalMsg) => {
    const ws = wsRef.current
    if (ws?.readyState !== WebSocket.OPEN) return
    ws.send(JSON.stringify({
      type: 'sala_signal',
      session_code: codeRef.current.trim().toUpperCase(),
      role: roleRef.current,
      signal,
    }))
  }, [])

  const bindChannel = useCallback((dc: RTCDataChannel) => {
    dcRef.current = dc
    dc.onopen = () => {
      setLinkStatus('direct')
      flushPending()
    }
    dc.onclose = () => {
      if (dcRef.current === dc) {
        dcRef.current = null
        if (statusRef.current === 'direct') {
          setLinkStatus(wsRef.current?.readyState === WebSocket.OPEN ? 'cloud' : 'offline')
        }
      }
    }
    dc.onmessage = (event) => {
      try {
        incomingRef.current(JSON.parse(String(event.data)), true)
      } catch {
        /* ignore */
      }
    }
  }, [flushPending, setLinkStatus])

  const bindPeer = useCallback((pc: RTCPeerConnection) => {
    pcRef.current = pc
    pc.onicecandidate = (event) => {
      if (event.candidate) sendSignal({ kind: 'ice', candidate: event.candidate.toJSON() })
    }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') {
        if (pcRef.current !== pc || offerRestartsRef.current >= 3) return
        offerRestartsRef.current += 1
        offeringRef.current = false
        teardownRtc()
        window.setTimeout(() => { void startOfferRef.current() }, 600)
        return
      }
      if (pc.connectionState === 'closed') {
        if (pcRef.current === pc) {
          offeringRef.current = false
          teardownRtc()
          if (statusRef.current === 'direct') {
            setLinkStatus(wsRef.current?.readyState === WebSocket.OPEN ? 'cloud' : 'offline')
          }
        }
      }
    }
    pc.onsignalingstatechange = () => {
      if (pc.signalingState === 'stable' && videoPendingRef.current) {
        void publishLocalVideoRef.current()
      }
    }
    pc.ondatachannel = (event) => bindChannel(event.channel)
    pc.ontrack = (event) => {
      const stream = event.streams[0] ?? (event.track ? new MediaStream([event.track]) : null)
      if (!stream) return
      const deliver = () => onRemoteStreamRef.current?.(new MediaStream(stream.getVideoTracks()))
      deliver()
      const track = stream.getVideoTracks()[0]
      if (track) track.onunmute = deliver
    }
  }, [bindChannel, sendSignal, setLinkStatus, teardownRtc])

  const startOffer = useCallback(async () => {
    if (roleRef.current !== 'host' || typeof RTCPeerConnection === 'undefined') return
    if (offeringRef.current && pcRef.current) return
    offeringRef.current = true
    teardownRtc()
    try {
      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current })
      bindPeer(pc)
      const local = getLocalStreamRef.current?.()
      const videoTrack = local?.getVideoTracks().find((track) => track.readyState === 'live')
      if (local && videoTrack) attachSendOnlyVideo(pc, videoTrack, local)
      else videoPendingRef.current = true
      const dc = pc.createDataChannel('sala', { ordered: true })
      bindChannel(dc)
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      sendSignal({ kind: 'offer', sdp: pc.localDescription?.sdp })
    } catch {
      offeringRef.current = false
      teardownRtc()
    }
  }, [bindChannel, bindPeer, sendSignal, teardownRtc])
  startOfferRef.current = startOffer

  const publishLocalVideo = useCallback(async () => {
    if (roleRef.current !== 'host') return
    const pc = pcRef.current
    const local = getLocalStreamRef.current?.()
    const track = local?.getVideoTracks().find((item) => item.readyState === 'live')
    if (!pc || !local || !track) {
      videoPendingRef.current = true
      return
    }
    if (pc.signalingState !== 'stable') {
      videoPendingRef.current = true
      return
    }
    const sender = pc.getSenders().find((item) => item.track?.kind === 'video')
    if (sender) {
      videoPendingRef.current = false
      if (sender.track !== track) {
        try { await sender.replaceTrack(track) } catch { /* ignore */ }
      }
      return
    }
    videoPendingRef.current = false
    try {
      attachSendOnlyVideo(pc, track, local)
      offeringRef.current = true
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      sendSignal({ kind: 'offer', sdp: pc.localDescription?.sdp })
    } catch {
      offeringRef.current = false
      videoPendingRef.current = true
    }
  }, [sendSignal])
  publishLocalVideoRef.current = publishLocalVideo

  const handleSignal = useCallback(async (signal: SignalMsg | undefined) => {
    if (!signal || typeof RTCPeerConnection === 'undefined') return
    try {
      if (signal.kind === 'offer' && roleRef.current === 'tablet' && signal.sdp) {
        teardownRtc()
        const pc = new RTCPeerConnection({ iceServers: iceServersRef.current })
        bindPeer(pc)
        await pc.setRemoteDescription({ type: 'offer', sdp: signal.sdp })
        const queued = iceQueueRef.current
        iceQueueRef.current = []
        for (const c of queued) {
          try { await pc.addIceCandidate(c) } catch { /* ignore */ }
        }
        const answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)
        sendSignal({ kind: 'answer', sdp: pc.localDescription?.sdp })
        return
      }
      if (signal.kind === 'answer' && roleRef.current === 'host' && signal.sdp && pcRef.current) {
        await pcRef.current.setRemoteDescription({ type: 'answer', sdp: signal.sdp })
        const queued = iceQueueRef.current
        iceQueueRef.current = []
        for (const c of queued) {
          try { await pcRef.current.addIceCandidate(c) } catch { /* ignore */ }
        }
        offeringRef.current = false
        offerRestartsRef.current = 0
        // Tope de bitrate: el vídeo no debe comerse todo el hotspot ni dejar las órdenes esperando.
        pcRef.current.getSenders().forEach((sender) => {
          if (sender.track?.kind !== 'video') return
          try {
            const params = sender.getParameters()
            if (!params.encodings || params.encodings.length === 0) return
            params.encodings[0].maxBitrate = SALA_VIDEO_MAX_BITRATE
            void sender.setParameters(params).catch(() => {})
          } catch {
            /* el navegador se queda con su ajuste */
          }
        })
        void publishLocalVideoRef.current()
        return
      }
      if (signal.kind === 'ice' && signal.candidate) {
        const pc = pcRef.current
        if (!pc || !pc.remoteDescription) {
          iceQueueRef.current.push(signal.candidate)
          return
        }
        try { await pc.addIceCandidate(signal.candidate) } catch { /* ignore */ }
      }
    } catch {
      /* ignore negotiation glitches on flaky 5G */
    }
  }, [bindPeer, sendSignal, teardownRtc])

  incomingRef.current = (msg, viaDc) => {
    const msgCode = typeof msg.session_code === 'string' ? msg.session_code : ''
    if (!sameSalaCode(msgCode, codeRef.current)) return
    // El servidor puede devolver al emisor su propio mensaje al reconectar: no se aplica.
    if (typeof msg.sid === 'string' && msg.sid === sidRef.current) return

    if (msg.type === 'sala_joined') {
      const peers = typeof msg.peers === 'number' ? msg.peers : 0
      if (peers > 1) {
        onPeerJoinedRef.current?.(peers)
        if (dcRef.current?.readyState !== 'open') void startOffer()
      }
      return
    }
    if (msg.type === 'sala_peer_joined') {
      const peers = typeof msg.peers === 'number' ? msg.peers : 1
      onPeerJoinedRef.current?.(peers)
      if (dcRef.current?.readyState !== 'open') void startOffer()
      return
    }
    if (msg.type === 'sala_ice') {
      const servers = parseIceServers(msg.iceServers)
      if (servers.length === 0) return
      iceServersRef.current = servers
      // Si la conexión directa aún no se ha establecido, se reintenta ya con TURN.
      const pc = pcRef.current
      if (pc && pc.connectionState !== 'connected') {
        try {
          pc.setConfiguration({ ...pc.getConfiguration(), iceServers: servers })
          if (roleRef.current === 'host') pc.restartIce()
        } catch {
          /* se usará en la próxima conexión */
        }
      }
      return
    }
    if (msg.type === 'sala_video') {
      onVideoOkRef.current?.(msg.ok === true)
      return
    }
    if (msg.type === 'sala_sync_request') {
      onPeerJoinedRef.current?.(typeof msg.peers === 'number' ? msg.peers : 2)
      onSyncRequestRef.current?.()
      return
    }
    if (msg.type === 'sala_signal') {
      void handleSignal(msg.signal as SignalMsg | undefined)
      return
    }
    if (msg.type === 'sala_frame') {
      onMessageRef.current(msg)
      return
    }
    if (msg.type === 'sala_sync_ack') {
      const seq = msg.seq
      if (typeof seq === 'number') pendingRef.current.delete(seq)
      return
    }
    if (msg.type !== 'sala_sync') return

    const seq = typeof msg.seq === 'number' ? msg.seq : undefined
    const sid = typeof msg.sid === 'string' ? msg.sid : undefined
    // Repetido o más viejo del mismo emisor: se confirma (ya lo teníamos) y no se vuelve a aplicar.
    const apply = acceptSeq(lastRemoteSeqRef.current, sid, seq, salaSeqGroup(msg))
    if (typeof seq === 'number') ackSeq(seq, viaDc)
    if (apply) onMessageRef.current(msg)
  }

  function ackSeq(seq: unknown, _viaDc: boolean) {
    if (typeof seq !== 'number') return
    const envelope = wrapSalaEnvelope('sala_sync_ack', codeRef.current, roleRef.current, { seq })
    const dc = dcRef.current
    const ws = wsRef.current
    const targets = salaSendTargets({
      reliable: true,
      dcOpen: !!dc && dc.readyState === 'open',
      dcBuffered: dc?.bufferedAmount ?? 0,
      wsOpen: !!ws && ws.readyState === WebSocket.OPEN,
    })
    const raw = JSON.stringify(envelope)
    for (const target of targets) {
      try {
        if (target === 'dc') dc?.send(raw)
        else ws?.send(raw)
      } catch {
        /* el otro canal confirma */
      }
    }
  }

  // Tablet: ¿llegan fotogramas de verdad? Una pista «viva» puede estar congelada con mala red.
  useEffect(() => {
    if (role !== 'tablet' || disabled) return
    let last = -1
    let lastAdvance = 0
    const timer = window.setInterval(async () => {
      const pc = pcRef.current
      if (!pc) {
        setVideoFlowing(false)
        return
      }
      try {
        const stats = await pc.getStats()
        let decoded = -1
        stats.forEach((report) => {
          if (report.type === 'inbound-rtp' && (report.kind === 'video' || report.mediaType === 'video')) {
            if (typeof report.framesDecoded === 'number') decoded = report.framesDecoded
          }
        })
        const now = Date.now()
        if (decoded > last) lastAdvance = now
        last = decoded
        setVideoFlowing(decoded >= 0 && now - lastAdvance < 3500)
      } catch {
        setVideoFlowing(false)
      }
    }, 2000)
    return () => window.clearInterval(timer)
  }, [role, disabled])

  const socketMode = salaSocketMode({
    role,
    accessToken: jwtRejected ? null : accessToken,
    equipoId,
    guestPass,
    code,
  })
  const socketUrl = socketMode === 'jwt'
    ? trainingHubWsUrl(accessToken as string, equipoId as string)
    : socketMode === 'guest'
      ? trainingHubSalaGuestUrl(code, guestPass)
      : ''

  useEffect(() => {
    unmountedRef.current = false
    if (disabled || !socketUrl) return

    const connect = () => {
      if (unmountedRef.current) return
      const ws = new WebSocket(socketUrl)
      wsRef.current = ws
      ws.onopen = () => {
        attemptRef.current = 0
        setLinkStatus(dcRef.current?.readyState === 'open' ? 'direct' : 'cloud')
        ws.send(JSON.stringify({
          type: 'sala_join',
          session_code: codeRef.current.trim().toUpperCase(),
          role: roleRef.current,
        }))
        ws.send(JSON.stringify({ type: 'ping', t: Date.now() }))
        ws.send(JSON.stringify(wrapSalaEnvelope('sala_ice_request', codeRef.current, roleRef.current, {})))
        flushPending()
      }
      ws.onclose = (event) => {
        if (event.code === 4001) setJwtRejected(true)
        if (wsRef.current === ws) wsRef.current = null
        if (statusRef.current !== 'direct') setLinkStatus('offline')
        rttRef.current = null
        setRttMs(null)
        if (unmountedRef.current) return
        const delay = reconnectDelay(attemptRef.current)
        attemptRef.current += 1
        reconnectTimer.current = window.setTimeout(connect, delay)
      }
      ws.onerror = () => {
        if (statusRef.current !== 'direct') setLinkStatus('offline')
      }
      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data)
          if (parsed?.type === 'pong') {
            if (typeof parsed.t === 'number') {
              rttRef.current = smoothRtt(rttRef.current, Date.now() - parsed.t)
              setRttMs(rttRef.current)
            }
            return
          }
          incomingRef.current(parsed, false)
        } catch {
          /* ignore */
        }
      }
    }

    connect()
    pingTimer.current = window.setInterval(() => {
      const ws = wsRef.current
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'ping', t: Date.now() }))
    }, SALA_PING_MS)
    let retryTick = 0
    retryTimer.current = window.setInterval(() => {
      retryTick += 1
      flushPending(retryTick)
    }, SALA_RETRY_MS)

    return () => {
      unmountedRef.current = true
      if (reconnectTimer.current) window.clearTimeout(reconnectTimer.current)
      if (pingTimer.current) window.clearInterval(pingTimer.current)
      if (retryTimer.current) window.clearInterval(retryTimer.current)
      offeringRef.current = false
      teardownRtc()
      try { wsRef.current?.close() } catch { /* ignore */ }
      wsRef.current = null
    }
  }, [socketUrl, disabled, flushPending, setLinkStatus, teardownRtc])

  return {
    send,
    sendFrame,
    sendVideoOk,
    videoFlowing,
    requestSync,
    publishLocalVideo,
    status,
    rttMs,
    wsOk: status !== 'offline',
    direct: status === 'direct',
  }
}

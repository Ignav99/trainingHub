'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import { ChevronLeft, ChevronRight, Film, Loader2, VolumeX, X } from 'lucide-react'
import { useAuthStore } from '@/stores/authStore'
import { useEquipoStore } from '@/stores/equipoStore'
import { revisionApi, type RevisionSession } from '@/lib/api/revision'
import { VideoPlayer, type VideoPlayerHandle } from '@/components/video-analyzer/VideoPlayer'
import { DrawingOverlay } from '@/components/video-analyzer/DrawingOverlay'
import { useDrawingEngine } from '@/components/video-analyzer/useDrawingEngine'
import { useUndoRedo } from '@/components/video-analyzer/useUndoRedo'
import type { DrawingTool } from '@/components/video-analyzer/types'
import { ClubCrest, DISPLAY_FONT, DISPLAY_STRETCH, FitSlideStage, StaticSlideBody } from '@/components/rivales/DossierSlides'
import { SalaMarca, salaSuperficie } from '@/components/revision/salaCal'
import { SalaFloatingChrome, SalaReviewBar, WhiteboardBar } from '@/components/revision/salaChrome'
import { SalaZoomCatcher } from '@/components/revision/SalaZoomCatcher'
import { useSalaVideoShare } from '@/components/revision/useSalaVideoShare'
import { useSalaLink } from '@/hooks/useSalaLink'
import { useOfflineClips } from '@/hooks/useOfflineClips'
import { salaLinkLabel } from '@/lib/salaLink'
import {
  buildDirectoPlaylist,
  chapterIndexForSlide,
  showChapters,
  showPresenterLabel,
  slimShowForSync,
  type DossierShow,
} from '@/lib/dossierShow'
import { isSlideNavKey, isVideoSafeTarget, swipeSlideDelta } from '@/lib/presentacionGestos'
import { captureHostVideo, captureVideoJpeg, directoSalaPath } from '@/lib/directoSala'
import {
  enterPresentationFullscreen,
  exitPaneFullscreen,
  presentationIsFullscreen,
} from '@/lib/salaMedia'
import {
  IDENTITY_ZOOM,
  JOG_SECONDS,
  REPEAT_SECONDS,
  clampZoom,
  isIdentityZoom,
  zoomAt,
  zoomCss,
  type ZoomState,
} from '@/lib/videoZoom'

interface PresentacionSalaProps {
  code?: string
  role: 'host' | 'tablet'
  initialSession?: RevisionSession | null
  initialShow?: DossierShow | null
  /** Vídeos locales del ordenador. Cada uno es una diapositiva de la playlist. */
  localPlaylist?: { src: string; title: string }[] | null
  /** Sala de vídeo en directo: QR, sin sesión de revisión. */
  directoRoom?: boolean
  /** Pase que va en el QR. Ordenador y tablet entran con él, sin fila de revisión. */
  guestPass?: string | null
  /** Abre el QR para una tablet. Sin esto, el vídeo se queda en el ordenador. */
  shareDevice?: boolean
  onAddLocalVideos?: () => void
  onClose?: () => void
}

export function PresentacionSala({
  code = '',
  role,
  initialSession,
  initialShow,
  localPlaylist,
  directoRoom = false,
  guestPass,
  shareDevice = false,
  onAddLocalVideos,
  onClose,
}: PresentacionSalaProps) {
  const directoHost = Boolean(localPlaylist && localPlaylist.length > 0)
  const directoTablet = directoRoom && role === 'tablet' && !directoHost
  const directoLive = directoHost || directoTablet
  const isHost = role === 'host'
  const equipoActivo = useEquipoStore((s) => s.equipoActivo)
  const accessToken = useAuthStore((s) => s.accessToken)

  const [session, setSession] = useState<RevisionSession | null>(initialSession || null)
  const [show, setShow] = useState<DossierShow | null>(
    directoHost && localPlaylist ? buildDirectoPlaylist(localPlaylist) : (initialShow || null),
  )
  const [loading, setLoading] = useState(!initialSession && !directoLive)
  const [index, setIndex] = useState(0)
  const [peerReady, setPeerReady] = useState(!isHost)
  const [qrOpen, setQrOpen] = useState(directoHost && shareDevice)
  const [hostQrOpen, setHostQrOpen] = useState(isHost && shareDevice && !directoLive)
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const [relayFrame, setRelayFrame] = useState<string | null>(null)
  const [videoFrame, setVideoFrame] = useState(false)
  const [videoSlow, setVideoSlow] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [tool, setTool] = useState<DrawingTool>('freehand')
  const [color, setColor] = useState('#f97316')
  const [strokeWidth, setStrokeWidth] = useState(4)
  const [fillOpacity, setFillOpacity] = useState(0.22)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mediaError, setMediaError] = useState(false)
  const [videoAttempt, setVideoAttempt] = useState(0)
  const [toolsOpen, setToolsOpen] = useState(false)
  const [videosOpen, setVideosOpen] = useState(false)
  const [deckFullscreen, setDeckFullscreen] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [zoomMode, setZoomMode] = useState(false)
  const [zoom, setZoom] = useState<ZoomState>(IDENTITY_ZOOM)
  const skipOverlaySend = useRef(true)
  /** Último dibujo recibido del otro aparato: no se le devuelve (se reconoce por identidad, sin ventanas de tiempo). */
  const remoteOverlayRef = useRef<unknown>(null)
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  const remoteHandlerRef = useRef<(msg: Record<string, unknown>) => void>(() => {})
  const broadcastShowRef = useRef<(slideIndex: number) => void>(() => {})

  const rootRef = useRef<HTMLDivElement>(null)
  const playerRef = useRef<VideoPlayerHandle>(null)
  const applyingRemote = useRef(false)
  const leaderRef = useRef(false)
  const droveRef = useRef(false)
  /** Cuándo avisó la tablet de que el vídeo directo le llega y se mueve (0 = no). Caduca: sin aviso, vuelven los JPEG. */
  const tabletVideoOkAtRef = useRef(0)
  const videoAttemptRef = useRef(0)
  const showRef = useRef<DossierShow | null>(show)
  showRef.current = show
  const indexRef = useRef(index)
  indexRef.current = index
  const touchStartX = useRef<number | null>(null)
  const captureRef = useRef<MediaStream | null>(null)
  const directoHostRef = useRef(directoHost)
  directoHostRef.current = directoHost
  const mirrorRef = useRef(directoTablet)
  mirrorRef.current = directoTablet
  const hostActionRef = useRef<(msg: Record<string, unknown>) => boolean>(() => false)
  const qrOpenRef = useRef(qrOpen)
  qrOpenRef.current = qrOpen

  const { elements, setElements: pushElements, undo, canUndo, reset } = useUndoRedo([])
  const { preview, handlePointerDown, handlePointerMove, handlePointerUp, clearAll } = useDrawingEngine({
    elements,
    setElements: pushElements,
    color,
    strokeWidth,
    fillOpacity,
    tool,
    selectedId,
    setSelectedId,
  })

  const slides = show?.slides ?? []
  const slide = slides[index] ?? slides[0]
  const chapters = useMemo(() => showChapters(slides), [slides])
  const chapterIdx = chapterIndexForSlide(chapters, index)
  const isVideo = slide?.kind === 'video'
  const remoteSrc = slide?.kind === 'video' ? slide.src : null
  // Los clips se bajan al navegador antes de que toquen: al pasar de diapositiva arrancan sin red.
  const clipUrls = useMemo(
    () => (directoTablet ? [] : slides.flatMap((s) => (s.kind === 'video' && /^https?:/.test(s.src) ? [s.src] : []))),
    [slides, directoTablet],
  )
  const offlineClips = useOfflineClips(clipUrls)
  // Una diapositiva no cambia de fuente mientras se está viendo (evita reinicios si el clip termina de bajar a mitad).
  const srcLock = useRef<{ id: string | undefined; src: string | null }>({ id: undefined, src: null })
  if (srcLock.current.id !== slide?.id) {
    srcLock.current = { id: slide?.id, src: remoteSrc ? (offlineClips.local.get(remoteSrc) ?? remoteSrc) : null }
  }
  const playSrc = srcLock.current.src
  const clipId = slide?.kind === 'video' ? slide.clipId : undefined

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (initialSession || directoLive || !code) return
    let cancelled = false
    revisionApi.getSession(code)
      .then((s) => { if (!cancelled) setSession(s) })
      .catch(() => { if (!cancelled) toast.error('Sala no encontrada') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [code, initialSession, directoLive])

  const playlistKey = localPlaylist?.map((clip) => clip.src).join('|') ?? ''
  useEffect(() => {
    if (!directoHost || !localPlaylist?.length) return
    setShow(buildDirectoPlaylist(localPlaylist))
  }, [directoHost, playlistKey, localPlaylist])

  const getLocalStream = useCallback(() => {
    if (!directoHostRef.current) return null
    const el = playerRef.current?.getVideoElement()
    if (!el) return captureRef.current
    const next = captureHostVideo(el, captureRef.current)
    captureRef.current = next
    return next
  }, [])

  const { send, sendFrame, sendVideoOk, videoFlowing, requestSync, publishLocalVideo, status, rttMs, wsOk } = useSalaLink({
    code,
    role,
    accessToken,
    equipoId: equipoActivo?.id,
    disabled: directoLive && !guestPass,
    guestPass: directoLive ? guestPass : null,
    getLocalStream,
    onRemoteStream: (stream) => {
      setRemoteStream(stream)
      const track = stream.getVideoTracks()[0]
      setVideoFrame(Boolean(track && track.readyState === 'live' && !track.muted))
    },
    onMessage: (msg) => remoteHandlerRef.current(msg),
    onVideoOk: (ok) => {
      tabletVideoOkAtRef.current = ok ? Date.now() : 0
    },
    onPeerJoined: () => {
      tabletVideoOkAtRef.current = 0
      setPeerReady(true)
      setQrOpen(false)
      if (isHost) broadcastShowRef.current(indexRef.current)
    },
    onSyncRequest: () => {
      if (isHost) {
        setPeerReady(true)
        setQrOpen(false)
        broadcastShowRef.current(indexRef.current)
      }
    },
  })

  const sendSync = useCallback((payload: Record<string, unknown>) => {
    send(payload)
  }, [send])

  // Tablet: el vídeo directo vale si hay pista y llegan fotogramas de verdad (no congelado).
  const videoOk = videoFrame && videoFlowing

  // Tablet: avisa al ordenador de si el vídeo directo le llega, para que no duplique la subida con JPEG.
  useEffect(() => {
    if (!directoTablet) return
    const avisar = () => sendVideoOk(videoOk)
    avisar()
    const timer = window.setInterval(avisar, 4000)
    return () => window.clearInterval(timer)
  }, [directoTablet, videoOk, sendVideoOk])

  const {
    paneRef: videoPaneRef,
    audioMuted,
    fullscreen: videoFullscreen,
    theater: videoTheater,
    toggleFullscreen: toggleVideoFullscreen,
    leaveFullscreen: leaveVideoFullscreen,
    handleMutedChange,
    applyRemoteShare,
  } = useSalaVideoShare(sendSync)

  const broadcastShow = useCallback((slideIndex: number) => {
    const current = showRef.current
    if (!current) return
    const next = current.slides[slideIndex]
    send({
      show: slimShowForSync(current),
      slide: slideIndex,
      clip_id: next?.kind === 'video' ? next.clipId : null,
      t: 0,
      paused: true,
      overlay: [],
      zoom: IDENTITY_ZOOM,
    }, { reliable: true })
  }, [send])
  broadcastShowRef.current = broadcastShow

  const goTo = useCallback((to: number, broadcast = true) => {
    if (!showRef.current) return
    const last = showRef.current.slides.length - 1
    if (to < 0 || to > last) return
    setIndex(to)
    setMediaError(false)
    setPlaying(false)
    setZoom(IDENTITY_ZOOM)
    setZoomMode(false)
    reset([])
    if (broadcast) {
      droveRef.current = true
      const next = showRef.current.slides[to]
      send({
        slide: to,
        clip_id: next?.kind === 'video' ? next.clipId : null,
        t: 0,
        paused: true,
        overlay: [],
        zoom: IDENTITY_ZOOM,
      }, { reliable: true })
    }
  }, [reset, send])

  const go = useCallback((delta: number) => {
    goTo(indexRef.current + delta)
  }, [goTo])

  useEffect(() => {
    remoteHandlerRef.current = (msg) => {
      if (msg.type === 'sala_frame' && typeof msg.jpeg === 'string' && msg.jpeg) {
        if (typeof msg.slide === 'number') setIndex(msg.slide)
        setRelayFrame(`data:image/jpeg;base64,${msg.jpeg}`)
        return
      }
      if (hostActionRef.current(msg)) {
        applyingRemote.current = false
        return
      }
      applyingRemote.current = true
      leaderRef.current = false
      if (
        !directoHostRef.current
        && msg.show
        && typeof msg.show === 'object'
        && Array.isArray((msg.show as DossierShow).slides)
      ) {
        setShow(msg.show as DossierShow)
      }
      if (typeof msg.slide === 'number') {
        droveRef.current = false
        setIndex(msg.slide)
        setMediaError(false)
      }
      // Cada mensaje trae la posición del otro dispositivo. Saltar a ella en cada aviso hacía que el
      // vídeo se parase a recargar cada 2 s: solo se corrige si la deriva es real (o si está en pausa).
      const el = mirrorRef.current ? null : playerRef.current?.getVideoElement()
      if (!mirrorRef.current && typeof msg.t === 'number') {
        const limit = msg.paused === false ? 1.2 : 0.25
        const slideChanged = typeof msg.slide === 'number' && msg.slide !== indexRef.current
        if (!el || slideChanged || Math.abs(el.currentTime - msg.t) > limit) playerRef.current?.seekTo(msg.t)
      }
      if (typeof msg.paused === 'boolean') {
        setPlaying(!msg.paused)
        if (!mirrorRef.current) {
          if (msg.paused) {
            if (!el || !el.paused) playerRef.current?.pause()
          } else if (!el || el.paused) {
            playerRef.current?.play()
          }
        }
      }
      if (Array.isArray(msg.overlay)) {
        remoteOverlayRef.current = msg.overlay
        reset(msg.overlay)
      }
      if (msg.zoom && typeof msg.zoom === 'object' && typeof (msg.zoom as ZoomState).scale === 'number') {
        const z = msg.zoom as ZoomState
        setZoom({
          scale: clampZoom(z.scale),
          x: Number(z.x) || 0,
          y: Number(z.y) || 0,
        })
      }
      applyRemoteShare(msg)
      window.setTimeout(() => { applyingRemote.current = false }, 280)
    }
  }, [applyRemoteShare, reset])

  useEffect(() => {
    if (isHost || show) return
    if (status === 'offline') return
    requestSync()
    const timer = window.setInterval(() => requestSync(), 2000)
    return () => window.clearInterval(timer)
  }, [isHost, show, status, requestSync])

  const deckReady = Boolean(show)
  useEffect(() => {
    if (!isHost || !wsOk || peerReady || !deckReady) return
    const push = () => broadcastShowRef.current(indexRef.current)
    push()
    const timer = window.setInterval(push, 2000)
    return () => window.clearInterval(timer)
  }, [isHost, wsOk, peerReady, deckReady])

  useEffect(() => {
    const timer = window.setInterval(() => {
      // La tablet espejo no tiene vídeo propio: su «paused» y su «t» no son los del ordenador y,
      // enviados, lo reanudaban o lo movían justo después de pausar.
      if (!droveRef.current || mirrorRef.current) return
      const current = showRef.current
      if (!current || current.slides.length === 0) return
      const i = indexRef.current
      const next = current.slides[i]
      if (!next) return
      const v = next.kind === 'video' ? playerRef.current?.getVideoElement() : null
      const payload: Record<string, unknown> = {
        slide: i,
        clip_id: next.kind === 'video' ? next.clipId : null,
        paused: v ? v.paused : true,
      }
      if (v && Number.isFinite(v.currentTime)) payload.t = v.currentTime
      send(payload, { reliable: true })
    }, 2000)
    return () => window.clearInterval(timer)
  }, [send])

  useEffect(() => {
    videoAttemptRef.current = 0
    setVideoAttempt(0)
    setMediaError(false)
  }, [playSrc])

  useEffect(() => {
    if (!isVideo) setToolsOpen(false)
  }, [isVideo])

  const onVideoError = useCallback(() => {
    if (mirrorRef.current) return
    if (videoAttemptRef.current >= 2) {
      setMediaError(true)
      return
    }
    videoAttemptRef.current += 1
    setVideoAttempt(videoAttemptRef.current)
  }, [])

  useEffect(() => {
    if (skipOverlaySend.current) {
      skipOverlaySend.current = false
      return
    }
    if (elements === remoteOverlayRef.current) return
    if (!isVideo) return
    // Fiable (con confirmación y reintento) y solo la última versión: un dibujo no puede perderse.
    send({ overlay: elements, clip_id: clipId, slide: indexRef.current }, { reliable: true, replaceKey: 'overlay' })
  }, [elements, send, clipId, isVideo])

  useEffect(() => {
    const tick = window.setInterval(() => {
      if (!leaderRef.current || applyingRemote.current || !isVideo) return
      const v = playerRef.current?.getVideoElement()
      if (!v || v.paused) return
      sendSync({ t: v.currentTime, paused: false, clip_id: clipId, slide: indexRef.current, muted: audioMuted })
    }, 2500)
    return () => clearInterval(tick)
  }, [sendSync, clipId, isVideo, audioMuted])

  const handlePlayState = useCallback((nextPlaying: boolean) => {
    setPlaying(nextPlaying)
    if (mirrorRef.current || applyingRemote.current) return
    leaderRef.current = nextPlaying
    sendSync({
      paused: !nextPlaying,
      t: playerRef.current?.getCurrentTime() ?? 0,
      clip_id: clipId,
      slide: indexRef.current,
      muted: audioMuted,
    })
  }, [sendSync, clipId, audioMuted])

  const handleSeeked = useCallback((t: number) => {
    if (mirrorRef.current || applyingRemote.current) return
    sendSync({ t, clip_id: clipId, slide: indexRef.current })
  }, [sendSync, clipId])

  const sendZoom = useCallback((next: ZoomState) => {
    sendSync({ zoom: next, clip_id: clipId, slide: indexRef.current })
  }, [sendSync, clipId])

  const applyZoom = useCallback((next: ZoomState) => {
    setZoom(next)
  }, [])

  const restoreZoom = useCallback(() => {
    setZoom(IDENTITY_ZOOM)
    sendZoom(IDENTITY_ZOOM)
  }, [sendZoom])

  const bumpZoom = useCallback((factor: number) => {
    const next = zoomAt(zoomRef.current, zoomRef.current.scale * factor, 0, 0, 800, 450)
    setZoom(next)
    sendZoom(next)
    setZoomMode(true)
  }, [sendZoom])

  const enterZoomMode = () => {
    setZoomMode(true)
    setSelectedId(null)
  }

  const stepFrame = (direction: 1 | -1) => {
    const v = playerRef.current?.getVideoElement()
    if (!v) return
    if (!v.paused) v.pause()
    playerRef.current?.frameStep(direction)
  }

  const jogBy = (delta: number) => {
    const v = playerRef.current?.getVideoElement()
    if (!v) return
    if (!v.paused) v.pause()
    playerRef.current?.seekBy(delta)
  }

  const repeatAction = () => {
    const v = playerRef.current?.getVideoElement()
    if (!v) return
    const t = Math.max(0, v.currentTime - REPEAT_SECONDS)
    v.currentTime = t
    v.play()?.catch(() => toast.error('Pulsa play en este dispositivo para desbloquear el audio'))
    sendSync({ t, paused: false, clip_id: clipId, slide: indexRef.current })
  }

  const rewindHoldRef = useRef<number | null>(null)
  const startHoldRewind = () => {
    const v = playerRef.current?.getVideoElement()
    if (!v) return
    if (!v.paused) v.pause()
    const tick = () => playerRef.current?.seekBy(-JOG_SECONDS)
    tick()
    if (rewindHoldRef.current) window.clearInterval(rewindHoldRef.current)
    rewindHoldRef.current = window.setInterval(tick, 70)
  }
  const stopHoldRewind = () => {
    if (rewindHoldRef.current) {
      window.clearInterval(rewindHoldRef.current)
      rewindHoldRef.current = null
    }
  }

  useEffect(() => () => {
    if (rewindHoldRef.current) window.clearInterval(rewindHoldRef.current)
  }, [])

  const togglePlay = () => {
    const v = playerRef.current?.getVideoElement()
    if (!v) return
    if (v.paused) v.play()?.catch(() => toast.error('Pulsa play en este dispositivo para desbloquear el audio'))
    else v.pause()
  }

  const setPlayState = (play: boolean) => {
    const v = playerRef.current?.getVideoElement()
    if (!v) return
    if (play) {
      if (v.paused) v.play()?.catch(() => toast.error('Pulsa play en este dispositivo para desbloquear el audio'))
    } else if (!v.paused) {
      v.pause()
    }
  }

  hostActionRef.current = (msg) => {
    if (!directoHostRef.current) return false
    if (msg.action === 'frame' && (msg.direction === 1 || msg.direction === -1)) {
      stepFrame(msg.direction)
      return true
    }
    if (msg.action === 'jog' && typeof msg.delta === 'number') {
      jogBy(msg.delta)
      return true
    }
    if (msg.action === 'play' || msg.action === 'pause') {
      setPlayState(msg.action === 'play')
      return true
    }
    if (msg.action === 'toggle') {
      togglePlay()
      return true
    }
    if (msg.action === 'select' && typeof msg.slide === 'number') {
      goTo(msg.slide)
      return true
    }
    return false
  }

  const sendTabletAction = (payload: Record<string, unknown>) => {
    droveRef.current = true
    send({
      ...payload,
      clip_id: clipId,
      slide: typeof payload.slide === 'number' ? payload.slide : indexRef.current,
    }, { reliable: true })
  }

  const onFrame = (direction: 1 | -1) => {
    if (directoTablet) {
      sendTabletAction({ action: 'frame', direction })
      return
    }
    stepFrame(direction)
  }

  const onJog = (delta: number) => {
    if (directoTablet) {
      sendTabletAction({ action: 'jog', delta })
      return
    }
    jogBy(delta)
  }

  const onToggle = () => {
    if (directoTablet) {
      // Orden explícita (no «alternar»): con el estado desfasado, pausar no acaba en play.
      const next = !playing
      setPlaying(next)
      sendTabletAction({ action: next ? 'play' : 'pause' })
      return
    }
    togglePlay()
  }

  useEffect(() => {
    if (!directoHost || !shareDevice) return
    const publish = () => {
      const el = playerRef.current?.getVideoElement()
      if (!el) return
      const next = captureHostVideo(el, captureRef.current)
      if (!next) return
      captureRef.current = next
      if (peerReady) void publishLocalVideo()
    }
    publish()
    const el = playerRef.current?.getVideoElement()
    el?.addEventListener('loadeddata', publish)
    el?.addEventListener('playing', publish)
    return () => {
      el?.removeEventListener('loadeddata', publish)
      el?.removeEventListener('playing', publish)
    }
  }, [directoHost, shareDevice, peerReady, playSrc, publishLocalVideo])

  useEffect(() => {
    if (!directoHost || !shareDevice || !peerReady) return
    let lastAt = 0
    let lastT = -1
    let bound: HTMLVideoElement | null = null
    const push = (force: boolean) => {
      // Los JPEG se envían siempre: son el respaldo que garantiza que el clip se vea en la tablet.
      const el = playerRef.current?.getVideoElement()
      if (!el) return
      const now = performance.now()
      const playing = !el.paused && !el.ended
      const sameSpot = Math.abs(el.currentTime - lastT) < 0.04
      const gap = playing ? 220 : (sameSpot ? 2000 : 80)
      if (!force && now - lastAt < gap) return
      // Con el enlace justo, fotogramas más pequeños y más espaciados: la imagen sigue viva y las órdenes no esperan.
      const jpeg = captureVideoJpeg(el)
      if (!jpeg) return
      lastAt = now
      sendFrame(jpeg, el.currentTime, indexRef.current)
      lastT = el.currentTime
    }
    const onFresh = () => push(true)
    const timer = window.setInterval(() => {
      const el = playerRef.current?.getVideoElement() ?? null
      if (el !== bound) {
        bound?.removeEventListener('seeked', onFresh)
        bound?.removeEventListener('loadeddata', onFresh)
        el?.addEventListener('seeked', onFresh)
        el?.addEventListener('loadeddata', onFresh)
        bound = el
      }
      push(false)
    }, 200)
    push(true)
    return () => {
      window.clearInterval(timer)
      bound?.removeEventListener('seeked', onFresh)
      bound?.removeEventListener('loadeddata', onFresh)
    }
  }, [directoHost, shareDevice, peerReady, playSrc, sendFrame])

  useEffect(() => {
    if (!directoTablet || videoFrame || relayFrame) {
      setVideoSlow(false)
      return
    }
    const timer = window.setTimeout(() => setVideoSlow(true), 8000)
    return () => window.clearTimeout(timer)
  }, [directoTablet, videoFrame, relayFrame, index])

  useEffect(() => () => {
    const stream = captureRef.current
    captureRef.current = null
    stream?.getTracks().forEach((track) => track.stop())
  }, [])

  useEffect(() => {
    if (!mounted) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    rootRef.current?.focus()
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [mounted])

  useEffect(() => {
    const sync = () => setDeckFullscreen(presentationIsFullscreen(rootRef.current))
    document.addEventListener('fullscreenchange', sync)
    document.addEventListener('webkitfullscreenchange', sync)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      document.removeEventListener('webkitfullscreenchange', sync)
    }
  }, [])

  const toggleDeckFullscreen = useCallback(async () => {
    if (presentationIsFullscreen(rootRef.current)) {
      await exitPaneFullscreen()
      return
    }
    if (videoFullscreen) {
      await leaveVideoFullscreen({ clip_id: clipId, slide: indexRef.current })
    }
    const ok = await enterPresentationFullscreen(rootRef.current)
    if (!ok) toast('Este navegador no ocultó la barra. Pulsa otra vez el botón de pantalla completa.')
  }, [clipId, leaveVideoFullscreen, videoFullscreen])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (presentationIsFullscreen(rootRef.current)) return
        e.preventDefault()
        if (videoFullscreen) {
          toggleVideoFullscreen({ clip_id: clipId, slide: indexRef.current })
          return
        }
        if (directoHost && qrOpenRef.current) {
          setQrOpen(false)
          return
        }
        if (isVideo || directoLive) return
        onClose?.()
        return
      }
      if (videoFullscreen && isSlideNavKey(e.key)) {
        e.preventDefault()
        return
      }
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault()
        go(1)
        return
      }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault()
        go(-1)
        return
      }
      if (e.key === 'Home') {
        e.preventDefault()
        goTo(0)
        return
      }
      if (e.key === 'End') {
        e.preventDefault()
        goTo(Math.max(0, (showRef.current?.slides.length ?? 1) - 1))
        return
      }
      if (e.key === ' ' && slide?.kind !== 'video') {
        e.preventDefault()
        go(1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [clipId, directoLive, go, goTo, isVideo, onClose, slide?.kind, toggleVideoFullscreen, videoFullscreen])

  const salaPath = directoLive ? directoSalaPath(code, guestPass) : `/revision/${code}`
  const salaUrl = typeof window !== 'undefined' && code ? `${window.location.origin}${salaPath}` : ''
  const pictureReady = Boolean(playSrc) || (directoTablet && Boolean(remoteStream))
  const qrSrc = salaUrl
    ? `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(salaUrl)}`
    : ''

  if (!mounted || typeof document === 'undefined') return null

  if (loading && !session) {
    return createPortal(
      <div {...salaSuperficie} className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-3 text-muted-foreground">
        <SalaMarca />
        <span className="inline-flex items-center">
          <Loader2 className="mr-2 h-6 w-6 animate-spin" />
          Conectando sala {code}…
        </span>
      </div>,
      document.body,
    )
  }

  if (!session && !directoLive) {
    return createPortal(
      <div {...salaSuperficie} className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-3 text-muted-foreground">
        <SalaMarca />
        No hay sala con el código {code}.
      </div>,
      document.body,
    )
  }

  const total = slides.length
  const hint = videoFullscreen
    ? 'Pantalla completa: pintar no cambia de diapositiva · Esc sale'
    : isVideo || directoLive
      ? 'Espacio reproduce · ← → pasa diapositiva'
      : '← → pasa diapositiva · Espacio siguiente · Esc cierra'

  return createPortal(
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={directoLive ? 'Anotador de vídeo en directo' : showPresenterLabel(show?.kind ?? 'informe')}
      data-testid="presentacion-sala"
      tabIndex={-1}
      className="fixed inset-0 z-[100] flex flex-col outline-none"
      {...salaSuperficie}
      onTouchStart={(e) => {
        if (directoLive) return
        if (videoFullscreen || isVideoSafeTarget(e.target)) {
          touchStartX.current = null
          return
        }
        touchStartX.current = e.changedTouches[0]?.clientX ?? null
      }}
      onTouchEnd={(e) => {
        if (directoLive) return
        const start = touchStartX.current
        touchStartX.current = null
        const delta = swipeSlideDelta({
          startX: start,
          endX: e.changedTouches[0]?.clientX ?? null,
          videoSafe: videoFullscreen || isVideoSafeTarget(e.target),
        })
        if (delta === 0) return
        go(delta)
      }}
    >
      <header className={
        isVideo && !toolsOpen
          ? 'absolute inset-x-0 top-0 z-40 flex flex-wrap items-center gap-2 border-b-[1.5px] border-border bg-background px-3 py-2 sm:px-4'
          : 'flex shrink-0 flex-wrap items-center gap-2 px-3 py-2 sm:px-4'
      }>
        <SalaMarca className="shrink-0" />
        {isVideo && slide?.kind === 'video' ? (
          <p className="min-w-0 flex-1 truncate text-xs" style={{ color: 'hsl(var(--foreground))' }}>
            {slide.title}
          </p>
        ) : directoLive ? (
          <p
            className="text-[11px] font-semibold uppercase tracking-[0.08em]"
            style={{ color: 'hsl(var(--primary))', fontFamily: DISPLAY_FONT, fontStretch: DISPLAY_STRETCH }}
          >
            Vídeo en directo
          </p>
        ) : (
          <>
            <ClubCrest src={show?.clubEscudoUrl} size={32} />
            <p
              className="text-[11px] font-semibold uppercase tracking-[0.08em]"
              style={{ color: 'hsl(var(--primary))', fontFamily: DISPLAY_FONT, fontStretch: DISPLAY_STRETCH }}
            >
              {slide?.kicker || 'Presentación'}
            </p>
          </>
        )}
        <span className={`text-[10px] ${wsOk ? 'text-success' : 'text-warning'}`}>
          {salaLinkLabel(status, rttMs)}
        </span>
        {offlineClips.total > 0 && (
          <span
            className={`text-[10px] tabular-nums ${offlineClips.ready === offlineClips.total ? 'text-success' : 'text-warning'}`}
            title="Vídeos guardados en el equipo: se reproducen sin depender de internet"
          >
            Vídeos {offlineClips.ready}/{offlineClips.total}
          </span>
        )}
        {((directoHost && shareDevice) || (isHost && shareDevice && !directoLive)) && (
          <button
            type="button"
            onClick={() => (directoHost ? setQrOpen(true) : setHostQrOpen(true))}
            className="rounded-md px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            style={{ color: 'hsl(var(--primary))' }}
          >
            QR sala
          </button>
        )}
        {!isVideo && <div className="h-px flex-1" style={{ background: 'hsl(var(--border))' }} />}
        {total > 0 && (
          <p className="tabular-nums text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {index + 1} / {total}
          </p>
        )}
        <button
          type="button"
          data-testid="presentacion-pantalla-completa"
          onClick={() => { void toggleDeckFullscreen() }}
          className="inline-flex h-9 items-center rounded-md px-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {deckFullscreen ? 'Salir' : 'Pantalla completa'}
        </button>
        {isVideo && (
          <button
            type="button"
            data-testid="presentacion-herramientas"
            aria-pressed={toolsOpen}
            onClick={() => setToolsOpen((open) => {
              if (open) setZoomMode(false)
              return !open
            })}
            className="inline-flex h-9 items-center rounded-md px-2 text-[11px] font-semibold uppercase tracking-[0.12em] hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            style={{ color: toolsOpen ? 'hsl(var(--primary-foreground))' : 'hsl(var(--foreground))', background: toolsOpen ? 'hsl(var(--primary))' : 'transparent' }}
          >
            {toolsOpen ? 'Listo' : 'Herramientas'}
          </button>
        )}
        {directoTablet && (
          <button
            type="button"
            data-testid="presentacion-videos"
            aria-pressed={videosOpen}
            onClick={() => setVideosOpen((open) => !open)}
            className="inline-flex h-9 items-center rounded-md px-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {videosOpen ? 'Ocultar' : 'Vídeos'}
          </button>
        )}
        <button
          type="button"
          onClick={() => go(-1)}
          disabled={index === 0 || total === 0}
          className="inline-flex h-9 w-9 items-center justify-center rounded-md text-foreground hover:bg-accent disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          aria-label={directoLive ? 'Vídeo anterior' : 'Diapositiva anterior'}
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => go(1)}
          disabled={index >= total - 1}
          className="inline-flex h-9 w-9 items-center justify-center rounded-md text-foreground hover:bg-accent disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          aria-label={directoLive ? 'Vídeo siguiente' : 'Diapositiva siguiente'}
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label={directoLive ? 'Cerrar' : 'Cerrar presentación'}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </header>

      {!isHost && !isVideo && (
        <div className="px-4 py-1 text-[11px] flex items-center gap-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
          <VolumeX className="h-3 w-3" /> Audio en el PC · mute aquí también lo corta allí
        </div>
      )}

      <div className="relative flex min-h-0 flex-1">
        <div className="relative min-h-0 min-w-0 flex-1">
        {!show ? (
          <div className="flex h-full items-center justify-center px-6 text-center text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {directoTablet
              ? (guestPass
                ? (wsOk ? 'Conectando con el ordenador…' : 'Reconectando con el ordenador…')
                : 'Este QR no trae el pase. Ciérralo y escanéalo otra vez desde el ordenador.')
              : (wsOk ? 'Esperando al presentador…' : 'Reconectando con el ordenador…')}
          </div>
        ) : (
          <div className={`dossier-slide flex h-full min-h-0 flex-col overflow-hidden ${isVideo ? '' : 'px-3 pb-1 sm:px-6'}`}>
            {slide && slide.kind !== 'video' && (
              <FitSlideStage>
                <StaticSlideBody
                  slide={slide}
                  rivalNombre={show.rivalNombre}
                  rivalEscudoUrl={show.rivalEscudoUrl}
                />
              </FitSlideStage>
            )}
            {slide?.kind === 'video' && (
              <div data-testid="dossier-slide-video" className="flex h-full min-h-0 flex-col">
                <div
                  ref={videoPaneRef}
                  data-testid="sala-video-pane"
                  data-video-safe=""
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchEnd={(e) => e.stopPropagation()}
                  className={
                    videoTheater
                      ? 'fixed inset-0 z-[120] isolate overflow-hidden bg-background'
                      : 'relative min-h-0 flex-1 isolate overflow-hidden rounded-md'
                  }
                  style={{ background: 'hsl(var(--background))' }}
                >
                  {pictureReady || directoTablet ? (
                    <VideoPlayer
                      key={directoHost ? `directo-host-${videoAttempt}` : directoTablet ? 'directo-tablet' : `${playSrc}-${videoAttempt}`}
                      ref={playerRef}
                      src={directoTablet ? '' : (playSrc || '')}
                      srcObject={directoTablet ? remoteStream : null}
                      mirrorStream={directoTablet}
                      onMirrorToggle={onToggle}
                      standalonePreview={isHost}
                      presenterEmbed
                      fillFrame
                      playOnlyChrome
                      playbackMuted={!isHost}
                      muted={audioMuted}
                      onMutedChange={(next) => handleMutedChange(next, { clip_id: clipId, slide: indexRef.current })}
                      isFullscreen={videoFullscreen}
                      onToggleFullscreen={() => toggleVideoFullscreen({ clip_id: clipId, slide: indexRef.current })}
                      contentTransform={zoomCss(zoom)}
                      onPlayStateChange={handlePlayState}
                      onSeeked={handleSeeked}
                      onError={onVideoError}
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center px-6 text-center text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      Clip no disponible
                    </div>
                  )}
                  {directoTablet && relayFrame && !videoFrame && (
                    <img
                      alt=""
                      src={relayFrame}
                      className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                      style={zoomCss(zoom)}
                    />
                  )}
                  {directoTablet && !videoFrame && !relayFrame && (
                    <div className="absolute inset-0 z-[55] flex items-center justify-center px-6 text-center text-sm" style={{ background: 'hsl(var(--background))', color: 'hsl(var(--muted-foreground))' }}>
                      {videoSlow
                        ? 'El vídeo no llega. Ordenador y tablet tienen que estar en la misma WiFi.'
                        : 'Conectando el vídeo del ordenador…'}
                    </div>
                  )}
                  {toolsOpen && pictureReady && (!isHost || directoHost) && (
                    <div className="absolute left-2 top-16 z-[70] flex flex-col gap-1">
                      <button type="button" className="h-10 rounded-md border-[1.5px] border-border bg-card px-2 text-[11px] font-bold text-foreground" onClick={() => onFrame(-1)}>1 fot</button>
                      <button type="button" className="h-10 rounded-md border-[1.5px] border-border bg-card px-2 text-[11px] font-bold text-foreground" onClick={() => onJog(-0.5)}>0,5 s</button>
                      <button type="button" className="h-10 rounded-md border-[1.5px] border-border bg-card px-2 text-[11px] font-bold text-foreground" onClick={() => onJog(-1)}>1 s</button>
                      <button type="button" className="h-10 rounded-md border-[1.5px] border-border bg-card px-2 text-[11px] font-bold text-foreground" onClick={() => onJog(-5)}>5 s</button>
                    </div>
                  )}
                  {pictureReady && (
                    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
                      <div className="absolute inset-0" style={zoomCss(zoom)}>
                        <DrawingOverlay
                          elements={elements}
                          preview={preview}
                          selectedId={selectedId}
                          interactive={!zoomMode && toolsOpen}
                          tool={tool}
                          onPointerDown={handlePointerDown}
                          onPointerMove={handlePointerMove}
                          onPointerUp={handlePointerUp}
                        />
                      </div>
                      {zoomMode && toolsOpen && (
                        <div className="pointer-events-auto absolute inset-0">
                          <SalaZoomCatcher
                            zoom={zoom}
                            onChange={(next) => applyZoom(next)}
                            onCommit={() => sendZoom(zoomRef.current)}
                          />
                        </div>
                      )}
                    </div>
                  )}
                  {toolsOpen && (
                  <SalaFloatingChrome>
                    <WhiteboardBar
                      tool={tool}
                      setTool={(t) => { setZoomMode(false); setTool(t) }}
                      color={color}
                      setColor={setColor}
                      strokeWidth={strokeWidth}
                      setStrokeWidth={setStrokeWidth}
                      fillOpacity={fillOpacity}
                      setFillOpacity={setFillOpacity}
                      selectedForMove={tool === 'select' && !zoomMode}
                      onMoveTool={() => { setZoomMode(false); setTool('select') }}
                      canUndo={canUndo}
                      onUndo={undo}
                      onClearAll={clearAll}
                      playing={playing}
                      onPlay={onToggle}
                    />
                    <SalaReviewBar
                      zoomMode={zoomMode}
                      zoomed={!isIdentityZoom(zoom)}
                      onEnterZoom={enterZoomMode}
                      onExitZoom={() => setZoomMode(false)}
                      onZoomIn={() => bumpZoom(1.25)}
                      onZoomOut={() => bumpZoom(1 / 1.25)}
                      onRestore={restoreZoom}
                      onFrameBack={() => onFrame(-1)}
                      onFrameFwd={() => onFrame(1)}
                      onJogBack={() => onJog(-0.5)}
                      onRepeat={() => { if (directoTablet) onJog(-REPEAT_SECONDS); else repeatAction() }}
                      onRewindDown={() => { if (!directoTablet) startHoldRewind() }}
                      onRewindUp={stopHoldRewind}
                      fullscreen={videoFullscreen}
                      onToggleFullscreen={() => toggleVideoFullscreen({ clip_id: clipId, slide: indexRef.current })}
                    />
                  </SalaFloatingChrome>
                  )}
                  {mediaError && (
                    <div className="absolute inset-x-4 top-24 z-[60] rounded-md border-[1.5px] border-border bg-card text-warning text-xs p-3">
                      Este recorte no se pudo reproducir. Pasa a la siguiente diapositiva.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
        </div>
        {directoLive && (!directoTablet || videosOpen) && (
          <aside
            className="flex w-44 shrink-0 flex-col border-l sm:w-60"
            style={{ borderColor: 'hsl(var(--border))', background: 'hsl(var(--card))' }}
            aria-label="Listado de vídeos"
          >
            <div className="flex items-center justify-between gap-2 px-3 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'hsl(var(--primary))' }}>
                Vídeos
              </p>
              {onAddLocalVideos && (
                <button
                  type="button"
                  onClick={onAddLocalVideos}
                  className="rounded-md px-2 py-1 text-[11px] font-semibold hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  Añadir
                </button>
              )}
            </div>
            <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
              {slides.length === 0 && (
                <li className="px-2 py-2 text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  La lista llega del ordenador…
                </li>
              )}
              {slides.map((item, itemIndex) => {
                const active = itemIndex === index
                const label = item.kind === 'video' ? item.title : item.kicker
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (directoTablet) {
                          setIndex(itemIndex)
                          sendTabletAction({ action: 'select', slide: itemIndex })
                          return
                        }
                        goTo(itemIndex)
                      }}
                      aria-current={active ? 'true' : undefined}
                      className="mb-1 flex w-full items-center gap-2 rounded-md px-2 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      style={{
                        background: active ? 'hsl(var(--primary))' : 'transparent',
                        color: active ? 'hsl(var(--primary-foreground))' : 'hsl(var(--foreground))',
                      }}
                    >
                      <span className="w-5 shrink-0 text-[11px] tabular-nums">{itemIndex + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-sm">{label}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </aside>
        )}
      </div>

      {!directoLive && !isVideo && (
      <footer className="shrink-0 px-3 pb-3 pt-1 sm:px-5">
        <div
          className="flex items-center gap-1 overflow-x-auto pb-1"
          role="tablist"
          aria-label="Fases de la charla"
        >
          {chapters.map((chapter, i) => {
            const active = i === chapterIdx
            return (
              <button
                key={chapter.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => goTo(chapter.startIndex)}
                className="flex shrink-0 items-center gap-1.5 rounded-sm px-2.5 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                style={{
                  background: active ? 'hsl(var(--primary))' : 'hsl(var(--secondary))',
                  color: active ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
                  fontFamily: DISPLAY_FONT,
                }}
              >
                <span className="text-[11px] font-bold uppercase tracking-[0.12em]">{chapter.label}</span>
                {chapter.videoCount > 0 && <Film className="h-3 w-3" aria-hidden />}
              </button>
            )
          })}
        </div>
        <div className="mt-1 flex items-center justify-between gap-3 text-[11px]" style={{ color: 'hsl(var(--muted-foreground))' }}>
          <span>{hint}</span>
          <span className="flex items-center gap-2">
            <ChevronLeft className="h-3 w-3" />
            <ChevronRight className="h-3 w-3" />
          </span>
        </div>
      </footer>
      )}

      {directoHost && shareDevice && qrOpen && (
        <div className="absolute inset-0 z-[90] flex items-center justify-center p-6" style={{ background: 'rgba(8,17,15,0.92)' }}>
          <div className="max-w-sm w-full text-center space-y-4">
            <h2 className="text-lg font-semibold" style={{ fontFamily: DISPLAY_FONT, fontStretch: DISPLAY_STRETCH }}>Sala de vídeo</h2>
            <p className="text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Escanea el QR con la tablet. El vídeo se ve allí y podéis dibujar y saltar fotogramas a la vez. El archivo se queda en este ordenador.
            </p>
            <p className="text-4xl font-mono tracking-[0.3em] font-semibold">{code}</p>
            {guestPass && qrSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qrSrc} alt={`QR sala ${code}`} width={280} height={280} className="mx-auto rounded-md bg-white p-2" />
            ) : (
              <p className="text-sm" style={{ color: 'hsl(var(--primary))' }}>Preparando el QR…</p>
            )}
            <p className={`text-xs ${wsOk ? 'text-success' : 'text-warning'}`}>
              {peerReady ? 'Tablet conectada' : !guestPass ? 'Abriendo la sala…' : wsOk ? 'Esperando a la tablet…' : 'Reconectando la sala…'}
            </p>
            <button
              type="button"
              onClick={() => setQrOpen(false)}
              className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground"
            >
              {peerReady ? 'Cerrar' : 'Entrar sin tablet'}
            </button>
          </div>
        </div>
      )}

      {isHost && !directoLive && shareDevice && hostQrOpen && (
        <div className="absolute inset-0 z-[90] flex items-center justify-center p-6" style={{ background: 'rgba(8,17,15,0.92)' }}>
          <div className="max-w-sm w-full text-center space-y-4">
            <p className="text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Escanea el QR con la tablet. En cuanto entre, las dos pantallas muestran la misma diapositiva. Si el 5G va justo, se abre un enlace directo entre tablet y televisor: pasar diapositiva no tiene que salir a internet.
            </p>
            <p className="text-4xl font-mono tracking-[0.3em] font-semibold">{session?.code}</p>
            {qrSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qrSrc} alt={`QR sala ${session?.code ?? ''}`} width={240} height={240} className="mx-auto rounded-md bg-white p-2" />
            ) : null}
            <p className={`text-xs ${wsOk ? 'text-success' : 'text-warning'}`}>
              {peerReady ? 'Tablet conectada' : wsOk ? 'Esperando a la tablet…' : 'Reconectando la sala…'}
            </p>
            <button
              type="button"
              onClick={() => setHostQrOpen(false)}
              className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground"
            >
              {peerReady ? 'Cerrar' : 'Entrar sin tablet'}
            </button>
          </div>
        </div>
      )}
    </div>,
    document.body,
  )
}

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const sala = readFileSync(join(here, '..', 'components/revision/PresentacionSala.tsx'), 'utf8')
const hook = readFileSync(join(here, '..', 'hooks/useSalaLink.ts'), 'utf8')

describe('sala: control tablet-ordenador', () => {
  it('la tablet espejo no manda al ordenador un paused/t inventado', () => {
    assert.match(sala, /if \(!droveRef\.current \|\| mirrorRef\.current\) return/)
  })

  it('play y pausa son órdenes explícitas, no «alternar»', () => {
    assert.match(sala, /sendTabletAction\(\{ action: next \? 'play' : 'pause' \}\)/)
    assert.match(sala, /msg\.action === 'play' \|\| msg\.action === 'pause'/)
  })

  it('el ordenador no manda fotogramas JPEG si la tablet ya recibe el vídeo directo', () => {
    assert.match(sala, /SALA_VIDEO_OK_TTL_MS\) return/)
    assert.match(sala, /sendVideoOk\(videoOk\)/)
    // Pista viva no basta: tiene que llegar movimiento (con mala red la pista sigue «viva» congelada).
    assert.match(sala, /const videoOk = videoFrame && videoFlowing/)
    assert.match(sala, /relayFrame && !videoOk/)
  })

  it('el enlace lleva un sid, ignora su propio eco y guarda cada orden por separado', () => {
    assert.ok(hook.includes('sidRef.current'))
    assert.match(hook, /msg\.sid === sidRef\.current\) return/)
    assert.ok(hook.includes('pushPending(pendingRef.current'))
    assert.ok(hook.includes('acceptSeq(lastRemoteSeqRef.current'))
  })

  it('el retraso real se mide y se muestra', () => {
    assert.match(hook, /type: 'ping', t: Date\.now\(\)/)
    assert.match(sala, /salaLinkLabel\(status, rttMs\)/)
  })

  it('los dibujos van fiables, sin ventana de tiempo que los pierda, y no se devuelven al que los mandó', () => {
    assert.match(sala, /elements === remoteOverlayRef\.current\) return/)
    assert.match(sala, /\{ reliable: true, replaceKey: 'overlay' \}/)
    assert.match(sala, /remoteOverlayRef\.current = msg\.overlay/)
  })

  it('los fotogramas se descartan si el enlace no los absorbe', () => {
    assert.match(hook, /ws\.bufferedAmount > SALA_FRAME_BUFFER_LIMIT\) return false/)
    assert.match(sala, /slow = nextFrameSlow\(slow, sent\)/)
  })
})

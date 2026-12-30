# Plan: sala tablet-ordenador (control instantáneo, dibujos sincronizados)

Estado: FASES 1, 2 y 3 (TURN listo y desactivado hasta poner la clave: ver docs/sala-turn-setup.md) implementadas (2026-12-17). Pendiente solo la copia local del vídeo en la tablet (derechos de Veo y peso por partido: decisión de Ignacio). Verificado con tests (dos WebSockets reales contra el servidor + simulación de enlace con 60 % de pérdida), NO probado aún con red móvil real.

Hallazgo añadido al implementar: el servidor descartaba `action`/`direction`/`delta` en `sala_sync_payload`, así que las órdenes de la tablet (play/pausa, fotograma, saltar, elegir diapositiva) solo llegaban por el canal directo WebRTC; sin él (datos móviles sin TURN) se perdían. Arreglado en la fase 1.

## Problema
Con hotspot móvil inestable: imagen lenta en tablet y ordenador; al pausar en la tablet el ordenador sigue; dibujos sobre el vídeo con retraso o perdidos.

## Causas confirmadas (archivo:línea aprox.)
1. `seqRef` se reinicia al recargar y `lastRemoteSeqRef` del otro lado no: órdenes descartadas pero confirmadas con ack (`useSalaLink.ts:400-406`, `salaLink.ts:33-36`).
2. `replay_sala_sync` reinyecta seq/estado viejo de ambos roles, también al emisor (`websocket.py:87-107, 277`).
3. Latido de 2 s de la tablet espejo envía `paused`/`t` inventados y el host los aplica (`PresentacionSala.tsx:340-358, 519, 295, 299-305`).
4. `pendingRef` de un solo hueco (`useSalaLink.ts:161`).
5. `toggle` no idempotente (`PresentacionSala.tsx:490-495`).
6. JPEG siempre activos aunque haya WebRTC, sin `bufferedAmount` ni descarte, mismo socket que el control (`PresentacionSala.tsx:571-608`, `useSalaLink.ts:170-182`).
7. `broadcast_sala` con await secuencial bloquea al emisor (`websocket.py:117-128`).
8. Dibujos: array completo, no fiable, sin seq; ventana `applyingRemote` de 280 ms pierde trazos (`PresentacionSala.tsx:380-391, 284, 319`).
9. Solo STUN, sin TURN (`salaLink.ts:13-15`). No hay medición de latencia (ping sin timestamp).

## Fase 1 (control fiable, riesgo bajo)
- La tablet espejo no envía `paused`/`t` en el empuje de 2 s.
- Acciones `play` / `pause` explícitas (UI optimista en tablet), en vez de `toggle`.
- `sid` por instancia de enlace + último seq por `sid`; no hacer ack de lo descartado por seq viejo sin avisar.
- Cola/mapa de pendientes por `seq` en vez de `pendingRef`.
- Replay del servidor por rol, sin `seq` ni claves `None`, solo al otro rol.
- No enviar JPEG si la tablet recibe WebRTC (`video_ok`).
- Medir RTT (ping con timestamp) y mostrarlo junto a `salaLinkLabel`.
- Tests por cada punto.

## Fase 2 (red mala)
- Fotogramas con contrapresión (1 en vuelo, descartar viejos), binarios, por WebSocket aparte.
- Dibujos por operaciones (id + versión por elemento), fiables, con instantánea periódica.
- Backend: cola de envío por conexión (control con prioridad, frames cola de 1).

## Fase 3 (si hace falta)
- TURN con credenciales efímeras (Cloudflare Realtime: 0,05 USD/GB, 1000 GB gratis/mes; región UE sin verificar) + `maxBitrate`/`degradationPreference`/ICE restart.
- Tablet con copia local del vídeo y solo sincronización de órdenes+tiempo (revisar derechos de Veo/footballclub.pro).

## Medición
RTT p50/p95 por canal, `bufferedAmount`, fotogramas enviados vs descartados, `getStats()` (tipo de candidato, RTT, fps).

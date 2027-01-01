'use client'

import { useEffect, useMemo, useRef, useState } from 'react'

const CACHE_NAME = 'kabine-clips-v1'
/** Máximo de clips guardados en el navegador; al pasarse se borran los más antiguos. */
const MAX_CACHED = 80
const CONCURRENCY = 2

export interface OfflineClips {
  /** url remota → url local (blob:) ya lista para reproducir sin red */
  local: Map<string, string>
  total: number
  ready: number
}

async function openCache(): Promise<Cache | null> {
  try {
    return typeof caches !== 'undefined' ? await caches.open(CACHE_NAME) : null
  } catch {
    return null
  }
}

async function loadBlob(url: string, cache: Cache | null, signal: AbortSignal): Promise<Blob> {
  const hit = cache ? await cache.match(url) : undefined
  if (hit) return hit.blob()
  const res = await fetch(url, { mode: 'cors', signal })
  if (!res.ok) throw new Error(`clip ${res.status}`)
  if (cache) {
    try {
      await cache.put(url, res.clone())
      const keys = await cache.keys()
      for (const old of keys.slice(0, Math.max(0, keys.length - MAX_CACHED))) await cache.delete(old)
    } catch {
      // Cuota llena o navegador sin caché: se reproduce igual desde memoria.
    }
  }
  return res.blob()
}

/**
 * Descarga los clips de la presentación al navegador (Cache Storage) antes de que toquen,
 * para que al pasar de diapositiva arranquen al instante y sin depender de la red.
 * Las siguientes presentaciones con los mismos clips ya los tienen guardados.
 */
export function useOfflineClips(urls: string[]): OfflineClips {
  const key = urls.join('\n')
  const list = useMemo(() => (key ? key.split('\n') : []), [key])
  const [local, setLocal] = useState<Map<string, string>>(() => new Map())
  const made = useRef<string[]>([])

  useEffect(() => {
    if (list.length === 0) return
    const ctrl = new AbortController()
    let next = 0

    const worker = async (cache: Cache | null) => {
      while (!ctrl.signal.aborted) {
        const url = list[next++]
        if (!url) return
        try {
          const blob = await loadBlob(url, cache, ctrl.signal)
          if (ctrl.signal.aborted) return
          const objectUrl = URL.createObjectURL(blob)
          made.current.push(objectUrl)
          setLocal((prev) => new Map(prev).set(url, objectUrl))
        } catch {
          // Sin red o sin CORS: esa diapositiva seguirá usando la URL remota.
        }
      }
    }

    void openCache().then((cache) => Promise.all(Array.from({ length: CONCURRENCY }, () => worker(cache))))

    return () => ctrl.abort()
  }, [list])

  useEffect(
    () => () => {
      made.current.forEach((u) => URL.revokeObjectURL(u))
      made.current = []
    },
    [],
  )

  return { local, total: list.length, ready: list.filter((u) => local.has(u)).length }
}

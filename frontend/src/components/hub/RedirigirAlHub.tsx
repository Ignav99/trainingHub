'use client'

import { Suspense, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { destinoHubDeUrl, type PestanaHub } from '@/lib/hubNavegacion'
import { useHub } from '@/stores/hubStore'

const RUTA_POR_PESTANA: Record<PestanaHub, string> = {
  mensajes: '/comunicacion',
  llamamientos: '/llamamientos',
  pagina: '/',
}

function Redirige({ pestana }: { pestana: PestanaHub }) {
  const router = useRouter()
  const params = useSearchParams()
  const consulta = params.toString()

  useEffect(() => {
    const destino = destinoHubDeUrl(RUTA_POR_PESTANA[pestana] + (consulta ? `?${consulta}` : ''))
    useHub.getState().abrir(destino?.tab ?? pestana, {
      llamamientoId: destino?.llamamientoId,
      conversacionId: destino?.conversacionId,
      hilo: destino?.hilo,
      desdeRedireccion: true,
    })
    // El panel vive en el layout: basta con ir al inicio (la ruta del panel es "/").
    router.replace('/')
  }, [router, pestana, consulta])

  return null
}

/** Las rutas antiguas /comunicacion y /llamamientos abren el hub en su pestaña y vuelven al inicio. */
export function RedirigirAlHub({ pestana }: { pestana: PestanaHub }) {
  return (
    <Suspense fallback={null}>
      <Redirige pestana={pestana} />
    </Suspense>
  )
}

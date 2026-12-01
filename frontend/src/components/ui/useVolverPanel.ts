'use client'

import { usePathname, useRouter } from 'next/navigation'
import { decidirVolver } from '@/lib/volver'
import { decidirVolverPanel } from '@/lib/volverPanel'

interface Opciones {
  subvista: boolean
  desdeRedireccion: boolean
  /** Vuelve a la lista del panel. */
  alSubvista: () => void
  cerrar: () => void
}

/** Acción de la flecha «volver» de un panel lateral. */
export function useVolverPanel({ subvista, desdeRedireccion, alSubvista, cerrar }: Opciones): () => void {
  const router = useRouter()
  const ruta = usePathname() || ''
  return () => {
    const accion = decidirVolverPanel({
      subvista,
      desdeRedireccion,
      ruta,
      hayPaginaPrevia:
        decidirVolver({ referrer: document.referrer, origen: window.location.origin, longitudHistorial: window.history.length }) === 'atras',
    })
    if (accion === 'subvista') return alSubvista()
    cerrar()
    if (accion === 'cerrar-y-plantilla') router.replace('/plantilla')
  }
}

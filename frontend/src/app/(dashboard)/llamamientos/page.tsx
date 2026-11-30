'use client'

import { RedirigirAlHub } from '@/components/hub/RedirigirAlHub'

/** Los llamamientos viven en el hub flotante: esta ruta conserva los enlaces antiguos (?id=). */
export default function LlamamientosPage() {
  return <RedirigirAlHub pestana="llamamientos" />
}

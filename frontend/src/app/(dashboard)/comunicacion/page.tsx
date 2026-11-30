'use client'

import { RedirigirAlHub } from '@/components/hub/RedirigirAlHub'

/** La comunicación vive en el hub flotante: esta ruta solo conserva los enlaces antiguos (?c=). */
export default function ComunicacionPage() {
  return <RedirigirAlHub pestana="mensajes" />
}

// Lógica pura de los invitados externos de sesión (sin alias `@/`: la prueba la importa con ruta relativa).
// Espejo de backend/app/services/sesion_invitados.py: mismos límites y misma limpieza.

export const MAX_NOMBRE_INVITADO = 80
export const MAX_POSICION_INVITADO = 40
export const MAX_INVITADOS_POR_SESION = 30

export interface InvitadoExternoLike {
  id: string
  nombre: string
  posicion?: string | null
}

export type ResultadoInvitado =
  | { ok: true; nombre: string; posicion: string | null }
  | { ok: false; error: string }

function limpiar(valor: string | null | undefined): string {
  return (valor ?? '').split(/\s+/).filter(Boolean).join(' ')
}

/** Valida y limpia el formulario de "Añadir invitado": espacios colapsados, nombre obligatorio. */
export function prepararInvitado(nombre: string, posicion?: string | null): ResultadoInvitado {
  const n = limpiar(nombre)
  if (!n) return { ok: false, error: 'Escribe el nombre del invitado' }
  if (n.length > MAX_NOMBRE_INVITADO) {
    return { ok: false, error: `El nombre admite hasta ${MAX_NOMBRE_INVITADO} caracteres` }
  }
  const p = limpiar(posicion)
  if (p.length > MAX_POSICION_INVITADO) {
    return { ok: false, error: `La posición admite hasta ${MAX_POSICION_INVITADO} caracteres` }
  }
  return { ok: true, nombre: n, posicion: p || null }
}

/** Lista nueva con el invitado añadido (sin duplicar por id). */
export function conInvitado<T extends InvitadoExternoLike>(lista: readonly T[], nuevo: T): T[] {
  return lista.some((i) => i.id === nuevo.id) ? [...lista] : [...lista, nuevo]
}

/** Lista nueva sin el invitado indicado. */
export function sinInvitado<T extends InvitadoExternoLike>(lista: readonly T[], id: string): T[] {
  return lista.filter((i) => i.id !== id)
}

/** "Nombre · Posición" para listas y avisos accesibles. */
export function etiquetaInvitado(i: InvitadoExternoLike): string {
  return i.posicion ? `${i.nombre} · ${i.posicion}` : i.nombre
}

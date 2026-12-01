import { create } from 'zustand'
import type { PestanaHub } from '@/lib/hubNavegacion'
import { useStaffPanel } from '@/stores/staffPanelStore'

export interface ConversacionAbierta {
  id: string
  /** 'canal' = #general, #avisos o hilo; 'directo' = chat heredado sin ámbito. */
  origen: 'canal' | 'directo'
}

interface OpcionesAbrir {
  llamamientoId?: string
  conversacionId?: string
  origen?: ConversacionAbierta['origen']
  hilo?: boolean
  /** Llegó por una ruta antigua redirigida a «/». */
  desdeRedireccion?: boolean
}

interface HubState {
  abierto: boolean
  tab: PestanaHub
  llamamientoId: string | null
  /** Abrir además el hilo del llamamiento resaltado (se consume una vez). */
  abrirHilo: boolean
  desdeRedireccion: boolean
  conversacion: ConversacionAbierta | null
  abrir: (tab?: PestanaHub, opciones?: OpcionesAbrir) => void
  cerrar: () => void
  setTab: (tab: PestanaHub) => void
  elegirConversacion: (c: ConversacionAbierta | null) => void
  consumirHilo: () => void
}

export const useHub = create<HubState>()((set) => ({
  abierto: false,
  tab: 'mensajes',
  llamamientoId: null,
  abrirHilo: false,
  desdeRedireccion: false,
  conversacion: null,
  abrir: (tab = 'mensajes', opciones = {}) => {
    // El panel del staff y el hub comparten el borde derecho: nunca los dos a la vez.
    useStaffPanel.getState().cerrar()
    set({
      abierto: true,
      tab,
      llamamientoId: opciones.llamamientoId ?? null,
      abrirHilo: !!opciones.hilo && !!opciones.llamamientoId,
      desdeRedireccion: !!opciones.desdeRedireccion,
      conversacion: opciones.conversacionId
        ? { id: opciones.conversacionId, origen: opciones.origen ?? 'canal' }
        : null,
    })
  },
  cerrar: () => set({ abierto: false, desdeRedireccion: false }),
  setTab: (tab) => set({ tab }),
  elegirConversacion: (conversacion) => set({ conversacion }),
  consumirHilo: () => set({ abrirHilo: false }),
}))

'use client'

import { Suspense, useCallback, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { ListaCanales } from '@/components/comunicacion/ListaCanales'
import { VistaConversacion } from '@/components/comunicacion/VistaConversacion'
import { useCanales } from '@/lib/hooks/useComunicacion'
import { cn } from '@/lib/utils'

function Comunicacion() {
  const params = useSearchParams()
  const router = useRouter()
  const seleccion = params.get('c')
  const { data, error, isLoading, mutate, noDisponible } = useCanales()

  const abrir = useCallback(
    (id: string | null) => router.replace(id ? `/comunicacion?c=${id}` : '/comunicacion', { scroll: false }),
    [router],
  )

  // En escritorio, sin canal elegido se abre #general. En móvil se ve primero la lista.
  useEffect(() => {
    const general = data?.canales[0]
    if (!seleccion && general && window.matchMedia('(min-width: 1024px)').matches) abrir(general.id)
  }, [seleccion, data, abrir])

  return (
    <div className="mx-auto flex h-[calc(100dvh-13rem)] min-h-[26rem] w-full min-w-0 max-w-6xl flex-col gap-3 lg:h-[calc(100dvh-10rem)] [[data-banda=plegada]_&]:max-w-none">
      <header className={cn(seleccion && 'hidden lg:block')}>
        <h1 className="cal-titulo text-2xl text-foreground">Comunicación</h1>
        <p className="text-sm text-muted-foreground">Canal interno del club. Todo queda fechado y nada se borra.</p>
      </header>
      <div className="cal-linea grid min-h-0 flex-1 bg-card lg:grid-cols-[18rem_minmax(0,1fr)]">
        <aside className={cn('min-h-0 overflow-y-auto border-border lg:border-r', seleccion && 'hidden lg:block')}>
          <ListaCanales
            datos={data}
            cargando={isLoading && !data}
            error={error && !data ? error : null}
            noDisponible={noDisponible}
            onReintentar={() => mutate()}
            seleccion={seleccion}
            onElegir={abrir}
          />
        </aside>
        <section className={cn('min-h-0 min-w-0', seleccion ? 'flex' : 'hidden lg:flex')}>
          {noDisponible ? (
            <div role="status" className="m-auto max-w-sm space-y-1 p-6 text-center">
              <p className="text-sm font-semibold text-foreground">El canal del club aún no está disponible</p>
              <p className="text-sm text-muted-foreground">Se activa cuando el administrador termine la actualización. El tablero del equipo sigue funcionando.</p>
            </div>
          ) : seleccion ? (
            <VistaConversacion key={seleccion} conversacionId={seleccion} onVolver={() => abrir(null)} />
          ) : (
            <p className="m-auto p-6 text-sm text-muted-foreground">Elige un canal.</p>
          )}
        </section>
      </div>
    </div>
  )
}

export default function ComunicacionPage() {
  return (
    <Suspense fallback={null}>
      <Comunicacion />
    </Suspense>
  )
}

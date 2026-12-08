'use client'

import Image from 'next/image'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { useClubStore } from '@/stores/clubStore'
import { useEquipoStore } from '@/stores/equipoStore'

export interface BreadcrumbItem {
  label: string
  href?: string
}

interface PageHeaderProps {
  title: string
  description?: string
  actions?: React.ReactNode
  breadcrumbs?: BreadcrumbItem[]
}

export function PageHeader({ title, description, actions, breadcrumbs }: PageHeaderProps) {
  const theme = useClubStore((s) => s.theme)
  const organizacion = useClubStore((s) => s.organizacion)
  const equipoActivo = useEquipoStore((s) => s.equipoActivo)

  return (
    <div className="mb-4 min-w-0 max-w-full md:mb-6">
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav className="tira-chips !gap-1 text-sm text-muted-foreground mb-2 min-w-0 max-md:min-h-9 max-md:items-center">
          {breadcrumbs.map((crumb, i) => (
            <span key={i} className="flex items-center gap-1 shrink-0">
              {i > 0 && <ChevronRight className="h-3 w-3 shrink-0" />}
              {crumb.href ? (
                <Link href={crumb.href} className="hover:text-foreground transition-colors">
                  {crumb.label}
                </Link>
              ) : (
                <span className="text-foreground font-medium">{crumb.label}</span>
              )}
            </span>
          ))}
        </nav>
      )}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 min-w-0">
        <div className="flex items-center gap-4 min-w-0">
          {theme.logoUrl ? (
            <Image src={theme.logoUrl} alt="" width={44} height={44} className="hidden sm:block h-11 w-11 shrink-0 object-contain" unoptimized />
          ) : (
            <span
              className="hidden sm:flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-lg font-bold text-white"
              style={{ backgroundColor: theme.colorPrimario }}
            >
              {(organizacion?.nombre || 'T')[0]}
            </span>
          )}
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight break-words sm:text-2xl">{title}</h1>
            {description ? (
              <p className="text-sm text-muted-foreground mt-0.5 break-words">{description}</p>
            ) : equipoActivo ? (
              <p className="text-sm text-muted-foreground mt-0.5 truncate">
                {equipoActivo.nombre}
                {equipoActivo.temporada && <span className="ml-1">· {equipoActivo.temporada}</span>}
              </p>
            ) : null}
          </div>
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2 min-w-0 w-full sm:w-auto sm:justify-end">
            {actions}
          </div>
        )}
      </div>
    </div>
  )
}

/** "SamCam · jue 3 dic · amistoso": para que se vea sobre qué partido se convoca. */
export function etiquetaPartido(
  p: { fecha?: string | null; competicion?: string | null; rival?: { nombre?: string | null } | null } | null | undefined,
): string {
  if (!p) return ''
  const rival = p.rival?.nombre || 'Rival'
  let fecha = ''
  if (p.fecha) {
    const d = new Date(`${String(p.fecha).slice(0, 10)}T12:00:00`)
    if (!Number.isNaN(d.getTime())) {
      fecha = d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '')
    }
  }
  const tipo = p.competicion === 'amistoso' ? 'amistoso' : ''
  return [rival, fecha, tipo].filter(Boolean).join(' · ')
}

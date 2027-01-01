-- Propuesta de descripción y etiquetas generada por IA para un corte (no pisa lo que puso la persona).
alter table public.biblioteca_cortes
  add column if not exists ia_propuesta jsonb,
  add column if not exists ia_analizado_at timestamptz;

comment on column public.biblioteca_cortes.ia_propuesta is
  'Propuesta de la IA pendiente de revisar: descripcion, fase, subfase, etiquetas, confianza, observaciones, modelo.';

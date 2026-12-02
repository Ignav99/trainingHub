-- Migration 097: normas para convocar (quien puede subir a que equipo).
-- Aditiva e idempotente: dos columnas con valor por defecto y una tabla nueva. No toca datos existentes.
--   equipos.nivel               1..99, 1 = el equipo mas alto (primer equipo). NULL = sin nivel.
--   jugadores.convocable_superior  false por defecto: nadie sube hasta que se marque.
--   reglas_convocatoria         pares origen -> destino permitidos (definidos en Gestion).
-- El flag organizaciones.config.reglas_convocatoria (JSON, ya existente) activa la exigencia;
-- apagado, todo funciona como antes.
-- Aplicar: psql $DATABASE_URL -f backend/database/migrations/097_reglas_convocatoria.sql
-- La copia en supabase/migrations es identica salvo BEGIN/COMMIT (la CLI ya envuelve).

SET LOCAL lock_timeout = '5s';

ALTER TABLE equipos ADD COLUMN IF NOT EXISTS nivel INTEGER;
DO $$ BEGIN
    ALTER TABLE equipos ADD CONSTRAINT equipos_nivel_rango CHECK (nivel IS NULL OR nivel BETWEEN 1 AND 99);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE jugadores ADD COLUMN IF NOT EXISTS convocable_superior BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS reglas_convocatoria (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL,
    equipo_origen_id UUID NOT NULL REFERENCES equipos(id) ON DELETE CASCADE,
    equipo_destino_id UUID NOT NULL REFERENCES equipos(id) ON DELETE CASCADE,
    creado_por UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT reglas_convocatoria_distintos CHECK (equipo_origen_id <> equipo_destino_id),
    CONSTRAINT reglas_convocatoria_par_unico UNIQUE (equipo_origen_id, equipo_destino_id)
);

CREATE INDEX IF NOT EXISTS idx_reglas_convocatoria_org ON reglas_convocatoria (organizacion_id);

-- RLS de respaldo (el backend usa service role; esto protege el acceso con anon key)
ALTER TABLE reglas_convocatoria ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS reglas_convocatoria_select_org ON reglas_convocatoria;
CREATE POLICY reglas_convocatoria_select_org ON reglas_convocatoria FOR SELECT
    USING (organizacion_id IN (SELECT public.user_org_ids()));

-- Verificacion tras aplicar:
--   SELECT column_name FROM information_schema.columns WHERE table_name='equipos' AND column_name='nivel';
--   SELECT column_name FROM information_schema.columns WHERE table_name='jugadores' AND column_name='convocable_superior';
--   SELECT policyname FROM pg_policies WHERE tablename='reglas_convocatoria';
--
-- ROLLBACK (manual; borra solo lo que crea esta migracion):
--   BEGIN;
--   DROP POLICY IF EXISTS reglas_convocatoria_select_org ON reglas_convocatoria;
--   DROP INDEX IF EXISTS idx_reglas_convocatoria_org;
--   DROP TABLE IF EXISTS reglas_convocatoria;
--   ALTER TABLE jugadores DROP COLUMN IF EXISTS convocable_superior;
--   ALTER TABLE equipos DROP CONSTRAINT IF EXISTS equipos_nivel_rango;
--   ALTER TABLE equipos DROP COLUMN IF EXISTS nivel;
--   COMMIT;
-- El codigo tolera que la 097 no este aplicada (las reglas quedan desactivadas, nada se bloquea).

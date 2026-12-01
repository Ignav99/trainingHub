-- Migration 096: invitados efimeros de sesion.
-- Aditiva e idempotente: una tabla nueva, un indice y RLS. No toca jugadores ni datos existentes.
-- Un invitado externo es SOLO un nombre (y posicion opcional) dentro de una sesion: sin ficha,
-- sin carga, sin historial. Si se usa en otra sesion se vuelve a crear. Las filas antiguas de
-- jugadores con tipo_jugador = 'invitado' NO se tocan y siguen funcionando en sesiones historicas.
-- audit_log NO se toca: el alta y el borrado auditan con 'crear' y 'eliminar' (ya permitidas).
-- Aplicar: psql $DATABASE_URL -f backend/database/migrations/096_sesion_invitados.sql
-- La copia en supabase/migrations es identica salvo BEGIN/COMMIT (la CLI ya envuelve).

BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS sesion_invitados (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sesion_id UUID NOT NULL REFERENCES sesiones(id) ON DELETE CASCADE,
    organizacion_id UUID NOT NULL,
    nombre TEXT NOT NULL CHECK (char_length(btrim(nombre)) BETWEEN 1 AND 80),
    posicion TEXT,
    creado_por UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sesion_invitados_sesion ON sesion_invitados (sesion_id);

-- RLS de respaldo (el backend usa service role; esto protege el acceso con anon key)
ALTER TABLE sesion_invitados ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sesion_invitados_select_org ON sesion_invitados;
CREATE POLICY sesion_invitados_select_org ON sesion_invitados FOR SELECT
    USING (organizacion_id IN (SELECT public.user_org_ids()));

COMMIT;

-- Verificacion tras aplicar:
--   SELECT column_name, data_type FROM information_schema.columns
--     WHERE table_name = 'sesion_invitados' ORDER BY ordinal_position;   -- 7 columnas
--   SELECT policyname FROM pg_policies WHERE tablename = 'sesion_invitados';  -- sesion_invitados_select_org
--   SELECT count(*) FROM jugadores WHERE tipo_jugador = 'invitado';   -- sin cambios (11 filas antiguas)
--
-- ROLLBACK (manual; borra solo lo que crea esta migracion y los invitados efimeros guardados):
--   BEGIN;
--   DROP POLICY IF EXISTS sesion_invitados_select_org ON sesion_invitados;
--   DROP INDEX IF EXISTS idx_sesion_invitados_sesion;
--   DROP TABLE IF EXISTS sesion_invitados;
--   COMMIT;
-- El codigo tolera que la 096 no este aplicada (503 solo en las rutas de invitados externos).

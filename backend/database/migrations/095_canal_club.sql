-- Migration 095: canal interno del club.
-- Aditiva e idempotente: columnas nuevas, una tabla nueva, un trigger, indices y backfill.
-- No borra ni reescribe datos existentes (el backfill de organizacion_id dispara el trigger
-- updated_at de la 007 en las conversaciones de equipo heredadas: solo cambia esa marca).
--   0. Red de seguridad: crea conversaciones, mensajes y conversacion_participantes si la
--      007 (database/migrations/007_enhanced_data_model.sql) no llego a aplicarse.
--   1. conversaciones.organizacion_id (backfill desde equipos), ambito ('general' | 'avisos' |
--      'llamamiento') y referencia_id (id del llamamiento en los hilos de llamamiento).
--      Las conversaciones sin equipo (directas heredadas) NO reciben organizacion: siguen
--      dando 404 en el chat heredado, como hoy.
--   2. tipo 'club' permitido; un canal por ambito y club; un hilo por llamamiento.
--   3. Trigger: la organizacion de una conversacion de equipo es siempre la de su equipo.
--   4. mensajes: borrado logico, edicion fechada y enlace a jugador/sesion/partido.
--      mensajes_ediciones guarda cada version anterior (constancia).
--   5. Backfill: #general y #avisos por club con todo el staff y la directiva dentro.
--   6. RLS: lectura por participante (como la 007), no por organizacion: un jugador del club
--      con la anon key no lee el canal.
-- audit_log NO se toca: el canal audita con 'actualizar' y 'eliminar' (ya permitidas).
-- Aplicar: psql $DATABASE_URL -f backend/database/migrations/095_canal_club.sql
-- La copia en supabase/migrations es identica salvo BEGIN/COMMIT (la CLI ya envuelve).

BEGIN;
SET LOCAL lock_timeout = '5s';

-- 0. Tablas del chat (solo si faltan) -------------------------------------------
CREATE TABLE IF NOT EXISTS conversaciones (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    equipo_id UUID REFERENCES equipos(id),
    tipo VARCHAR(20) NOT NULL,
    nombre VARCHAR(255),
    creado_por UUID NOT NULL REFERENCES usuarios(id),
    activa BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mensajes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversacion_id UUID NOT NULL REFERENCES conversaciones(id) ON DELETE CASCADE,
    autor_id UUID NOT NULL REFERENCES usuarios(id),
    contenido TEXT NOT NULL,
    tipo VARCHAR(20) DEFAULT 'texto' CHECK (tipo IN ('texto', 'imagen', 'archivo', 'sistema')),
    archivo_url TEXT,
    fijado BOOLEAN DEFAULT false,
    editado BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS conversacion_participantes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversacion_id UUID NOT NULL REFERENCES conversaciones(id) ON DELETE CASCADE,
    usuario_id UUID NOT NULL REFERENCES usuarios(id),
    rol VARCHAR(20) DEFAULT 'miembro' CHECK (rol IN ('admin', 'miembro')),
    ultimo_leido TIMESTAMPTZ,
    silenciado BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (conversacion_id, usuario_id)
);
CREATE INDEX IF NOT EXISTS idx_mensajes_conversacion ON mensajes (conversacion_id);

-- 1. Organizacion, ambito y referencia ------------------------------------------
ALTER TABLE conversaciones ADD COLUMN IF NOT EXISTS organizacion_id UUID REFERENCES organizaciones(id) ON DELETE CASCADE;
ALTER TABLE conversaciones ADD COLUMN IF NOT EXISTS ambito VARCHAR(20);
ALTER TABLE conversaciones ADD COLUMN IF NOT EXISTS referencia_id UUID;
CREATE INDEX IF NOT EXISTS idx_conversaciones_org ON conversaciones (organizacion_id, tipo);

UPDATE conversaciones c
SET organizacion_id = e.organizacion_id
FROM equipos e
WHERE c.organizacion_id IS NULL
  AND c.equipo_id = e.id
  AND e.organizacion_id IS NOT NULL;

-- 2. Tipos y unicidad -----------------------------------------------------------
-- El CHECK inline de la 007 no tiene nombre fijo: se quitan los CHECK de la tabla que usan
-- la COLUMNA tipo (por conkey, no por texto; incluidos los de esta migracion si se reaplica),
-- avisando con NOTICE de cada uno, y se vuelven a crear abajo.
DO $do$
DECLARE r record;
BEGIN
    FOR r IN
        SELECT c.conname, pg_get_constraintdef(c.oid) AS definicion
        FROM pg_constraint c
        JOIN pg_attribute a
          ON a.attrelid = c.conrelid
         AND a.attnum = ANY (c.conkey)
        WHERE c.conrelid = 'public.conversaciones'::regclass
          AND c.contype = 'c'
          AND a.attname = 'tipo'
          AND NOT a.attisdropped
    LOOP
        RAISE NOTICE '095: se quita el CHECK % de conversaciones: %', r.conname, r.definicion;
        EXECUTE format('ALTER TABLE public.conversaciones DROP CONSTRAINT %I', r.conname);
    END LOOP;
END
$do$;

ALTER TABLE conversaciones DROP CONSTRAINT IF EXISTS conversaciones_tipo_check;
ALTER TABLE conversaciones ADD CONSTRAINT conversaciones_tipo_check
    CHECK (tipo IN ('directa', 'grupo', 'canal', 'club')) NOT VALID;

ALTER TABLE conversaciones DROP CONSTRAINT IF EXISTS conversaciones_ambito_check;
ALTER TABLE conversaciones ADD CONSTRAINT conversaciones_ambito_check
    CHECK (ambito IS NULL OR ambito IN ('general', 'avisos', 'llamamiento')) NOT VALID;

ALTER TABLE conversaciones DROP CONSTRAINT IF EXISTS conversaciones_club_coherente;
ALTER TABLE conversaciones ADD CONSTRAINT conversaciones_club_coherente CHECK (
    (tipo <> 'club' OR (organizacion_id IS NOT NULL AND equipo_id IS NULL AND COALESCE(ambito, '') IN ('general', 'avisos')))
    AND (ambito IS DISTINCT FROM 'llamamiento' OR (organizacion_id IS NOT NULL AND referencia_id IS NOT NULL))
) NOT VALID;

CREATE UNIQUE INDEX IF NOT EXISTS uq_conversaciones_canal_club
    ON conversaciones (organizacion_id, ambito) WHERE tipo = 'club';
CREATE UNIQUE INDEX IF NOT EXISTS uq_conversaciones_hilo_llamamiento
    ON conversaciones (referencia_id) WHERE ambito = 'llamamiento';

-- 3. La organizacion de una conversacion de equipo es la de su equipo ------------
CREATE OR REPLACE FUNCTION public.conversaciones_misma_org()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $fn$
DECLARE
    org_equipo UUID;
BEGIN
    IF NEW.equipo_id IS NULL THEN
        RETURN NEW;
    END IF;
    SELECT e.organizacion_id INTO org_equipo FROM public.equipos e WHERE e.id = NEW.equipo_id;
    IF NEW.organizacion_id IS NULL THEN
        NEW.organizacion_id := org_equipo;
    ELSIF org_equipo IS DISTINCT FROM NEW.organizacion_id THEN
        RAISE EXCEPTION 'conversaciones: el equipo % no es de la organizacion %',
            NEW.equipo_id, NEW.organizacion_id
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_conversaciones_misma_org ON conversaciones;
CREATE TRIGGER trg_conversaciones_misma_org
    BEFORE INSERT OR UPDATE OF equipo_id, organizacion_id ON conversaciones
    FOR EACH ROW EXECUTE FUNCTION public.conversaciones_misma_org();

-- 4. Mensajes: constancia y enlaces -----------------------------------------------
ALTER TABLE mensajes ADD COLUMN IF NOT EXISTS editado_en TIMESTAMPTZ;
ALTER TABLE mensajes ADD COLUMN IF NOT EXISTS borrado_en TIMESTAMPTZ;
ALTER TABLE mensajes ADD COLUMN IF NOT EXISTS borrado_por UUID REFERENCES usuarios(id) ON DELETE SET NULL;
ALTER TABLE mensajes ADD COLUMN IF NOT EXISTS entidad_tipo VARCHAR(20);
ALTER TABLE mensajes ADD COLUMN IF NOT EXISTS entidad_id UUID;

ALTER TABLE mensajes DROP CONSTRAINT IF EXISTS mensajes_entidad_check;
ALTER TABLE mensajes ADD CONSTRAINT mensajes_entidad_check CHECK (
    (entidad_tipo IS NULL AND entidad_id IS NULL)
    OR (entidad_tipo IN ('jugador', 'sesion', 'partido') AND entidad_id IS NOT NULL)
) NOT VALID;
CREATE INDEX IF NOT EXISTS idx_mensajes_conversacion_fecha ON mensajes (conversacion_id, created_at DESC);

CREATE TABLE IF NOT EXISTS mensajes_ediciones (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    mensaje_id UUID NOT NULL REFERENCES mensajes(id) ON DELETE CASCADE,
    contenido_anterior TEXT NOT NULL,
    editado_por UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    editado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mensajes_ediciones_mensaje ON mensajes_ediciones (mensaje_id, editado_en);

-- 5. Backfill: #general y #avisos por club, con staff y directiva ---------------
-- creado_por: la directiva mas antigua del club; si no hay, el usuario mas antiguo.
INSERT INTO conversaciones (organizacion_id, tipo, ambito, nombre, creado_por)
SELECT o.id, 'club', canal.ambito, canal.nombre, autor.id
FROM organizaciones o
CROSS JOIN (VALUES ('general', 'General'), ('avisos', 'Avisos de la directiva')) AS canal(ambito, nombre)
CROSS JOIN LATERAL (
    SELECT u.id
    FROM usuarios u
    WHERE u.organizacion_id = o.id
    ORDER BY COALESCE(u.rol IN ('presidente', 'administrador_club', 'coordinador_club',
                                'director_deportivo', 'secretario', 'admin'), FALSE) DESC,
             u.created_at NULLS LAST,
             u.id
    LIMIT 1
) autor
WHERE NOT EXISTS (
    SELECT 1 FROM conversaciones x
    WHERE x.organizacion_id = o.id AND x.tipo = 'club' AND x.ambito = canal.ambito
);

-- Entran leidos desde ahora: el historico no cuenta como pendiente.
INSERT INTO conversacion_participantes (conversacion_id, usuario_id, rol, ultimo_leido)
SELECT c.id,
       u.id,
       CASE WHEN u.rol IN ('presidente', 'administrador_club', 'coordinador_club',
                           'director_deportivo', 'secretario', 'admin')
            THEN 'admin' ELSE 'miembro' END,
       NOW()
FROM conversaciones c
JOIN usuarios u ON u.organizacion_id = c.organizacion_id
WHERE c.tipo = 'club'
  AND u.activo IS DISTINCT FROM FALSE
  AND u.rol IS DISTINCT FROM 'superadmin_plataforma'
  AND (
      u.rol IN ('presidente', 'administrador_club', 'coordinador_club',
                'director_deportivo', 'secretario', 'admin')
      OR EXISTS (
          SELECT 1
          FROM usuarios_equipos ue
          JOIN equipos e ON e.id = ue.equipo_id
          WHERE ue.usuario_id = u.id
            AND e.organizacion_id = c.organizacion_id
            AND COALESCE(ue.rol_en_equipo, '') NOT IN ('jugador', 'tutor')
      )
  )
ON CONFLICT (conversacion_id, usuario_id) DO NOTHING;

-- 6. RLS de respaldo (el backend usa service role) --------------------------------
-- Las politicas de lectura por participante de la 007 siguen valiendo para el canal.
ALTER TABLE conversaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE mensajes ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversacion_participantes ENABLE ROW LEVEL SECURITY;
ALTER TABLE mensajes_ediciones ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS mensajes_ediciones_select_participante ON mensajes_ediciones;
CREATE POLICY mensajes_ediciones_select_participante ON mensajes_ediciones FOR SELECT
    USING (mensaje_id IN (
        SELECT m.id
        FROM mensajes m
        JOIN conversacion_participantes p ON p.conversacion_id = m.conversacion_id
        WHERE p.usuario_id = auth.uid()
    ));

COMMIT;

-- Verificacion tras aplicar:
--   SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
--     WHERE conrelid = 'public.conversaciones'::regclass AND contype = 'c';   -- tipo incluye 'club'
--   SELECT organizacion_id, count(*) FROM conversaciones WHERE tipo = 'club' GROUP BY 1;  -- 2 por club
--   SELECT c.ambito, count(p.*) FROM conversaciones c
--     JOIN conversacion_participantes p ON p.conversacion_id = c.id
--     WHERE c.tipo = 'club' GROUP BY 1;   -- staff + directiva, sin jugadores
--   SELECT count(*) FROM conversaciones WHERE equipo_id IS NOT NULL AND organizacion_id IS NULL;  -- 0
--
-- ROLLBACK (manual y en este orden; borra solo lo que crea esta migracion):
--   BEGIN;
--   DROP POLICY IF EXISTS mensajes_ediciones_select_participante ON mensajes_ediciones;
--   DROP TABLE IF EXISTS mensajes_ediciones;
--   DROP TRIGGER IF EXISTS trg_conversaciones_misma_org ON conversaciones;
--   DROP FUNCTION IF EXISTS public.conversaciones_misma_org();
--   UPDATE llamamientos_jugador SET conversacion_id = NULL WHERE conversacion_id IN (
--     SELECT id FROM conversaciones WHERE ambito = 'llamamiento');
--   DELETE FROM conversaciones WHERE tipo = 'club' OR ambito = 'llamamiento';
--   ALTER TABLE conversaciones DROP CONSTRAINT IF EXISTS conversaciones_club_coherente;
--   ALTER TABLE conversaciones DROP CONSTRAINT IF EXISTS conversaciones_ambito_check;
--   ALTER TABLE conversaciones DROP CONSTRAINT IF EXISTS conversaciones_tipo_check;
--   ALTER TABLE conversaciones ADD CONSTRAINT conversaciones_tipo_check
--     CHECK (tipo IN ('directa','grupo','canal')) NOT VALID;
--   DROP INDEX IF EXISTS uq_conversaciones_canal_club;
--   DROP INDEX IF EXISTS uq_conversaciones_hilo_llamamiento;
--   DROP INDEX IF EXISTS idx_conversaciones_org;
--   DROP INDEX IF EXISTS idx_mensajes_conversacion_fecha;
--   ALTER TABLE mensajes DROP CONSTRAINT IF EXISTS mensajes_entidad_check;
--   ALTER TABLE mensajes DROP COLUMN IF EXISTS entidad_id, DROP COLUMN IF EXISTS entidad_tipo,
--     DROP COLUMN IF EXISTS borrado_por, DROP COLUMN IF EXISTS borrado_en, DROP COLUMN IF EXISTS editado_en;
--   ALTER TABLE conversaciones DROP COLUMN IF EXISTS referencia_id, DROP COLUMN IF EXISTS ambito,
--     DROP COLUMN IF EXISTS organizacion_id;
--   COMMIT;
-- El codigo de la Fase 4 tolera que la 095 no este aplicada (503 solo en el canal).

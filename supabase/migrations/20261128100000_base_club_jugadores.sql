-- Migration 094: base de jugadores del club.
-- Aditiva: tres tablas nuevas, una columna nueva en equipos y una accion mas
-- permitida en audit_log. No borra ni reescribe datos existentes.
--   1. temporadas: catalogo de temporadas por club (backfill desde equipos.temporada).
--   2. jugador_equipo_temporada: equipo principal de cada jugador en cada temporada.
--      Varias filas por temporada si cambia de equipo a mitad; una sola abierta
--      (fecha_baja IS NULL). jugadores.equipo_id sigue siendo el equipo principal
--      ACTUAL (denormalizado, compatibilidad con todo el codigo existente).
--   3. llamamientos_jugador: un equipo del club pide contar con un jugador de otro;
--      el equipo de origen acepta o rechaza.
-- jugadores.equipo_id conserva ON DELETE CASCADE: pasarlo a RESTRICT bloquearia el
-- borrado en cascada organizaciones -> equipos -> jugadores. Se revisa en Fase 3.
-- Aplicar: psql $DATABASE_URL -f backend/database/migrations/094_base_club_jugadores.sql

BEGIN;

-- 1. Temporadas ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS temporadas (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
    nombre VARCHAR(20) NOT NULL,
    fecha_inicio DATE,
    fecha_fin DATE,
    activa BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organizacion_id, nombre)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_temporadas_una_activa
    ON temporadas (organizacion_id) WHERE activa;

INSERT INTO temporadas (organizacion_id, nombre, fecha_inicio, fecha_fin)
SELECT DISTINCT
    e.organizacion_id,
    COALESCE(NULLIF(btrim(e.temporada), ''), 'Sin temporada'),
    CASE WHEN btrim(e.temporada) ~ '^[0-9]{4}'
         THEN make_date(substring(btrim(e.temporada) FROM 1 FOR 4)::int, 7, 1) END,
    CASE WHEN btrim(e.temporada) ~ '^[0-9]{4}'
         THEN make_date(substring(btrim(e.temporada) FROM 1 FOR 4)::int + 1, 6, 30) END
FROM equipos e
WHERE e.organizacion_id IS NOT NULL
ON CONFLICT (organizacion_id, nombre) DO NOTHING;

-- Activa = temporada del equipo activo creado mas recientemente en cada club.
UPDATE temporadas t
SET activa = TRUE
FROM (
    SELECT DISTINCT ON (e.organizacion_id)
        e.organizacion_id,
        COALESCE(NULLIF(btrim(e.temporada), ''), 'Sin temporada') AS nombre
    FROM equipos e
    WHERE e.organizacion_id IS NOT NULL AND e.activo IS DISTINCT FROM FALSE
    ORDER BY e.organizacion_id, e.created_at DESC NULLS LAST
) reciente
WHERE t.organizacion_id = reciente.organizacion_id
  AND t.nombre = reciente.nombre
  AND NOT EXISTS (
      SELECT 1 FROM temporadas a WHERE a.organizacion_id = t.organizacion_id AND a.activa
  );

ALTER TABLE equipos ADD COLUMN IF NOT EXISTS temporada_id UUID REFERENCES temporadas(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_equipos_temporada_id ON equipos (temporada_id);

UPDATE equipos e
SET temporada_id = t.id
FROM temporadas t
WHERE e.temporada_id IS NULL
  AND t.organizacion_id = e.organizacion_id
  AND t.nombre = COALESCE(NULLIF(btrim(e.temporada), ''), 'Sin temporada');

-- 2. Pertenencia jugador-equipo por temporada ---------------------------------
CREATE TABLE IF NOT EXISTS jugador_equipo_temporada (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    jugador_id UUID NOT NULL REFERENCES jugadores(id) ON DELETE CASCADE,
    equipo_id UUID NOT NULL REFERENCES equipos(id) ON DELETE CASCADE,
    temporada_id UUID NOT NULL REFERENCES temporadas(id) ON DELETE CASCADE,
    rol VARCHAR(20) NOT NULL DEFAULT 'principal' CHECK (rol IN ('principal')),
    dorsal INTEGER,
    categoria VARCHAR(100),
    fecha_alta DATE NOT NULL DEFAULT CURRENT_DATE,
    fecha_baja DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT jet_fechas_coherentes CHECK (fecha_baja IS NULL OR fecha_baja >= fecha_alta)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_jet_un_principal_abierto
    ON jugador_equipo_temporada (jugador_id) WHERE rol = 'principal' AND fecha_baja IS NULL;
CREATE INDEX IF NOT EXISTS idx_jet_equipo ON jugador_equipo_temporada (equipo_id);
CREATE INDEX IF NOT EXISTS idx_jet_jugador ON jugador_equipo_temporada (jugador_id, fecha_alta DESC);
CREATE INDEX IF NOT EXISTS idx_jet_temporada ON jugador_equipo_temporada (temporada_id);

INSERT INTO jugador_equipo_temporada (jugador_id, equipo_id, temporada_id, rol, dorsal, categoria, fecha_alta)
SELECT j.id, j.equipo_id, e.temporada_id, 'principal', j.dorsal, e.categoria,
       LEAST(COALESCE(t.fecha_inicio, j.created_at::date, CURRENT_DATE), CURRENT_DATE)
FROM jugadores j
JOIN equipos e ON e.id = j.equipo_id
JOIN temporadas t ON t.id = e.temporada_id
WHERE NOT EXISTS (
    SELECT 1 FROM jugador_equipo_temporada x
    WHERE x.jugador_id = j.id AND x.rol = 'principal' AND x.fecha_baja IS NULL
);

-- 3. Llamamientos -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS llamamientos_jugador (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
    jugador_id UUID NOT NULL REFERENCES jugadores(id) ON DELETE CASCADE,
    equipo_origen_id UUID NOT NULL REFERENCES equipos(id) ON DELETE CASCADE,
    equipo_destino_id UUID NOT NULL REFERENCES equipos(id) ON DELETE CASCADE,
    tipo VARCHAR(10) NOT NULL CHECK (tipo IN ('sesion', 'partido', 'periodo')),
    sesion_id UUID REFERENCES sesiones(id) ON DELETE CASCADE,
    partido_id UUID REFERENCES partidos(id) ON DELETE CASCADE,
    fecha_desde DATE NOT NULL,
    fecha_hasta DATE NOT NULL,
    motivo TEXT,
    estado VARCHAR(12) NOT NULL DEFAULT 'pendiente'
        CHECK (estado IN ('pendiente', 'aceptado', 'rechazado', 'cancelado', 'expirado')),
    solicitado_por UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    resuelto_por UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    resuelto_en TIMESTAMPTZ,
    respuesta_motivo TEXT,
    conversacion_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT llamamiento_fechas CHECK (fecha_hasta >= fecha_desde),
    CONSTRAINT llamamiento_equipos_distintos CHECK (equipo_origen_id <> equipo_destino_id),
    CONSTRAINT llamamiento_sesion CHECK (tipo <> 'sesion' OR sesion_id IS NOT NULL),
    CONSTRAINT llamamiento_partido CHECK (tipo <> 'partido' OR partido_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_llamamientos_org_estado ON llamamientos_jugador (organizacion_id, estado);
CREATE INDEX IF NOT EXISTS idx_llamamientos_destino ON llamamientos_jugador (equipo_destino_id, estado, fecha_hasta);
CREATE INDEX IF NOT EXISTS idx_llamamientos_origen ON llamamientos_jugador (equipo_origen_id, estado);
CREATE INDEX IF NOT EXISTS idx_llamamientos_jugador ON llamamientos_jugador (jugador_id, estado, fecha_desde, fecha_hasta);
CREATE UNIQUE INDEX IF NOT EXISTS uq_llamamiento_pendiente
    ON llamamientos_jugador (jugador_id, equipo_destino_id, fecha_desde, fecha_hasta)
    WHERE estado = 'pendiente';

-- 4. RLS de respaldo (el backend usa service role; esto protege el acceso con anon key)
ALTER TABLE temporadas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS temporadas_select_org ON temporadas;
CREATE POLICY temporadas_select_org ON temporadas FOR SELECT
    USING (organizacion_id IN (SELECT public.user_org_ids()));

ALTER TABLE jugador_equipo_temporada ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS jet_select_org ON jugador_equipo_temporada;
CREATE POLICY jet_select_org ON jugador_equipo_temporada FOR SELECT
    USING (equipo_id IN (
        SELECT e.id FROM equipos e WHERE e.organizacion_id IN (SELECT public.user_org_ids())
    ));

ALTER TABLE llamamientos_jugador ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS llamamientos_select_org ON llamamientos_jugador;
CREATE POLICY llamamientos_select_org ON llamamientos_jugador FOR SELECT
    USING (organizacion_id IN (SELECT public.user_org_ids()));

-- 5. Auditoria: lectura de ficha gracias a un llamamiento -------------------------
-- NOT VALID: no revalida filas antiguas; las nuevas deben cumplir la lista.
ALTER TABLE audit_log DROP CONSTRAINT IF EXISTS audit_log_accion_check;
ALTER TABLE audit_log ADD CONSTRAINT audit_log_accion_check CHECK (accion IN (
    'crear', 'actualizar', 'eliminar',
    'login', 'logout', 'login_fallido',
    'invitar', 'aceptar_invitacion', 'revocar_acceso',
    'ver_datos_medicos', 'exportar_datos',
    'cambiar_rol', 'transferir_propiedad',
    'consentimiento_gdpr', 'solicitud_gdpr',
    'cambiar_password', 'activar_mfa', 'acceso_denegado',
    'ver_ficha_llamamiento'
)) NOT VALID;

COMMIT;

-- Verificacion tras aplicar (debe devolver 0 en las dos primeras):
--   SELECT count(*) FROM jugadores j WHERE NOT EXISTS (
--     SELECT 1 FROM jugador_equipo_temporada x WHERE x.jugador_id = j.id AND x.fecha_baja IS NULL);
--   SELECT count(*) FROM equipos WHERE temporada_id IS NULL AND organizacion_id IS NOT NULL;
--   SELECT organizacion_id, count(*) FILTER (WHERE activa) FROM temporadas GROUP BY 1;  -- 0 o 1
--
-- ROLLBACK (manual y en este orden; borra solo lo que crea esta migracion):
--   BEGIN;
--   ALTER TABLE audit_log DROP CONSTRAINT IF EXISTS audit_log_accion_check;
--   ALTER TABLE audit_log ADD CONSTRAINT audit_log_accion_check CHECK (accion IN (
--     'crear','actualizar','eliminar','login','logout','login_fallido','invitar',
--     'aceptar_invitacion','revocar_acceso','ver_datos_medicos','exportar_datos',
--     'cambiar_rol','transferir_propiedad','consentimiento_gdpr','solicitud_gdpr',
--     'cambiar_password','activar_mfa','acceso_denegado')) NOT VALID;
--   DROP TABLE IF EXISTS llamamientos_jugador;
--   DROP TABLE IF EXISTS jugador_equipo_temporada;
--   ALTER TABLE equipos DROP COLUMN IF EXISTS temporada_id;
--   DROP TABLE IF EXISTS temporadas;
--   COMMIT;
-- El codigo de la Fase 1 tolera que estas tablas no existan (vuelve al modo heredado).

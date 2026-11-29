"""La migración 095 es aditiva, idempotente, está espejada y no toca audit_log."""

from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
CANONICA = REPO / "backend/database/migrations/095_canal_club.sql"
ESPEJO = REPO / "supabase/migrations/20261129100000_canal_club.sql"


def _sql(path: Path = CANONICA) -> str:
    return "\n".join(
        l for l in path.read_text(encoding="utf-8").splitlines() if not l.strip().startswith("--")
    )


def _sin_transaccion(texto: str) -> str:
    return "\n".join(l for l in texto.splitlines() if l.strip() not in ("BEGIN;", "COMMIT;"))


def test_espejo_identico_salvo_begin_commit():
    canonica = CANONICA.read_text(encoding="utf-8")
    espejo = ESPEJO.read_text(encoding="utf-8")
    assert _sin_transaccion(canonica) == _sin_transaccion(espejo)
    assert "BEGIN;" not in {l.strip() for l in espejo.splitlines()}
    assert "COMMIT;" not in {l.strip() for l in espejo.splitlines()}
    lineas = [l.strip() for l in canonica.splitlines()]
    assert lineas.count("BEGIN;") == 1 and lineas.count("COMMIT;") == 1


def test_lock_timeout_justo_despues_de_begin():
    lineas = [l.strip() for l in CANONICA.read_text(encoding="utf-8").splitlines() if l.strip()]
    assert lineas[lineas.index("BEGIN;") + 1] == "SET LOCAL lock_timeout = '5s';"


def test_no_destruye_datos_ni_toca_auditoria_ni_llamamientos():
    sql = _sql().upper()
    for prohibido in ("DROP TABLE", "DROP COLUMN", "TRUNCATE", "DELETE FROM", "AUDIT_LOG", "LLAMAMIENTOS_JUGADOR"):
        assert prohibido not in sql, prohibido


def test_columnas_nuevas_idempotentes():
    sql = _sql()
    for col in ("organizacion_id", "ambito", "referencia_id", "editado_en", "borrado_en",
                "borrado_por", "entidad_tipo", "entidad_id"):
        assert f"ADD COLUMN IF NOT EXISTS {col}" in sql, col
    for tabla in ("conversaciones", "mensajes", "conversacion_participantes", "mensajes_ediciones"):
        assert f"CREATE TABLE IF NOT EXISTS {tabla}" in sql, tabla
        assert f"ALTER TABLE {tabla} ENABLE ROW LEVEL SECURITY" in sql, tabla


def test_tipo_club_permitido_sin_perder_los_antiguos():
    sql = _sql()
    bloque = sql.split("ADD CONSTRAINT conversaciones_tipo_check")[1].split(";")[0]
    for tipo in ("'directa'", "'grupo'", "'canal'", "'club'"):
        assert tipo in bloque
    assert "NOT VALID" in bloque


def test_solo_quita_los_check_de_la_columna_tipo_y_avisa_de_cada_uno():
    sql = _sql()
    bloque = sql.split("DO $do$")[1].split("$do$;")[0]
    # Por columna (conkey + pg_attribute), no por texto: un CHECK que solo nombra 'tipo' en
    # una cadena o en otra columna (p. ej. entidad_tipo) no se toca.
    assert "ILIKE" not in bloque.upper()
    assert "JOIN pg_attribute a" in bloque
    assert "a.attrelid = c.conrelid" in bloque
    assert "a.attnum = ANY (c.conkey)" in bloque
    assert "a.attname = 'tipo'" in bloque
    assert "c.conrelid = 'public.conversaciones'::regclass" in bloque
    assert "c.contype = 'c'" in bloque
    aviso = bloque.split("RAISE NOTICE")[1].split(";")[0]
    assert "r.conname" in aviso and "r.definicion" in aviso
    assert bloque.index("RAISE NOTICE") < bloque.index("DROP CONSTRAINT")
    assert "format('ALTER TABLE public.conversaciones DROP CONSTRAINT %I', r.conname)" in bloque


def test_un_canal_por_ambito_y_club_y_un_hilo_por_llamamiento():
    sql = _sql()
    assert "CREATE UNIQUE INDEX IF NOT EXISTS uq_conversaciones_canal_club" in sql
    assert "ON conversaciones (organizacion_id, ambito) WHERE tipo = 'club'" in sql
    assert "CREATE UNIQUE INDEX IF NOT EXISTS uq_conversaciones_hilo_llamamiento" in sql
    assert "ON conversaciones (referencia_id) WHERE ambito = 'llamamiento'" in sql


def test_trigger_de_organizacion_idempotente_y_sin_rellenar_desde_el_creador():
    sql = _sql()
    assert "CREATE OR REPLACE FUNCTION public.conversaciones_misma_org()" in sql
    assert "DROP TRIGGER IF EXISTS trg_conversaciones_misma_org ON conversaciones;" in sql
    cuerpo = sql.split("FUNCTION public.conversaciones_misma_org()")[1].split("$fn$;")[0]
    assert "RAISE EXCEPTION" in cuerpo
    # Las directas sin equipo NO heredan organización: seguirían siendo 404 en el chat heredado.
    assert "creado_por" not in cuerpo


def test_backfill_idempotente_y_sin_jugadores():
    sql = _sql()
    canales = sql.split("INSERT INTO conversaciones (organizacion_id, tipo, ambito, nombre, creado_por)")[1].split(";")[0]
    assert "WHERE NOT EXISTS" in canales
    participantes = sql.split("INSERT INTO conversacion_participantes")[1].split(";")[0]
    assert "ON CONFLICT (conversacion_id, usuario_id) DO NOTHING" in participantes
    assert "NOT IN ('jugador', 'tutor')" in participantes
    assert "superadmin_plataforma" in participantes


def test_politicas_por_participante_no_por_organizacion():
    sql = _sql()
    assert "DROP POLICY IF EXISTS mensajes_ediciones_select_participante ON mensajes_ediciones;" in sql
    politica = sql.split("CREATE POLICY mensajes_ediciones_select_participante")[1].split(";")[0]
    assert "auth.uid()" in politica

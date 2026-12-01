"""La migración 096 es aditiva, idempotente y está espejada en supabase/migrations."""

from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
CANONICA = REPO / "backend/database/migrations/096_sesion_invitados.sql"
ESPEJO = REPO / "supabase/migrations/20261130100000_sesion_invitados.sql"


def _sql_sin_comentarios(path: Path) -> str:
    return "\n".join(l for l in path.read_text(encoding="utf-8").splitlines() if not l.strip().startswith("--"))


def _sin_transaccion(texto: str) -> str:
    return "\n".join(l for l in texto.splitlines() if l.strip() not in ("BEGIN;", "COMMIT;"))


def test_espejo_identico_salvo_begin_commit():
    canonica = CANONICA.read_text(encoding="utf-8")
    espejo = ESPEJO.read_text(encoding="utf-8")
    assert _sin_transaccion(canonica) == _sin_transaccion(espejo)
    lineas_espejo = {l.strip() for l in espejo.splitlines()}
    assert "BEGIN;" not in lineas_espejo and "COMMIT;" not in lineas_espejo
    lineas = [l.strip() for l in canonica.splitlines()]
    assert lineas.count("BEGIN;") == 1 and lineas.count("COMMIT;") == 1


def test_lock_timeout_justo_despues_de_begin():
    lineas = [l.strip() for l in CANONICA.read_text(encoding="utf-8").splitlines() if l.strip()]
    assert lineas[lineas.index("BEGIN;") + 1] == "SET LOCAL lock_timeout = '5s';"


def test_tabla_columnas_e_indice_idempotentes():
    sql = _sql_sin_comentarios(CANONICA)
    assert "CREATE TABLE IF NOT EXISTS sesion_invitados" in sql
    assert "id UUID PRIMARY KEY DEFAULT gen_random_uuid()" in sql
    assert "sesion_id UUID NOT NULL REFERENCES sesiones(id) ON DELETE CASCADE" in sql
    assert "organizacion_id UUID NOT NULL" in sql
    assert "CHECK (char_length(btrim(nombre)) BETWEEN 1 AND 80)" in sql
    assert "posicion TEXT" in sql and "creado_por UUID" in sql
    assert "created_at TIMESTAMPTZ NOT NULL DEFAULT now()" in sql
    assert "CREATE INDEX IF NOT EXISTS idx_sesion_invitados_sesion ON sesion_invitados (sesion_id)" in sql


def test_rls_select_por_organizacion_idempotente():
    sql = _sql_sin_comentarios(CANONICA)
    assert "ALTER TABLE sesion_invitados ENABLE ROW LEVEL SECURITY" in sql
    assert "DROP POLICY IF EXISTS sesion_invitados_select_org ON sesion_invitados;" in sql
    assert "FOR SELECT" in sql and "organizacion_id IN (SELECT public.user_org_ids())" in sql


def test_no_destruye_datos_ni_toca_jugadores_ni_audit_log():
    sql = _sql_sin_comentarios(CANONICA).upper()
    for prohibido in ("DROP TABLE", "DROP COLUMN", "TRUNCATE", "DELETE FROM", "UPDATE ", "ALTER TABLE JUGADORES",
                      "AUDIT_LOG"):
        assert prohibido not in sql, prohibido


def test_comentarios_de_verificacion_y_rollback():
    texto = CANONICA.read_text(encoding="utf-8")
    assert "Verificacion tras aplicar" in texto
    assert "ROLLBACK (manual" in texto
    assert "DROP TABLE IF EXISTS sesion_invitados;" in texto

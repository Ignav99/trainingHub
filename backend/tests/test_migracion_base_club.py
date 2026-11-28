"""La migración 094 es aditiva, idempotente y está espejada en supabase/migrations."""

import re
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
CANONICA = REPO / "backend/database/migrations/094_base_club_jugadores.sql"
ESPEJO = REPO / "supabase/migrations/20261128100000_base_club_jugadores.sql"
ACCIONES_010 = REPO / "backend/database/migrations/010_planes_suscripciones.sql"


def _sql_sin_comentarios(path: Path) -> str:
    lineas = [l for l in path.read_text(encoding="utf-8").splitlines() if not l.strip().startswith("--")]
    return "\n".join(lineas)


def test_espejo_identico():
    assert CANONICA.read_text(encoding="utf-8") == ESPEJO.read_text(encoding="utf-8")


def test_crea_tablas_y_columna_de_forma_idempotente():
    sql = _sql_sin_comentarios(CANONICA)
    for tabla in ("temporadas", "jugador_equipo_temporada", "llamamientos_jugador"):
        assert f"CREATE TABLE IF NOT EXISTS {tabla}" in sql
        assert f"ALTER TABLE {tabla} ENABLE ROW LEVEL SECURITY" in sql
    assert "ADD COLUMN IF NOT EXISTS temporada_id" in sql
    assert "uq_jet_un_principal_abierto" in sql
    assert "WHERE rol = 'principal' AND fecha_baja IS NULL" in sql
    assert "ON CONFLICT (organizacion_id, nombre) DO NOTHING" in sql


def test_no_destruye_datos():
    sql = _sql_sin_comentarios(CANONICA).upper()
    for prohibido in ("DROP TABLE", "DROP COLUMN", "TRUNCATE", "DELETE FROM"):
        assert prohibido not in sql, prohibido
    assert "ALTER TABLE JUGADORES" not in sql


def test_audit_log_amplia_la_lista_sin_validar_filas_antiguas():
    sql = _sql_sin_comentarios(CANONICA)
    bloque_010 = ACCIONES_010.read_text(encoding="utf-8").split("ADD CONSTRAINT audit_log_accion_check")[1]
    antiguas = re.findall(r"'([a-z_]+)'", bloque_010.split(");")[0])
    nuevo = sql.split("ADD CONSTRAINT audit_log_accion_check")[1].split(";")[0]
    for accion in antiguas:
        assert f"'{accion}'" in nuevo, accion
    assert "'ver_ficha_llamamiento'" in nuevo
    assert "NOT VALID" in nuevo

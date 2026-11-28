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


ACCIONES_PROD = {
    "crear", "actualizar", "eliminar", "login", "logout", "login_fallido",
    "invitar", "aceptar_invitacion", "revocar_acceso", "ver_datos_medicos",
    "exportar_datos", "cambiar_rol", "transferir_propiedad", "consentimiento_gdpr",
    "solicitud_gdpr", "cambiar_password", "activar_mfa", "acceso_denegado",
}
ACCIONES_NUEVAS = {
    "ver_ficha_llamamiento", "activar_suscripcion", "pago_fallido",
    "actualizar_organizacion", "subir_logo",
}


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


def test_nombre_de_temporada_igual_en_sql_y_python():
    from app.services import temporadas as tmp

    sql = _sql_sin_comentarios(CANONICA)
    assert "CREATE OR REPLACE FUNCTION public.th_nombre_temporada" in sql
    assert f"'{tmp._RANGO.pattern}'" in sql
    assert f"'{tmp.SIN_TEMPORADA}'" in sql
    assert "left(btrim(valor), 20)" in sql
    # Todo nombre de temporada pasa por la funcion: nada de btrim(e.temporada) suelto.
    assert "btrim(e.temporada)" not in sql
    assert sql.count("public.th_nombre_temporada(e.temporada)") >= 2


def test_temporada_activa_por_equipos_activos_y_nunca_sin_temporada():
    sql = _sql_sin_comentarios(CANONICA)
    bloque = sql.split("SET activa = TRUE")[1].split(";")[0]
    assert "count(e.id) FILTER (WHERE e.activo IS DISTINCT FROM FALSE)" in bloque
    orden = bloque.split("ORDER BY")[1]
    assert orden.index("'Sin temporada'") < orden.index("activos DESC") < orden.index("CURRENT_DATE")


def test_trigger_llamamiento_misma_organizacion_idempotente():
    sql = _sql_sin_comentarios(CANONICA)
    assert "CREATE OR REPLACE FUNCTION public.llamamientos_jugador_misma_org()" in sql
    assert "DROP TRIGGER IF EXISTS trg_llamamientos_jugador_misma_org ON llamamientos_jugador;" in sql
    assert "BEFORE INSERT OR UPDATE ON llamamientos_jugador" in sql
    cuerpo = sql.split("FUNCTION public.llamamientos_jugador_misma_org()")[1].split("$fn$;")[0]
    for col in ("NEW.equipo_origen_id", "NEW.equipo_destino_id", "NEW.jugador_id"):
        assert col in cuerpo, col
    assert cuerpo.count("RAISE EXCEPTION") == 3


def test_borrar_temporada_no_borra_el_historial():
    sql = _sql_sin_comentarios(CANONICA)
    tabla = sql.split("CREATE TABLE IF NOT EXISTS jugador_equipo_temporada")[1].split(");")[0]
    linea = next(l for l in tabla.splitlines() if l.strip().startswith("temporada_id"))
    assert "CASCADE" not in linea and "REFERENCES temporadas(id)" in linea


def test_verificacion_cuenta_solo_jugadores_de_equipos_con_club():
    texto = CANONICA.read_text(encoding="utf-8")
    verificacion = texto.split("Verificacion tras aplicar")[1].split("ROLLBACK")[0]
    assert "JOIN equipos e ON e.id = j.equipo_id AND e.organizacion_id IS NOT NULL" in verificacion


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


def test_audit_log_lista_exacta_de_produccion_mas_nuevas_y_coincide_con_el_codigo():
    from app.services.audit_service import VALID_ACTIONS

    sql = _sql_sin_comentarios(CANONICA)
    nuevo = sql.split("ADD CONSTRAINT audit_log_accion_check")[1].split(";")[0]
    acciones = set(re.findall(r"'([a-z_]+)'", nuevo))
    assert acciones == ACCIONES_PROD | ACCIONES_NUEVAS
    assert VALID_ACTIONS == acciones


def test_toda_accion_literal_del_codigo_esta_permitida():
    from app.services.audit_service import VALID_ACTIONS

    usadas = set()
    for fichero in (REPO / "backend/app").rglob("*.py"):
        usadas |= set(re.findall(r"\baccion=\"([a-z_]+)\"", fichero.read_text(encoding="utf-8")))
    assert usadas and usadas <= VALID_ACTIONS, usadas - VALID_ACTIONS

from app.models.medico import RegistroMedicoCreate, RegistroMedicoUpdate


def test_update_acepta_vacios_en_fechas_numeros_y_opciones():
    m = RegistroMedicoUpdate(
        fecha_fin="", fecha_alta="", dias_baja_estimados="", severidad="", lado="", fase_rtp="",
    )
    d = m.model_dump(exclude_unset=True)
    assert d["fecha_fin"] is None and d["fecha_alta"] is None and d["dias_baja_estimados"] is None
    assert d["severidad"] is None and d["lado"] is None and d["fase_rtp"] is None


def test_texto_vacio_se_respeta():
    m = RegistroMedicoUpdate(descripcion="", tratamiento="")
    d = m.model_dump(exclude_unset=True)
    assert d["descripcion"] == "" and d["tratamiento"] == ""


def test_fecha_valida_sigue_valida_y_mala_sigue_fallando():
    import pytest
    from pydantic import ValidationError
    assert RegistroMedicoUpdate(fecha_fin="2026-12-01").fecha_fin.isoformat() == "2026-12-01"
    with pytest.raises(ValidationError):
        RegistroMedicoUpdate(fecha_fin="no-es-fecha")


def test_create_obligatorios_siguen_obligatorios():
    import pytest
    from pydantic import ValidationError
    with pytest.raises(ValidationError):
        RegistroMedicoCreate(jugador_id="", equipo_id="", tipo="lesion", titulo="x", fecha_inicio="")


def test_requirements_acota_sdks_de_ia():
    """anthropic 2.x quitó `temperature` y rompió /escritura/corregir: las SDK de IA llevan tope."""
    from pathlib import Path
    reqs = (Path(__file__).resolve().parents[1] / "requirements.txt").read_text()
    for paquete in ("anthropic", "openai", "google-genai"):
        linea = next(l for l in reqs.splitlines() if l.startswith(paquete))
        assert "<" in linea, f"{paquete} sin tope de versión mayor: {linea}"

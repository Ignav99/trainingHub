from app.services.gemini_video import FASES, build_prompt, response_schema, sanitize_proposal


def test_sanitize_drops_subfase_from_other_fase():
    out = sanitize_proposal(
        {"descripcion": " Salida ", "fase": "ataque_organizado", "subfase": "bloque_bajo",
         "etiquetas": ["Salida  de balón", "salida de balón", ""], "confianza": 3, "observaciones": ""},
        "m",
    )
    assert out["fase"] == "ataque_organizado"
    assert out["subfase"] is None
    assert out["etiquetas"] == ["salida de balón"]
    assert out["confianza"] == 1.0
    assert out["descripcion"] == "Salida"


def test_sanitize_unknown_fase_and_bad_confidence():
    out = sanitize_proposal({"fase": "inventada", "subfase": "creacion", "confianza": "x"}, "m")
    assert out["fase"] is None and out["subfase"] is None and out["confianza"] == 0.0


def test_sanitize_keeps_valid_pair_and_limits_tags():
    out = sanitize_proposal(
        {"fase": "defensa_organizada", "subfase": "bloque_alto", "etiquetas": [str(i) for i in range(10)], "confianza": 0.456},
        "m",
    )
    assert out["subfase"] == "bloque_alto" and len(out["etiquetas"]) == 6 and out["confianza"] == 0.46


def test_schema_enums_match_catalog():
    props = response_schema()["properties"]
    assert props["fase"]["enum"] == list(FASES)
    assert "ninguna" in props["subfase"]["enum"]


def test_prompt_includes_coach_title_and_context():
    text = build_prompt({"titulo": "Salto Juan", "partido_etiqueta": "J14 Utrera", "minuto_inicio": 107, "fase": "defensa_organizada", "subfase": "bloque_bajo"})
    assert "Salto Juan" in text and "J14 Utrera" in text and "107" in text and "bloque_bajo" in text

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


def test_color_names_for_kits():
    from app.services.gemini_video import nombre_color

    assert nombre_color("#171717") == "negro"
    assert nombre_color("#ffffff") == "blanco"
    assert nombre_color("#6b7280") == "gris"
    assert nombre_color("#caff8a") == "verde lima claro"
    assert nombre_color("#1e3a5f") == "azul oscuro"
    assert nombre_color(None) == "desconocido"


def test_prompt_tells_model_who_we_are_and_to_describe_from_our_side():
    from app.services.gemini_video import describir_equipacion

    kit = {"color_camiseta_principal": "#171717", "color_camiseta_secundario": "#6b7280",
           "patron_camiseta": "mangas_diferentes", "color_pantalon": "#171717", "color_medias": "#171717"}
    text = build_prompt({"titulo": "x"}, {"equipo": "Central B", "equipacion": describir_equipacion(kit), "portero": None})
    assert "camiseta negro con mangas gris" in text
    assert "OTRO equipo es el RIVAL" in text
    assert "sobre NOSOTROS" in text


def test_prompt_without_kit_does_not_guess_our_team():
    text = build_prompt({"titulo": "x"}, None)
    assert "no se conoce la equipación" in text


def test_prompt_carries_system_lineup_vocabulary_and_game_model():
    text = build_prompt(
        {"titulo": "x"},
        {"equipo": "C", "equipacion": "camiseta negro", "sistema": "1-4-3-3",
         "alineacion": ["lateral derecho · 2"], "modelo_juego": "Presión tras pérdida."},
    )
    assert "1-4-3-3" in text and "lateral derecho · 2" in text
    assert "Presión tras pérdida." in text and "pasillos interiores" in text


def test_sanitize_keeps_real_model_and_usage():
    out = sanitize_proposal({"fase": "ataque_organizado"}, "pedido", {"modelo_real": "real-1", "tokens_entrada": 8000, "tokens_salida": 300, "segundos": 9.4})
    assert out["modelo"] == "pedido" and out["modelo_real"] == "real-1"
    assert out["tokens_entrada"] == 8000 and out["segundos"] == 9.4


def test_listar_modelos_filters_generate_content(monkeypatch):
    from app.services import gemini_video as g

    class R:
        ok = True
        status_code = 200
        def json(self):
            return {"models": [
                {"name": "models/gemini-x", "displayName": "X", "supportedGenerationMethods": ["generateContent"], "inputTokenLimit": 1000},
                {"name": "models/gemini-emb", "supportedGenerationMethods": ["embedContent"]},
                {"name": "models/gemma-y", "supportedGenerationMethods": ["generateContent"]},
            ]}
    monkeypatch.setattr(g, "_headers", lambda: {})
    monkeypatch.setattr(g.requests, "get", lambda *a, **k: R())
    assert [m["id"] for m in g.listar_modelos()] == ["gemini-x"]

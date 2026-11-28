"""Temporadas: la plantilla antigua se conserva y el historial sigue al jugador."""

from datetime import date

from app.services import temporadas as tmp
from tests.api_harness import (
    EQ_A, EQ_B, EQ_X, JUG_A, JUG_A2, JUG_A3, JUG_B, ORG, TEMP_1, club,
)

HOY = date(2027, 7, 2)


def abiertas(fake, jugador):
    return [f for f in fake.tables["jugador_equipo_temporada"] if f["jugador_id"] == jugador and f["fecha_baja"] is None]


def test_fechas_y_nombre_de_temporada():
    assert tmp.fechas_temporada("2026/27") == (date(2026, 7, 1), date(2027, 6, 30))
    assert tmp.fechas_temporada("2026-2027") == (date(2026, 7, 1), date(2027, 6, 30))
    assert tmp.fechas_temporada("Senior") == (None, None)
    assert tmp.nombre_temporada("  ") == tmp.SIN_TEMPORADA
    assert tmp.nombre_temporada(" 2027/28 ") == "2027/28"


def test_variantes_reales_de_produccion_dan_dos_temporadas():
    variantes = ["2025-2026", "2025/2026", "2026/2027"]
    assert {tmp.nombre_temporada(v) for v in variantes} == {"2025/26", "2026/27"}


def test_nombre_canonico_de_temporada():
    for valor in ("2025-26", "2025/26", " 2025 / 2026 ", "2025-2026"):
        assert tmp.nombre_temporada(valor) == "2025/26", valor
    assert tmp.nombre_temporada("2099-2100") == "2099/00"
    assert tmp.nombre_temporada("2025-2027") == "2025-2027"  # no consecutivas: se respeta
    assert tmp.nombre_temporada(None) == tmp.SIN_TEMPORADA
    assert tmp.nombre_temporada("Temporada de prueba muy larga") == "Temporada de prueba "
    assert tmp.nombre_temporada("0000/01") == "0000/01"  # igual que lpad/regex en SQL
    assert tmp.fechas_temporada("0000/01") == (None, None)


def test_asegurar_temporada_es_idempotente():
    fake = club()
    t = tmp.asegurar_temporada(fake, ORG, "2027/28")
    assert t["fecha_inicio"] == "2027-07-01" and t["activa"] is False
    assert tmp.asegurar_temporada(fake, ORG, "2027/28")["id"] == t["id"]
    assert tmp.asegurar_temporada(fake, ORG, "2026/27")["id"] == TEMP_1


def test_activar_solo_si_es_mas_reciente():
    fake = club()
    vieja = tmp.asegurar_temporada(fake, ORG, "2025/26")
    tmp.activar_si_mas_reciente(fake, ORG, vieja)
    assert [t["id"] for t in fake.tables["temporadas"] if t["activa"] and t["organizacion_id"] == ORG] == [TEMP_1]
    nueva = tmp.asegurar_temporada(fake, ORG, "2027/28")
    tmp.activar_si_mas_reciente(fake, ORG, nueva)
    assert [t["id"] for t in fake.tables["temporadas"] if t["activa"] and t["organizacion_id"] == ORG] == [nueva["id"]]


def test_sincronizar_cierra_la_anterior_y_abre_una_sola():
    fake = club()
    equipo_b = next(e for e in fake.tables["equipos"] if e["id"] == EQ_B)
    tmp.sincronizar_pertenencia(fake, organizacion_id=ORG, jugador_id=JUG_A, equipo=equipo_b, dorsal=7, hoy=HOY)
    [abierta] = abiertas(fake, JUG_A)
    assert abierta["equipo_id"] == EQ_B and abierta["fecha_alta"] == HOY.isoformat()
    cerrada = next(f for f in fake.tables["jugador_equipo_temporada"] if f["jugador_id"] == JUG_A and f["equipo_id"] == EQ_A)
    assert cerrada["fecha_baja"] == HOY.isoformat()
    tmp.sincronizar_pertenencia(fake, organizacion_id=ORG, jugador_id=JUG_A, equipo=equipo_b, dorsal=7, hoy=HOY)
    assert len(abiertas(fake, JUG_A)) == 1


def test_traspaso_conserva_la_plantilla_antigua_y_promociona():
    fake = club()
    nuevo = fake.table("equipos").insert({
        "organizacion_id": ORG, "nombre": "Juvenil A", "categoria": "Juvenil",
        "temporada": "2027/28", "temporada_id": tmp.asegurar_temporada(fake, ORG, "2027/28")["id"],
    }).execute().data[0]

    resultado = tmp.traspasar_temporada(
        fake, organizacion_id=ORG, equipo_anterior_id=EQ_A, equipo_nuevo=nuevo,
        continuan=[JUG_A, JUG_B], promociones=[(JUG_A2, EQ_B), (JUG_A3, EQ_X)], hoy=HOY,
    )
    assert resultado == {"movidos": 1, "promocionados": 1}

    jug = {j["id"]: j for j in fake.tables["jugadores"]}
    assert jug[JUG_A]["equipo_id"] == nuevo["id"]
    assert jug[JUG_A2]["equipo_id"] == EQ_B
    assert jug[JUG_A3]["equipo_id"] == EQ_A
    assert jug[JUG_B]["equipo_id"] == EQ_B

    antigua = tmp.plantilla_temporada(fake, EQ_A)
    assert {f["jugador_id"] for f in antigua} == {JUG_A, JUG_A2, JUG_A3}
    assert all(f["fecha_baja"] == HOY.isoformat() for f in antigua)
    assert {f["jugador_id"]: f["equipo_actual_id"] for f in antigua}[JUG_A] == nuevo["id"]

    assert [f["jugador_id"] for f in tmp.plantilla_temporada(fake, nuevo["id"])] == [JUG_A]
    assert abiertas(fake, JUG_A2)[0]["equipo_id"] == EQ_B
    assert abiertas(fake, JUG_A3) == []


def test_alta_crea_temporada_si_el_equipo_no_la_tiene():
    fake = club()
    equipo = fake.table("equipos").insert({"organizacion_id": ORG, "nombre": "Cadete", "temporada": "2026/27"}).execute().data[0]
    fila = tmp.sincronizar_pertenencia(fake, organizacion_id=ORG, jugador_id=JUG_A, equipo=equipo, dorsal=None, hoy=HOY)
    assert fila["temporada_id"] == TEMP_1


def test_sin_migracion_no_rompe(monkeypatch):
    fake = club()
    original = fake.table

    def tabla(nombre):
        if nombre in ("temporadas", "jugador_equipo_temporada"):
            raise RuntimeError("relation does not exist")
        return original(nombre)

    monkeypatch.setattr(fake, "table", tabla)
    assert tmp.asegurar_temporada(fake, ORG, "2027/28") is None
    equipo = {"id": EQ_B, "temporada": "2026/27"}
    assert tmp.sincronizar_pertenencia(fake, organizacion_id=ORG, jugador_id=JUG_A, equipo=equipo, dorsal=None, hoy=HOY) is None
    assert {f["jugador_id"] for f in tmp.plantilla_temporada(fake, EQ_A)} == {JUG_A, JUG_A2, JUG_A3}

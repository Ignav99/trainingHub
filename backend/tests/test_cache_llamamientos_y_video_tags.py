"""Rendimiento: caché del flag de llamamientos y alta masiva de tags con consultas constantes."""

import pytest

from tests.api_harness import ENT_B, EQ_B, JUG_B, MARCA, ORG, PAR_B, club, cliente, usuario


class Contador:
    """Envuelve un FakeSupabase y cuenta las consultas por tabla."""

    def __init__(self, fake):
        self.fake = fake
        self.por_tabla: dict[str, int] = {}
        original = fake.table

        def contar(nombre):
            self.por_tabla[nombre] = self.por_tabla.get(nombre, 0) + 1
            return original(nombre)

        fake.table = contar

    @property
    def total(self):
        return sum(self.por_tabla.values())


@pytest.fixture
def con_cache(monkeypatch):
    import app.security.auth_cache as auth_cache
    from app.security import dependencies as deps

    monkeypatch.setattr(auth_cache, "cache_enabled", lambda: True)
    deps._llamamientos_cache._store.clear()
    deps._equipo_org_cache._store.clear()
    yield deps
    deps._llamamientos_cache._store.clear()
    deps._equipo_org_cache._store.clear()


def test_llamamientos_obligatorios_se_cachea_por_organizacion(con_cache):
    from app.services.acceso_jugador import llamamientos_obligatorios

    fake = club(estricto=True)
    contador = Contador(fake)
    assert llamamientos_obligatorios(fake, ORG) is True
    assert llamamientos_obligatorios(fake, ORG) is True
    assert contador.por_tabla.get("organizaciones") == 1
    assert con_cache._llamamientos_cache._ttl == 120


def test_cambiar_la_config_invalida_la_cache(con_cache):
    from app.services.acceso_jugador import llamamientos_obligatorios

    fake = club(estricto=True)
    assert llamamientos_obligatorios(fake, ORG) is True
    fake.tables["organizaciones"][0]["config"] = {"llamamientos_obligatorios": False}
    assert llamamientos_obligatorios(fake, ORG) is True  # aún en caché
    con_cache.invalidate_llamamientos_cache(ORG)
    assert llamamientos_obligatorios(fake, ORG) is False


def test_patch_organizacion_invalida_la_cache(con_cache):
    from app.services.acceso_jugador import llamamientos_obligatorios
    from tests.api_harness import DIR

    fake = club(estricto=True)
    assert llamamientos_obligatorios(fake, ORG) is True
    with cliente(fake, usuario(DIR, rol="administrador_club")) as http:
        resp = http.patch("/v1/organizacion", json={"config": {"llamamientos_obligatorios": False}})
    assert resp.status_code == 200, resp.text
    assert llamamientos_obligatorios(fake, ORG) is False


def test_org_de_equipo_reutiliza_la_cache(con_cache):
    from app.services.acceso_jugador import equipo_en_org, org_de_equipo
    from tests.api_harness import OTRA_ORG

    fake = club()
    contador = Contador(fake)
    assert org_de_equipo(fake, EQ_B) == ORG
    assert org_de_equipo(fake, EQ_B) == ORG
    assert equipo_en_org(fake, EQ_B, OTRA_ORG) is None
    assert contador.por_tabla.get("equipos") == 1


# --- video tags -------------------------------------------------------------------------

VIDEO = "0f000000-0000-4000-8000-0000000a0001"
CAT = "0f000000-0000-4000-8000-0000000ca701"
DESC = "0f000000-0000-4000-8000-0000000de501"
CAT_X = "0f000000-0000-4000-8000-0000000ca7ff"


def _club_video():
    fake = club(estricto=False)
    fake.tables["videos_partido"] = [{"id": VIDEO, "equipo_id": EQ_B, "partido_id": PAR_B, "created_at": MARCA}]
    fake.tables["video_tag_categories"] = [
        {"id": CAT, "equipo_id": EQ_B, "nombre": "Ataque", "created_at": MARCA},
        {"id": CAT_X, "equipo_id": "0e000000-0000-4000-8000-0000000000ff", "nombre": "Ajena", "created_at": MARCA},
    ]
    fake.tables["video_tag_descriptors"] = [{"id": DESC, "category_id": CAT, "nombre": "Pase", "created_at": MARCA}]
    fake.tables["video_tags"] = []
    return fake


def _tag(i, **extra):
    return {"video_id": VIDEO, "category_id": CAT, "descriptor_id": DESC, "jugador_id": JUG_B,
            "start_ms": i * 1000, "end_ms": i * 1000 + 2000, **extra}


def _bulk(fake, tags):
    with cliente(fake, usuario(ENT_B)) as http:
        return http.post(f"/v1/video-tagging/videos/{VIDEO}/tags/bulk", json={"tags": tags})


def test_bulk_100_tags_con_consultas_acotadas():
    fake = _club_video()
    contador = Contador(fake)
    resp = _bulk(fake, [_tag(i) for i in range(100)])
    assert resp.status_code in (200, 201), resp.text
    assert len(fake.tables["video_tags"]) == 100
    assert contador.total <= 25, contador.por_tabla


def test_bulk_categoria_de_otro_club_404_y_no_inserta():
    fake = _club_video()
    resp = _bulk(fake, [_tag(0), _tag(1, category_id=CAT_X)])
    assert resp.status_code == 404, resp.text
    assert fake.tables["video_tags"] == []


def test_bulk_jugador_inexistente_404():
    fake = _club_video()
    resp = _bulk(fake, [_tag(0, jugador_id="0d000000-0000-4000-8000-00000000dead")])
    assert resp.status_code == 404, resp.text
    assert fake.tables["video_tags"] == []

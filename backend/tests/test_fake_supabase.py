"""El cliente en memoria cubre lo que usan los servicios de la base de jugadores."""

from tests.api_harness import DIR, EQ_A, EQ_B, ENT_A, ORG, club, cliente, usuario
from tests.fake_supabase import FakeSupabase


def test_neq_match_range_count_y_maybe_single():
    fake = FakeSupabase({"t": [{"id": str(i), "n": i, "g": "x" if i % 2 else "y"} for i in range(6)]})
    assert [r["n"] for r in fake.table("t").select("*").neq("g", "x").execute().data] == [0, 2, 4]
    assert fake.table("t").select("*").match({"g": "x", "n": 3}).execute().data[0]["id"] == "3"
    pagina = fake.table("t").select("*", count="exact").order("n").range(2, 3).execute()
    assert [r["n"] for r in pagina.data] == [2, 3]
    assert pagina.count == 6
    assert fake.table("t").select("*").eq("n", 99).maybe_single().execute() is None


def test_arnes_http_ejecuta_la_cadena_real_de_permisos():
    fake = club()
    with cliente(fake, usuario(ENT_A)) as http:
        resp = http.get("/v1/equipos")
    assert resp.status_code == 200
    ids = {e["id"] for e in resp.json()["data"]}
    assert ids == {EQ_A}
    assert EQ_B not in ids
    assert all(e["organizacion_id"] == ORG for e in resp.json()["data"])


def test_maybe_single_imita_postgrest_018():
    import pytest

    fake = FakeSupabase({"t": [{"n": 1, "g": "x"}, {"n": 2, "g": "x"}]})
    assert fake.table("t").select("*").eq("n", 99).maybe_single().execute() is None
    assert fake.table("t").select("*").eq("n", 1).maybe_single().execute().data["n"] == 1
    with pytest.raises(Exception):
        fake.table("t").select("*").eq("g", "x").maybe_single().execute()


def test_count_solo_si_se_pide_exact():
    fake = FakeSupabase({"t": [{"n": 1}, {"n": 2}]})
    assert fake.table("t").select("*").execute().count is None
    assert fake.table("t").select("id", count="exact").execute().count == 2


def test_neq_excluye_nulos_como_sql():
    fake = FakeSupabase({"t": [{"n": 1, "g": "x"}, {"n": 2, "g": None}, {"n": 3, "g": "y"}]})
    assert [r["n"] for r in fake.table("t").select("*").neq("g", "x").execute().data] == [3]


def test_patch_equipo_inexistente_da_404_con_maybe_single_vacio():
    fake = club()
    with cliente(fake, usuario(DIR)) as http:
        resp = http.patch("/v1/club/equipos/0e000000-0000-4000-8000-000000000999", json={"nombre": "X"})
    assert resp.status_code == 404


def test_token_de_invitacion_inexistente_da_404_y_no_500():
    fake = club()
    fake.tables["invitaciones"] = []
    with cliente(fake, usuario(DIR)) as http:
        resp = http.get("/v1/invitaciones/verify/no-existe")
    assert resp.status_code == 404

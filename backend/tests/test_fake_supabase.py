"""El cliente en memoria cubre lo que usan los servicios de la base de jugadores."""

from tests.api_harness import EQ_A, EQ_B, ENT_A, ORG, club, cliente, usuario
from tests.fake_supabase import FakeSupabase


def test_neq_match_range_count_y_maybe_single():
    fake = FakeSupabase({"t": [{"id": str(i), "n": i, "g": "x" if i % 2 else "y"} for i in range(6)]})
    assert [r["n"] for r in fake.table("t").select("*").neq("g", "x").execute().data] == [0, 2, 4]
    assert fake.table("t").select("*").match({"g": "x", "n": 3}).execute().data[0]["id"] == "3"
    pagina = fake.table("t").select("*", count="exact").order("n").range(2, 3).execute()
    assert [r["n"] for r in pagina.data] == [2, 3]
    assert pagina.count == 6
    assert fake.table("t").select("*").eq("n", 99).maybe_single().execute().data is None


def test_arnes_http_ejecuta_la_cadena_real_de_permisos():
    fake = club()
    with cliente(fake, usuario(ENT_A)) as http:
        resp = http.get("/v1/equipos")
    assert resp.status_code == 200
    ids = {e["id"] for e in resp.json()["data"]}
    assert ids == {EQ_A}
    assert EQ_B not in ids
    assert all(e["organizacion_id"] == ORG for e in resp.json()["data"])

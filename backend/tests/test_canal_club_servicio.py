"""Servicio del canal del club: organización primero, ámbitos y migración pendiente."""

import pytest

from app.services import canal_club as canal
from app.services.acceso_recurso import organizacion_de
from tests import api_harness as H
from tests.fake_supabase import FakeSupabase

CONV = "0f000000-0000-4000-8000-0000000c0101"


def test_conversacion_del_club_se_resuelve_por_organizacion():
    fake = H.club()
    assert organizacion_de(fake, "conversacion", {"organizacion_id": H.ORG, "equipo_id": None}) == H.ORG
    assert organizacion_de(fake, "conversacion", {"equipo_id": H.EQ_X}) == H.OTRA_ORG


def test_menciones_en_orden_sin_repetir_y_en_minusculas():
    mayus = H.ENT_A.upper()
    texto = f"@[Ana]({mayus}) y @[Bea]({H.ENT_B}) otra vez @[Ana]({H.ENT_A})"
    assert canal.menciones(texto) == [H.ENT_A, H.ENT_B]


def test_canales_se_crean_una_vez_por_club():
    fake = H.club()
    auth = H.auth_de(H.ENT_A)
    primero = canal.canales_del_club(fake, auth)
    segundo = canal.canales_del_club(fake, auth)
    assert [c["ambito"] for c in primero] == ["general", "avisos"]
    assert [c["id"] for c in primero] == [c["id"] for c in segundo]
    assert len([c for c in fake.tables["conversaciones"] if c.get("tipo") == "club"]) == 2
    assert all(c["organizacion_id"] == H.ORG and c.get("equipo_id") is None for c in primero)


class _InsertFalla(FakeSupabase):
    """Supabase en memoria cuyo insert en conversaciones falla con ``error`` (una vez o siempre)."""

    def __init__(self, error, *, crear_igual=False):
        super().__init__(H.club().tables)
        self.error = error
        self.crear_igual = crear_igual

    def table(self, name):
        q = super().table(name)
        if name != "conversaciones":
            return q
        db = self
        original = q.execute

        def execute():
            if q.op == "insert":
                if db.crear_igual:
                    original()  # otra petición lo creó a la vez
                raise db.error
            return original()

        q.execute = execute
        return q


def test_canales_conflicto_de_unicidad_se_relee():
    fake = _InsertFalla(Exception('duplicate key value violates unique constraint "uq_conversaciones_canal_club" (23505)'),
                        crear_igual=True)
    canales = canal.canales_del_club(fake, H.auth_de(H.ENT_A))
    assert [c["ambito"] for c in canales] == ["general", "avisos"]


def test_canales_otro_fallo_de_insert_no_se_traga():
    fake = _InsertFalla(RuntimeError("connection reset by peer"))
    with pytest.raises(RuntimeError):
        canal.canales_del_club(fake, H.auth_de(H.ENT_A))


def test_canales_sin_095_al_insertar_es_503():
    fake = _InsertFalla(Exception("column conversaciones.ambito does not exist (42703)"))
    with pytest.raises(canal.CanalError) as error:
        canal.canales_del_club(fake, H.auth_de(H.ENT_A))
    assert error.value.status_code == 503


def test_editar_que_pierde_la_carrera_no_deja_version_huerfana(monkeypatch):
    fake = H.club()
    general = canal.canales_del_club(fake, H.auth_de(H.ENT_A))[0]
    fila = {"id": "0f000000-0000-4000-8000-0000000c0301", "conversacion_id": general["id"], "autor_id": H.ENT_A,
            "contenido": "original", "tipo": "texto", "fijado": False, "editado": False,
            "borrado_en": None, "created_at": H.MARCA}
    fake.tables.setdefault("mensajes", []).append(dict(fila))
    fake.tables["mensajes_ediciones"] = []
    # Se leyó vivo, pero otra petición lo borró antes del update condicional.
    monkeypatch.setattr(canal, "_mensaje", lambda *_a, **_k: dict(fila))
    fake.tables["mensajes"][0]["borrado_en"] = H.MARCA
    with pytest.raises(canal.CanalError) as error:
        canal.editar_mensaje(fake, H.auth_de(H.ENT_A), general, fila["id"], "cambiado")
    assert error.value.status_code == 409
    assert fake.tables["mensajes_ediciones"] == []
    assert fake.tables["mensajes"][0]["contenido"] == "original"


def test_miembros_del_club_sin_jugadores_ni_otro_club():
    miembros = set(canal.miembros_club(H.club(), H.ORG))
    assert {H.ENT_A, H.ANA_A, H.ENT_B, H.DIR} <= miembros
    assert H.JUG_USER not in miembros and H.ENT_X not in miembros


def test_es_miembro_del_club():
    fake = H.club()
    assert canal.es_miembro_club(fake, H.auth_de(H.ENT_A))
    assert canal.es_miembro_club(fake, H.auth_de(H.DIR))
    assert not canal.es_miembro_club(fake, H.auth_de(H.JUG_USER))


def test_sin_095_es_503():
    class SinColumna(FakeSupabase):
        def table(self, name):
            raise Exception("column conversaciones.ambito does not exist (42703)")

    with pytest.raises(canal.CanalError) as error:
        canal.exigir_migracion(SinColumna())
    assert error.value.status_code == 503


def test_un_fallo_de_red_no_se_disfraza_de_503():
    class Caida(FakeSupabase):
        def table(self, name):
            raise RuntimeError("connection reset by peer")

    with pytest.raises(RuntimeError):
        canal.exigir_migracion(Caida())


def test_conversacion_heredada_no_se_sirve_en_el_canal():
    fake = H.club()
    fake.tables["conversaciones"] = [
        {"id": CONV, "equipo_id": H.EQ_A, "tipo": "grupo", "creado_por": H.ENT_A},
    ]
    with pytest.raises(canal.CanalError) as error:
        canal.exigir_conversacion(fake, H.auth_de(H.ENT_A), CONV)
    assert error.value.status_code == 404


def test_jugador_no_lee_el_canal_aunque_sea_del_club():
    fake = H.club()
    general = canal.canales_del_club(fake, H.auth_de(H.ENT_A))[0]
    with pytest.raises(canal.CanalError) as error:
        canal.exigir_conversacion(fake, H.auth_de(H.JUG_USER), general["id"])
    assert error.value.status_code == 403


def test_canal_de_otro_club_es_404_auditado_antes_que_cualquier_regla():
    fake = H.club()
    general = canal.canales_del_club(fake, H.auth_de(H.ENT_A))[0]
    with pytest.raises(Exception) as error:
        canal.exigir_conversacion(fake, H.auth_de(H.ENT_X), general["id"])
    assert error.value.status_code == 404
    assert any(a["accion"] == "acceso_denegado" for a in fake.tables.get("audit_log", []))

"""Canal del club por HTTP: quién lee, quién escribe, constancia, no leídos e hilos de llamamiento."""

import pytest

from app.services import canal_club as canal
from tests import api_harness as H

TABLAS_CON_FECHA = ("conversaciones", "mensajes", "conversacion_participantes", "mensajes_ediciones")


class Reloj:
    """Marca de tiempo creciente compartida por las filas insertadas y por el servicio."""

    def __init__(self):
        self.n = 0

    def __call__(self) -> str:
        self.n += 1
        return f"2026-01-01T10:{self.n // 60:02d}:{self.n % 60:02d}+00:00"


@pytest.fixture
def fake(monkeypatch):
    reloj = Reloj()
    monkeypatch.setattr(canal, "_ahora", reloj)
    f = H.club()

    def hook(body):
        for fila in body if isinstance(body, list) else [body]:
            marca = reloj()
            fila.setdefault("created_at", marca)
            fila.setdefault("updated_at", marca)

    for tabla in TABLAS_CON_FECHA:
        f.insert_hooks[tabla] = hook
    return f


def _req(fake, uid, metodo, url, json=None, params=None):
    with H.cliente(fake, H.usuario(uid)) as http:
        return http.request(metodo.upper(), f"/v1{url}", json=json, params=params)


def _canales(fake, uid=H.ENT_A):
    r = _req(fake, uid, "get", "/comunicacion/canales")
    assert r.status_code == 200, r.text
    return {c["ambito"]: c for c in r.json()["canales"]}


def _enviar(fake, uid, conversacion_id, contenido="hola", **extra):
    return _req(fake, uid, "post", f"/comunicacion/canales/{conversacion_id}/mensajes",
                {"contenido": contenido, **extra})


def _url_mensaje(conversacion, mensaje):
    return f"/comunicacion/canales/{conversacion['id']}/mensajes/{mensaje['id']}"


def test_listar_crea_general_y_avisos_y_une_al_usuario(fake):
    canales = _canales(fake)
    assert list(canales) == ["general", "avisos"]
    assert canales["general"]["puede_escribir"] is True
    assert canales["avisos"]["puede_escribir"] is False
    _canales(fake)
    assert len([c for c in fake.tables["conversaciones"] if c.get("tipo") == "club"]) == 2
    mias = {p["conversacion_id"] for p in fake.tables["conversacion_participantes"] if p["usuario_id"] == H.ENT_A}
    assert mias == {canales["general"]["id"], canales["avisos"]["id"]}


def test_jugador_no_entra_en_el_canal(fake):
    assert _req(fake, H.JUG_USER, "get", "/comunicacion/canales").status_code == 403


def test_contador_sin_canal_responde_vacio_sin_403_ni_auditoria(fake):
    """El menú sondea cada 60 s: sin club.canal no hay datos, pero tampoco un 403 auditado."""
    general = _canales(fake)["general"]
    _enviar(fake, H.ENT_A, general["id"], "solo para el staff")
    antes = len(fake.tables["audit_log"])
    r = _req(fake, H.JUG_USER, "get", "/comunicacion/no-leidos")
    assert r.status_code == 200, r.text
    assert r.json() == {"total": 0, "disponible": False}
    assert len(fake.tables["audit_log"]) == antes
    assert not [p for p in fake.tables["conversacion_participantes"] if p["usuario_id"] == H.JUG_USER]


def test_jugador_no_lee_ni_escribe_un_canal_existente(fake):
    general = _canales(fake)["general"]
    assert _req(fake, H.JUG_USER, "get", f"/comunicacion/canales/{general['id']}/mensajes").status_code == 403
    assert _enviar(fake, H.JUG_USER, general["id"]).status_code == 403
    assert not fake.tables["mensajes"]


def test_directiva_sin_equipo_escribe_avisos_y_el_staff_no(fake):
    avisos = _canales(fake, H.DIR)["avisos"]
    assert avisos["puede_escribir"] is True
    assert _enviar(fake, H.DIR, avisos["id"], "Reunión el lunes").status_code == 201
    r = _enviar(fake, H.ENT_A, avisos["id"], "yo también")
    assert r.status_code == 403, r.text


def test_aviso_notifica_a_todo_el_club_menos_jugadores_y_autor(fake):
    avisos = _canales(fake, H.DIR)["avisos"]
    assert _enviar(fake, H.DIR, avisos["id"], "Reunión el lunes").status_code == 201
    avisados = {n["usuario_id"] for n in fake.tables["notificaciones"] if n["tipo"] == "aviso_club"}
    assert {H.ENT_A, H.ANA_A, H.ENT_B} <= avisados
    assert not avisados & {H.DIR, H.JUG_USER, H.ENT_X}


def test_otro_club_recibe_404_auditado(fake):
    general = _canales(fake)["general"]
    r = _req(fake, H.ENT_X, "get", f"/comunicacion/canales/{general['id']}/mensajes")
    assert r.status_code == 404
    assert any(a["accion"] == "acceso_denegado" for a in fake.tables["audit_log"])
    assert _enviar(fake, H.ENT_X, general["id"]).status_code == 404
    m = _enviar(fake, H.ENT_A, general["id"], "nuestro").json()
    url = _url_mensaje(general, m)
    assert _req(fake, H.ENT_X, "get", f"/comunicacion/canales/{general['id']}").status_code == 404
    assert _req(fake, H.ENT_X, "patch", url, {"contenido": "x"}).status_code == 404
    assert _req(fake, H.ENT_X, "delete", url).status_code == 404
    assert _req(fake, H.ENT_X, "post", f"{url}/fijar", {"fijado": True}).status_code == 404
    assert _req(fake, H.ENT_X, "get", f"{url}/historial").status_code == 404
    assert _req(fake, H.ENT_X, "post", f"/comunicacion/canales/{general['id']}/leido").status_code == 404
    fila = next(x for x in fake.tables["mensajes"] if x["id"] == m["id"])
    assert fila["contenido"] == "nuestro" and not fila.get("borrado_en")


def test_uuid_mal_formado_da_422(fake):
    general = _canales(fake)["general"]
    assert _req(fake, H.ENT_A, "get", "/comunicacion/canales/no-es-uuid").status_code == 422
    assert _req(fake, H.ENT_A, "get", "/comunicacion/canales/no-es-uuid/mensajes").status_code == 422
    assert _enviar(fake, H.ENT_A, "no-es-uuid").status_code == 422
    assert _req(fake, H.ENT_A, "delete", f"/comunicacion/canales/{general['id']}/mensajes/x").status_code == 422
    assert _req(fake, H.ENT_A, "post", "/llamamientos/no-es-uuid/conversacion").status_code == 422


def test_cuerpo_mal_formado_da_422(fake):
    general = _canales(fake)["general"]
    assert _enviar(fake, H.ENT_A, general["id"], "").status_code == 422
    assert _enviar(fake, H.ENT_A, general["id"], "x" * 4001).status_code == 422
    assert _enviar(fake, H.ENT_A, general["id"], "x", entidad_tipo="rival", entidad_id=H.JUG_B).status_code == 422
    assert _req(fake, H.ENT_A, "get", f"/comunicacion/canales/{general['id']}/mensajes",
                params={"limit": 0}).status_code == 422
    assert not fake.tables["mensajes"]


def test_conversacion_inexistente_da_404(fake):
    _canales(fake)
    otra = "0f000000-0000-4000-8000-00000000dead"
    assert _req(fake, H.ENT_A, "get", f"/comunicacion/canales/{otra}/mensajes").status_code == 404
    general = _canales(fake)["general"]
    assert _req(fake, H.ENT_A, "patch", f"/comunicacion/canales/{general['id']}/mensajes/{otra}",
                {"contenido": "x"}).status_code == 404


def test_enviar_y_paginar_hacia_atras(fake):
    general = _canales(fake)["general"]
    for texto in ("uno", "dos", "tres"):
        assert _enviar(fake, H.ENT_A, general["id"], texto).status_code == 201
    url = f"/comunicacion/canales/{general['id']}/mensajes"
    pagina = _req(fake, H.ENT_B, "get", url, params={"limit": 2}).json()
    assert [m["contenido"] for m in pagina["data"]] == ["dos", "tres"]
    assert pagina["hay_mas"] is True
    assert pagina["data"][0]["autor"]["id"] == H.ENT_A
    anterior = _req(fake, H.ENT_B, "get", url, params={"limit": 2, "antes": pagina["siguiente_antes"]}).json()
    assert [m["contenido"] for m in anterior["data"]] == ["uno"]
    assert anterior["hay_mas"] is False
    assert _req(fake, H.ENT_B, "get", url, params={"antes": "ayer"}).status_code == 400


def test_doble_envio_crea_dos_mensajes_sin_errores(fake):
    general = _canales(fake)["general"]
    a = _enviar(fake, H.ENT_A, general["id"], "repetido")
    b = _enviar(fake, H.ENT_A, general["id"], "repetido")
    assert a.status_code == b.status_code == 201
    assert a.json()["id"] != b.json()["id"]


def test_editar_guarda_la_version_anterior_y_audita(fake):
    general = _canales(fake)["general"]
    m = _enviar(fake, H.ENT_A, general["id"], "convocatoria a las 10").json()
    url = _url_mensaje(general, m)
    r = _req(fake, H.ENT_A, "patch", url, {"contenido": "convocatoria a las 11"})
    assert r.status_code == 200, r.text
    assert r.json()["editado"] is True and r.json()["contenido"] == "convocatoria a las 11"
    assert [e["contenido_anterior"] for e in fake.tables["mensajes_ediciones"]] == ["convocatoria a las 10"]
    assert any(a["accion"] == "actualizar" and a["entidad_tipo"] == "mensaje" for a in fake.tables["audit_log"])
    assert _req(fake, H.ENT_B, "patch", url, {"contenido": "x"}).status_code == 403
    historial = _req(fake, H.ENT_B, "get", f"{url}/historial").json()
    assert [v["contenido"] for v in historial["versiones"]] == ["convocatoria a las 10"]


def test_editar_dos_veces_igual_no_duplica_la_version(fake):
    general = _canales(fake)["general"]
    m = _enviar(fake, H.ENT_A, general["id"], "antes").json()
    url = _url_mensaje(general, m)
    assert _req(fake, H.ENT_A, "patch", url, {"contenido": "después"}).status_code == 200
    assert _req(fake, H.ENT_A, "patch", url, {"contenido": "después"}).status_code == 200
    assert len(fake.tables["mensajes_ediciones"]) == 1


def test_borrar_es_logico_y_queda_constancia(fake):
    general = _canales(fake)["general"]
    m = _enviar(fake, H.ENT_A, general["id"], "texto delicado").json()
    url = _url_mensaje(general, m)
    assert _req(fake, H.ENT_B, "delete", url).status_code == 403
    r = _req(fake, H.ENT_A, "delete", url)
    assert r.status_code == 200, r.text
    assert r.json()["borrado"] is True and r.json()["contenido"] is None
    fila = next(x for x in fake.tables["mensajes"] if x["id"] == m["id"])
    assert fila["contenido"] == "texto delicado" and fila["borrado_por"] == H.ENT_A
    lista = _req(fake, H.ENT_B, "get", f"/comunicacion/canales/{general['id']}/mensajes").json()["data"]
    assert lista[-1]["borrado"] is True and lista[-1]["contenido"] is None
    assert any(a["accion"] == "eliminar" and a["entidad_tipo"] == "mensaje" for a in fake.tables["audit_log"])
    assert _req(fake, H.ENT_A, "get", f"{url}/historial").json()["contenido_actual"] is None
    assert _req(fake, H.DIR, "get", f"{url}/historial").json()["contenido_actual"] == "texto delicado"


def test_borrar_dos_veces_audita_una_y_no_se_edita_ni_fija_borrado(fake):
    general = _canales(fake)["general"]
    m = _enviar(fake, H.ENT_A, general["id"], "una vez").json()
    url = _url_mensaje(general, m)
    assert _req(fake, H.ENT_A, "delete", url).status_code == 200
    assert _req(fake, H.ENT_A, "delete", url).status_code == 200
    assert len([a for a in fake.tables["audit_log"] if a["accion"] == "eliminar"]) == 1
    assert _req(fake, H.ENT_A, "patch", url, {"contenido": "resucitar"}).status_code == 409
    assert _req(fake, H.DIR, "post", f"{url}/fijar", {"fijado": True}).status_code == 409


def test_directiva_modera_y_queda_como_aviso_en_auditoria(fake):
    general = _canales(fake)["general"]
    m = _enviar(fake, H.ENT_A, general["id"], "fuera de tono").json()
    assert _req(fake, H.DIR, "delete", _url_mensaje(general, m)).status_code == 200
    eliminados = [a for a in fake.tables["audit_log"] if a["accion"] == "eliminar"]
    assert eliminados and eliminados[-1]["severidad"] == "warning"


def test_fijar_solo_directiva_en_el_canal(fake):
    general = _canales(fake)["general"]
    m = _enviar(fake, H.ENT_A, general["id"], "Horario de pretemporada").json()
    url = f"{_url_mensaje(general, m)}/fijar"
    assert _req(fake, H.ENT_A, "post", url, {"fijado": True}).status_code == 403
    assert _req(fake, H.DIR, "post", url, {"fijado": True}).status_code == 200
    pagina = _req(fake, H.ENT_A, "get", f"/comunicacion/canales/{general['id']}/mensajes").json()
    assert [f["id"] for f in pagina["fijados"]] == [m["id"]]
    assert _req(fake, H.DIR, "post", url, {}).status_code == 422


def test_no_leidos_cuenta_lo_de_otros_y_se_limpia_al_leer(fake):
    assert _req(fake, H.ENT_B, "get", "/comunicacion/no-leidos").json() == {"total": 0, "disponible": True}
    general = _canales(fake)["general"]
    _enviar(fake, H.ENT_A, general["id"], "uno")
    _enviar(fake, H.ENT_A, general["id"], "dos")
    assert _req(fake, H.ENT_B, "get", "/comunicacion/no-leidos").json()["total"] == 2
    assert _req(fake, H.ENT_A, "get", "/comunicacion/no-leidos").json()["total"] == 0
    assert _req(fake, H.ENT_B, "post", f"/comunicacion/canales/{general['id']}/leido").status_code == 200
    assert _req(fake, H.ENT_B, "get", "/comunicacion/no-leidos").json()["total"] == 0
    _enviar(fake, H.ENT_A, general["id"], "tres")
    assert _req(fake, H.ENT_B, "get", "/comunicacion/no-leidos").json()["total"] == 1


def test_detalle_trae_participantes_con_su_lectura(fake):
    general = _canales(fake)["general"]
    _canales(fake, H.ENT_B)
    detalle = _req(fake, H.ENT_A, "get", f"/comunicacion/canales/{general['id']}").json()
    ids = {p["id"] for p in detalle["participantes"]}
    assert {H.ENT_A, H.ENT_B} <= ids
    assert all("ultimo_leido" in p for p in detalle["participantes"])


def test_enlace_a_jugador_del_club_y_no_de_otro(fake):
    general = _canales(fake)["general"]
    assert _enviar(fake, H.ENT_A, general["id"], "mirad", entidad_tipo="jugador", entidad_id=H.JUG_X).status_code == 404
    r = _enviar(fake, H.ENT_A, general["id"], "mirad", entidad_tipo="jugador", entidad_id=H.JUG_B)
    assert r.status_code == 201, r.text
    assert r.json()["entidad"]["titulo"] == "Diana Díaz"
    assert _enviar(fake, H.ENT_A, general["id"], "x", entidad_tipo="jugador").status_code == 422


def test_mencion_avisa_solo_a_gente_del_club(fake):
    general = _canales(fake)["general"]
    texto = f"@[Usuario b1]({H.ENT_B}) y @[Fuera]({H.ENT_X}) revisad"
    assert _enviar(fake, H.ENT_A, general["id"], texto).status_code == 201
    avisados = {n["usuario_id"] for n in fake.tables["notificaciones"] if n["tipo"] == "mencion_canal"}
    assert avisados == {H.ENT_B}


def test_conversacion_de_llamamiento_solo_entre_las_partes(fake):
    ll = H.llamamiento(fake, estado="pendiente")  # origen EQ_A (ENT_A resuelve), destino EQ_B (ENT_B pide)
    url = f"/llamamientos/{ll['id']}/conversacion"
    r = _req(fake, H.ENT_B, "post", url)
    assert r.status_code == 200, r.text
    hilo = r.json()
    assert hilo["ambito"] == "llamamiento" and hilo["puede_escribir"] is True
    assert _req(fake, H.ENT_A, "post", url).json()["id"] == hilo["id"]
    assert _req(fake, H.ANA_A, "post", url).status_code == 403
    assert _req(fake, H.ENT_X, "post", url).status_code == 404
    assert next(x for x in fake.tables["llamamientos_jugador"] if x["id"] == ll["id"])["conversacion_id"] == hilo["id"]
    assert _enviar(fake, H.ENT_B, hilo["id"], "¿Puede venir el martes?").status_code == 201
    avisos = {n["usuario_id"] for n in fake.tables["notificaciones"] if n["tipo"] == "mensaje_llamamiento"}
    assert avisos == {H.ENT_A}
    assert _req(fake, H.ANA_A, "get", f"/comunicacion/canales/{hilo['id']}/mensajes").status_code == 403
    bandeja = _req(fake, H.ENT_B, "get", "/llamamientos").json()
    assert bandeja["enviados"][0]["conversacion_id"] == hilo["id"]
    hilos = _req(fake, H.ENT_A, "get", "/comunicacion/canales").json()["hilos"]
    assert [h["id"] for h in hilos] == [hilo["id"]]


def test_hilo_de_llamamiento_doble_apertura_no_duplica_y_directiva_entra(fake):
    ll = H.llamamiento(fake, estado="pendiente")
    url = f"/llamamientos/{ll['id']}/conversacion"
    a = _req(fake, H.ENT_B, "post", url).json()
    b = _req(fake, H.ENT_B, "post", url).json()
    assert a["id"] == b["id"]
    assert len([c for c in fake.tables["conversaciones"] if c.get("ambito") == "llamamiento"]) == 1
    assert _req(fake, H.DIR, "post", url).status_code == 200
    assert _req(fake, H.JUG_USER, "post", url).status_code == 403
    otro = "0f000000-0000-4000-8000-00000000dead"
    assert _req(fake, H.ENT_B, "post", f"/llamamientos/{otro}/conversacion").status_code == 404


def test_chat_heredado_no_toca_el_canal(fake):
    general = _canales(fake)["general"]
    m = _enviar(fake, H.ENT_A, general["id"], "constancia").json()
    cuerpo = {"conversacion_id": general["id"], "contenido": "por la puerta de atrás"}
    assert _req(fake, H.ENT_A, "post", "/comunicacion/mensajes", cuerpo).status_code == 409
    assert _req(fake, H.ENT_A, "get", f"/comunicacion/conversaciones/{general['id']}").status_code == 409
    assert _req(fake, H.ENT_A, "get", f"/comunicacion/conversaciones/{general['id']}/mensajes").status_code == 409
    assert _req(fake, H.ENT_A, "put", f"/comunicacion/mensajes/{m['id']}", params={"contenido": "cambiado"}).status_code == 409
    assert _req(fake, H.ENT_A, "delete", f"/comunicacion/mensajes/{m['id']}").status_code == 409
    fila = next(x for x in fake.tables["mensajes"] if x["id"] == m["id"])
    assert fila["contenido"] == "constancia"
    assert len(fake.tables["mensajes"]) == 1


def test_chat_heredado_no_toca_el_hilo_de_llamamiento(fake):
    ll = H.llamamiento(fake, estado="pendiente")
    hilo = _req(fake, H.ENT_B, "post", f"/llamamientos/{ll['id']}/conversacion").json()
    m = _enviar(fake, H.ENT_B, hilo["id"], "¿El martes?").json()
    cuerpo = {"conversacion_id": hilo["id"], "contenido": "sin constancia"}
    assert _req(fake, H.ENT_B, "post", "/comunicacion/mensajes", cuerpo).status_code == 409
    assert _req(fake, H.ENT_B, "put", f"/comunicacion/mensajes/{m['id']}", params={"contenido": "x"}).status_code == 409
    assert _req(fake, H.ENT_B, "delete", f"/comunicacion/mensajes/{m['id']}").status_code == 409
    assert next(x for x in fake.tables["mensajes"] if x["id"] == m["id"])["contenido"] == "¿El martes?"


def test_chat_heredado_sigue_igual_para_conversaciones_sin_ambito(fake):
    conv = "0f000000-0000-4000-8000-0000000c0101"
    msg = "0f000000-0000-4000-8000-0000000c0102"
    fake.tables.setdefault("conversaciones", []).append({
        "id": conv, "equipo_id": H.EQ_A, "tipo": "grupo", "nombre": "Staff", "creado_por": H.ENT_A,
        "activa": True, "created_at": H.MARCA, "updated_at": H.MARCA,
    })
    fake.tables.setdefault("conversacion_participantes", []).append({"conversacion_id": conv, "usuario_id": H.ENT_A})
    fake.tables.setdefault("mensajes", []).append({
        "id": msg, "conversacion_id": conv, "autor_id": H.ENT_A, "contenido": "hola", "tipo": "texto",
        "created_at": H.MARCA, "updated_at": H.MARCA,
    })
    assert _req(fake, H.ENT_A, "get", f"/comunicacion/conversaciones/{conv}").status_code == 200
    assert _req(fake, H.ENT_A, "get", f"/comunicacion/conversaciones/{conv}/mensajes").status_code == 200
    assert _req(fake, H.ENT_A, "post", "/comunicacion/mensajes",
                {"conversacion_id": conv, "contenido": "otro"}).status_code == 201
    assert _req(fake, H.ENT_A, "put", f"/comunicacion/mensajes/{msg}", params={"contenido": "editado"}).status_code == 200
    assert _req(fake, H.ENT_A, "delete", f"/comunicacion/mensajes/{msg}").status_code == 204


# ------------------------------------------------- revisión adversarial Fase 4 --

def _texto_de_avisos(fake) -> str:
    return " | ".join(
        f"{n.get('titulo') or ''} {n.get('contenido') or ''}" for n in fake.tables["notificaciones"]
    )


def test_los_avisos_no_copian_el_texto_del_mensaje_ni_tras_borrar_o_editar(fake):
    canales = _canales(fake, H.DIR)
    aviso = _enviar(fake, H.DIR, canales["avisos"]["id"], "Cese del entrenador del juvenil").json()
    mencion = _enviar(fake, H.ENT_A, canales["general"]["id"], f"@[Usuario b1]({H.ENT_B}) lesión grave de Ana").json()
    ll = H.llamamiento(fake, estado="pendiente")
    hilo = _req(fake, H.ENT_B, "post", f"/llamamientos/{ll['id']}/conversacion").json()
    _req(fake, H.ENT_A, "post", f"/llamamientos/{ll['id']}/conversacion")
    _enviar(fake, H.ENT_B, hilo["id"], "La familia pide discreción")
    tipos = {n["tipo"] for n in fake.tables["notificaciones"]}
    assert {"aviso_club", "mencion_canal", "mensaje_llamamiento"} <= tipos
    assert _req(fake, H.DIR, "delete", _url_mensaje(canales["avisos"], aviso)).status_code == 200
    assert _req(fake, H.ENT_A, "patch", _url_mensaje(canales["general"], mencion),
                {"contenido": "corregido"}).status_code == 200
    texto = _texto_de_avisos(fake)
    for secreto in ("Cese", "lesión", "discreción"):
        assert secreto not in texto, texto
    avisos = [n for n in fake.tables["notificaciones"] if n["tipo"] == "aviso_club"]
    assert avisos and all(n["titulo"] == "Aviso del club" for n in avisos)
    assert all(n.get("url") and n["entidad_id"] for n in fake.tables["notificaciones"])


def test_quien_deja_de_ser_parte_del_llamamiento_no_ve_el_hilo_ni_recibe_avisos(fake):
    # ANA_A resuelve en el equipo de origen mientras es segunda entrenadora.
    fila = next(r for r in fake.tables["usuarios_equipos"] if r["usuario_id"] == H.ANA_A)
    fila["rol_en_equipo"] = "segundo_entrenador"
    ll = H.llamamiento(fake, estado="pendiente")
    url = f"/llamamientos/{ll['id']}/conversacion"
    hilo = _req(fake, H.ENT_B, "post", url).json()
    assert _req(fake, H.ANA_A, "post", url).status_code == 200
    assert _req(fake, H.DIR, "post", url).status_code == 200
    assert [h["id"] for h in _req(fake, H.ANA_A, "get", "/comunicacion/canales").json()["hilos"]] == [hilo["id"]]
    # Deja de resolver en el origen: sigue en el club, pero ya no es parte del llamamiento.
    fila["rol_en_equipo"] = "analista"
    assert _req(fake, H.ANA_A, "get", "/comunicacion/canales").json()["hilos"] == []
    assert _enviar(fake, H.ENT_B, hilo["id"], "¿Y el jueves?").status_code == 201
    avisados = {n["usuario_id"] for n in fake.tables["notificaciones"] if n["tipo"] == "mensaje_llamamiento"}
    assert avisados == {H.ENT_A, H.DIR}
    assert [h["id"] for h in _req(fake, H.ENT_A, "get", "/comunicacion/canales").json()["hilos"]] == [hilo["id"]]
    assert [h["id"] for h in _req(fake, H.DIR, "get", "/comunicacion/canales").json()["hilos"]] == [hilo["id"]]
    assert [h["id"] for h in _req(fake, H.ENT_B, "get", "/comunicacion/canales").json()["hilos"]] == [hilo["id"]]


def test_listar_carga_los_llamamientos_de_una_vez(fake, monkeypatch):
    for jugador in (H.JUG_A, H.JUG_A2, H.JUG_A3):
        ll = H.llamamiento(fake, estado="pendiente", jugador=jugador)
        assert _req(fake, H.ENT_B, "post", f"/llamamientos/{ll['id']}/conversacion").status_code == 200
    original = fake.table
    lecturas = []

    def contar(nombre):
        if nombre == "llamamientos_jugador":
            lecturas.append(nombre)
        return original(nombre)

    monkeypatch.setattr(fake, "table", contar)
    resultado = canal.listar(fake, H.auth_de(H.ENT_B))
    assert len(resultado["hilos"]) == 3
    assert len(lecturas) == 1


def test_chat_heredado_no_lista_canales_ni_hilos(fake):
    conv = "0f000000-0000-4000-8000-0000000c0201"
    fake.tables.setdefault("conversaciones", []).append({
        "id": conv, "equipo_id": H.EQ_A, "tipo": "grupo", "nombre": "Staff", "creado_por": H.ENT_A,
        "activa": True, "created_at": H.MARCA, "updated_at": H.MARCA, "ambito": None,
    })
    fake.tables.setdefault("conversacion_participantes", []).append({"conversacion_id": conv, "usuario_id": H.ENT_A})
    _canales(fake)
    ll = H.llamamiento(fake, estado="pendiente")
    _req(fake, H.ENT_B, "post", f"/llamamientos/{ll['id']}/conversacion")
    assert _req(fake, H.ENT_A, "post", f"/llamamientos/{ll['id']}/conversacion").status_code == 200
    r = _req(fake, H.ENT_A, "get", "/comunicacion/conversaciones")
    assert r.status_code == 200, r.text
    assert [c["id"] for c in r.json()["data"]] == [conv]

"""Guardar tareas y convocatoria de una sesión nunca borra lo que ya estaba (salvo petición expresa)."""
import inspect
from types import SimpleNamespace
from uuid import uuid4

from app.api.v1 import sesiones
from app.models.sesion import SesionTareasBatchUpdate, SesionTareaCreate


def _t(tarea_id, fase="desarrollo_1"):
    return SesionTareaCreate(tarea_id=tarea_id, orden=1, fase_sesion=fase)


def _fila(i, tarea_id, fase="desarrollo_1", orden=1):
    return {"id": f"row{i}", "tarea_id": str(tarea_id), "fase_sesion": fase, "orden": orden, "formacion_equipos": None}


def test_tarea_que_el_cliente_no_conoce_se_conserva():
    a, b, c = uuid4(), uuid4(), uuid4()
    viejas = [_fila(1, a, orden=1), _fila(2, b, orden=2), _fila(3, c, orden=3)]
    plan = sesiones._plan_guardado_tareas(viejas, SesionTareasBatchUpdate(tareas=[_t(a)]))
    assert plan["quitar"] == []
    assert [r["id"] for r, _ in plan["conservar"]] == ["row2", "row3"]
    assert [o for _, o in plan["conservar"]] == [2, 3]


def test_solo_se_quita_lo_pedido_expresamente():
    a, b = uuid4(), uuid4()
    viejas = [_fila(1, a), _fila(2, b, orden=2)]
    plan = sesiones._plan_guardado_tareas(viejas, SesionTareasBatchUpdate(tareas=[_t(a)], quitar_tarea_ids=[b]))
    assert [r["id"] for r in plan["quitar"]] == ["row2"]
    assert plan["conservar"] == []


def test_lista_vacia_no_borra_nada():
    a = uuid4()
    plan = sesiones._plan_guardado_tareas([_fila(1, a)], SesionTareasBatchUpdate(tareas=[]))
    assert plan["quitar"] == [] and len(plan["conservar"]) == 1


def test_actualiza_la_fila_existente_en_vez_de_recrearla():
    a = uuid4()
    plan = sesiones._plan_guardado_tareas([_fila(1, a)], SesionTareasBatchUpdate(tareas=[_t(a)]))
    assert plan["guardar"][0]["old"]["id"] == "row1"


def test_misma_tarea_en_dos_fases_se_empareja_por_fase():
    a = uuid4()
    viejas = [_fila(1, a, "activacion"), _fila(2, a, "desarrollo_1", 2)]
    plan = sesiones._plan_guardado_tareas(viejas, SesionTareasBatchUpdate(tareas=[_t(a, "desarrollo_1")]))
    assert plan["guardar"][0]["old"]["id"] == "row2"
    assert [r["id"] for r, _ in plan["conservar"]] == ["row1"]


def test_los_endpoints_de_guardado_masivo_ya_no_borran_todo():
    for fn in (sesiones.batch_update_tareas, sesiones.batch_save_asistencias):
        fuente = inspect.getsource(fn)
        assert '.delete().eq("sesion_id"' not in fuente, fn.__name__
    assert ".upsert(" in inspect.getsource(sesiones.batch_save_asistencias)

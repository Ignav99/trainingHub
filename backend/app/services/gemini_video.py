"""Análisis de cortes de vídeo de fútbol con Gemini (descripción, fase/subfase y etiquetas).

El corte se baja de R2, se sube a la Files API de Gemini, se analiza con salida JSON
estructurada y se borra de Gemini. El resultado es solo una *propuesta*: nunca pisa lo
que la persona haya escrito.
"""

from __future__ import annotations

import json
import logging
import os
import tempfile
import time
from datetime import datetime, timezone
from typing import Any

import requests

from app.config import get_settings

logger = logging.getLogger(__name__)

API_BASE = "https://generativelanguage.googleapis.com"
MAX_DOWNLOAD_BYTES = 80 * 1024 * 1024

# Catálogo de la app: fase → subfases válidas.
FASES: dict[str, list[str]] = {
    "ataque_organizado": ["creacion", "progresion", "finalizacion"],
    "defensa_organizada": ["bloque_alto", "bloque_medio", "bloque_bajo", "bloque_mixto"],
    "transicion_defensa_ataque": [],
    "transicion_ataque_defensa": [],
    "balon_parado_ofensivo": [],
    "balon_parado_defensivo": [],
}
SUBFASES = [s for subs in FASES.values() for s in subs]

FASES_AYUDA = """\
- ataque_organizado: el equipo tiene el balón y ataca con la defensa rival ya colocada.
  - creacion: salida de balón / inicio desde atrás (portero y defensas).
  - progresion: avanzar el balón por el centro del campo hacia campo rival.
  - finalizacion: último tercio, centros, remates, ocasiones.
- defensa_organizada: el equipo no tiene el balón y defiende con el rival ya colocado.
  - bloque_alto: presión en campo rival. bloque_medio: repliegue a medio campo.
  - bloque_bajo: defensa cerca del propio área. bloque_mixto: cambia de altura.
- transicion_defensa_ataque: recupera el balón y contraataca (transición ofensiva).
- transicion_ataque_defensa: pierde el balón y reacciona (transición defensiva).
- balon_parado_ofensivo / balon_parado_defensivo: córners, faltas, saques de banda o de puerta."""


VOCABULARIO_CAMPO = """ZONAS DEL CAMPO (descríbelas siempre desde nuestro equipo, mirando hacia la portería rival):
- Tercios: defensivo (nuestra área y alrededores), medio y ofensivo (campo rival).
- Carriles: izquierdo, central y derecho; banda y pasillos interiores (entre la banda y el centro).
- Zonas de área: área propia/rival, frontal, punto de penalti, borde del área, espalda de la defensa, entrelíneas.

VOCABULARIO (úsalo cuando corresponda, sin forzarlo): salida de balón, línea de pase, apoyo, superioridad / inferioridad numérica, amplitud, profundidad, desmarque de ruptura, desmarque de apoyo, tercer hombre, pase entre líneas, cambio de orientación, conducción, centro, basculación, cobertura, ayuda, vigilancia, permuta, cierre de pasillos interiores, línea defensiva alta o baja, presión tras pérdida, repliegue, pressing, transición, duelo, despeje, saque de banda, saque de puerta, córner, falta."""


class GeminiError(Exception):
    """Fallo controlado: el mensaje es apto para enseñarlo a la persona (nunca lleva la clave)."""

    def __init__(self, message: str, status: int = 502):
        super().__init__(message)
        self.status = status


def gemini_enabled() -> bool:
    return bool(get_settings().GEMINI_API_KEY)


def response_schema() -> dict[str, Any]:
    return {
        "type": "object",
        "properties": {
            "descripcion": {"type": "string"},
            "fase": {"type": "string", "enum": list(FASES)},
            "subfase": {"type": "string", "enum": [*SUBFASES, "ninguna"]},
            "etiquetas": {"type": "array", "items": {"type": "string"}},
            "confianza": {"type": "number"},
            "observaciones": {"type": "string"},
        },
        "required": ["descripcion", "fase", "subfase", "etiquetas", "confianza", "observaciones"],
    }


def nombre_color(hex_color: str | None) -> str:
    """Nombre en español de un color #rrggbb (lo bastante fino para distinguir camisetas)."""
    import colorsys

    value = (hex_color or "").strip().lstrip("#")
    if len(value) != 6:
        return "desconocido"
    try:
        r, g, b = (int(value[i : i + 2], 16) / 255 for i in (0, 2, 4))
    except ValueError:
        return "desconocido"
    h, l, sat = colorsys.rgb_to_hls(r, g, b)
    if l < 0.12:
        return "negro"
    if l > 0.92 and sat < 0.5:
        return "blanco"
    if sat < 0.12:
        return "gris oscuro" if l < 0.35 else "gris claro" if l > 0.65 else "gris"
    deg = h * 360
    base = (
        "rojo" if deg < 15 or deg >= 345
        else "naranja" if deg < 40
        else "amarillo" if deg < 65
        else "verde lima" if deg < 100
        else "verde" if deg < 165
        else "turquesa" if deg < 200
        else "azul" if deg < 255
        else "morado" if deg < 290
        else "rosa"
    )
    if base in ("amarillo", "naranja", "verde lima") and l < 0.3:
        return f"{base} oscuro"
    return f"{base} oscuro" if l < 0.3 else f"{base} claro" if l > 0.75 else base


def describir_equipacion(row: dict | None) -> str | None:
    """«camiseta negro con mangas gris · pantalón negro · medias negro» a partir de una fila de `equipaciones`."""
    if not row:
        return None
    c1 = nombre_color(row.get("color_camiseta_principal"))
    c2 = nombre_color(row.get("color_camiseta_secundario"))
    patron = row.get("patron_camiseta")
    camiseta = f"camiseta {c1}"
    if patron == "mangas_diferentes" and c2 != c1:
        camiseta += f" con mangas {c2}"
    elif patron == "rayas_verticales" and c2 != c1:
        camiseta += f" con rayas verticales {c2}"
    elif patron == "franjas_horizontales" and c2 != c1:
        camiseta += f" con franjas horizontales {c2}"
    return f"{camiseta} · pantalón {nombre_color(row.get('color_pantalon'))} · medias {nombre_color(row.get('color_medias'))}"


def build_prompt(corte: dict, nuestro: dict | None = None) -> str:
    contexto = []
    if corte.get("titulo"):
        contexto.append(f"Título que le puso el entrenador: «{corte['titulo']}»")
    if corte.get("partido_etiqueta"):
        contexto.append(f"Partido: {corte['partido_etiqueta']}")
    if corte.get("minuto_inicio") is not None:
        contexto.append(f"Minuto aproximado: {corte['minuto_inicio']}")
    if corte.get("fase"):
        contexto.append(
            f"Etiqueta actual del entrenador: {corte['fase']}" + (f" / {corte['subfase']}" if corte.get("subfase") else "")
        )
    contexto_txt = "\n".join(contexto) or "Sin contexto adicional."
    if nuestro and nuestro.get("equipacion"):
        portero = f"\n- Portero: {nuestro['portero']}" if nuestro.get("portero") else ""
        equipos_txt = f"""NUESTRO EQUIPO (el del cuerpo técnico que te consulta): {nuestro.get('equipo') or 'nuestro equipo'}
- Equipación en este partido: {nuestro['equipacion']}{portero}
- El OTRO equipo es el RIVAL: cualquier jugador que no lleve esos colores es rival.
- Si los colores de ambos equipos se parecen y no puedes distinguirlos con seguridad, dilo en «observaciones» y baja la confianza."""
    else:
        equipos_txt = """NUESTRO EQUIPO: no se conoce la equipación de este partido.
- No asumas qué equipo es el nuestro a partir de los colores. Si el título del entrenador no lo aclara, describe la jugada en neutro (equipo A / equipo B), baja la confianza y dilo en «observaciones»."""
    sistema = nuestro.get("sistema") if nuestro else None
    alineacion = nuestro.get("alineacion") if nuestro else None
    modelo_juego = nuestro.get("modelo_juego") if nuestro else None
    tactico = []
    if sistema:
        tactico.append(f"Sistema de juego habitual: {sistema}.")
    if alineacion:
        tactico.append(
            "Titulares en este partido (posición · dorsal): " + ", ".join(alineacion) + ". "
            "Refiérete a los jugadores por su posición (lateral derecho, pivote…). Nombra un dorsal solo si se lee con claridad; "
            "a esta distancia normalmente no se lee."
        )
    if modelo_juego:
        tactico.append(f"Modelo de juego del entrenador (valora la jugada respecto a estos principios):\n{modelo_juego}")
    tactico_txt = ("\n" + "\n".join(tactico) + "\n") if tactico else ""
    return f"""Eres analista de vídeo de un cuerpo técnico de fútbol 11 amateur/semiprofesional.
Recibes un corte corto de un partido grabado con cámara panorámica fija (Veo), por lo que los jugadores se ven pequeños.

CONTEXTO
{contexto_txt}

{equipos_txt}

{tactico_txt}
PUNTO DE VISTA: los cortes son sobre NOSOTROS, no sobre el rival. La descripción y la clasificación se hacen desde nuestro equipo, aunque el rival tenga el balón: si el rival ataca, describe cómo defendemos y qué fase es para nosotros (defensa organizada, transición ataque-defensa…); si el rival defiende, describe cómo atacamos. Las etiquetas también son sobre nosotros.

{VOCABULARIO_CAMPO}

TAREA
1. Describe en español, en 2 a 4 frases y con lenguaje de entrenador, qué ocurre en la jugada desde nuestro punto de vista: zona del campo, quién tiene el balón (distingue los equipos por el color de camiseta), cómo nos organizamos nosotros y cómo termina la acción.
2. Clasifica la jugada en una fase y, si aplica, una subfase del catálogo:
{FASES_AYUDA}
   Usa subfase «ninguna» cuando la fase no tiene subfases.
3. Da de 3 a 6 etiquetas cortas en minúsculas (p. ej. «salida de balón», «pérdida en zona 2», «desmarque de ruptura», «presión tras pérdida»).
4. Indica tu confianza de 0 a 1 y en «observaciones» lo que no puedas ver bien.

REGLAS
- Describe solo lo que se ve. No inventes nombres, dorsales, resultados ni si el balón entra, si no se aprecia.
- Si el título del entrenador indica el motivo táctico del corte, tenlo en cuenta.
- Si la acción no está clara, baja la confianza y dilo en observaciones."""


def sanitize_proposal(raw: dict, model: str, meta: dict | None = None) -> dict:
    """Valida lo que devuelve el modelo contra el catálogo de la app."""
    fase = raw.get("fase") if raw.get("fase") in FASES else None
    subfase = raw.get("subfase")
    if not fase or subfase not in FASES.get(fase, []):
        subfase = None
    try:
        confianza = max(0.0, min(1.0, float(raw.get("confianza"))))
    except (TypeError, ValueError):
        confianza = 0.0
    etiquetas: list[str] = []
    for tag in raw.get("etiquetas") or []:
        text = " ".join(str(tag).lower().split())[:40]
        if text and text not in etiquetas:
            etiquetas.append(text)
    return {
        "descripcion": str(raw.get("descripcion") or "").strip()[:1200],
        "fase": fase,
        "subfase": subfase,
        "etiquetas": etiquetas[:6],
        "confianza": round(confianza, 2),
        "observaciones": str(raw.get("observaciones") or "").strip()[:600],
        "modelo": model,
        # Lo que pedimos puede no ser lo que responde (alias o modelos deprecados que Google redirige).
        "modelo_real": (meta or {}).get("modelo_real"),
        "tokens_entrada": (meta or {}).get("tokens_entrada"),
        "tokens_salida": (meta or {}).get("tokens_salida"),
        "segundos": (meta or {}).get("segundos"),
        "analizado_at": datetime.now(timezone.utc).isoformat(),
    }


def _headers() -> dict[str, str]:
    key = get_settings().GEMINI_API_KEY
    if not key:
        raise GeminiError("Falta configurar GEMINI_API_KEY en el servidor.", 503)
    return {"x-goog-api-key": key}


def _raise_for(res: requests.Response, what: str) -> None:
    if res.ok:
        return
    if res.status_code == 429:
        raise GeminiError("Gemini ha alcanzado su límite de uso por ahora. Espera un minuto y reintenta.", 429)
    if res.status_code in (400, 401, 403):
        # El cuerpo de Google describe el fallo sin incluir la clave.
        detail = ""
        try:
            detail = res.json().get("error", {}).get("message", "")[:200]
        except Exception:  # noqa: BLE001
            pass
        logger.warning("Gemini %s -> %s %s", what, res.status_code, detail)
        raise GeminiError(f"Gemini rechazó la petición ({what}): {detail or res.status_code}", 502)
    logger.warning("Gemini %s -> %s", what, res.status_code)
    raise GeminiError(f"Gemini no respondió bien ({what}, {res.status_code}).", 502)


def _download(url: str, dest: str) -> int:
    size = 0
    with requests.get(url, stream=True, timeout=60) as res:
        if not res.ok:
            raise GeminiError(f"No se pudo leer el vídeo del corte ({res.status_code}).", 502)
        with open(dest, "wb") as fh:
            for chunk in res.iter_content(1024 * 1024):
                size += len(chunk)
                if size > MAX_DOWNLOAD_BYTES:
                    raise GeminiError("El corte es demasiado grande para analizarlo.", 413)
                fh.write(chunk)
    return size


def _upload(path: str, size: int, mime: str, name: str) -> dict:
    start = requests.post(
        f"{API_BASE}/upload/v1beta/files",
        headers={
            **_headers(),
            "X-Goog-Upload-Protocol": "resumable",
            "X-Goog-Upload-Command": "start",
            "X-Goog-Upload-Header-Content-Length": str(size),
            "X-Goog-Upload-Header-Content-Type": mime,
            "Content-Type": "application/json",
        },
        json={"file": {"display_name": name[:120]}},
        timeout=30,
    )
    _raise_for(start, "subida")
    upload_url = start.headers.get("x-goog-upload-url")
    if not upload_url:
        raise GeminiError("Gemini no devolvió la dirección de subida.", 502)
    with open(path, "rb") as fh:
        done = requests.post(
            upload_url,
            headers={
                "X-Goog-Upload-Command": "upload, finalize",
                "X-Goog-Upload-Offset": "0",
                "Content-Length": str(size),
            },
            data=fh,
            timeout=180,
        )
    _raise_for(done, "subida")
    return done.json().get("file") or {}


def _wait_active(file: dict, timeout_s: int = 90) -> dict:
    deadline = time.monotonic() + timeout_s
    while file.get("state") != "ACTIVE":
        if file.get("state") == "FAILED":
            raise GeminiError("Gemini no pudo procesar el vídeo.", 502)
        if time.monotonic() > deadline:
            raise GeminiError("Gemini tardó demasiado en preparar el vídeo.", 504)
        time.sleep(2)
        res = requests.get(f"{API_BASE}/v1beta/{file['name']}", headers=_headers(), timeout=30)
        _raise_for(res, "estado del vídeo")
        file = res.json()
    return file


def _delete_quietly(file_name: str | None) -> None:
    if not file_name:
        return
    try:
        requests.delete(f"{API_BASE}/v1beta/{file_name}", headers=_headers(), timeout=15)
    except Exception:  # noqa: BLE001
        logger.info("No se pudo borrar %s de Gemini (caduca solo a las 48 h)", file_name)


def _generate(file: dict, corte: dict, model: str, fps: float, nuestro: dict | None) -> tuple[dict, dict]:
    body = {
        "contents": [
            {
                "parts": [
                    {
                        "fileData": {"mimeType": file.get("mimeType") or "video/mp4", "fileUri": file["uri"]},
                        "videoMetadata": {"fps": fps},
                    },
                    {"text": build_prompt(corte, nuestro)},
                ]
            }
        ],
        "generationConfig": {
            "responseMimeType": "application/json",
            "responseSchema": response_schema(),
            "temperature": 0.2,
        },
    }
    t0 = time.monotonic()
    res = requests.post(
        f"{API_BASE}/v1beta/models/{model}:generateContent", headers=_headers(), json=body, timeout=180
    )
    _raise_for(res, "análisis")
    try:
        data = res.json()
        usage = data.get("usageMetadata") or {}
        meta = {
            "modelo_real": data.get("modelVersion"),
            "tokens_entrada": usage.get("promptTokenCount"),
            "tokens_salida": usage.get("candidatesTokenCount"),
            "segundos": round(time.monotonic() - t0, 1),
        }
        return json.loads(data["candidates"][0]["content"]["parts"][0]["text"]), meta
    except (KeyError, IndexError, ValueError) as exc:
        raise GeminiError("Gemini devolvió una respuesta que no se pudo leer.", 502) from exc


def analizar_corte(corte: dict, video_url: str, nuestro: dict | None = None, modelo: str | None = None) -> dict:
    """Analiza un corte y devuelve la propuesta ya validada. Lanza GeminiError si algo falla."""
    settings = get_settings()
    model = modelo or settings.GEMINI_MODEL
    fps = settings.GEMINI_VIDEO_FPS
    mime = corte.get("mime_type") or "video/mp4"
    uploaded: dict = {}
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "corte.mp4")
        size = _download(video_url, path)
        try:
            uploaded = _upload(path, size, mime, corte.get("titulo") or "corte")
            active = _wait_active(uploaded)
            raw, meta = _generate(active, corte, model, fps, nuestro)
        finally:
            _delete_quietly(uploaded.get("name"))
    return sanitize_proposal(raw, model, meta)


def listar_modelos() -> list[dict]:
    """Modelos Gemini que ESTA clave puede usar para generar contenido (lo que devuelve Google, no una lista nuestra)."""
    out: list[dict] = []
    token = None
    for _ in range(10):
        params = {"pageSize": 100, **({"pageToken": token} if token else {})}
        res = requests.get(f"{API_BASE}/v1beta/models", headers=_headers(), params=params, timeout=30)
        _raise_for(res, "lista de modelos")
        data = res.json()
        for m in data.get("models", []):
            name = str(m.get("name", "")).removeprefix("models/")
            if not name.startswith("gemini") or "generateContent" not in (m.get("supportedGenerationMethods") or []):
                continue
            out.append(
                {
                    "id": name,
                    "nombre": m.get("displayName") or name,
                    "descripcion": str(m.get("description") or "")[:200],
                    "tokens_entrada_max": m.get("inputTokenLimit"),
                    "tokens_salida_max": m.get("outputTokenLimit"),
                }
            )
        token = data.get("nextPageToken")
        if not token:
            break
    return sorted(out, key=lambda m: m["id"])

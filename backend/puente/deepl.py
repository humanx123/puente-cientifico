"""DeepL con rotación de claves.

Se usa una clave hasta que DeepL dice que agotó su cuota (456) o la rechaza (401/403); entonces se aparta y se
sigue con la siguiente, también en los lotes posteriores. Con 429 (demasiadas peticiones) se prueba otra clave y,
si no hay, se espera un momento. Cuando ninguna clave puede traducir se lanza SinDeepL y quien llama usa la IA.
"""
from __future__ import annotations

import threading
import time

import requests

DESTINO = {"es": "ES", "en": "EN-US", "pt": "PT-BR", "fr": "FR", "de": "DE", "it": "IT", "zh": "ZH-HANS", "zh-TW": "ZH-HANT",
           "ja": "JA", "ko": "KO", "ru": "RU"}
ORIGEN = {"pt": "PT", "en": "EN", "zh": "ZH", "zh-TW": "ZH"}  # DeepL no admite variantes regionales como origen
APARTADA_S = {"agotada": 3600, "rechazada": 3600}  # pasado ese tiempo se vuelve a comprobar
PAUSA = 2.0

_lock = threading.Lock()
_apartadas: dict[str, tuple[str, float]] = {}  # clave -> (motivo, hasta)


class SinDeepL(Exception):
    """Ninguna clave pudo traducir. `agotado` = por falta de cuota."""

    def __init__(self, msg: str, agotado: bool = False):
        super().__init__(msg)
        self.agotado = agotado


def claves(cfg: dict) -> list[str]:
    lista = cfg.get("deepl_claves") or []
    if isinstance(lista, str):
        lista = lista.replace(",", "\n").replace(";", "\n").split("\n")
    return list(dict.fromkeys(str(x).strip() for x in [*lista, cfg.get("deepl_clave") or ""] if str(x).strip()))


def activo(cfg: dict) -> bool:
    return bool(claves(cfg)) and cfg.get("deepl_uso", "revisar") != "no"


def base(clave: str) -> str:
    return "https://api-free.deepl.com" if clave.endswith(":fx") else "https://api.deepl.com"


def olvidar_estado() -> None:
    """Vuelve a considerar todas las claves (al guardar ajustes o al probarlas)."""
    with _lock:
        _apartadas.clear()


def _motivo(clave: str) -> str:
    with _lock:
        motivo, hasta = _apartadas.get(clave, ("", 0.0))
        if hasta and hasta < time.time():
            _apartadas.pop(clave, None)
            return ""
        return motivo


def _apartar(clave: str, motivo: str) -> None:
    with _lock:
        _apartadas[clave] = (motivo, time.time() + APARTADA_S[motivo])


def _sesion(cfg: dict) -> requests.Session:
    """Respeta el proxy o Tor elegido; DeepL siempre es remoto, aunque FreeLLMAPI sea local."""
    from . import llm
    return llm._session({**cfg, "proveedor": "openai", "openai_url": "https://api.deepl.com"})


def traducir(textos: list[str], origen: str, destino: str, cfg: dict, contexto: str = "") -> list[str]:
    todas = claves(cfg)
    if not todas:
        raise SinDeepL("No hay claves de DeepL.")
    cuerpo: dict = {"text": textos, "target_lang": DESTINO.get(destino, destino.upper()), "preserve_formatting": True}
    if origen:
        cuerpo["source_lang"] = ORIGEN.get(origen, origen.upper())
    if contexto:
        cuerpo["context"] = contexto[:2000]
    sesion = _sesion(cfg)
    fallo = ""
    for intento in range(3):
        ocupada = False
        for clave in todas:
            if _motivo(clave):
                continue
            try:
                r = sesion.post(f"{base(clave)}/v2/translate", json=cuerpo, timeout=60,
                                headers={"Authorization": f"DeepL-Auth-Key {clave}"})
            except requests.RequestException:
                raise SinDeepL("No se pudo conectar con DeepL.") from None
            if r.status_code == 200:
                try:
                    out = [str(x.get("text", "")) for x in r.json().get("translations", [])]
                except ValueError:
                    out = []
                if len(out) == len(textos) and all(t.strip() for t in out):
                    return out
                raise SinDeepL("DeepL devolvió una respuesta inesperada.")
            if r.status_code == 456:
                _apartar(clave, "agotada")
            elif r.status_code in (401, 403):
                _apartar(clave, "rechazada")
            elif r.status_code == 429 or r.status_code >= 500:
                ocupada, fallo = True, f"DeepL está saturado (HTTP {r.status_code})."
            else:
                raise SinDeepL(f"DeepL no aceptó el texto (HTTP {r.status_code}).")
        if not ocupada:
            break
        if intento < 2:
            time.sleep(PAUSA * (intento + 1))
    motivos = [_motivo(c) for c in todas]
    if all(motivos):
        if "agotada" in motivos:
            raise SinDeepL("Se agotó la cuota de todas las claves de DeepL.", agotado=True)
        raise SinDeepL("DeepL rechazó todas las claves.")
    raise SinDeepL(fallo or "DeepL no respondió.")


def uso(cfg: dict) -> list[dict]:
    """Estado y consumo de cada clave; de la clave solo se muestra el final."""
    olvidar_estado()
    sesion = _sesion(cfg)
    out = []
    for clave in claves(cfg):
        fila = {"clave": "…" + clave.removesuffix(":fx")[-4:], "gratis": clave.endswith(":fx"), "usados": 0, "limite": 0, "estado": "ok"}
        try:
            r = sesion.get(f"{base(clave)}/v2/usage", headers={"Authorization": f"DeepL-Auth-Key {clave}"}, timeout=20)
            if r.status_code == 200:
                j = r.json()
                fila.update(usados=int(j.get("character_count") or 0), limite=int(j.get("character_limit") or 0))
                if fila["limite"] and fila["usados"] >= fila["limite"]:
                    fila["estado"] = "agotada"
            else:
                fila["estado"] = {401: "rechazada", 403: "rechazada", 456: "agotada"}.get(r.status_code, f"HTTP {r.status_code}")
        except (requests.RequestException, ValueError):
            fila["estado"] = "sin conexión"
        if fila["estado"] in APARTADA_S:
            _apartar(clave, fila["estado"])
        out.append(fila)
    return out

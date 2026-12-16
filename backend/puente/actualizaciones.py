"""Aviso de actualizaciones: compara la versión instalada con la última release de GitHub.

Solo consulta la API pública de releases (sin datos del usuario) como mucho cada 6 horas.
«Descargar e instalar» baja el instalador de esa release, comprueba su SHA-256 (el que GitHub
publica para cada archivo) y lo abre; el instalador cierra la app, la actualiza y conserva
la biblioteca y los ajustes.
"""
from __future__ import annotations

import hashlib
import os
import re
import subprocess
import tempfile
import threading
import time
from pathlib import Path

import requests

from . import __version__

REPO = "humanx123/puente-cientifico"
INTERVALO = 6 * 3600
_cache: dict = {"t": 0.0, "datos": None}
_lock = threading.Lock()
DESCARGA: dict = {"activa": False, "progreso": 0.0, "fase": "", "error": ""}


def _tupla(v: str) -> tuple[int, ...]:
    return tuple(int(x) for x in re.findall(r"\d+", v)[:3]) or (0,)


def _consultar() -> dict:
    # El repositorio también publica el APK y otras apps: se usa la release más nueva que traiga el instalador de Windows.
    r = requests.get(f"https://api.github.com/repos/{REPO}/releases", params={"per_page": 30}, timeout=15,
                     headers={"Accept": "application/vnd.github+json", "User-Agent": "PuenteCientifico"})
    r.raise_for_status()

    def _exe(rel: dict):
        return next((a for a in rel.get("assets", []) if re.fullmatch(r"PuenteCientifico-Setup-[\d.]+\.exe", a.get("name", ""))), None)

    candidatas = [x for x in r.json() if not x.get("draft") and not x.get("prerelease") and _exe(x)]
    rel = max(candidatas, key=lambda x: _tupla(str(x.get("tag_name") or "")), default={})
    ultima = str(rel.get("tag_name") or "").lstrip("vV")
    exe = _exe(rel) if rel else None
    digest = str((exe or {}).get("digest") or "")
    return {
        "actual": __version__,
        "ultima": ultima,
        "hay_nueva": bool(ultima) and _tupla(ultima) > _tupla(__version__),
        "pagina": rel.get("html_url") or f"https://github.com/{REPO}/releases/latest",
        "instalador": (exe or {}).get("browser_download_url", ""),
        "nombre": (exe or {}).get("name", ""),
        "tamano": int((exe or {}).get("size") or 0),
        "sha256": digest.removeprefix("sha256:") if digest.startswith("sha256:") else "",
        "notas": str(rel.get("body") or "")[:4000],
        "publicada": rel.get("published_at") or "",
        "error": "",
    }


def comprobar(forzar: bool = False) -> dict:
    with _lock:
        if not forzar and _cache["datos"] and time.time() - _cache["t"] < INTERVALO:
            return {**_cache["datos"], "descarga": dict(DESCARGA)}
    try:
        datos = _consultar()
    except (requests.RequestException, ValueError) as e:
        previo = _cache["datos"] or {"actual": __version__, "ultima": "", "hay_nueva": False,
                                     "pagina": f"https://github.com/{REPO}/releases/latest"}
        datos = {**previo, "error": f"No pude consultar GitHub: {e.__class__.__name__}"}
        with _lock:  # reintenta en 30 min, no en 6 h
            _cache.update(t=time.time() - INTERVALO + 1800, datos=datos)
        return {**datos, "descarga": dict(DESCARGA)}
    with _lock:
        _cache.update(t=time.time(), datos=datos)
    return {**datos, "descarga": dict(DESCARGA)}


def _descargar_e_instalar(info: dict, cerrar) -> None:
    try:
        destino = Path(tempfile.gettempdir()) / "puente-actualizacion" / info["nombre"]
        destino.parent.mkdir(exist_ok=True)
        h = hashlib.sha256()
        with requests.get(info["instalador"], stream=True, timeout=60, headers={"User-Agent": "PuenteCientifico"}) as r:
            r.raise_for_status()
            total = int(r.headers.get("content-length") or info.get("tamano") or 1)
            hecho = 0
            with open(destino, "wb") as f:
                for trozo in r.iter_content(1 << 20):
                    f.write(trozo)
                    h.update(trozo)
                    hecho += len(trozo)
                    DESCARGA.update(progreso=round(hecho / total, 3), fase=f"Descargando {hecho >> 20} de {total >> 20} MB…")
        if info.get("sha256") and h.hexdigest() != info["sha256"]:
            destino.unlink(missing_ok=True)
            raise ValueError("El instalador descargado no coincide con el SHA-256 publicado; lo descarté.")
        if info.get("tamano") and destino.stat().st_size != info["tamano"]:
            destino.unlink(missing_ok=True)
            raise ValueError("El instalador descargado está incompleto; inténtalo de nuevo.")
        DESCARGA.update(fase="Abriendo el instalador… la app se cerrará para actualizarse.", progreso=1.0)
        subprocess.Popen([str(destino), "/SILENT", "/CLOSEAPPLICATIONS", "/RESTARTAPPLICATIONS"],
                         cwd=str(destino.parent), close_fds=True)
        time.sleep(2)
        cerrar()
    except Exception as e:  # noqa: BLE001 — se muestra al usuario
        DESCARGA.update(error=str(e) or e.__class__.__name__, fase="")
    finally:
        DESCARGA["activa"] = False


def instalar(cerrar) -> dict:
    if os.name != "nt":
        raise ValueError("La actualización automática solo está disponible en Windows.")
    info = comprobar()
    if not info.get("hay_nueva") or not info.get("instalador"):
        raise ValueError("No hay una versión nueva con instalador para descargar.")
    with _lock:
        if DESCARGA["activa"]:
            return dict(DESCARGA)
        DESCARGA.update(activa=True, progreso=0.0, fase="Preparando la descarga…", error="")
    threading.Thread(target=_descargar_e_instalar, args=(info, cerrar), daemon=True, name="actualizar").start()
    return dict(DESCARGA)

"""Servidor de IA propio de Puente Científico en Windows: FreeLLMAPI con el comando `puente-ia`.

La app abre una ventana de cmd que instala, activa o actualiza el servidor (docs/instalar/puente-ia-windows.ps1,
incluido en el instalador junto con servidor.tgz, así que no hace falta descargarlo). Cada equipo crea un servidor
nuevo y único: la cuenta del panel se crea con una contraseña aleatoria y la clave unificada es propia.

`puente-ia conectar` deja la dirección y la clave en %USERPROFILE%\\.puente-ia\\conexion.json; aquí se leen para
configurar la traducción sin que la persona copie nada. La clave nunca se muestra ni se escribe en el registro.
"""
from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path

BASE = Path(os.environ.get("PUENTE_IA_HOME") or (Path.home() / ".puente-ia"))
CONEXION = BASE / "conexion.json"
BIN = Path(os.environ.get("LOCALAPPDATA") or (Path.home() / "AppData" / "Local")) / "PuenteCientifico" / "bin"
COMANDO = BIN / "puente-ia.cmd"
_AQUI = Path(__file__).resolve().parent
# En el instalador: app\servidor. En desarrollo: docs\instalar del repositorio.
_PAQUETES = (_AQUI.parent / "servidor", _AQUI.parent.parent / "docs" / "instalar")
# Acciones fijas: la página nunca manda su propio comando.
ACCIONES = {
    "instalar": None,  # el instalador incluido
    "activar": "",  # asistente: enciende, pide claves si faltan y conecta
    "claves": "claves",
    "actualizar": "actualizar",
    "panel": "panel",
    "probar": "probar",
    "detener": "detener",
}
_NUEVA_CONSOLA = 0x00000010  # CREATE_NEW_CONSOLE
_SIN_VENTANA = 0x08000000  # CREATE_NO_WINDOW


class PuenteIAError(Exception):
    pass


def _paquete() -> tuple[Path, Path] | None:
    for d in _PAQUETES:
        ps1, tgz = d / "puente-ia-windows.ps1", d / "servidor.tgz"
        if ps1.exists() and tgz.exists():
            return ps1, tgz
    return None


def instalado() -> bool:
    return COMANDO.exists() and (BASE / "app" / "puente-ia.mjs").exists()


def conexion() -> dict | None:
    """{"url": "http://127.0.0.1:PUERTO/v1", "clave": "..."} o None."""
    try:
        d = json.loads(CONEXION.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    url, clave = str(d.get("url") or "").rstrip("/"), str(d.get("clave") or "")
    if not url.startswith("http://127.0.0.1:") or not clave:
        return None
    return {"url": url + "/v1", "clave": clave}


def es_suya(url: str) -> bool:
    c = conexion()
    return bool(c and url.rstrip("/") == c["url"])


def abrir_terminal(accion: str) -> None:
    """Abre una ventana de cmd con una de las acciones fijas. La ventana queda abierta para leer el resultado."""
    if os.name != "nt":
        raise PuenteIAError("La terminal de instalación es para Windows.")
    if accion not in ACCIONES:
        raise PuenteIAError("Acción desconocida.")
    if accion != "instalar" and not instalado():
        accion = "instalar"  # «Activar» también repara: sin servidor, lo instala
    env = dict(os.environ)
    if accion == "instalar":
        p = _paquete()
        if not p:
            raise PuenteIAError("Falta el instalador del servidor en esta copia de Puente Científico. Reinstala la app.")
        ps1, tgz = p
        env["PUENTE_IA_TGZ"] = str(tgz)
        orden = f'powershell -NoProfile -ExecutionPolicy Bypass -File "{ps1}"'
    else:
        orden = f'"{COMANDO}" {ACCIONES[accion]}'.strip()
    titulo = "Puente Cientifico - servidor de IA"
    subprocess.Popen(["cmd.exe", "/k", f"title {titulo} & {orden}"], env=env, cwd=str(Path.home()),
                     creationflags=_NUEVA_CONSOLA, close_fds=True)


def arrancar() -> bool:
    """Enciende el servidor sin ventana (para el autoarranque al traducir)."""
    if os.name != "nt" or not instalado():
        return False
    try:
        r = subprocess.run([str(COMANDO), "iniciar"], cwd=str(Path.home()), capture_output=True, timeout=120,
                           creationflags=_SIN_VENTANA, stdin=subprocess.DEVNULL)
        return r.returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


def sincronizar(t: dict, save_settings, forzar: bool = False) -> bool:
    """Adopta la conexión de `puente-ia` si la traducción no tiene otro FreeLLMAPI que funcione.
    Devuelve True si cambió los ajustes."""
    from . import freellmapi
    c = conexion()
    if not c:
        return False
    actual = (t.get("freellmapi_url") or "").rstrip("/")
    if not forzar:
        if t.get("proveedor") != "freellmapi":
            return False
        if actual == c["url"] and t.get("freellmapi_clave") == c["clave"]:
            return False
        otro_vale = actual != c["url"] and t.get("freellmapi_clave") and freellmapi.responde(actual, t["freellmapi_clave"], timeout=2) == (True, 200)
        if otro_vale:
            return False
    save_settings({"traduccion": {"proveedor": "freellmapi", "freellmapi_url": c["url"], "freellmapi_clave": c["clave"],
                                  "freellmapi_modelo": t.get("freellmapi_modelo") or "auto"}})
    return True


def estado() -> dict:
    from . import freellmapi
    c = conexion()
    vivo = bool(c) and freellmapi.responde(c["url"], c["clave"], timeout=2) == (True, 200)
    return {
        "disponible": os.name == "nt",
        "incluido": _paquete() is not None,
        "instalado": instalado(),
        "conectado": bool(c),
        "corriendo": vivo,
        "url": c["url"] if c else "",
        "carpeta": str(BASE),
    }

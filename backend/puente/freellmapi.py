"""Integración con FreeLLMAPI (https://github.com/tashfeenahmed/freellmapi).

Proxy autoalojado compatible con OpenAI que reúne las capas gratuitas de ~14 proveedores
(Gemini, Groq, Cerebras, SambaNova, NVIDIA, Mistral, OpenRouter, GitHub Models…) con
conmutación automática ante 429/5xx. La app lo usa con model="auto".

Admite tres formas de tenerlo:
- App de escritorio oficial (FreeLLMAPI-Setup-x.exe): sirve en 127.0.0.1:31415 y guarda su base
  en %APPDATA%\\FreeLLMAPI. Este módulo puede descargarla de la release oficial de GitHub,
  verificar su SHA-256 e instalarla sin preguntas (botón «Instalar FreeLLMAPI»).
- Instalación desde el código (node server/dist/index.js), por defecto en el puerto 3001.
- Otro equipo de la red (Raspberry Pi, servidor): se indica su IP y se inicia sesión con el
  correo y la contraseña de su panel para obtener la clave unificada.

Nunca se guardan el correo ni la contraseña: solo la clave unificada resultante.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import sqlite3
import subprocess
import tempfile
import threading
import time
from pathlib import Path

import requests

REPO = "tashfeenahmed/freellmapi"
PUERTO_ESCRITORIO = 31415
SIN_PROXY = {"http": None, "https": None}

RUTAS_PROBABLES = [
    Path.home() / "freellmapi",
    Path.home() / "Projects" / "freellmapi",
    Path.home() / "Apps" / "freellmapi",
    Path.home() / "Documents" / "freellmapi",
]


class FreeLLMError(ValueError):
    pass


# --------------------------------------------------------------------- detección

def _ruta(ruta: str | None) -> Path | None:
    """Instalación desde el código fuente."""
    candidatas = [Path(ruta)] if ruta else []
    candidatas += RUTAS_PROBABLES
    for c in candidatas:
        if (c / "server" / "dist" / "index.js").exists() or (c / "server" / "data" / "freeapi.db").exists():
            return c
    return None


def _datos_escritorio() -> Path:
    return Path(os.environ.get("APPDATA") or Path.home() / "AppData" / "Roaming") / "FreeLLMAPI"


def exe_escritorio() -> Path | None:
    base = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local")
    for c in (base / "Programs" / "FreeLLMAPI" / "FreeLLMAPI.exe",
              base / "Programs" / "freellmapi-desktop" / "FreeLLMAPI.exe"):
        if c.exists():
            return c
    return None


def puerto_escritorio() -> int:
    try:
        return int(json.loads((_datos_escritorio() / "config.json").read_text(encoding="utf-8")).get("port") or PUERTO_ESCRITORIO)
    except (OSError, ValueError, TypeError):
        return PUERTO_ESCRITORIO


def url_escritorio() -> str:
    return f"http://127.0.0.1:{puerto_escritorio()}/v1"


def _panel(url: str) -> str:
    return url.rstrip("/").removesuffix("/v1")


def _es_local(url: str) -> bool:
    return any(h in url for h in ("127.0.0.1", "localhost", "[::1]"))


def _proxy_para(url: str) -> dict:
    """Usa el mismo Tor configurado para traducción en conexiones remotas."""
    if _es_local(url):
        return SIN_PROXY
    try:
        from .config import load_settings
        modo = (load_settings().get("traduccion") or {}).get("proxy_modo", "directo")
        if modo == "tor":
            from . import tunel
            tunel.esperar_listo()
            puerto = tunel.estado().get("puerto")
            if puerto:
                proxy = f"socks5h://127.0.0.1:{puerto}"
                return {"http": proxy, "https": proxy}
    except Exception:
        pass
    return SIN_PROXY


def responde(url: str, clave: str = "", timeout: float = 3) -> tuple[bool, int | None]:
    """(servidor vivo, código HTTP de /models). 401 = vivo pero falta o falla la clave."""
    try:
        h = {"Authorization": f"Bearer {clave}"} if clave else {}
        r = requests.get(url.rstrip("/") + "/models", headers=h, timeout=timeout, proxies=_proxy_para(url))
        return True, r.status_code
    except requests.RequestException:
        return False, None


def _auth_estado(url: str, timeout: float = 4) -> dict | None:
    try:
        r = requests.get(_panel(url) + "/api/auth/status", timeout=timeout, proxies=_proxy_para(url))
        return r.json() if r.ok else None
    except (requests.RequestException, ValueError):
        return None


def permite_sesion_local(url: str) -> bool:
    """True si es la app de escritorio en este equipo, que da su clave sin contraseña."""
    st = _auth_estado(url, timeout=3)
    return bool(st and st.get("desktop"))


def detectar() -> str | None:
    """URL /v1 de un FreeLLMAPI que ya responda en este equipo (app de escritorio o código fuente)."""
    for url in (url_escritorio(), "http://127.0.0.1:3001/v1"):
        if responde(url, timeout=1.5)[0]:
            return url
    return None


# --------------------------------------------------------------------- clave unificada

def _bases_locales(ruta: str | None) -> list[Path]:
    dbs = []
    if os.environ.get("FREEAPI_DB_PATH"):
        dbs.append(Path(os.environ["FREEAPI_DB_PATH"]))
    carpeta = _ruta(ruta)
    if carpeta:
        dbs.append(carpeta / "server" / "data" / "freeapi.db")
    dbs.append(_datos_escritorio() / "freeapi.db")
    return [d for d in dbs if d.exists()]


def leer_clave(ruta: str | None = None) -> str:
    """Lee la clave unificada de una base local (solo lectura)."""
    for db in _bases_locales(ruta):
        try:
            con = sqlite3.connect(f"file:{db}?mode=ro", uri=True, timeout=5)
            try:
                fila = con.execute("SELECT value FROM settings WHERE key='unified_api_key'").fetchone()
            finally:
                con.close()
        except sqlite3.Error:
            continue
        if fila and str(fila[0]).startswith("freellmapi-"):
            return str(fila[0])
    raise FreeLLMError("No encontré FreeLLMAPI en este equipo. Usa «Instalar FreeLLMAPI» o conecta con otro equipo por su IP.")


def _error_api(r: requests.Response) -> str:
    try:
        return (r.json().get("error") or {}).get("message") or f"HTTP {r.status_code}"
    except ValueError:
        return f"HTTP {r.status_code}"


def clave_por_api(url: str, correo: str = "", clave: str = "", codigo: str = "", crear: bool = False) -> str:
    """Obtiene la clave unificada a través del panel de FreeLLMAPI.

    - Sin correo: usa la sesión de la app de escritorio (solo desde el mismo equipo).
    - Con correo: inicia sesión, o crea la primera cuenta si el servidor aún no tiene ninguna.
    """
    panel = _panel(url)
    st = _auth_estado(url)
    if st is None:
        raise FreeLLMError(f"FreeLLMAPI no responde en {panel}. Revisa la IP y el puerto, y que esté encendido.")
    s = requests.Session()
    s.trust_env = False
    s.proxies.update(_proxy_para(url))
    escritorio = False
    try:
        if correo:
            if st.get("needsSetup") or crear:
                datos = {"email": correo, "password": clave}
                if codigo:
                    datos["setupCode"] = codigo
                r = s.post(panel + "/api/auth/setup", json=datos, timeout=15)
            else:
                r = s.post(panel + "/api/auth/login", json={"email": correo, "password": clave}, timeout=15)
        elif st.get("desktop"):
            escritorio = True
            r = s.post(panel + "/api/auth/desktop-session", timeout=15)
        elif st.get("needsSetup"):
            raise FreeLLMError("FreeLLMAPI aún no tiene cuenta. Escribe un correo y una contraseña para crearla.")
        else:
            raise FreeLLMError("Inicia sesión con el correo y la contraseña de tu panel de FreeLLMAPI.")
        if r.status_code == 403 and "setup" in r.text.lower():
            raise FreeLLMError("Para crear la primera cuenta desde otro equipo hace falta el código de configuración "
                               "que FreeLLMAPI muestra en su registro al arrancar.")
        if not r.ok:
            raise FreeLLMError(f"FreeLLMAPI rechazó el acceso: {_error_api(r)}")
        token = r.json().get("token")
        if not token:
            raise FreeLLMError("FreeLLMAPI no devolvió una sesión.")
        h = {"Authorization": f"Bearer {token}"}
        r = s.get(panel + "/api/settings/api-key", headers=h, timeout=15)
        if not r.ok:
            raise FreeLLMError(f"No pude leer la clave unificada: {_error_api(r)}")
        api_key = str(r.json().get("apiKey") or "")
        if not escritorio:
            try:  # la sesión del panel no se guarda: se cierra en cuanto tenemos la clave
                s.post(panel + "/api/auth/logout", headers=h, timeout=5)
            except requests.RequestException:
                pass
    except requests.RequestException as e:
        raise FreeLLMError(f"No pude conectar con FreeLLMAPI en {panel}: {e}") from e
    if not api_key.startswith("freellmapi-"):
        raise FreeLLMError("FreeLLMAPI devolvió una clave con un formato inesperado.")
    return api_key


# --------------------------------------------------------------------- arranque

def arrancar(ruta: str | None, url: str, espera: float = 45) -> str | None:
    """Arranca FreeLLMAPI local y devuelve la URL /v1 en la que respondió (None si no pudo).
    Prefiere el código fuente si la URL configurada no es la de la app de escritorio."""
    flags = 0x08000000 if os.name == "nt" else 0  # CREATE_NO_WINDOW
    carpeta = _ruta(ruta)
    exe = exe_escritorio()
    fuente = bool(carpeta and (carpeta / "server" / "dist" / "index.js").exists())
    usar_exe = bool(exe) and (not fuente or url.rstrip("/") == url_escritorio())
    try:
        if usar_exe:
            subprocess.Popen([str(exe)], cwd=str(exe.parent), stdin=subprocess.DEVNULL,
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        elif fuente:
            datos = carpeta / "server" / "data"
            log = open(datos / "puente-arranque.log", "a", encoding="utf-8") if datos.exists() else subprocess.DEVNULL
            subprocess.Popen(["node", "server/dist/index.js"], cwd=str(carpeta), stdout=log, stderr=log,
                             stdin=subprocess.DEVNULL, creationflags=flags)
        else:
            return None
    except OSError:
        return None
    fin = time.time() + espera
    while time.time() < fin:
        u = url_escritorio() if usar_exe else url  # la app puede cambiar de puerto si 31415 está ocupado
        if responde(u, timeout=1.5)[0]:
            return u
        time.sleep(0.8)
    return None


# --------------------------------------------------------------------- instalación

INSTALACION: dict = {"activa": False, "fase": "", "progreso": 0.0, "error": "", "hecho": False}
_lock = threading.Lock()


def _fase(fase: str, progreso: float | None = None) -> None:
    INSTALACION["fase"] = fase
    if progreso is not None:
        INSTALACION["progreso"] = round(progreso, 3)


def _ultima_release() -> tuple[str, str, int, str]:
    r = requests.get(f"https://api.github.com/repos/{REPO}/releases/latest", timeout=20,
                     headers={"Accept": "application/vnd.github+json", "User-Agent": "PuenteCientifico"})
    r.raise_for_status()
    rel = r.json()
    activos = {a["name"]: a for a in rel.get("assets", [])}
    exe = next((a for n, a in activos.items() if re.fullmatch(r"FreeLLMAPI-Setup-[\d.]+\.exe", n)), None)
    sumas = activos.get("SHA256SUMS.txt")
    if not exe or not sumas:
        raise FreeLLMError("La última versión de FreeLLMAPI no trae instalador de Windows con sumas de verificación.")
    txt = requests.get(sumas["browser_download_url"], timeout=20, headers={"User-Agent": "PuenteCientifico"}).text
    sha = next((l.split()[0].lower() for l in txt.splitlines() if l.strip().endswith(exe["name"])), "")
    if not re.fullmatch(r"[0-9a-f]{64}", sha):
        raise FreeLLMError("No encontré la suma SHA-256 del instalador de FreeLLMAPI.")
    return exe["browser_download_url"], exe["name"], int(exe.get("size") or 0), sha


def _instalar(guardar) -> None:
    try:
        _fase("Buscando la última versión de FreeLLMAPI…", 0.01)
        url, nombre, tam, sha = _ultima_release()
        carpeta = Path(tempfile.gettempdir()) / "puente-freellmapi"
        carpeta.mkdir(exist_ok=True)
        destino = carpeta / nombre
        h = hashlib.sha256()
        with requests.get(url, stream=True, timeout=60, headers={"User-Agent": "PuenteCientifico"}) as r:
            r.raise_for_status()
            tam = int(r.headers.get("content-length") or tam or 1)
            hecho = 0
            with open(destino, "wb") as f:
                for trozo in r.iter_content(1 << 20):
                    f.write(trozo)
                    h.update(trozo)
                    hecho += len(trozo)
                    _fase(f"Descargando {nombre} ({hecho >> 20} de {tam >> 20} MB)…", 0.02 + 0.73 * hecho / tam)
        if h.hexdigest() != sha:
            destino.unlink(missing_ok=True)
            raise FreeLLMError("La descarga no coincide con la suma SHA-256 publicada; la descarté por seguridad.")
        _fase("Instalando FreeLLMAPI (sin ventanas)…", 0.78)
        p = subprocess.run([str(destino), "/S"], timeout=600)
        if p.returncode != 0 or not exe_escritorio():
            raise FreeLLMError(f"El instalador de FreeLLMAPI terminó con código {p.returncode}.")
        destino.unlink(missing_ok=True)
        _fase("Iniciando FreeLLMAPI…", 0.88)
        u = url_escritorio() if responde(url_escritorio(), timeout=2)[0] else arrancar(None, url_escritorio(), espera=90)
        if not u:
            raise FreeLLMError("FreeLLMAPI se instaló pero no respondió. Ábrelo desde el menú Inicio y pulsa Comprobar.")
        _fase("Obteniendo la clave unificada…", 0.95)
        cambios = {"proveedor": "freellmapi", "freellmapi_url": u}
        try:
            cambios["freellmapi_clave"] = clave_por_api(u)
        except FreeLLMError:
            pass  # el usuario puede iniciar sesión desde Ajustes
        guardar({"traduccion": cambios})
        _fase("FreeLLMAPI instalado. Añade las claves de los proveedores en su panel (Keys).", 1.0)
        INSTALACION["hecho"] = True
    except Exception as e:  # noqa: BLE001 — se muestra al usuario
        INSTALACION["error"] = str(e) or type(e).__name__
        _fase("Error al instalar FreeLLMAPI")
    finally:
        INSTALACION["activa"] = False


def instalar(guardar) -> dict:
    if os.name != "nt":
        raise FreeLLMError("La instalación automática solo está disponible en Windows.")
    with _lock:
        if INSTALACION["activa"]:
            return dict(INSTALACION)
        INSTALACION.update(activa=True, fase="Preparando…", progreso=0.0, error="", hecho=False)
    threading.Thread(target=_instalar, args=(guardar,), daemon=True, name="instalar-freellmapi").start()
    return dict(INSTALACION)


# --------------------------------------------------------------------- estado

def estado(cfg: dict) -> dict:
    url = cfg["freellmapi_url"]
    carpeta = _ruta(cfg.get("freellmapi_ruta"))
    exe = exe_escritorio()
    vivo, codigo = responde(url, cfg.get("freellmapi_clave", ""))
    auth = _auth_estado(url, timeout=2) if vivo else None
    return {
        "instalado": bool(carpeta or exe),
        "escritorio": bool(exe),
        "carpeta": str(carpeta) if carpeta else (str(exe.parent) if exe else ""),
        "local": _es_local(url),
        "corriendo": vivo,
        "clave_valida": codigo == 200,
        "codigo": codigo,
        "url": url,
        "panel": _panel(url),
        "sin_cuenta": bool(auth and auth.get("needsSetup")),
        "sesion_escritorio": bool(auth and auth.get("desktop")),
        "detectado": None if vivo else detectar(),
        "instalacion": dict(INSTALACION),
    }

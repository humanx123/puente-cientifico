"""Z-Library por su API JSON para móviles («EAPI»), siguiendo a heartleo/zlib (MIT).

- Inicio de sesión: POST /eapi/user/login (email, password) → user.id + user.remix_userkey.
  Solo se guardan esos dos datos en los ajustes del usuario; la contraseña nunca se guarda.
- Búsqueda: POST /eapi/book/search (message, page, limit, languages[], extensions[], order, yearFrom…).
- Descarga: GET /eapi/book/{id}/{hash}/file → file.downloadLink.
- Cuota: GET /eapi/user/profile → downloads_today / downloads_limit.
Todas las peticiones llevan la cabecera «source: android»: sin ella la búsqueda responde «Access denied».
"""
from __future__ import annotations

import re
import urllib.parse

import requests

from .config import load_settings, save_settings

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
ORDEN = {"relevancia": "bestmatch", "populares": "popular", "recientes": "date_created", "anio": "year",
         "titulo": "titleA", "grandes": "filesize", "pequenos": "filesizeA"}
IDIOMAS = {"es": "spanish", "en": "english", "pt": "portuguese", "fr": "french", "de": "german", "it": "italian",
           "ru": "russian", "zh": "chinese", "ja": "japanese", "ca": "catalan", "la": "latin", "ar": "arabic"}
ID_RE = re.compile(r"z(\d+)-([0-9a-zA-Z]+)")


class ZlibError(Exception):
    pass


def _cfg() -> dict:
    return load_settings()["literatura"]


def _dominios() -> list[str]:
    doms = [d.strip().rstrip("/") for d in (_cfg().get("zlib_dominios") or []) if d and d.strip()]
    return [d if d.startswith("http") else "https://" + d for d in doms]


def conectado() -> bool:
    c = _cfg()
    return bool(c.get("zlib_userid") and c.get("zlib_userkey"))


def _cabeceras(con_sesion: bool = True) -> dict:
    h = {"Accept": "application/json", "source": "android", "User-Agent": UA}
    c = _cfg()
    if con_sesion and c.get("zlib_userid") and c.get("zlib_userkey"):
        h["remix-userid"] = str(c["zlib_userid"])
        h["remix-userkey"] = c["zlib_userkey"]
        h["Cookie"] = f"remix_userid={c['zlib_userid']}; remix_userkey={c['zlib_userkey']}"
    return h


def _describir(r: requests.Response) -> str:
    texto = (r.text or "")[:4000].lower()
    if "c_token=" in texto or r.status_code in (513, 517):
        return "protección anti-robots (DiamWall)"
    if "just a moment" in texto or "cf-chl" in texto:
        return "reto anti-robots de Cloudflare"
    if "forsale" in texto or "domain is for sale" in texto:
        return "dominio aparcado (ya no es Z-Library)"
    return f"HTTP {r.status_code}"


def _peticion(metodo: str, ruta: str, datos=None, con_sesion: bool = True, timeout: int = 40) -> tuple[dict, str]:
    """Prueba los dominios en orden (por el túnel si está activo y luego directo). Devuelve (json, dominio)."""
    from .literature import LitError, sesion
    errores = []
    rutas = [None] + (["directo"] if _cfg().get("tunel", "directo") != "directo" else [])
    for forzar in rutas:
        for base in _dominios():
            host = urllib.parse.urlsplit(base).hostname or base
            etiqueta = host + (" (directo)" if forzar == "directo" else "")
            try:
                s = sesion("zlib", forzar)
                r = s.request(metodo, base + ruta, data=datos if metodo == "POST" else None,
                              params=datos if metodo == "GET" else None, headers=_cabeceras(con_sesion), timeout=timeout)
            except LitError as e:
                errores.append(f"{etiqueta}: {e}")
                continue
            except requests.RequestException as e:
                errores.append(f"{etiqueta}: sin conexión ({type(e).__name__})")
                continue
            try:
                j = r.json()
            except ValueError:
                errores.append(f"{etiqueta}: {_describir(r)}")
                continue
            if isinstance(j, dict) and j.get("success") in (1, True, "1"):
                return j, base
            msg = str((j or {}).get("error") or _describir(r)) if isinstance(j, dict) else _describir(r)
            if re.search(r"invalid credentials|please login|not logged", msg, re.I):
                raise ZlibError("La sesión de Z-Library caducó o no es válida. Vuelve a iniciar sesión en "
                                "Ajustes → Literatura → Z-Library.")
            if r.status_code < 500 and "access denied" not in msg.lower():
                raise ZlibError(f"Z-Library ({host}): {msg}")
            errores.append(f"{etiqueta}: {msg}")
    raise ZlibError("Ningún dominio de Z-Library respondió (" + "; ".join(errores[:8]) + "). "
                    "Revisa los dominios en Ajustes → Literatura o activa el túnel Tor.")


# ---------------------------------------------------------------------------
# Sesión
# ---------------------------------------------------------------------------
def iniciar_sesion(correo: str, clave: str) -> dict:
    correo, clave = (correo or "").strip(), clave or ""
    if not correo or not clave:
        raise ZlibError("Escribe el correo y la contraseña de tu cuenta de Z-Library.")
    j, base = _peticion("POST", "/eapi/user/login", {"email": correo, "password": clave}, con_sesion=False)
    u = j.get("user") or {}
    uid, key = u.get("id"), u.get("remix_userkey") or u.get("remix_user_key")
    if not uid or not key:
        raise ZlibError("Z-Library no devolvió una sesión válida.")
    # Solo se guardan el id y la clave de sesión; la contraseña no se guarda nunca
    save_settings({"literatura": {"zlib_userid": str(uid), "zlib_userkey": str(key)}})
    return {"ok": True, "dominio": base, **cuota()}


def cerrar_sesion() -> dict:
    save_settings({"literatura": {"zlib_userid": "", "zlib_userkey": ""}})
    return {"ok": True}


def cuota() -> dict:
    if not conectado():
        return {"conectado": False}
    j, base = _peticion("GET", "/eapi/user/profile")
    u = j.get("user") or {}
    hoy = int(u.get("downloads_today") or u.get("dailyDownloadsCount") or 0)
    limite = int(u.get("downloads_limit") or u.get("dailyDownloadLimit") or 0)
    return {"conectado": True, "nombre": u.get("name") or "", "descargas_hoy": hoy, "limite": limite,
            "restantes": max(0, limite - hoy), "dominio": base}


# ---------------------------------------------------------------------------
# Búsqueda
# ---------------------------------------------------------------------------
def _libro(b: dict, base: str) -> dict | None:
    bid, h = str(b.get("id") or ""), str(b.get("hash") or "")
    if not bid.isdigit() or not re.fullmatch(r"[0-9a-zA-Z]+", h):
        return None
    autor = str(b.get("author") or "").strip()
    autores = [a.strip() for a in re.split(r";|,(?=\s*[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+\s)", autor) if a.strip()][:8]
    anio = str(b.get("year") or "").strip()
    href = b.get("href") or ""
    md5 = str(b.get("md5") or "").lower()
    portada = b.get("cover") or None
    if portada and portada.startswith("/"):
        portada = None if "not-exists" in portada else base + portada
    return {
        "md5": md5 if re.fullmatch(r"[0-9a-f]{32}", md5) else f"z{bid}-{h}", "zid": bid, "zhash": h,
        "titulo": str(b.get("title") or "").strip()[:500] or f"Libro {bid}", "autor": autor[:400], "autores": autores,
        "editorial": str(b.get("publisher") or "").strip()[:200], "anio": "" if anio in ("0", "None") else anio[:10],
        "idioma": str(b.get("language") or "").strip()[:40], "paginas": str(b.get("pages") or "").strip()[:20] if b.get("pages") else "",
        "extension": str(b.get("extension") or "").strip().lower()[:10],
        "tamano": str(b.get("filesizeString") or b.get("filesize") or "")[:20],
        "isbn": str(b.get("isbn13") or b.get("isbn") or b.get("identifier") or "")[:40],
        "portada": portada,
        "pagina_url": (base + href) if href.startswith("/") else (href or None),
    }


def buscar(q: str, modo: str = "todo", extension: str = "", idioma: str = "", orden: str = "relevancia",
           pagina: int = 1, anio: str = "") -> dict:
    q = (q or "").strip()
    if len(q) < 2:
        raise ZlibError("Escribe al menos 2 caracteres.")
    pagina = max(1, min(int(pagina or 1), 100))
    datos: list[tuple[str, str]] = [("message", q), ("page", str(pagina)), ("limit", "50")]
    if extension:
        datos.append(("extensions[]", extension.lower().strip(".")))
    if idioma:
        datos.append(("languages[]", IDIOMAS.get(idioma.lower()[:2], idioma.lower())))
    if ORDEN.get(orden):
        datos.append(("order", ORDEN[orden]))
    if str(anio).isdigit():
        datos += [("yearFrom", str(anio)), ("yearTo", str(anio))]
    j, base = _peticion("POST", "/eapi/book/search", datos)
    res = [x for x in (_libro(b, base) for b in (j.get("books") or []) if isinstance(b, dict)) if x]
    # La API no busca por campo: se afina en el cliente
    claves = [w.lower() for w in re.findall(r"\w{2,}", q)]
    if modo == "autor" and claves:
        res = [x for x in res if all(k in x["autor"].lower() for k in claves)] or res
    elif modo == "titulo" and claves:
        res = [x for x in res if all(k in x["titulo"].lower() for k in claves)] or res
    pag = j.get("pagination") or {}
    total = int(pag.get("total_pages") or 0)
    return {"resultados": res, "pagina": pagina, "hay_mas": (pagina < total) if total else len(res) >= 50,
            "dominio": base}


# ---------------------------------------------------------------------------
# Descarga
# ---------------------------------------------------------------------------
def enlace_descarga(item: dict) -> tuple[str, str]:
    """Con sesión: descarga de Z-Library (cuenta su límite diario). Sin sesión, o si falla: LibGen por md5."""
    md5 = str(item.get("md5") or "").lower()
    error = None
    if conectado():
        try:
            return _enlace_zlib(item)
        except ZlibError as e:
            error = str(e)
    if re.fullmatch(r"[0-9a-f]{32}", md5):
        from . import libgen
        espejo = (_cfg().get("libgen_espejo") or "li").lstrip(".")
        libro = {"md5": md5, "titulo": item.get("titulo"), "autor": item.get("autor"), "extension": item.get("extension"),
                 "espejos": [f"https://libgen.{espejo}/ads.php?md5={md5}"]}
        try:
            return libgen.resolver_enlace(libro), f"LibGen por md5 (libgen.{espejo})"
        except libgen.LibgenError as e:
            error = (error + " · " if error else "") + "LibGen: " + str(e)[:120]
    raise ZlibError((error or "Sin enlace de descarga.") + (
        "" if conectado() else " Inicia sesión en Z-Library (Ajustes → Literatura) para descargar directamente."))


def _enlace_zlib(item: dict) -> tuple[str, str]:
    bid, h = str(item.get("zid") or ""), str(item.get("zhash") or "")
    if not (bid and h):
        m = ID_RE.fullmatch(str(item.get("md5") or ""))
        if m:
            bid, h = m.group(1), m.group(2)
    if not bid.isdigit() or not re.fullmatch(r"[0-9a-zA-Z]+", h):
        raise ZlibError("Resultado de Z-Library no válido.")
    j, base = _peticion("GET", f"/eapi/book/{bid}/{urllib.parse.quote(h)}/file")
    f = j.get("file") or {}
    url = f.get("downloadLink") or j.get("downloadLink") or j.get("url") or j.get("link")
    if not url:
        msg = f.get("description") or j.get("error") or "sin enlace"
        raise ZlibError(f"Z-Library no dio enlace de descarga ({msg}). Puede que hayas agotado el límite diario.")
    if url.startswith("/"):
        url = base + url
    return url, f"Z-Library ({urllib.parse.urlsplit(base).hostname})"


def probar(base: str, forzar: str | None) -> tuple[bool, str, str]:
    """Para el diagnóstico: el dominio responde como Z-Library (sin sesión)."""
    from .literature import sesion
    r = sesion("zlib", forzar).get(base + "/eapi/info/domains", headers=_cabeceras(False), timeout=25)
    try:
        j = r.json()
    except ValueError:
        return False, _describir(r), base
    if j.get("success") in (1, True, "1"):
        return True, "responde (API de Z-Library)" + (" · sesión iniciada" if conectado() else " · sin sesión"), base
    return False, str(j.get("error") or f"HTTP {r.status_code}")[:120], base

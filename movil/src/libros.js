// Libros: Library Genesis (páginas de libgen.li) y Z-Library (su API para móviles, «EAPI»).
// Mismo comportamiento que la app de escritorio (backend/puente/libgen.py y zlib.py).
// La contraseña de Z-Library nunca se guarda: solo el id de usuario y la clave de sesión que devuelve el inicio de sesión.
import { leerPref, guardarPref } from './datos.js'
import { ErrorRed, describir, json, pedir, torPedido } from './red.js'

/** Web oficial de Z-Library (inicio de sesión y registro). */
export const ZLIB_OFICIAL = 'https://z-library.sk'

export const AJUSTES_LIBROS = {
  libgen_espejo: 'li',
  zlib_dominios: ['z-lib.gd', 'z-library.ec', 'z-library.sk', '1lib.sk'],
  scihub_espejos: ['https://sci-hub.ru', 'https://sci-hub.se', 'https://sci-hub.st', 'https://sci-hub.su'],
}
export const ajustesLibros = () => ({ ...AJUSTES_LIBROS, ...leerPref('lit.libros', {}) })
export const guardarAjustesLibros = (cambios) => guardarPref('lit.libros', { ...leerPref('lit.libros', {}), ...cambios })

export const TEMAS_LIBGEN = [['libros', 'l', 'Libros'], ['ficcion', 'f', 'Ficción'], ['articulos', 'a', 'Artículos'], ['revistas', 'm', 'Revistas'], ['comics', 'c', 'Cómics'], ['normas', 's', 'Normas']]
export const EXTENSIONES = ['', 'pdf', 'epub', 'djvu', 'mobi', 'azw3', 'fb2']
export const IDIOMAS_LIBROS = [['', 'Cualquiera'], ['es', 'Español'], ['en', 'Inglés'], ['pt', 'Portugués'], ['fr', 'Francés'], ['de', 'Alemán'], ['it', 'Italiano'], ['ru', 'Ruso'], ['zh', 'Chino'], ['ca', 'Catalán']]
const IDIOMA_EN = { es: 'spanish', en: 'english', pt: 'portuguese', fr: 'french', de: 'german', it: 'italian', ru: 'russian', zh: 'chinese', ca: 'catalan' }
const VARIANTES = {
  es: ['spanish', 'español', 'espanol', 'castellano'], en: ['english'], pt: ['portuguese', 'português', 'portugues'],
  fr: ['french', 'français', 'francais'], de: ['german', 'deutsch'], it: ['italian', 'italiano'], ru: ['russian', 'русский'],
  zh: ['chinese', '中文'], ca: ['catalan', 'català'],
}

const limpio = (t) => String(t || '').replace(/\s+/g, ' ').trim()
const partirAutores = (a) => limpio(a).split(/;|,(?=\s*[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+\s)/).map((x) => x.replace(/\((author|editor|ed\.)\)/gi, '').trim()).filter(Boolean).slice(0, 8)
const rutaTexto = (r) => (r.porTor ? ' (por Tor)' : '')

// ---------------------------------------------------------------------------
// Library Genesis
// ---------------------------------------------------------------------------
const baseLibgen = () => `https://libgen.${String(ajustesLibros().libgen_espejo || 'li').replace(/^\.+/, '').trim()}`

/** buscarLibgen(q, { modo: todo|titulo|autor, temas, pagina, extension, idioma, anio }) */
export async function buscarLibgen(q, { modo = 'todo', temas = ['libros'], pagina = 1, extension = '', idioma = '', anio = '' } = {}) {
  q = limpio(q)
  if (q.length < 3) throw new Error('LibGen necesita al menos 3 caracteres.')
  const base = baseLibgen()
  const p = new URLSearchParams({ req: q })
  for (const c of { titulo: ['t'], autor: ['a'] }[modo] || ['t', 'a', 's', 'y', 'p', 'i']) p.append('columns[]', c)
  for (const o of ['f', 'e', 's', 'a', 'p', 'w']) p.append('objects[]', o)
  const codigos = TEMAS_LIBGEN.filter(([id]) => temas.includes(id)).map(([, c]) => c)
  for (const t of codigos.length ? codigos : ['l']) p.append('topics[]', t)
  p.set('filesuns', 'all'); p.set('res', '50'); p.set('page', String(Math.max(1, Math.min(50, pagina))))
  const r = await pedir(`${base}/index.php?${p}`, { cabeceras: { Cookie: 'covers=on' }, tiempo: 40000 })
  if (r.status >= 400 || !r.texto.includes('tablelibgen')) {
    if (r.status < 400 && /no files were found|nothing found|0 files/i.test(r.texto)) return { libros: [], hayMas: false, ruta: rutaTexto(r) }
    throw new Error(`LibGen (${new URL(base).hostname}) no devolvió resultados: ${describir(r)}. Prueba otro espejo en Ajustes${torPedido() ? '' : ' o activa Tor'}.`)
  }
  const doc = new DOMParser().parseFromString(r.texto, 'text/html')
  const tabla = doc.getElementById('tablelibgen')
  const filas = [...(tabla?.querySelectorAll('tbody tr, tr') || [])]
  const vistos = new Set()
  const libros = []
  for (const fila of filas) {
    const tds = [...fila.children].filter((x) => x.tagName === 'TD')
    if (tds.length < 9) continue
    const o = tds.length - 9 // columna de portada opcional
    const celdaTitulo = tds[o].cloneNode(true)
    celdaTitulo.querySelectorAll('i, .badge, span.badge').forEach((x) => x.remove())
    const enlaces = [...celdaTitulo.querySelectorAll('a[href]')].filter((a) => /edition\.php|book\/index\.php|file\.php|ads\.php/.test(a.getAttribute('href')))
    const titulo = limpio(enlaces.map((a) => a.textContent).sort((a, b) => b.length - a.length)[0] || celdaTitulo.textContent)
    const espejos = [...tds[o + 8].querySelectorAll('a[href]')].map((a) => new URL(a.getAttribute('href'), base).href)
    const md5 = (espejos.map((u) => (u.match(/md5=([0-9a-f]{32})/i) || u.match(/\/([0-9a-f]{32})(?:[?/]|$)/i) || [])[1]).find(Boolean) || '').toLowerCase()
    if (!titulo || !md5 || vistos.has(md5)) continue
    const img = o ? tds[0].querySelector('img[src]') : null
    const libro = {
      fuente: 'libgen', md5, titulo: titulo.slice(0, 500), autor: limpio(tds[o + 1].textContent).slice(0, 400),
      editorial: limpio(tds[o + 2].textContent).slice(0, 200), anio: limpio(tds[o + 3].textContent).slice(0, 10),
      idioma: limpio(tds[o + 4].textContent).slice(0, 40), paginas: limpio(tds[o + 5].textContent).slice(0, 20),
      tamano: limpio(tds[o + 6].textContent).slice(0, 20), extension: limpio(tds[o + 7].textContent).toLowerCase().slice(0, 10),
      portada: img && /covers/.test(img.getAttribute('src')) ? new URL(img.getAttribute('src'), base).href.replace('_small', '') : '',
      doi: ((tds[o].textContent.match(/DOI:\s*(10\.\S+)/) || [])[1] || '').trim(),
    }
    libro.autores = partirAutores(libro.autor)
    if (extension && libro.extension !== extension) continue
    if (anio && !libro.anio.includes(anio)) continue
    if (idioma && !(VARIANTES[idioma] || [idioma]).some((v) => libro.idioma.toLowerCase().includes(v))) continue
    vistos.add(md5)
    libros.push(libro)
  }
  return { libros, hayMas: filas.length >= 25, ruta: rutaTexto(r) }
}

/** Enlace directo de LibGen por md5: ads.php → get.php?md5=…&key=… */
export async function enlaceLibgen(md5) {
  if (!/^[0-9a-f]{32}$/i.test(md5 || '')) throw new Error('El resultado no tiene un md5 válido.')
  const base = baseLibgen()
  const r = await pedir(`${base}/ads.php?md5=${md5}`, { tiempo: 40000 })
  if (r.status >= 400) throw new Error(`LibGen respondió ${describir(r)}.`)
  const m = r.texto.match(/href=["']([^"']*get\.php\?md5=[0-9a-f]{32}[^"']*key=[^"'&]+[^"']*)["']/i)
  if (!m) throw new Error('LibGen no dio el enlace de descarga (puede estar en mantenimiento; prueba otro espejo).')
  return new URL(m[1].replace(/&amp;/g, '&'), base).href
}

// ---------------------------------------------------------------------------
// Z-Library
// ---------------------------------------------------------------------------
const ORDEN_Z = { relevancia: 'bestmatch', populares: 'popular', recientes: 'date_created', anio: 'year', titulo: 'titleA' }
const dominiosZ = () => (ajustesLibros().zlib_dominios || []).map((d) => String(d).trim().replace(/\/+$/, '')).filter(Boolean).map((d) => (d.startsWith('http') ? d : `https://${d}`))
export const sesionZ = () => leerPref('lit.zlib', null)
export const conectadoZ = () => !!(sesionZ()?.userid && sesionZ()?.userkey)

function cabecerasZ(conSesion = true) {
  const h = { Accept: 'application/json', source: 'android' }
  const s = sesionZ()
  if (conSesion && s?.userid && s?.userkey) {
    h['remix-userid'] = String(s.userid); h['remix-userkey'] = s.userkey
    h.Cookie = `remix_userid=${s.userid}; remix_userkey=${s.userkey}`
  }
  return h
}

async function peticionZ(metodo, ruta, datos, conSesion = true) {
  const errores = []
  const doms = dominiosZ()
  if (!doms.length) throw new Error('No hay dominios de Z-Library en Ajustes.')
  for (const base of doms) {
    const host = new URL(base).hostname
    let r
    try {
      r = await pedir(base + ruta + (metodo === 'GET' && datos ? `?${new URLSearchParams(datos)}` : ''), { metodo, datos: metodo === 'POST' ? datos : undefined, cabeceras: cabecerasZ(conSesion), tiempo: 40000 })
    } catch (e) {
      if (e instanceof ErrorRed && /navegador/.test(e.message)) throw new Error('Z-Library solo funciona en la app Android (no permite consultas desde el navegador).')
      errores.push(`${host}: ${e.message}`); continue
    }
    const j = json(r)
    if (!j) { errores.push(`${host}: ${describir(r)}`); continue }
    if ([1, true, '1'].includes(j.success)) return { j, base, r }
    const msg = String(j.error || describir(r))
    if (/invalid credentials|please login|not logged/i.test(msg)) throw new Error(conSesion ? 'La sesión de Z-Library caducó. Vuelve a iniciar sesión en Ajustes → Literatura.' : 'Correo o contraseña incorrectos.')
    if (r.status < 500 && !/access denied/i.test(msg)) throw new Error(`Z-Library (${host}): ${msg}`)
    errores.push(`${host}: ${msg}`)
  }
  throw new Error(`Ningún dominio de Z-Library respondió (${errores.slice(0, 4).join('; ')}). Revisa los dominios en Ajustes${torPedido() ? '' : ' o activa Tor'}.`)
}

export async function entrarZ(correo, contrasena) {
  if (!correo || !contrasena) throw new Error('Escribe el correo y la contraseña de Z-Library.')
  const { j, base } = await peticionZ('POST', '/eapi/user/login', { email: correo.trim(), password: contrasena }, false)
  const u = j.user || {}
  const userkey = u.remix_userkey || u.remix_user_key
  if (!u.id || !userkey) throw new Error('Z-Library no devolvió una sesión válida.')
  guardarPref('lit.zlib', { userid: String(u.id), userkey: String(userkey), nombre: u.name || '' })
  return { dominio: base, ...(await cuotaZ().catch(() => ({}))) }
}
export const salirZ = () => guardarPref('lit.zlib', null)

export async function cuotaZ() {
  if (!conectadoZ()) return { conectado: false }
  const { j } = await peticionZ('GET', '/eapi/user/profile')
  const u = j.user || {}
  const hoy = Number(u.downloads_today || 0); const limite = Number(u.downloads_limit || 0)
  return { conectado: true, nombre: u.name || '', hoy, limite, restantes: Math.max(0, limite - hoy) }
}

export async function buscarZlib(q, { modo = 'todo', extension = '', idioma = '', orden = 'relevancia', pagina = 1, anio = '' } = {}) {
  q = limpio(q)
  if (q.length < 2) throw new Error('Escribe al menos 2 caracteres.')
  const datos = [['message', q], ['page', String(Math.max(1, Math.min(100, pagina)))], ['limit', '50']]
  if (extension) datos.push(['extensions[]', extension])
  if (idioma) datos.push(['languages[]', IDIOMA_EN[idioma] || idioma])
  if (ORDEN_Z[orden]) datos.push(['order', ORDEN_Z[orden]])
  if (/^\d{4}$/.test(anio)) datos.push(['yearFrom', anio], ['yearTo', anio])
  const { j, base, r } = await peticionZ('POST', '/eapi/book/search', datos)
  let res = (j.books || []).map((b) => {
    const id = String(b.id || ''); const hash = String(b.hash || '')
    if (!/^\d+$/.test(id) || !/^[0-9a-zA-Z]+$/.test(hash)) return null
    const anioB = String(b.year || '').trim()
    let portada = b.cover || ''
    if (portada.startsWith('/')) portada = portada.includes('not-exists') ? '' : base + portada
    const md5 = String(b.md5 || '').toLowerCase()
    return {
      fuente: 'zlib', zid: id, zhash: hash, md5: /^[0-9a-f]{32}$/.test(md5) ? md5 : '',
      titulo: limpio(b.title).slice(0, 500) || `Libro ${id}`, autor: limpio(b.author).slice(0, 400), autores: partirAutores(b.author),
      editorial: limpio(b.publisher).slice(0, 200), anio: ['0', 'None'].includes(anioB) ? '' : anioB.slice(0, 10),
      idioma: limpio(b.language).slice(0, 40), paginas: b.pages ? String(b.pages) : '', extension: String(b.extension || '').toLowerCase(),
      tamano: String(b.filesizeString || b.filesize || ''), portada, pagina: b.href ? (b.href.startsWith('/') ? base + b.href : b.href) : '',
    }
  }).filter(Boolean)
  const claves = (q.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || [])
  if (modo === 'autor' && claves.length) res = res.filter((x) => claves.every((k) => x.autor.toLowerCase().includes(k))).length ? res.filter((x) => claves.every((k) => x.autor.toLowerCase().includes(k))) : res
  if (modo === 'titulo' && claves.length) res = res.filter((x) => claves.every((k) => x.titulo.toLowerCase().includes(k))).length ? res.filter((x) => claves.every((k) => x.titulo.toLowerCase().includes(k))) : res
  const total = Number(j.pagination?.total_pages || 0)
  return { libros: res, hayMas: total ? pagina < total : res.length >= 50, ruta: rutaTexto(r) }
}

/** Con sesión: enlace de Z-Library (cuenta en su límite diario). Sin sesión o si falla: LibGen por md5. */
export async function enlaceLibro(libro) {
  if (libro.fuente === 'libgen') return { url: await enlaceLibgen(libro.md5), via: 'LibGen' }
  let error = ''
  if (conectadoZ()) {
    try {
      const { j, base } = await peticionZ('GET', `/eapi/book/${libro.zid}/${encodeURIComponent(libro.zhash)}/file`)
      const f = j.file || {}
      const url = f.downloadLink || j.downloadLink || j.url
      if (url) return { url: url.startsWith('/') ? base + url : url, via: 'Z-Library' }
      error = `Z-Library no dio enlace (${f.description || j.error || 'quizá agotaste el límite diario'}).`
    } catch (e) { error = e.message }
  }
  if (libro.md5) {
    try { return { url: await enlaceLibgen(libro.md5), via: 'LibGen por md5' } } catch (e) { error = (error ? `${error} · ` : '') + `LibGen: ${e.message}` }
  }
  throw new Error((error || 'Sin enlace de descarga.') + (conectadoZ() ? '' : ' Inicia sesión en Z-Library (Ajustes → Literatura) para descargar directamente.'))
}

/** Descarga el archivo del libro (bytes) por la ruta activa (Tor o directa). */
export async function bajarLibro(url) {
  const r = await pedir(url, { binario: true, tiempo: 90000, cabeceras: { Accept: '*/*' } })
  if (r.status >= 400) throw new Error(`La descarga respondió ${r.status}.`)
  if (!r.bytes || r.bytes.byteLength < 1000) throw new Error('La descarga no devolvió un archivo.')
  return r.bytes
}

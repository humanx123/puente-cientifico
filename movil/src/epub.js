// Libro traducido: detección de títulos y EPUB 3 (con índice y lista de páginas), sin dependencias.
// Inspirado en translate-book (deusyu): índice navegable, edición bilingüe opcional y una página del
// libro por cada página del original para poder ir y volver.

/** ¿Es un título de sección? Devuelve el nivel (1–3) o 0. Mira el original y la traducción. */
export function nivelTitulo(original = '', traducido = '') {
  for (const t of [original, traducido].map((x) => String(x || '').trim())) {
    if (!t || t.length > 90 || /[.,;:]$/.test(t) && !/^\d+(\.\d+)*\.$/.test(t)) continue
    const num = t.match(/^(\d+(?:\.\d+){0,3})\.?\s+\p{L}/u)
    if (num && t.length <= 80) return Math.min(3, num[1].split('.').length)
    if (/^(chapter|cap[ií]tulo|part|parte|appendix|ap[eé]ndice|anexo|section|secci[oó]n)\s+[\dIVXLC]+\b/i.test(t)) return 1
    if (/^[IVX]{1,5}\.\s+\p{L}/u.test(t)) return 1
    if (t.length <= 45 && /^(abstract|resumen|summary|introduc|background|antecedentes|methods?|m[eé]todos?|materials?|materiales|results?|resultados|discussion|discusi[oó]n|conclusi|references|referencias|bibliograf|acknowledg|agradec|keywords|palabras clave|limitations|limitaciones)/i.test(t)) return 2
    const letras = t.replace(/[^\p{L}]/gu, '')
    if (letras.length >= 4 && t.length <= 70 && letras === letras.toUpperCase() && letras !== letras.toLowerCase()) return 2
  }
  return 0
}

/** Índice del libro: títulos detectados (o, si hay pocos, una entrada por página). */
export function indiceLibro(paginas) {
  const titulos = []
  for (const p of paginas) {
    p.parrafos.forEach((t, i) => {
      const n = nivelTitulo(p.original?.[i], t)
      if (n) titulos.push({ pagina: p.pagina, i, nivel: n, texto: t.replace(/\s+/g, ' ').trim() })
    })
  }
  return titulos.length >= 2 ? titulos : paginas.map((p) => ({ pagina: p.pagina, i: 0, nivel: 1, texto: `Página ${p.pagina}` }))
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const archivoPag = (n) => `p${String(n).padStart(4, '0')}.xhtml`

// ------------------------------------------------------------------ ZIP (sin compresión, válido para EPUB)
let TABLA
function crc32(bytes) {
  if (!TABLA) {
    TABLA = new Uint32Array(256)
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; TABLA[n] = c >>> 0 }
  }
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = TABLA[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

export function crearZip(archivos) {
  const enc = new TextEncoder()
  const partes = []
  const central = []
  let pos = 0
  for (const a of archivos) {
    const nombre = enc.encode(a.nombre)
    const datos = typeof a.datos === 'string' ? enc.encode(a.datos) : a.datos
    const crc = crc32(datos)
    const cab = new DataView(new ArrayBuffer(30))
    cab.setUint32(0, 0x04034b50, true); cab.setUint16(4, 20, true); cab.setUint16(6, 0x0800, true) // UTF-8
    cab.setUint32(14, crc, true); cab.setUint32(18, datos.length, true); cab.setUint32(22, datos.length, true)
    cab.setUint16(26, nombre.length, true)
    partes.push(new Uint8Array(cab.buffer), nombre, datos)
    const c = new DataView(new ArrayBuffer(46))
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true)
    c.setUint32(16, crc, true); c.setUint32(20, datos.length, true); c.setUint32(24, datos.length, true)
    c.setUint16(28, nombre.length, true); c.setUint32(42, pos, true)
    central.push(new Uint8Array(c.buffer), nombre)
    pos += 30 + nombre.length + datos.length
  }
  const tamCentral = central.reduce((s, x) => s + x.length, 0)
  const fin = new DataView(new ArrayBuffer(22))
  fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, archivos.length, true); fin.setUint16(10, archivos.length, true)
  fin.setUint32(12, tamCentral, true); fin.setUint32(16, pos, true)
  const todo = [...partes, ...central, new Uint8Array(fin.buffer)]
  const out = new Uint8Array(todo.reduce((s, x) => s + x.length, 0))
  let k = 0
  for (const x of todo) { out.set(x, k); k += x.length }
  return out
}

// ------------------------------------------------------------------ EPUB 3
const CSS = `body{font-family:serif;line-height:1.6;margin:0 4%;}
p{margin:0 0 .9em;text-align:justify;hyphens:auto;}
h1,h2,h3{font-family:sans-serif;line-height:1.25;margin:1.2em 0 .6em;page-break-after:avoid;}
h1{font-size:1.4em}h2{font-size:1.2em}h3{font-size:1.05em}
.marca{display:block;font:.75em sans-serif;color:#888;text-align:center;margin:1.4em 0 1em;border-top:1px solid #ccc;padding-top:.4em;}
.orig{color:#666;font-size:.88em;border-left:3px solid #ccc;padding-left:.6em;margin-bottom:.35em;}
.portada{text-align:center;margin-top:20%;}
.portada h1{font-size:1.8em}.tenue{color:#777;font-size:.9em}`

/**
 * paginas: [{ pagina, parrafos: [traducido], original: [texto] }] ordenadas.
 * Devuelve los bytes del .epub.
 */
export function crearEpub({ titulo, autores = '', idioma = 'es', paginas, bilingue = false, totalOriginal = 0, fecha = new Date(), portada = '' }) {
  const id = `urn:uuid:${'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => ((Math.random() * 16) | 0).toString(16))}`
  const indice = indiceLibro(paginas)
  const porPagina = new Map()
  indice.forEach((e, k) => { if (!porPagina.has(e.pagina)) porPagina.set(e.pagina, new Map()); porPagina.get(e.pagina).set(e.i, { ...e, k }) })
  const xhtml = (t, cuerpo) => `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${idioma}" lang="${idioma}"><head><meta charset="UTF-8"/><title>${esc(t)}</title><link rel="stylesheet" type="text/css" href="estilo.css"/></head><body>${cuerpo}</body></html>`

  const imagen = portada ? portada.split(',')[1] : ''
  const archivos = [
    { nombre: 'mimetype', datos: 'application/epub+zip' },
    { nombre: 'META-INF/container.xml', datos: '<?xml version="1.0" encoding="UTF-8"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>' },
    { nombre: 'OEBPS/estilo.css', datos: CSS },
    { nombre: 'OEBPS/portada.xhtml', datos: xhtml(titulo, `<section class="portada" epub:type="titlepage"><h1>${esc(titulo)}</h1>${autores ? `<p>${esc(autores)}</p>` : ''}<p class="tenue">${bilingue ? 'Edición bilingüe' : 'Traducción'} · ${paginas.length}${totalOriginal ? ` de ${totalOriginal}` : ''} páginas traducidas</p><p class="tenue">Puente Científico · ${fecha.toISOString().slice(0, 10)}</p></section>`) },
  ]
  if (imagen) archivos.push({ nombre: 'OEBPS/portada.jpg', datos: Uint8Array.from(atob(imagen), (c) => c.charCodeAt(0)) })
  if (imagen) archivos[3].datos = archivos[3].datos.replace('<h1>', '<img src="portada.jpg" alt="Portada" style="max-width:90%;max-height:55vh"/><h1>')

  for (const p of paginas) {
    const marcas = porPagina.get(p.pagina) || new Map()
    let cuerpo = `<span class="marca" epub:type="pagebreak" role="doc-pagebreak" id="pag${p.pagina}" title="${p.pagina}">— pág. ${p.pagina} —</span>`
    p.parrafos.forEach((t, i) => {
      const m = marcas.get(i)
      const orig = bilingue && p.original?.[i] && p.original[i] !== t ? `<p class="orig" lang="und">${esc(p.original[i])}</p>` : ''
      if (m && !m.texto.startsWith('Página ')) cuerpo += `${orig}<h${m.nivel} id="t${m.k}">${esc(t)}</h${m.nivel}>`
      else cuerpo += `${orig}<p>${esc(t)}</p>`
    })
    archivos.push({ nombre: `OEBPS/${archivoPag(p.pagina)}`, datos: xhtml(`Página ${p.pagina}`, cuerpo) })
  }

  const destino = (e, k) => `${archivoPag(e.pagina)}#${e.texto.startsWith('Página ') ? `pag${e.pagina}` : `t${k}`}`
  // índice anidado por niveles
  let nav = '<ol>'
  let nivel = 1
  indice.forEach((e, k) => {
    const n = Math.max(1, Math.min(e.nivel, nivel + 1))
    if (k > 0) { if (n > nivel) nav += '<ol>'; else { nav += '</li>'; for (let x = nivel; x > n; x--) nav += '</ol></li>' } }
    nav += `<li><a href="${destino(e, k)}">${esc(e.texto.slice(0, 120))}</a>`
    nivel = n
  })
  nav += '</li>'
  for (let x = nivel; x > 1; x--) nav += '</ol></li>'
  nav += '</ol>'
  const listaPag = `<ol>${paginas.map((p) => `<li><a href="${archivoPag(p.pagina)}#pag${p.pagina}">${p.pagina}</a></li>`).join('')}</ol>`
  archivos.push({ nombre: 'OEBPS/nav.xhtml', datos: xhtml('Índice', `<nav epub:type="toc" id="toc"><h1>Índice</h1>${nav}</nav><nav epub:type="page-list" hidden=""><h2>Páginas</h2>${listaPag}</nav>`) })

  const ncx = `<?xml version="1.0" encoding="UTF-8"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="${id}"/></head><docTitle><text>${esc(titulo)}</text></docTitle><navMap>${indice.map((e, k) => `<navPoint id="n${k}" playOrder="${k + 1}"><navLabel><text>${esc(e.texto.slice(0, 120))}</text></navLabel><content src="${destino(e, k)}"/></navPoint>`).join('')}</navMap></ncx>`
  archivos.push({ nombre: 'OEBPS/toc.ncx', datos: ncx })

  const portadaManifest = imagen ? '<item id="portada-img" href="portada.jpg" media-type="image/jpeg" properties="cover-image"/>' : ''
  const items = paginas.map((p) => `<item id="p${p.pagina}" href="${archivoPag(p.pagina)}" media-type="application/xhtml+xml"/>`).join('')
  const spine = paginas.map((p) => `<itemref idref="p${p.pagina}"/>`).join('')
  const opf = `<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="${idioma}"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">${id}</dc:identifier><dc:title>${esc(titulo)}</dc:title>${autores ? `<dc:creator>${esc(autores)}</dc:creator>` : ''}<dc:language>${idioma}</dc:language><dc:contributor>Puente Científico</dc:contributor><meta property="dcterms:modified">${fecha.toISOString().replace(/\.\d+Z$/, 'Z')}</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="css" href="estilo.css" media-type="text/css"/><item id="portada" href="portada.xhtml" media-type="application/xhtml+xml"/>${portadaManifest}${items}</manifest><spine toc="ncx"><itemref idref="portada"/><itemref idref="nav"/>${spine}</spine></package>`
  archivos.push({ nombre: 'OEBPS/content.opf', datos: opf })
  return crearZip(archivos)
}

/** Nombre de archivo seguro a partir del título. */
export const nombreArchivo = (titulo, ext) => `${String(titulo || 'documento').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'documento'}.${ext}`

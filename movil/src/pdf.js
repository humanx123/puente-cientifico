// PDF con pdf.js: abrir, dibujar páginas y extraer el texto en párrafos.
import * as pdfjs from 'pdfjs-dist'
import trabajador from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = trabajador

export async function abrirPdf(bytes) {
  // pdf.js se queda con el buffer: le pasamos una copia para poder seguir usando el original
  return pdfjs.getDocument({ data: new Uint8Array(bytes.slice(0)), isEvalSupported: false }).promise
}

/** Título, autor y nº de páginas para la ficha de la biblioteca. */
export async function datosPdf(bytes, nombreArchivo = '') {
  const pdf = await abrirPdf(bytes)
  let titulo = ''
  let autores = ''
  try {
    const m = await pdf.getMetadata()
    titulo = String(m?.info?.Title || '').trim()
    autores = String(m?.info?.Author || '').trim()
  } catch { /* sin metadatos */ }
  if (!titulo || /^(untitled|microsoft word|document)/i.test(titulo)) titulo = nombreArchivo.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim() || 'Documento sin título'
  const paginas = pdf.numPages
  let portada = ''
  try {
    const page = await pdf.getPage(1)
    const viewport = page.getViewport({ scale: 0.7 })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height)
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise
    portada = canvas.toDataURL('image/jpeg', 0.82)
  } catch { /* portada opcional */ }
  await pdf.destroy()
  return { titulo, autores, paginas, portada, formato: 'pdf' }
}

export async function dibujarPagina(pdf, num, lienzo, ancho) {
  const pagina = await pdf.getPage(num)
  const base = pagina.getViewport({ scale: 1 })
  const escala = ancho / base.width
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const vp = pagina.getViewport({ scale: escala * dpr })
  lienzo.width = vp.width
  lienzo.height = vp.height
  lienzo.style.width = `${Math.round(vp.width / dpr)}px`
  lienzo.style.height = `${Math.round(vp.height / dpr)}px`
  const tarea = pagina.render({ canvasContext: lienzo.getContext('2d'), viewport: vp })
  await tarea.promise
  return tarea
}

/** Texto de una página agrupado en párrafos (por saltos de línea y espacios verticales grandes). */
export async function textoPagina(pdf, num) {
  const pagina = await pdf.getPage(num)
  const { items } = await pagina.getTextContent()
  const lineas = []
  let actual = null
  for (const it of items) {
    if (!('str' in it)) continue
    const y = it.transform[5]
    const alto = Math.abs(it.transform[3]) || it.height || 10
    if (!actual || Math.abs(actual.y - y) > alto * 0.5) {
      if (actual) lineas.push(actual)
      actual = { y, alto, texto: '' }
    }
    actual.texto += it.str
    if (it.hasEOL) { lineas.push(actual); actual = null }
  }
  if (actual) lineas.push(actual)
  return juntarParrafos(lineas.filter((l) => l.texto.trim()))
}

export function juntarParrafos(lineas) {
  const parrafos = []
  let p = ''
  let yAnt = null
  let altoAnt = 10
  for (const l of lineas) {
    const t = l.texto.replace(/\s+/g, ' ').trim()
    const salto = yAnt !== null && Math.abs(yAnt - l.y) > Math.max(altoAnt, l.alto) * 1.75
    const finFrase = /[.:!?)\]]$/.test(p) && /^[A-ZÁÉÍÓÚÑ0-9•\-–(]/.test(t)
    if (p && (salto || (finFrase && t.length < 60 && p.length > 200))) { parrafos.push(p); p = '' }
    if (!p) p = t
    else if (p.endsWith('-') && /^[a-záéíóúñ]/.test(t)) p = p.slice(0, -1) + t // palabra cortada con guion
    else p += ' ' + t
    yAnt = l.y
    altoAnt = l.alto
  }
  if (p) parrafos.push(p)
  return parrafos.filter((x) => x.length > 1)
}

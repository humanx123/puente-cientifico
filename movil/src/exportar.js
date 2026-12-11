// Exportar la traducción de un documento a EPUB o PDF y guardarla (Descargas en Android, descarga en la web).
import { registerPlugin } from '@capacitor/core'
import { leerTraduccion } from './datos.js'
import { crearEpub, indiceLibro, nivelTitulo, nombreArchivo } from './epub.js'
import { nativo } from './red.js'
import fuenteNormal from '@expo-google-fonts/noto-serif/400Regular/NotoSerif_400Regular.ttf?url'
import fuenteNegrita from '@expo-google-fonts/noto-serif/700Bold/NotoSerif_700Bold.ttf?url'

const Archivos = registerPlugin('Archivos')

/** Páginas traducidas del documento, en orden. */
export async function paginasTraducidas(doc, idioma) {
  const out = []
  for (let p = 1; p <= doc.paginas; p++) {
    const t = await leerTraduccion(doc.id, p, idioma)
    if (t?.parrafos?.length) out.push({ pagina: p, parrafos: t.parrafos, original: t.original || [] })
  }
  return out
}

export async function crearArchivo(formato, { doc, idioma, bilingue }) {
  const paginas = await paginasTraducidas(doc, idioma)
  if (!paginas.length) throw new Error('Todavía no hay páginas traducidas para exportar.')
  const datos = { titulo: doc.titulo, autores: doc.autores || '', idioma, paginas, bilingue, totalOriginal: doc.paginas, portada: doc.portada || '' }
  const sufijo = bilingue ? '_bilingue' : `_${idioma}`
  if (formato === 'epub') return { nombre: nombreArchivo(doc.titulo + sufijo, 'epub'), tipo: 'application/epub+zip', bytes: crearEpub(datos), paginas: paginas.length }
  return { nombre: nombreArchivo(doc.titulo + sufijo, 'pdf'), tipo: 'application/pdf', bytes: await crearPdf(datos), paginas: paginas.length }
}

// ------------------------------------------------------------------ PDF (A5, con marcadores e índice enlazado)
const aBase64 = (bytes) => {
  let s = ''
  const v = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  for (let i = 0; i < v.length; i += 0x8000) s += String.fromCharCode.apply(null, v.subarray(i, i + 0x8000))
  return btoa(s)
}

async function crearPdf({ titulo, autores, paginas, bilingue, totalOriginal, portada = '' }) {
  const { jsPDF } = await import('jspdf')
  const [n, b] = await Promise.all([fuenteNormal, fuenteNegrita].map((u) => fetch(u).then((r) => r.arrayBuffer())))
  const pdf = new jsPDF({ unit: 'mm', format: 'a5', compress: true })
  pdf.addFileToVFS('NotoSerif-Regular.ttf', aBase64(n)); pdf.addFont('NotoSerif-Regular.ttf', 'Noto', 'normal')
  pdf.addFileToVFS('NotoSerif-Bold.ttf', aBase64(b)); pdf.addFont('NotoSerif-Bold.ttf', 'Noto', 'bold')
  pdf.setProperties({ title: titulo, author: autores, creator: 'Puente Científico' })
  const W = pdf.internal.pageSize.getWidth()
  const H = pdf.internal.pageSize.getHeight()
  const M = 14
  const ancho = W - 2 * M
  const fin = H - 16

  // Portada
  pdf.setFont('Noto', 'bold').setFontSize(18)
  let y = 60
  for (const l of pdf.splitTextToSize(titulo, ancho)) { pdf.text(l, W / 2, y, { align: 'center' }); y += 8 }
  pdf.setFont('Noto', 'normal').setFontSize(10.5).setTextColor(90)
  if (autores) { y += 4; for (const l of pdf.splitTextToSize(autores, ancho)) { pdf.text(l, W / 2, y, { align: 'center' }); y += 5.5 } }
  y += 10
  pdf.text(`${bilingue ? 'Edición bilingüe' : 'Traducción'} · ${paginas.length}${totalOriginal ? ` de ${totalOriginal}` : ''} páginas traducidas`, W / 2, y, { align: 'center' })
  pdf.text(`Puente Científico · ${new Date().toISOString().slice(0, 10)}`, W / 2, y + 6, { align: 'center' })
  pdf.setTextColor(0)
  if (portada) { try { pdf.addImage(portada, 'JPEG', M, 16, ancho, 34, undefined, 'FAST') } catch { /* portada opcional */ } }

  // Índice: se reservan sus páginas y se rellena al final con enlaces
  const indice = indiceLibro(paginas)
  const porLineaIndice = 6
  const lineasPorPagina = Math.floor((fin - 30) / porLineaIndice)
  const paginasIndice = Math.max(1, Math.ceil(indice.length / lineasPorPagina))
  for (let i = 0; i < paginasIndice; i++) pdf.addPage()

  // Contenido
  const destinos = new Map() // `${pagina}:${i}` → { pag, y }
  pdf.addPage()
  y = M + 4
  const nuevaPagina = () => { pdf.addPage(); y = M + 4 }
  const escribir = (texto, { tam = 10.5, estilo = 'normal', color = 0, interlinea = 1.45, sangria = 0 } = {}) => {
    pdf.setFont('Noto', estilo).setFontSize(tam).setTextColor(color)
    const alto = (tam * 0.3528) * interlinea
    for (const l of pdf.splitTextToSize(texto, ancho - sangria)) {
      if (y + alto > fin) nuevaPagina()
      pdf.text(l, M + sangria, y + alto * 0.75)
      y += alto
    }
  }
  for (const p of paginas) {
    if (y + 14 > fin) nuevaPagina()
    y += 2
    pdf.setDrawColor(200).line(M, y + 2, W - M, y + 2)
    pdf.setFont('Noto', 'normal').setFontSize(7.5).setTextColor(140).text(`pág. ${p.pagina} del original`, W / 2, y + 5.5, { align: 'center' })
    destinos.set(`${p.pagina}:pag`, { pag: pdf.getNumberOfPages(), y })
    y += 9
    p.parrafos.forEach((t, i) => {
      const nivel = nivelTitulo(p.original?.[i], t)
      if (bilingue && p.original?.[i] && p.original[i] !== t) { escribir(p.original[i], { tam: 8.5, color: 110, sangria: 3 }); y += 1 }
      if (nivel) {
        if (y + 18 > fin) nuevaPagina()
        y += 2
        destinos.set(`${p.pagina}:${i}`, { pag: pdf.getNumberOfPages(), y })
        escribir(t, { tam: nivel === 1 ? 14 : nivel === 2 ? 12.5 : 11.5, estilo: 'bold', interlinea: 1.3 })
        y += 1.5
      } else {
        escribir(t)
        y += 2.6
      }
    })
  }

  // Índice enlazado y marcadores
  pdf.setPage(2)
  y = M + 6
  pdf.setFont('Noto', 'bold').setFontSize(14).setTextColor(0).text('Índice', M, y)
  y += 10
  let hoja = 2
  for (const e of indice) {
    const d = destinos.get(e.texto.startsWith('Página ') ? `${e.pagina}:pag` : `${e.pagina}:${e.i}`) || destinos.get(`${e.pagina}:pag`)
    if (!d) continue
    if (y > fin - 2) { hoja++; pdf.setPage(hoja); y = M + 6 }
    const sang = (e.nivel - 1) * 4
    pdf.setFont('Noto', e.nivel === 1 ? 'bold' : 'normal').setFontSize(9.5).setTextColor(0)
    const num = String(d.pag)
    const max = ancho - sang - pdf.getTextWidth(num) - 4
    let txt = e.texto
    if (pdf.getTextWidth(txt) > max) { while (txt.length > 4 && pdf.getTextWidth(txt + '…') > max) txt = txt.slice(0, -1); txt += '…' }
    pdf.textWithLink(txt, M + sang, y, { pageNumber: d.pag, top: d.y })
    pdf.setTextColor(120).text(num, W - M, y, { align: 'right' })
    pdf.link(M, y - 4, ancho, 5.5, { pageNumber: d.pag, top: d.y })
    y += porLineaIndice
    pdf.outline.add(null, e.texto.slice(0, 90), { pageNumber: d.pag })
  }

  // Pie con número de página
  const total = pdf.getNumberOfPages()
  for (let i = 2; i <= total; i++) {
    pdf.setPage(i)
    pdf.setFont('Noto', 'normal').setFontSize(7.5).setTextColor(140)
    pdf.text(`${i} / ${total}`, W / 2, H - 8, { align: 'center' })
    if (i > 1 + paginasIndice) pdf.text(titulo.slice(0, 70), M, 8)
  }
  return new Uint8Array(pdf.output('arraybuffer'))
}

// ------------------------------------------------------------------ guardar, abrir y compartir
/** Guarda el archivo. En Android, en Descargas/Puente Cientifico; en la web, como descarga del navegador. */
export async function guardarArchivo({ nombre, tipo, bytes }) {
  if (nativo()) {
    const r = await Archivos.guardar({ nombre, tipo, datos: aBase64(bytes) })
    return { ...r, nombre, tipo }
  }
  const url = URL.createObjectURL(new Blob([bytes], { type: tipo }))
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre })
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
  return { nombre, tipo, web: true }
}

export const abrirArchivo = (g) => Archivos.abrir({ ruta: g.ruta, tipo: g.tipo })
export const compartirArchivo = (g) => Archivos.compartir({ ruta: g.ruta, tipo: g.tipo, nombre: g.nombre })

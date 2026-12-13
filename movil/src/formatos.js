import { unzipSync, strFromU8 } from 'fflate'

const ext = (nombre) => String(nombre || '').toLowerCase().split('.').pop()
const limpio = (html) => String(html || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/\s+/g, ' ').trim()
const parrafos = (texto) => String(texto || '').split(/\n{2,}|(?<=[.!?])\s{2,}/).map((x) => x.trim()).filter((x) => x.length > 1)

export function esFormatoLectura(nombre) { return /\.(pdf|epub|mobi|fb2|cbz|xps|oxps)$/i.test(nombre || '') }
export function datosLibro(bytes, nombre) {
  const formato = ext(nombre)
  if (formato === 'epub') {
    const z = unzipSync(new Uint8Array(bytes)); const nombres = Object.keys(z)
    const portadaNombre = nombres.find((n) => /cover|portada/i.test(n) && /\.(jpe?g|png|webp)$/i.test(n)) || nombres.find((n) => /\.(jpe?g|png|webp)$/i.test(n))
    const portada = portadaNombre ? `data:${/\.png$/i.test(portadaNombre) ? 'image/png' : /\.webp$/i.test(portadaNombre) ? 'image/webp' : 'image/jpeg'};base64,${bytes64(z[portadaNombre])}` : ''
    const paginas = Object.values(z).filter((b, i) => nombres[i].match(/\.(xhtml|html?)$/i)).map((b) => parrafos(limpio(strFromU8(b)))).filter((p) => p.length)
    if (!paginas.length) throw new Error('El EPUB no contiene texto legible.')
    return { titulo: String(nombre).replace(/\.epub$/i, ''), autores: '', paginas: paginas.length, formato, textos: paginas, portada }
  }
  if (formato === 'fb2') {
    const texto = new TextDecoder().decode(bytes).replace(/<[^>]+>/g, '\n'); const ps = parrafos(texto); const paginas = ps.reduce((a, p, i) => { (a[Math.floor(i / 12)] ||= []).push(p); return a }, [])
    return { titulo: String(nombre).replace(/\.fb2$/i, ''), autores: '', paginas: paginas.length || 1, formato, textos: paginas.length ? paginas : [['Sin texto legible']] }
  }
  if (formato === 'mobi') return { titulo: String(nombre).replace(/\.mobi$/i, ''), autores: '', paginas: 1, formato, textos: [['Este archivo MOBI se guardó en la biblioteca. Para traducirlo, conviértelo a EPUB o PDF.']] }
  throw new Error(`El formato ${formato.toUpperCase()} se conserva, pero todavía no tiene lector interno.`)
}
function bytes64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s) }
export function abrirLibro(doc) {
  const paginas = Array.isArray(doc?.textos) ? doc.textos : []
  if (!paginas.length) throw new Error('El libro no tiene texto guardado para mostrar. Vuelve a importarlo desde la biblioteca.')
  return {
    numPages: paginas.length,
    destroy: async () => {},
    getPage: async (n) => {
      const texto = paginas[n - 1]
      if (!Array.isArray(texto)) throw new Error(`No se pudo leer la página ${n} del libro.`)
      // `textoPagina()` consumes the same text-item shape as PDF.js.
      return { getTextContent: async () => ({ items: texto.map((str, i) => ({ str: String(str || ''), transform: [1, 0, 0, 10, 0, (texto.length - i) * 12], height: 10, hasEOL: true })) }) }
    },
  }
}

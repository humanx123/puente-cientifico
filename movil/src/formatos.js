import { unzipSync, strFromU8 } from 'fflate'

const ext = (nombre) => String(nombre || '').toLowerCase().split('.').pop()
const limpio = (html) => String(html || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/\s+/g, ' ').trim()
const parrafos = (texto) => String(texto || '').split(/\n{2,}|(?<=[.!?])\s{2,}/).map((x) => x.trim()).filter((x) => x.length > 1)

export function esFormatoLectura(nombre) { return /\.(pdf|epub|mobi|fb2|cbz|xps|oxps)$/i.test(nombre || '') }
export function datosLibro(bytes, nombre) {
  const formato = ext(nombre)
  if (formato === 'epub') {
    const z = unzipSync(new Uint8Array(bytes)); const paginas = Object.values(z).filter((b, i) => Object.keys(z)[i].match(/\.(xhtml|html?)$/i)).map((b) => parrafos(limpio(strFromU8(b)))).filter((p) => p.length)
    if (!paginas.length) throw new Error('El EPUB no contiene texto legible.')
    return { titulo: String(nombre).replace(/\.epub$/i, ''), autores: '', paginas: paginas.length, formato, textos: paginas }
  }
  if (formato === 'fb2') {
    const texto = new TextDecoder().decode(bytes).replace(/<[^>]+>/g, '\n'); const ps = parrafos(texto); const paginas = ps.reduce((a, p, i) => { (a[Math.floor(i / 12)] ||= []).push(p); return a }, [])
    return { titulo: String(nombre).replace(/\.fb2$/i, ''), autores: '', paginas: paginas.length || 1, formato, textos: paginas.length ? paginas : [['Sin texto legible']] }
  }
  if (formato === 'mobi') return { titulo: String(nombre).replace(/\.mobi$/i, ''), autores: '', paginas: 1, formato, textos: [['Este archivo MOBI se guardó en la biblioteca. Para traducirlo, conviértelo a EPUB o PDF.']] }
  throw new Error(`El formato ${formato.toUpperCase()} se conserva, pero todavía no tiene lector interno.`)
}
export function abrirLibro(doc) { return { numPages: doc.textos.length || 1, destroy: async () => {}, getPage: async (n) => ({ getTextContent: async () => ({ items: (doc.textos[n - 1] || []).map((str) => ({ str })) }) }) } }

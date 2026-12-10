// Búsqueda de literatura en OpenAlex (abierta, sin cuenta) y descarga de PDF de acceso abierto.
import { CapacitorHttp, Capacitor } from '@capacitor/core'

const OPENALEX = 'https://api.openalex.org/works'

export function resumenDe(indice) {
  if (!indice) return ''
  const pal = []
  for (const [w, pos] of Object.entries(indice)) for (const p of pos) pal[p] = w
  return pal.filter(Boolean).join(' ')
}

export async function buscarObras(consulta, { soloAbiertos = false, desde = '', pagina = 1 } = {}) {
  const filtros = []
  if (soloAbiertos) filtros.push('is_oa:true')
  if (desde) filtros.push(`from_publication_date:${desde}-01-01`)
  const q = new URLSearchParams({ search: consulta, per_page: '20', page: String(pagina) })
  if (filtros.length) q.set('filter', filtros.join(','))
  const r = await fetch(`${OPENALEX}?${q}`)
  if (!r.ok) throw new Error(`OpenAlex respondió ${r.status}.`)
  const j = await r.json()
  return {
    total: j.meta?.count || 0,
    obras: (j.results || []).map((w) => ({
      id: w.id,
      titulo: w.display_name || w.title || '(sin título)',
      autores: (w.authorships || []).slice(0, 6).map((a) => a.author?.display_name).filter(Boolean).join(', ') + ((w.authorships || []).length > 6 ? ' y otros' : ''),
      anio: w.publication_year,
      revista: w.primary_location?.source?.display_name || '',
      doi: w.doi ? w.doi.replace('https://doi.org/', '') : '',
      citas: w.cited_by_count || 0,
      abierto: !!w.open_access?.is_oa,
      pdf: w.best_oa_location?.pdf_url || w.primary_location?.pdf_url || '',
      enlace: w.best_oa_location?.landing_page_url || w.doi || w.id,
      resumen: resumenDe(w.abstract_inverted_index),
    })),
  }
}

function base64ABytes(b64) {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out.buffer
}

const esPdf = (buf) => {
  const v = new Uint8Array(buf, 0, Math.min(1024, buf.byteLength))
  for (let i = 0; i < v.length - 4; i++) if (v[i] === 0x25 && v[i + 1] === 0x50 && v[i + 2] === 0x44 && v[i + 3] === 0x46) return true // %PDF
  return false
}

/** Descarga un PDF. En el APK usa HTTP nativo (sin CORS); en la web depende de que el sitio lo permita. */
export async function descargarPdf(url) {
  let buf
  if (Capacitor.isNativePlatform()) {
    const r = await CapacitorHttp.get({ url, responseType: 'arraybuffer', connectTimeout: 20000, readTimeout: 60000, headers: { Accept: 'application/pdf,*/*' } })
    if (r.status >= 400) throw new Error(`El sitio respondió ${r.status}.`)
    buf = typeof r.data === 'string' ? base64ABytes(r.data) : r.data
  } else {
    let r
    try { r = await fetch(url) } catch { throw new Error('El sitio no deja descargar el PDF desde el navegador. Ábrelo, guárdalo e impórtalo, o usa la app Android.') }
    if (!r.ok) throw new Error(`El sitio respondió ${r.status}.`)
    buf = await r.arrayBuffer()
  }
  if (!buf || !esPdf(buf)) throw new Error('El enlace no devolvió un PDF (quizá pide verificación). Ábrelo en el navegador.')
  return buf
}

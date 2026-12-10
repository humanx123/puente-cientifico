// Descarga directa por lote (como la pestaña «Directa» de escritorio, al estilo SciHubEVA):
// cada línea es un DOI, PMID, URL (de artículo o de PDF) o un título. Rangos «{1-10}» generan una consulta por número.
// Orden: copias de acceso abierto (OpenAlex, Europe PMC, la página de la revista) y luego Sci-Hub.
import { ajustesLibros } from './libros.js'
import { esPdf, nativo, pedir } from './red.js'

export function expandir(texto) {
  const salida = []
  for (const l of String(texto || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean)) {
    const m = l.match(/\{(\d+)-(\d+)\}/)
    if (!m) { salida.push(l); continue }
    const [desde, hasta] = [m[1], m[2]]
    if (Number(hasta) < Number(desde)) throw new Error(`Rango al revés en «${l}».`)
    if (Number(hasta) - Number(desde) > 500) throw new Error('El rango es demasiado grande (máximo 500).')
    for (let i = Number(desde); i <= Number(hasta); i++) salida.push(l.replace(m[0], desde.length === hasta.length ? String(i).padStart(desde.length, '0') : String(i)))
  }
  if (salida.length > 500) throw new Error('Máximo 500 consultas por lote.')
  return salida
}

export function normalizarDoi(v) {
  let s = String(v || '').trim()
  if (/^doi:/i.test(s)) s = s.slice(4).trim()
  const m = s.match(/^https?:\/\/(?:dx\.|www\.)?doi\.org\/(.+)$/i)
  if (m) s = decodeURIComponent(m[1])
  return /^10\.\d{4,9}\/\S+$/.test(s) ? s : ''
}

export function tipoConsulta(q) {
  if (/^https?:\/\//i.test(q)) return normalizarDoi(q) ? 'doi' : /\.pdf$/i.test(q.split(/[?#]/)[0]) ? 'pdf' : 'url'
  if (/^\d{1,9}$/.test(q)) return 'pmid'
  if (normalizarDoi(q)) return 'doi'
  return 'texto'
}

async function jsonAbierto(url) {
  try { const r = await pedir(url, { tor: false, tiempo: 20000, cabeceras: { Accept: 'application/json' } }); return r.status === 200 ? JSON.parse(r.texto) : null } catch { return null }
}

/** Metadatos y PDF abiertos por DOI (OpenAlex y Europe PMC). */
async function abiertosPorDoi(doi) {
  const out = { meta: null, urls: [], paginas: [] }
  const w = await jsonAbierto(`https://api.openalex.org/works/doi:${encodeURIComponent(doi)}`)
  if (w) {
    for (const l of [w.best_oa_location, ...(w.locations || [])]) if (l?.is_oa && l.landing_page_url && !out.paginas.includes(l.landing_page_url)) out.paginas.push(l.landing_page_url)
    out.meta = { titulo: w.display_name || '', autores: (w.authorships || []).slice(0, 6).map((a) => a.author?.display_name).filter(Boolean).join(', '), anio: w.publication_year || '', doi }
    for (const l of [w.best_oa_location, w.primary_location, ...(w.locations || [])]) if (l?.pdf_url) out.urls.push([l.pdf_url, `acceso abierto (${l.source?.display_name || 'OpenAlex'})`])
  }
  const e = await jsonAbierto(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=DOI:%22${encodeURIComponent(doi)}%22&format=json&resultType=lite`)
  const pmcid = e?.resultList?.result?.find((x) => x.pmcid)?.pmcid
  if (pmcid) out.urls.push([`https://europepmc.org/backend/ptpmcrender.fcgi?accid=${pmcid}&blobtype=pdf`, 'Europe PMC'])
  return out
}

async function doiDePmid(pmid) {
  const j = await jsonAbierto(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:${pmid}%20AND%20SRC:MED&format=json&resultType=lite`)
  return j?.resultList?.result?.[0]?.doi || ''
}

async function doiDeTitulo(t) {
  const j = await jsonAbierto(`https://api.crossref.org/works?rows=1&query.bibliographic=${encodeURIComponent(t)}&select=DOI,title`)
  return j?.message?.items?.[0]?.DOI || ''
}

/** Enlaces de PDF dentro de una página (Sci-Hub o revista): embed/iframe/object, meta citation_pdf_url, location.href. */
export function pdfsEnPagina(html, base, pista = '') {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const out = []
  doc.querySelectorAll('embed[src], iframe[src], object[data], #pdf[src]').forEach((e) => out.push(e.getAttribute('src') || e.getAttribute('data')))
  doc.querySelectorAll('meta[name="citation_pdf_url"]').forEach((m) => out.push(m.getAttribute('content')))
  for (const m of html.matchAll(/location\.href\s*=\s*['"]([^'"]+\.pdf[^'"]*)['"]/gi)) out.push(m[1])
  doc.querySelectorAll('a[href*=".pdf"]').forEach((a) => { const h = a.getAttribute('href'); if (pista && decodeURIComponent(h).toLowerCase().includes(pista.toLowerCase())) out.push(h) })
  // Botones de descarga de revistas: «Download PDF», type=printable, /pdf/, /epdf/…
  doc.querySelectorAll('a[href]').forEach((a) => {
    const h = a.getAttribute('href') || ''
    const t = (a.textContent || '').trim()
    if (/type=printable|\/(e?pdf|pdfdirect|pdfft)(\/|\?|$)|download.{0,20}pdf/i.test(h) || /^(download\s+)?(article\s+)?pdf/i.test(t)) out.push(h)
  })
  const limpias = []
  for (let u of out) {
    if (!u) continue
    u = u.trim()
    if (/\/(docs|static|assets|images|img)\//i.test(u)) continue
    if (/googletagmanager|doubleclick|google-analytics|youtube|facebook|twitter|about:blank/i.test(u)) continue
    try { u = new URL(u.startsWith('//') ? `https:${u}` : u, base).href.split('#')[0] } catch { continue }
    if (!limpias.includes(u)) limpias.push(u)
  }
  return limpias
}

async function bajarPdf(url, tor) {
  const r = await pedir(url, { binario: true, tor, tiempo: 60000, cabeceras: { Accept: 'application/pdf,*/*' } })
  if (r.status >= 400) throw new Error(`HTTP ${r.status}`)
  if (!esPdf(r.bytes)) throw new Error('no es un PDF (quizá pide verificación)')
  return r.bytes
}

async function sciHub(clave, alPaso) {
  const errores = []
  for (const espejo of ajustesLibros().scihub_espejos || []) {
    const base = espejo.replace(/\/+$/, '')
    const host = base.replace(/^https?:\/\//, '')
    alPaso?.(`Sci-Hub (${host})…`)
    try {
      const r = await pedir(`${base}/${clave}`, { tiempo: 40000 })
      if (r.status >= 400) { errores.push(`${host}: HTTP ${r.status}`); continue }
      if (/application\/pdf/i.test(r.tipo)) { const b = await bajarPdf(`${base}/${clave}`); return { bytes: b, via: `Sci-Hub (${host})` } }
      const urls = pdfsEnPagina(r.texto, r.url || base, clave.split('/').pop())
      if (!urls.length) { errores.push(`${host}: ${/not found|не найдена|no disponible|article not available/i.test(r.texto) ? 'no lo tiene' : 'sin PDF en la página'}`); continue }
      for (const u of urls) {
        try { return { bytes: await bajarPdf(u), via: `Sci-Hub (${host})` } } catch (e) { errores.push(`${host}: ${e.message}`) }
      }
    } catch (e) { errores.push(`${host}: ${e.message}`) }
  }
  throw new Error(`Sci-Hub: ${errores.slice(0, 4).join('; ') || 'sin espejos configurados'}`)
}

/**
 * resolver(consulta, { fuente: auto|abierto|scihub, alPaso }) → { bytes, via, meta }
 */
export async function resolver(consulta, { fuente = 'auto', alPaso } = {}) {
  const tipo = tipoConsulta(consulta)
  let doi = tipo === 'doi' ? normalizarDoi(consulta) : ''
  let meta = null
  const errores = []
  if (tipo === 'pdf') {
    alPaso?.('Descargando el PDF…')
    return { bytes: await bajarPdf(consulta), via: new URL(consulta).hostname, meta: null }
  }
  if (tipo === 'pmid') { alPaso?.('Buscando el DOI del PMID…'); doi = await doiDePmid(consulta) }
  if (tipo === 'texto') { alPaso?.('Buscando el DOI por título (Crossref)…'); doi = await doiDeTitulo(consulta); if (!doi) throw new Error('No encontré un DOI para ese título.') }

  if (fuente !== 'scihub' && doi) {
    alPaso?.('Buscando copia de acceso abierto…')
    const ab = await abiertosPorDoi(doi)
    meta = ab.meta
    for (const [u, via] of ab.urls) {
      try { return { bytes: await bajarPdf(u, false), via, meta } } catch (e) { errores.push(`${via}: ${e.message}`) }
    }
    if (nativo()) {
      alPaso?.('Revisando la página de la revista…')
      const probadas = new Set(ab.urls.map(([u]) => u))
      for (const pag of [`https://doi.org/${doi}`, ...ab.paginas].slice(0, 4)) {
        try {
          const r = await pedir(pag, { tor: false, tiempo: 30000 })
          if (r.status >= 400) { errores.push(`revista: HTTP ${r.status}`); continue }
          for (const u of pdfsEnPagina(r.texto, r.url || pag).filter((u) => !probadas.has(u)).slice(0, 4)) {
            probadas.add(u)
            try { return { bytes: await bajarPdf(u, false), via: `página de la revista (${new URL(u).hostname})`, meta } } catch (e) { errores.push(`revista: ${e.message}`) }
          }
        } catch (e) { errores.push(`revista: ${e.message}`) }
      }
    }
    if (fuente === 'abierto') throw new Error(`Sin copia abierta descargable${errores.length ? ` (${errores.slice(0, 2).join('; ')})` : ''}.`)
  }
  if (fuente === 'abierto' && !doi) throw new Error('Sin DOI no hay copia abierta que buscar.')
  if (!nativo()) throw new Error('Sci-Hub solo funciona en la app Android (no permite consultas desde el navegador).')
  const clave = doi || consulta
  try {
    const r = await sciHub(clave, alPaso)
    return { ...r, meta }
  } catch (e) {
    throw new Error(errores.length ? `Sin copia abierta (${errores.slice(0, 2).join('; ')}). ${e.message}` : e.message)
  }
}

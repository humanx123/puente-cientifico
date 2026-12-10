// Búsqueda de literatura en varias fuentes abiertas (sin cuenta), con filtros comunes.
// Cada fuente traduce los filtros a su propia sintaxis y devuelve obras con la misma forma:
// { id, fuente, titulo, autores, anio, revista, doi, citas, abierto, pdf, enlace, resumen, tipo }
import { resumenDe } from './literatura.js'

const nativo = () => typeof window !== 'undefined' && !!window.Capacitor?.isNativePlatform?.()

export const TIPOS = { '': 'Cualquier tipo', articulo: 'Artículo', libro: 'Libro', capitulo: 'Capítulo', preprint: 'Preprint', tesis: 'Tesis' }

const limpiar = (s) => String(s || '').replace(/["\\()[\]{}:^~*?!/]/g, ' ').replace(/\s+/g, ' ').trim()
const autoresDe = (lista, max = 6) => {
  const a = (lista || []).filter(Boolean)
  return a.slice(0, max).join(', ') + (a.length > max ? ' y otros' : '')
}
const anioDe = (x) => { const m = String(x || '').match(/\b(1[5-9]\d\d|20\d\d)\b/); return m ? Number(m[1]) : null }
const sinEtiquetas = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const pmcPdf = (pmcid) => `https://europepmc.org/backend/ptpmcrender.fcgi?accid=${pmcid}&blobtype=pdf`

async function json(url, nombre, intento = 0) {
  let r
  try { r = await fetch(url, { headers: { Accept: 'application/json' } }) } catch { throw new Error(`${nombre}: no se pudo conectar.`) }
  if (r.status === 429 && intento < 2) { await new Promise((ok) => setTimeout(ok, 1500 * (intento + 1))); return json(url, nombre, intento + 1) }
  if (r.status === 429) throw new Error(`${nombre}: demasiadas consultas, espera un momento.`)
  if (!r.ok) throw new Error(`${nombre} respondió ${r.status}.`)
  return r.json()
}

// ------------------------------------------------------------------ fuentes

const openalex = {
  id: 'openalex', nombre: 'OpenAlex', desc: '250 M de obras de todas las áreas', tipos: ['articulo', 'libro', 'capitulo', 'preprint', 'tesis'],
  async buscar(f, sig = 1, por = 20) {
    const tipo = { articulo: 'article', libro: 'book', capitulo: 'book-chapter', preprint: 'preprint', tesis: 'dissertation' }[f.tipo]
    const fl = []
    if (f.titulo) fl.push(`title.search:${limpiar(f.titulo).replace(/,/g, ' ')}`)
    if (f.autor) fl.push(`raw_author_name.search:${limpiar(f.autor).replace(/,/g, ' ')}`)
    if (f.desde || f.hasta) fl.push(`publication_year:${f.desde || ''}-${f.hasta || ''}`)
    if (tipo) fl.push(`type:${tipo}`)
    if (f.soloPdf) fl.push('has_content.pdf:true')
    else if (f.soloAbiertos) fl.push('is_oa:true')
    const q = new URLSearchParams({ per_page: String(por), page: String(sig) })
    if (f.consulta) q.set('search', f.consulta)
    if (fl.length) q.set('filter', fl.join(','))
    const j = await json(`https://api.openalex.org/works?${q}`, 'OpenAlex')
    return {
      total: j.meta?.count || 0,
      siguiente: (j.results || []).length === por ? sig + 1 : null,
      obras: (j.results || []).map((w) => ({
        id: w.id, titulo: w.display_name || w.title || '(sin título)',
        autores: autoresDe((w.authorships || []).map((a) => a.author?.display_name)),
        anio: w.publication_year, revista: w.primary_location?.source?.display_name || '',
        doi: w.doi ? w.doi.replace('https://doi.org/', '') : '', citas: w.cited_by_count || 0,
        abierto: !!w.open_access?.is_oa, pdf: w.best_oa_location?.pdf_url || w.primary_location?.pdf_url || '',
        enlace: w.best_oa_location?.landing_page_url || w.doi || w.id, resumen: resumenDe(w.abstract_inverted_index),
        tipo: { article: 'articulo', book: 'libro', 'book-chapter': 'capitulo', preprint: 'preprint', dissertation: 'tesis' }[w.type] || w.type || '',
      })),
    }
  },
}

const crossref = {
  id: 'crossref', nombre: 'Crossref', desc: 'Registro de DOI de editoriales', tipos: ['articulo', 'libro', 'capitulo', 'preprint', 'tesis'],
  async buscar(f, sig = 0, por = 20) {
    const tipo = { articulo: 'journal-article', libro: 'book', capitulo: 'book-chapter', preprint: 'posted-content', tesis: 'dissertation' }[f.tipo]
    const q = new URLSearchParams({ rows: String(por), offset: String(sig || 0), select: 'DOI,title,author,issued,container-title,is-referenced-by-count,link,abstract,type,URL,license' })
    if (f.consulta) q.set('query', f.consulta)
    if (f.titulo) q.set('query.bibliographic', f.titulo)
    if (f.autor) q.set('query.author', f.autor)
    const fl = []
    if (f.desde) fl.push(`from-pub-date:${f.desde}`)
    if (f.hasta) fl.push(`until-pub-date:${f.hasta}-12-31`)
    if (tipo) fl.push(`type:${tipo}`)
    if (f.soloPdf || f.soloAbiertos) fl.push('has-license:true')
    if (fl.length) q.set('filter', fl.join(','))
    const j = await json(`https://api.crossref.org/works?${q}`, 'Crossref')
    const items = j.message?.items || []
    return {
      total: j.message?.['total-results'] || 0,
      siguiente: items.length === por ? (sig || 0) + por : null,
      obras: items.map((w) => {
        const cc = (w.license || []).some((l) => /creativecommons/i.test(l.URL || ''))
        const pdf = (w.link || []).find((l) => /pdf/i.test(l['content-type'] || '') && l['intended-application'] !== 'text-mining')?.URL || (w.link || []).find((l) => /pdf/i.test(l['content-type'] || ''))?.URL || ''
        return {
          id: `crossref:${w.DOI}`, titulo: sinEtiquetas((w.title || [])[0]) || '(sin título)',
          autores: autoresDe((w.author || []).map((a) => [a.given, a.family].filter(Boolean).join(' ') || a.name)),
          anio: w.issued?.['date-parts']?.[0]?.[0] || null, revista: (w['container-title'] || [])[0] || '',
          doi: w.DOI || '', citas: w['is-referenced-by-count'] || 0, abierto: cc, pdf: cc ? pdf : '',
          enlace: w.URL || (w.DOI ? `https://doi.org/${w.DOI}` : ''), resumen: sinEtiquetas(w.abstract),
          tipo: { 'journal-article': 'articulo', book: 'libro', monograph: 'libro', 'book-chapter': 'capitulo', 'posted-content': 'preprint', dissertation: 'tesis' }[w.type] || w.type || '',
        }
      }),
    }
  },
}

const europepmc = {
  id: 'europepmc', nombre: 'Europe PMC', desc: 'Biomedicina y ciencias de la vida, con texto completo', tipos: ['articulo', 'libro', 'preprint', 'tesis'],
  async buscar(f, sig = '*', por = 20) {
    const p = []
    if (f.consulta) p.push(`(${limpiar(f.consulta)})`)
    if (f.titulo) p.push(`TITLE:"${limpiar(f.titulo)}"`)
    if (f.autor) p.push(`AUTH:"${limpiar(f.autor)}"`)
    if (f.desde || f.hasta) p.push(`PUB_YEAR:[${f.desde || 1800} TO ${f.hasta || 2100}]`)
    const src = { articulo: '(SRC:MED OR SRC:PMC)', libro: 'SRC:NBK', preprint: 'SRC:PPR', tesis: 'SRC:ETH' }[f.tipo]
    if (src) p.push(src)
    if (f.soloPdf) p.push('HAS_PDF:Y AND OPEN_ACCESS:Y')
    else if (f.soloAbiertos) p.push('OPEN_ACCESS:Y')
    const q = new URLSearchParams({ query: p.join(' AND '), format: 'json', resultType: 'core', pageSize: String(por), cursorMark: sig || '*' })
    const j = await json(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?${q}`, 'Europe PMC')
    const items = j.resultList?.result || []
    return {
      total: j.hitCount || 0,
      siguiente: items.length === por && j.nextCursorMark && j.nextCursorMark !== sig ? j.nextCursorMark : null,
      obras: items.map((w) => {
        const oa = w.isOpenAccess === 'Y'
        const urls = w.fullTextUrlList?.fullTextUrl || []
        const pdf = (oa && w.pmcid ? pmcPdf(w.pmcid) : '') || urls.find((u) => u.documentStyle === 'pdf' && /open|free/i.test(u.availability || ''))?.url || ''
        return {
          id: `epmc:${w.source}:${w.id}`, titulo: sinEtiquetas(w.title) || '(sin título)',
          autores: autoresDe((w.authorString || '').split(/,\s*/).map((x) => x.replace(/\.$/, ''))),
          anio: Number(w.pubYear) || null, revista: w.journalInfo?.journal?.title || w.bookOrReportDetails?.publisher || '',
          doi: w.doi || '', citas: w.citedByCount || 0, abierto: oa, pdf,
          enlace: w.doi ? `https://doi.org/${w.doi}` : `https://europepmc.org/article/${w.source}/${w.id}`, resumen: sinEtiquetas(w.abstractText),
          tipo: w.source === 'PPR' ? 'preprint' : w.source === 'ETH' ? 'tesis' : w.source === 'NBK' ? 'libro' : 'articulo',
        }
      }),
    }
  },
}

const pubmed = {
  id: 'pubmed', nombre: 'PubMed', desc: 'Medicina (NLM/NIH)', tipos: ['articulo', 'libro', 'preprint'],
  async buscar(f, sig = 0, por = 20) {
    const p = []
    if (f.consulta) p.push(`(${f.consulta})`)
    if (f.titulo) p.push(`(${limpiar(f.titulo)}[ti])`)
    if (f.autor) p.push(`(${limpiar(f.autor)}[au])`)
    if (f.desde || f.hasta) p.push(`(${f.desde || 1800}:${f.hasta || 3000}[dp])`)
    const pt = { articulo: 'journal article[pt]', libro: 'books and documents[filter]', preprint: 'preprint[pt]' }[f.tipo]
    if (pt) p.push(`(${pt})`)
    if (f.soloPdf || f.soloAbiertos) p.push('(pubmed pmc[sb])')
    const base = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils'
    const s = await json(`${base}/esearch.fcgi?${new URLSearchParams({ db: 'pubmed', term: p.join(' AND '), retmode: 'json', retmax: String(por), retstart: String(sig || 0), sort: 'relevance' })}`, 'PubMed')
    const ids = s.esearchresult?.idlist || []
    const total = Number(s.esearchresult?.count || 0)
    if (!ids.length) return { total, siguiente: null, obras: [] }
    const d = await json(`${base}/esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(',')}`, 'PubMed')
    return {
      total,
      siguiente: ids.length === por ? (sig || 0) + por : null,
      obras: ids.map((id) => d.result?.[id]).filter(Boolean).map((w) => {
        const art = Object.fromEntries((w.articleids || []).map((a) => [a.idtype, a.value]))
        const pmc = art.pmc || art.pmcid?.replace(/^pmc-id:\s*|;.*$/g, '') || ''
        return {
          id: `pubmed:${w.uid}`, titulo: sinEtiquetas(w.title) || '(sin título)', autores: autoresDe((w.authors || []).map((a) => a.name)),
          anio: anioDe(w.pubdate), revista: w.fulljournalname || w.source || '', doi: art.doi || '', citas: 0,
          abierto: !!pmc, pdf: pmc ? pmcPdf(pmc) : '', enlace: `https://pubmed.ncbi.nlm.nih.gov/${w.uid}/`, resumen: '',
          tipo: (w.pubtype || []).some((t) => /preprint/i.test(t)) ? 'preprint' : w.booktitle ? 'libro' : 'articulo',
        }
      }),
    }
  },
}

const arxiv = {
  id: 'arxiv', nombre: 'arXiv', desc: 'Preprints de física, matemáticas, informática…', tipos: ['preprint'], soloApp: true,
  async buscar(f, sig = 0, por = 20) {
    const p = []
    if (f.consulta) p.push(...limpiar(f.consulta).split(' ').filter(Boolean).slice(0, 8).map((w) => `all:${w}`))
    if (f.titulo) p.push(...limpiar(f.titulo).split(' ').filter(Boolean).slice(0, 8).map((w) => `ti:${w}`))
    if (f.autor) p.push(`au:"${limpiar(f.autor)}"`)
    if (f.desde || f.hasta) p.push(`submittedDate:[${f.desde || 1991}01010000 TO ${f.hasta || 2100}12312359]`)
    const q = new URLSearchParams({ search_query: p.join(' AND '), start: String(sig || 0), max_results: String(por) })
    let r
    try { r = await fetch(`https://export.arxiv.org/api/query?${q}`) } catch { throw new Error('arXiv: no se pudo conectar.') }
    if (!r.ok) throw new Error(`arXiv respondió ${r.status}.`)
    const x = new DOMParser().parseFromString(await r.text(), 'application/xml')
    const tx = (n, sel) => n.getElementsByTagName(sel)[0]?.textContent?.trim() || ''
    const entradas = [...x.getElementsByTagName('entry')]
    const total = Number(tx(x, 'opensearch:totalResults') || x.getElementsByTagNameNS('*', 'totalResults')[0]?.textContent || 0)
    return {
      total,
      siguiente: entradas.length === por ? (sig || 0) + por : null,
      obras: entradas.map((e) => {
        const id = tx(e, 'id')
        const links = [...e.getElementsByTagName('link')]
        return {
          id: `arxiv:${id}`, titulo: tx(e, 'title').replace(/\s+/g, ' '), autores: autoresDe([...e.getElementsByTagName('author')].map((a) => tx(a, 'name'))),
          anio: anioDe(tx(e, 'published')), revista: 'arXiv', doi: tx(e, 'arxiv:doi') || e.getElementsByTagNameNS('*', 'doi')[0]?.textContent || '',
          citas: 0, abierto: true, pdf: links.find((l) => l.getAttribute('title') === 'pdf')?.getAttribute('href')?.replace(/^http:/, 'https:') || id.replace('/abs/', '/pdf/'),
          enlace: id.replace(/^http:/, 'https:'), resumen: tx(e, 'summary').replace(/\s+/g, ' '), tipo: 'preprint',
        }
      }),
    }
  },
}

const doaj = {
  id: 'doaj', nombre: 'DOAJ', desc: 'Revistas de acceso abierto revisadas por pares', tipos: ['articulo'],
  async buscar(f, sig = 1, por = 20) {
    const p = []
    if (f.consulta) p.push(`(${limpiar(f.consulta)})`)
    if (f.titulo) p.push(`bibjson.title:(${limpiar(f.titulo)})`)
    if (f.autor) p.push(`bibjson.author.name:(${limpiar(f.autor)})`)
    if (f.desde || f.hasta) p.push(`bibjson.year:[${f.desde || 1800} TO ${f.hasta || 2100}]`)
    const j = await json(`https://doaj.org/api/search/articles/${encodeURIComponent(p.join(' AND '))}?pageSize=${por}&page=${sig}`, 'DOAJ')
    const items = j.results || []
    return {
      total: j.total || 0,
      siguiente: items.length === por ? sig + 1 : null,
      obras: items.map((w) => {
        const b = w.bibjson || {}
        const doi = (b.identifier || []).find((i) => /doi/i.test(i.type))?.id || ''
        const link = (b.link || []).find((l) => l.type === 'fulltext')
        return {
          id: `doaj:${w.id}`, titulo: b.title || '(sin título)', autores: autoresDe((b.author || []).map((a) => a.name)),
          anio: Number(b.year) || null, revista: b.journal?.title || '', doi, citas: 0, abierto: true,
          pdf: link && /pdf/i.test(link.content_type || link.url || '') ? link.url : '',
          enlace: link?.url || (doi ? `https://doi.org/${doi}` : `https://doaj.org/article/${w.id}`), resumen: sinEtiquetas(b.abstract), tipo: 'articulo',
        }
      }),
    }
  },
}

const zenodo = {
  id: 'zenodo', nombre: 'Zenodo', desc: 'Repositorio abierto (CERN): artículos, tesis, libros', tipos: ['articulo', 'libro', 'capitulo', 'preprint', 'tesis'],
  async buscar(f, sig = 1, por = 20) {
    const p = []
    if (f.consulta) p.push(`(${limpiar(f.consulta)})`)
    if (f.titulo) p.push(`title:(${limpiar(f.titulo)})`)
    if (f.autor) p.push(`creators.name:(${limpiar(f.autor)})`)
    if (f.desde || f.hasta) p.push(`publication_date:[${f.desde || 1800}-01-01 TO ${f.hasta || 2100}-12-31]`)
    const q = new URLSearchParams({ q: p.join(' AND '), size: String(por), page: String(sig), type: 'publication' })
    if (f.tipo === 'articulo') q.set('subtype', 'article')
    const j = await json(`https://zenodo.org/api/records?${q}`, 'Zenodo')
    const items = j.hits?.hits || []
    const tipoDe = { article: 'articulo', thesis: 'tesis', preprint: 'preprint', book: 'libro', section: 'capitulo', conferencepaper: 'articulo' }
    return {
      total: j.hits?.total || 0,
      siguiente: items.length === por ? sig + 1 : null,
      obras: items.map((w) => {
        const m = w.metadata || {}
        const pdf = (w.files || []).find((x) => /\.pdf$/i.test(x.key || ''))
        return {
          id: `zenodo:${w.id}`, titulo: m.title || '(sin título)', autores: autoresDe((m.creators || []).map((a) => a.name)),
          anio: anioDe(m.publication_date), revista: m.journal?.title || 'Zenodo', doi: m.doi || w.doi || '', citas: 0,
          abierto: m.access_right === 'open', pdf: m.access_right === 'open' && pdf ? pdf.links?.self || '' : '',
          enlace: w.links?.self_html || w.links?.html || `https://zenodo.org/records/${w.id}`, resumen: sinEtiquetas(m.description).slice(0, 2500),
          tipo: tipoDe[m.resource_type?.subtype] || 'articulo',
        }
      }),
    }
  },
}

const openlibrary = {
  id: 'openlibrary', nombre: 'Open Library', desc: 'Libros (Internet Archive), algunos descargables', tipos: ['libro'],
  async buscar(f, sig = 1, por = 20) {
    const q = new URLSearchParams({ limit: String(por), page: String(sig), fields: 'key,title,author_name,first_publish_year,ebook_access,ia,publisher,subtitle' })
    const extra = []
    if (f.consulta) extra.push(limpiar(f.consulta))
    if (f.desde || f.hasta) extra.push(`first_publish_year:[${f.desde || 1000} TO ${f.hasta || 2100}]`)
    if (f.soloPdf || f.soloAbiertos) extra.push('ebook_access:public')
    if (extra.length) q.set('q', extra.join(' AND '))
    if (f.titulo) q.set('title', f.titulo)
    if (f.autor) q.set('author', f.autor)
    const j = await json(`https://openlibrary.org/search.json?${q}`, 'Open Library')
    const docs = j.docs || []
    return {
      total: j.numFound || 0,
      siguiente: docs.length === por ? sig + 1 : null,
      obras: docs.map((w) => {
        const ia = (w.ia || [])[0]
        const libre = w.ebook_access === 'public' && ia
        return {
          id: `ol:${w.key}`, titulo: [w.title, w.subtitle].filter(Boolean).join(': '), autores: autoresDe(w.author_name),
          anio: w.first_publish_year || null, revista: (w.publisher || [])[0] || '', doi: '', citas: 0, abierto: !!libre,
          pdf: libre ? `https://archive.org/download/${ia}/${ia}.pdf` : '', enlace: `https://openlibrary.org${w.key}`, resumen: '', tipo: 'libro',
        }
      }),
    }
  },
}

export const FUENTES = [openalex, crossref, europepmc, pubmed, arxiv, doaj, zenodo, openlibrary]
export const fuente = (id) => FUENTES.find((f) => f.id === id)

/** ¿Puede usarse esta fuente aquí? (arXiv no permite consultas desde páginas web: solo en la app). */
export const disponible = (f) => !f.soloApp || nativo()

const normTitulo = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '').slice(0, 80)
const claveDe = (o) => (o.doi ? `doi:${o.doi.toLowerCase()}` : `t:${normTitulo(o.titulo)}:${o.anio || ''}`)

/** Une resultados de varias fuentes quitando duplicados (por DOI o título) y combinando lo mejor de cada uno. */
export function fusionar(listas) {
  const vistos = new Map()
  const out = []
  const max = Math.max(0, ...listas.map((l) => l.length))
  for (let i = 0; i < max; i++) { // intercalado: respeta la relevancia de cada fuente
    for (const l of listas) {
      const o = l[i]
      if (!o) continue
      const k = claveDe(o)
      const prev = vistos.get(k)
      if (prev) {
        prev.fuentes = [...new Set([...prev.fuentes, o.fuente])]
        if (!prev.pdf && o.pdf) prev.pdf = o.pdf
        if (!prev.resumen && o.resumen) prev.resumen = o.resumen
        if (!prev.doi && o.doi) prev.doi = o.doi
        prev.citas = Math.max(prev.citas || 0, o.citas || 0)
        prev.abierto = prev.abierto || o.abierto
        continue
      }
      const n = { ...o, fuentes: [o.fuente] }
      vistos.set(k, n)
      out.push(n)
    }
  }
  return out
}

export function ordenar(obras, criterio) {
  if (criterio === 'recientes') return [...obras].sort((a, b) => (b.anio || 0) - (a.anio || 0))
  if (criterio === 'citas') return [...obras].sort((a, b) => (b.citas || 0) - (a.citas || 0))
  return obras
}

/** Filtros que algunas fuentes no saben aplicar: se aplican aquí sobre los resultados. */
function cumple(o, f) {
  if (f.soloPdf && !o.pdf) return false
  if (f.soloAbiertos && !o.abierto) return false
  if (f.tipo && o.tipo && o.tipo !== f.tipo) return false
  if (f.desde && o.anio && o.anio < Number(f.desde)) return false
  if (f.hasta && o.anio && o.anio > Number(f.hasta)) return false
  return true
}

/**
 * Busca en las fuentes elegidas en paralelo.
 * `estado` (opcional) es el resultado anterior: si se pasa, pide la página siguiente de cada fuente.
 * Devuelve { obras, porFuente: { id: { total, n, error, siguiente, omitida } } }.
 */
export async function buscarEn(ids, filtros, estado = null) {
  const f = { ...filtros, consulta: String(filtros.consulta || '').trim(), titulo: String(filtros.titulo || '').trim(), autor: String(filtros.autor || '').trim() }
  if (!f.consulta && !f.titulo && !f.autor) throw new Error('Escribe un tema, un título o un autor.')
  const elegidas = (ids?.length ? ids : FUENTES.map((x) => x.id)).map(fuente).filter(Boolean)
  const por = elegidas.length > 3 ? 10 : 20
  const porFuente = {}
  const listas = await Promise.all(elegidas.map(async (src) => {
    const previo = estado?.porFuente?.[src.id]
    if (estado && (!previo || previo.siguiente == null)) { porFuente[src.id] = { ...(previo || {}), agotada: true }; return [] }
    if (!disponible(src)) { porFuente[src.id] = { omitida: 'solo en la app Android' }; return [] }
    if (f.tipo && !src.tipos.includes(f.tipo)) { porFuente[src.id] = { omitida: `no tiene ${TIPOS[f.tipo].toLowerCase()}s` }; return [] }
    try {
      const r = await src.buscar(f, previo?.siguiente ?? undefined, por)
      const obras = r.obras.map((o) => ({ ...o, fuente: src.id })).filter((o) => cumple(o, f))
      porFuente[src.id] = { total: r.total, n: (previo?.n || 0) + obras.length, siguiente: r.siguiente }
      return obras
    } catch (e) {
      porFuente[src.id] = { error: e.message }
      return []
    }
  }))
  return { obras: fusionar(listas), porFuente, quedan: Object.values(porFuente).some((x) => x.siguiente != null) }
}

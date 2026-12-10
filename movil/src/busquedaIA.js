// Búsqueda con IA: el modelo convierte una pregunta en lenguaje natural en filtros de búsqueda,
// se consultan las fuentes, y el modelo ordena los resultados por pertinencia y escribe una síntesis.
import { conversar, leerJson, IDIOMAS } from './motor.js'
import { FUENTES, TIPOS, buscarEn, disponible } from './fuentes.js'

const anioValido = (x) => { const n = Number(x); return Number.isInteger(n) && n > 1500 && n < 2200 ? n : '' }

export function promptPlan(pregunta, hoy = new Date().getFullYear()) {
  const fuentes = FUENTES.filter(disponible).map((f) => `${f.id} (${f.desc}; tipos: ${f.tipos.join(', ')})`).join('\n')
  return [
    { role: 'system', content: 'Eres un bibliotecario científico experto en estrategias de búsqueda. Respondes solo con JSON válido, sin texto adicional.' },
    { role: 'user', content: `Convierte la petición del usuario en una búsqueda bibliográfica.
Año actual: ${hoy}.
Fuentes disponibles:
${fuentes}

Devuelve este JSON:
{"consulta": "palabras clave EN INGLÉS (3-8 términos, sin operadores)",
 "alternativas": ["hasta 2 consultas alternativas en inglés con sinónimos"],
 "titulo": "solo si el usuario busca un título concreto, si no \\"\\"",
 "autor": "apellido del autor si lo menciona, si no \\"\\"",
 "desde": año o null, "hasta": año o null,
 "tipo": uno de ${Object.keys(TIPOS).filter(Boolean).map((t) => `"${t}"`).join(', ')} o "",
 "soloPdf": true si pide textos descargables o gratis,
 "fuentes": [ids de las fuentes más adecuadas, 2 a 5],
 "explicacion": "una frase en español sobre la estrategia"}

Petición: ${pregunta}` },
  ]
}

/** Normaliza el plan del modelo para que siempre sea utilizable. */
export function leerPlan(texto, pregunta) {
  const j = leerJson(texto) || {}
  const validas = FUENTES.filter(disponible).map((f) => f.id)
  let fuentes = (Array.isArray(j.fuentes) ? j.fuentes : []).map((x) => String(x).toLowerCase().replace(/[^a-z]/g, '')).filter((x) => validas.includes(x))
  if (!fuentes.length) fuentes = ['openalex', 'crossref', 'europepmc'].filter((x) => validas.includes(x))
  const tipo = Object.keys(TIPOS).includes(j.tipo) ? j.tipo : ''
  let desde = anioValido(j.desde), hasta = anioValido(j.hasta)
  if (desde && hasta && desde > hasta) [desde, hasta] = [hasta, desde]
  return {
    consulta: String(j.consulta || '').trim() || String(pregunta).trim(),
    alternativas: (Array.isArray(j.alternativas) ? j.alternativas : []).map(String).filter(Boolean).slice(0, 2),
    titulo: String(j.titulo || '').trim(), autor: String(j.autor || '').trim(),
    desde, hasta, tipo, soloPdf: j.soloPdf === true, fuentes,
    explicacion: String(j.explicacion || '').trim(),
  }
}

export function promptOrden(pregunta, obras, idioma = 'es') {
  const lista = obras.map((o, i) => `[${i + 1}] ${o.titulo} (${o.anio || 's/f'}; ${o.tipo || ''}; ${o.revista || ''}; ${o.citas || 0} citas)${o.resumen ? `\n    ${o.resumen.slice(0, 350)}` : ''}`).join('\n')
  return [
    { role: 'system', content: 'Eres un investigador que evalúa la pertinencia de publicaciones científicas. Respondes solo con JSON válido.' },
    { role: 'user', content: `Pregunta del usuario: ${pregunta}

Resultados encontrados:
${lista}

Elige los más pertinentes para la pregunta (máximo 12), de más a menos pertinente, y escribe una síntesis breve en ${IDIOMAS[idioma] || 'español'} de lo que dicen, citando los números entre corchetes.
JSON: {"sintesis": "3-6 frases", "orden": [{"n": número, "motivo": "por qué es útil, máx. 15 palabras"}]}` },
  ]
}

export function leerOrden(texto, n) {
  const j = leerJson(texto) || {}
  const vistos = new Set()
  const orden = (Array.isArray(j.orden) ? j.orden : [])
    .map((x) => (typeof x === 'number' ? { n: x } : x))
    .map((x) => ({ n: Number(x?.n) - 1, motivo: String(x?.motivo || '').trim() }))
    .filter((x) => Number.isInteger(x.n) && x.n >= 0 && x.n < n && !vistos.has(x.n) && vistos.add(x.n))
  return { sintesis: String(j.sintesis || '').trim(), orden }
}

/** La síntesis cita «[5, 7]» según la lista enviada al modelo; se cambian por la posición que se muestra. */
export function renumerar(texto, orden) {
  const pos = new Map(orden.map((x, i) => [x.n + 1, i + 1]))
  return String(texto || '').replace(/\[(\s*\d+\s*(?:[,;–-]\s*\d+\s*)*)\]/g, (_, grupo) => {
    const nums = grupo.split(/[,;–-]/).map((x) => pos.get(Number(x.trim()))).filter(Boolean)
    return nums.length ? `[${[...new Set(nums)].sort((a, b) => a - b).join(', ')}]` : ''
  }).replace(/\s+([.,;])/g, '$1').replace(/\s{2,}/g, ' ').trim()
}

/**
 * Búsqueda completa con IA. `alPaso(texto)` informa del avance.
 * Devuelve { plan, obras (ordenadas, con `motivo`), resto, sintesis, porFuente }.
 */
export async function buscarConIA(cfg, pregunta, { fuentesForzadas = null, alPaso = () => {}, signal, alAvisar } = {}) {
  alPaso('Interpretando la pregunta…')
  const plan = leerPlan(await conversar(cfg, promptPlan(pregunta), { signal, temperatura: 0.1, alAvisar }), pregunta)
  if (fuentesForzadas?.length) plan.fuentes = fuentesForzadas
  alPaso(`Buscando en ${plan.fuentes.length} fuentes…`)
  const filtros = { titulo: plan.titulo, autor: plan.autor, desde: plan.desde, hasta: plan.hasta, tipo: plan.tipo, soloPdf: plan.soloPdf }
  const consultas = [plan.consulta, ...plan.alternativas].slice(0, 2)
  const res = await Promise.all(consultas.map((c) => buscarEn(plan.fuentes, { ...filtros, consulta: c }).catch(() => null)))
  let base = res.find(Boolean)
  if (!base) throw new Error('Las fuentes no respondieron.')
  // une la consulta principal y la alternativa sin duplicados
  const vistos = new Set(base.obras.map((o) => (o.doi || o.titulo).toLowerCase()))
  const todas = [...base.obras]
  for (const r of res.slice(1)) for (const o of r?.obras || []) { const k = (o.doi || o.titulo).toLowerCase(); if (!vistos.has(k)) { vistos.add(k); todas.push(o) } }
  if (!todas.length && (plan.tipo || plan.soloPdf || plan.desde || plan.hasta)) {
    alPaso('Sin resultados; relajo los filtros…')
    base = await buscarEn(plan.fuentes, { consulta: plan.consulta })
    todas.push(...base.obras)
  }
  if (!todas.length) return { plan, obras: [], resto: [], sintesis: '', porFuente: base.porFuente }
  const candidatas = todas.slice(0, 30)
  alPaso(`Leyendo ${candidatas.length} resultados para elegir los mejores…`)
  let orden = { sintesis: '', orden: [] }
  let aviso = ''
  try { orden = leerOrden(await conversar(cfg, promptOrden(pregunta, candidatas, cfg.idioma), { signal, temperatura: 0.2, alAvisar }), candidatas.length) } catch (e) { if (signal?.aborted) throw e; aviso = e.message }
  if (!aviso && !orden.orden.length) aviso = 'El modelo no devolvió un orden válido.'
  const elegidas = orden.orden.map((x) => ({ ...candidatas[x.n], motivo: x.motivo }))
  orden.sintesis = renumerar(orden.sintesis, orden.orden)
  const usadas = new Set(orden.orden.map((x) => x.n))
  const resto = todas.filter((_, i) => !usadas.has(i))
  return { plan, obras: elegidas.length ? elegidas : todas, resto: elegidas.length ? resto : [], sintesis: orden.sintesis, aviso, porFuente: base.porFuente }
}

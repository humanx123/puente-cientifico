// DeepL API (la misma API REST que usa la biblioteca oficial deepl-node), con rotación de claves.
// En la app Android se llama con HTTP nativo; DeepL no admite llamadas desde el navegador (sin CORS).
import { json, pedir } from './red.js'

export const DESTINO_DEEPL = { es: 'ES', en: 'EN-US', pt: 'PT-BR', fr: 'FR', de: 'DE', it: 'IT' }
/** Las claves gratuitas terminan en «:fx» y usan api-free.deepl.com. */
export const baseDeepl = (clave = '') => (/:fx$/.test(clave.trim()) ? 'https://api-free.deepl.com' : 'https://api.deepl.com')
export const clavesDeepl = (valor) => {
  const lista = Array.isArray(valor) ? valor : String(valor || '').split(/\r?\n|[,;]+/)
  return [...new Set(lista.map((x) => String(x || '').trim()).filter(Boolean))]
}
/** Claves guardadas en los ajustes (admite el campo antiguo de una sola clave). */
export const clavesDe = (cfg) => { const l = clavesDeepl(cfg?.deepl?.claves); return l.length ? l : clavesDeepl(cfg?.deepl?.clave) }
/** De la clave solo se enseña el final. */
export const etiquetaClave = (c) => `…${c.replace(/:fx$/, '').slice(-4)}`

const NAVEGADOR = 'DeepL solo funciona en la app Android y en la de Windows: no admite llamadas desde el navegador.'
const APARTADA_MS = 3600e3 // pasada una hora se vuelve a comprobar una clave agotada o rechazada
const apartadas = new Map() // clave → { motivo, hasta }
let sinNavegador = false

/** Vuelve a considerar todas las claves (al guardarlas o comprobarlas). */
export function olvidarEstadoDeepl() { apartadas.clear(); sinNavegador = false }

const motivo = (c) => {
  const x = apartadas.get(c)
  if (x && x.hasta < Date.now()) apartadas.delete(c)
  return apartadas.get(c)?.motivo || ''
}
const apartar = (c, m) => apartadas.set(c, { motivo: m, hasta: Date.now() + APARTADA_MS })

async function llamar(clave, ruta, opciones) {
  try {
    return await pedir(`${baseDeepl(clave)}${ruta}`, { cabeceras: { Authorization: `DeepL-Auth-Key ${clave}` }, tor: false, ...opciones })
  } catch (e) {
    if (/navegador/.test(e.message)) { sinNavegador = true; throw new Error(NAVEGADOR) }
    throw new Error(`No se pudo conectar con DeepL (${e.message}).`)
  }
}

const esperar = (ms, signal) => new Promise((ok, mal) => {
  const t = setTimeout(ok, ms)
  signal?.addEventListener('abort', () => { clearTimeout(t); mal(new Error('Cancelado')) }, { once: true })
})

/**
 * Traduce una lista de párrafos. Usa una clave hasta que se agota (456) o DeepL la rechaza (401/403), la aparta y
 * sigue con la siguiente; con saturación (429 o 5xx) prueba las demás y reintenta. Si ninguna puede, lanza un
 * error (`agotado` si fue por cuota) y quien llama sigue con la IA.
 * `contexto` es texto cercano que DeepL usa para entender, sin traducirlo.
 */
export async function traducirDeepl(valor, textos, idioma, { contexto = '', signal, pausa = 1500 } = {}) {
  const claves = clavesDeepl(valor)
  if (!claves.length) throw new Error('No hay claves de DeepL.')
  if (sinNavegador) throw new Error(NAVEGADOR)
  const datos = textos.map((t) => ['text', t])
  datos.push(['target_lang', DESTINO_DEEPL[idioma] || idioma.toUpperCase()], ['preserve_formatting', '1'], ['split_sentences', 'nonewlines'])
  if (contexto) datos.push(['context', contexto.slice(0, 2000)])
  let fallo = ''
  for (let intento = 0; intento < 3; intento++) {
    let ocupada = false
    for (const clave of claves) {
      if (motivo(clave)) continue
      if (signal?.aborted) throw new Error('Cancelado')
      const r = await llamar(clave, '/v2/translate', { metodo: 'POST', datos, tiempo: 60000 })
      if (r.status === 200) {
        const lista = json(r)?.translations
        if (!Array.isArray(lista) || lista.length !== textos.length) throw new Error('DeepL devolvió una respuesta inesperada.')
        return lista.map((t) => String(t.text || ''))
      }
      if (r.status === 456) apartar(clave, 'agotada')
      else if (r.status === 401 || r.status === 403) apartar(clave, 'rechazada')
      else if (r.status === 429 || r.status >= 500) { ocupada = true; fallo = `DeepL está saturado (HTTP ${r.status}).` }
      else throw new Error(r.status === 413 ? 'El texto es demasiado largo para DeepL.' : `DeepL respondió HTTP ${r.status}.`)
    }
    if (!ocupada) break
    if (intento < 2) await esperar(pausa * (intento + 1), signal)
  }
  const motivos = claves.map(motivo)
  if (motivos.every(Boolean)) {
    const agotado = motivos.includes('agotada')
    const e = new Error(agotado
      ? (claves.length > 1 ? 'Se agotó la cuota de todas las claves de DeepL.' : 'Se agotó la cuota mensual de DeepL.')
      : (claves.length > 1 ? 'DeepL rechazó todas las claves.' : 'DeepL rechazó la clave (revisa que esté bien copiada).'))
    e.agotado = agotado
    throw e
  }
  throw new Error(fallo || 'DeepL no respondió.')
}

/** Estado y consumo de cada clave: [{ clave (solo el final), estado, usados, limite }]. */
export async function usoDeepl(valor) {
  const claves = clavesDeepl(valor)
  olvidarEstadoDeepl()
  return Promise.all(claves.map(async (c) => {
    const fila = { clave: etiquetaClave(c), estado: 'ok', usados: 0, limite: 0 }
    try {
      const r = await llamar(c, '/v2/usage', { tiempo: 20000 })
      if (r.status === 200) {
        const j = json(r) || {}
        fila.usados = Number(j.character_count || 0)
        fila.limite = Number(j.character_limit || 0)
        if (fila.limite && fila.usados >= fila.limite) fila.estado = 'agotada'
      } else fila.estado = { 401: 'rechazada', 403: 'rechazada', 456: 'agotada' }[r.status] || `HTTP ${r.status}`
      if (['agotada', 'rechazada'].includes(fila.estado)) apartar(c, fila.estado)
    } catch (e) {
      if (e.message === NAVEGADOR) throw e
      fila.estado = 'sin conexión'
    }
    return fila
  }))
}

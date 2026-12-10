// DeepL API (la misma API REST que usa la biblioteca oficial deepl-node).
// En la app Android se llama con HTTP nativo; DeepL no admite llamadas desde el navegador (sin CORS).
import { ErrorRed, json, pedir } from './red.js'

export const DESTINO_DEEPL = { es: 'ES', en: 'EN-US', pt: 'PT-BR', fr: 'FR', de: 'DE', it: 'IT' }
/** Las claves gratuitas terminan en «:fx» y usan api-free.deepl.com. */
export const baseDeepl = (clave = '') => (/:fx$/.test(clave.trim()) ? 'https://api-free.deepl.com' : 'https://api.deepl.com')

function error(r) {
  const m = { 403: 'DeepL rechazó la clave (revisa que esté bien copiada).', 456: 'Se agotó la cuota mensual de DeepL.', 429: 'DeepL recibe demasiadas peticiones; espera un momento.', 413: 'El texto es demasiado largo para DeepL.' }[r.status]
  return new Error(m || `DeepL respondió HTTP ${r.status}.`)
}

/** Traduce una lista de párrafos. `contexto` es texto cercano que DeepL usa para entender, sin traducirlo. */
export async function traducirDeepl(clave, textos, idioma, { contexto = '' } = {}) {
  const datos = textos.map((t) => ['text', t])
  datos.push(['target_lang', DESTINO_DEEPL[idioma] || idioma.toUpperCase()], ['preserve_formatting', '1'], ['split_sentences', 'nonewlines'])
  if (contexto) datos.push(['context', contexto.slice(0, 2000)])
  let r
  try {
    r = await pedir(`${baseDeepl(clave)}/v2/translate`, { metodo: 'POST', cabeceras: { Authorization: `DeepL-Auth-Key ${clave.trim()}` }, datos, tor: false, tiempo: 60000 })
  } catch (e) {
    throw new Error(e instanceof ErrorRed && /navegador/.test(e.message) ? 'DeepL solo funciona en la app Android (no admite llamadas desde el navegador).' : `DeepL: ${e.message}`)
  }
  if (r.status !== 200) throw error(r)
  const lista = json(r)?.translations
  if (!Array.isArray(lista) || lista.length !== textos.length) throw new Error('DeepL devolvió una respuesta inesperada.')
  return lista.map((t) => String(t.text || ''))
}

/** Caracteres usados y límite del mes. */
export async function usoDeepl(clave) {
  let r
  try {
    r = await pedir(`${baseDeepl(clave)}/v2/usage`, { cabeceras: { Authorization: `DeepL-Auth-Key ${clave.trim()}` }, tor: false, tiempo: 20000 })
  } catch (e) {
    throw new Error(/navegador/.test(e.message) ? 'DeepL solo funciona en la app Android (no admite llamadas desde el navegador).' : `DeepL: ${e.message}`)
  }
  if (r.status !== 200) throw error(r)
  const j = json(r) || {}
  return { usados: Number(j.character_count || 0), limite: Number(j.character_limit || 0) }
}

export const deeplActivo = (cfg) => !!cfg.deepl?.clave && (cfg.deepl?.uso || 'revisar') !== 'no'

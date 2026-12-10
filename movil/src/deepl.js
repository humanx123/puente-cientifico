// DeepL API (la misma API REST que usa la biblioteca oficial deepl-node).
// En la app Android se llama con HTTP nativo; DeepL no admite llamadas desde el navegador (sin CORS).
import { ErrorRed, json, pedir } from './red.js'

export const DESTINO_DEEPL = { es: 'ES', en: 'EN-US', pt: 'PT-BR', fr: 'FR', de: 'DE', it: 'IT' }
/** Las claves gratuitas terminan en «:fx» y usan api-free.deepl.com. */
export const baseDeepl = (clave = '') => (/:fx$/.test(clave.trim()) ? 'https://api-free.deepl.com' : 'https://api.deepl.com')
export const clavesDeepl = (valor) => {
  const lista = Array.isArray(valor) ? valor : String(valor || '').split(/\r?\n|[,;]+/)
  return [...new Set(lista.map((x) => String(x || '').trim()).filter(Boolean))]
}

function error(r) {
  const m = { 403: 'DeepL rechazó la clave (revisa que esté bien copiada).', 456: 'Se agotó la cuota mensual de DeepL.', 429: 'DeepL recibe demasiadas peticiones; espera un momento.', 413: 'El texto es demasiado largo para DeepL.' }[r.status]
  return new Error(m || `DeepL respondió HTTP ${r.status}.`)
}

/** Traduce una lista de párrafos. `contexto` es texto cercano que DeepL usa para entender, sin traducirlo. */
export async function traducirDeepl(clave, textos, idioma, { contexto = '' } = {}) {
  const claves = clavesDeepl(clave)
  if (claves.length > 1) {
    const fallos = []
    for (const actual of claves) {
      try { return await traducirDeeplUna(actual, textos, idioma, { contexto }) } catch (e) {
        fallos.push(e.message)
          if (!/HTTP (403|429|456)|cuota|clave|demasiadas/i.test(e.message)) throw e
      }
    }
    throw new Error(`Todas las claves de DeepL fallaron: ${fallos.join(' · ')}`)
  }
  return traducirDeeplUna(claves[0], textos, idioma, { contexto })
}

async function traducirDeeplUna(clave, textos, idioma, { contexto = '' } = {}) {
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
  const claves = clavesDeepl(clave)
  if (claves.length > 1) {
    const usos = await Promise.all(claves.map((x) => usoDeeplUna(x).catch(() => null)))
    const ok = usos.filter(Boolean)
    if (!ok.length) throw new Error('No se pudo consultar ninguna clave de DeepL.')
    return { usados: ok.reduce((n, x) => n + x.usados, 0), limite: ok.reduce((n, x) => n + x.limite, 0), claves: ok.length }
  }
  return usoDeeplUna(claves[0])
}

async function usoDeeplUna(clave) {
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

export const deeplActivo = (cfg) => clavesDeepl(cfg.deepl?.claves || cfg.deepl?.clave).length > 0 && (cfg.deepl?.uso || 'revisar') !== 'no'

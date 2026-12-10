// Peticiones del tráfico de literatura (LibGen, Z-Library, Sci-Hub, descarga directa).
// - Con Tor activado (solo en la app Android): pasan por Orbot (SOCKS5 127.0.0.1:9050) con el plugin nativo TorHttp.
// - Sin Tor, en la app: HTTP nativo de Capacitor (sin CORS).
// - En la web: fetch normal; los sitios sin CORS fallan y se avisa de que es «solo en la app Android».
import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core'
import { guardarPref, leerPref } from './datos.js'

export const TorHttp = registerPlugin('TorHttp')
export const nativo = () => Capacitor.isNativePlatform()
export const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'

export const torPedido = () => nativo() && !!leerPref('lit.tor', false)
export const fijarTor = (v) => guardarPref('lit.tor', !!v)

export async function estadoTor() {
  if (!nativo()) return { disponible: false, instalado: false, listo: false }
  try { return { disponible: true, ...(await TorHttp.estado()) } } catch { return { disponible: true, instalado: false, listo: false } }
}

export class ErrorRed extends Error {}

function base64ABytes(b64) {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out.buffer
}

const formulario = (datos) => {
  if (!datos || typeof datos === 'string') return datos
  const q = new URLSearchParams()
  for (const [k, v] of Array.isArray(datos) ? datos : Object.entries(datos)) q.append(k, v)
  return q.toString()
}

/**
 * pedir(url, { metodo, cabeceras, datos (objeto o pares → formulario), binario, tiempo, tor })
 * → { status, url, tipo, texto | bytes, porTor }
 */
export async function pedir(url, { metodo = 'GET', cabeceras = {}, datos, binario = false, tiempo = 45000, tor = torPedido() } = {}) {
  const cuerpo = formulario(datos)
  const cab = { ...cabeceras }
  if (cuerpo && !cab['Content-Type']) cab['Content-Type'] = 'application/x-www-form-urlencoded'
  if (nativo() && !cab['User-Agent']) cab['User-Agent'] = UA

  if (tor && nativo()) {
    const r = await TorHttp.pedir({ url, metodo, cabeceras: cab, cuerpo, binario, tiempo }).catch((e) => { throw new ErrorRed(e.message || String(e)) })
    return { status: r.status, url: r.url, tipo: r.tipo || '', porTor: true, ...(binario ? { bytes: base64ABytes(r.data || '') } : { texto: r.data || '' }) }
  }
  if (nativo()) {
    try {
      const r = await CapacitorHttp.request({
        url, method: metodo, headers: cab, data: cuerpo, responseType: binario ? 'arraybuffer' : 'text',
        connectTimeout: tiempo, readTimeout: tiempo * 2,
      })
      const tipo = r.headers?.['Content-Type'] || r.headers?.['content-type'] || ''
      if (binario) return { status: r.status, url: r.url || url, tipo, bytes: typeof r.data === 'string' ? base64ABytes(r.data) : r.data }
      return { status: r.status, url: r.url || url, tipo, texto: typeof r.data === 'string' ? r.data : JSON.stringify(r.data) }
    } catch (e) {
      throw new ErrorRed(`sin conexión con ${new URL(url).hostname}`)
    }
  }
  let r
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), tiempo)
  try {
    r = await fetch(url, { method: metodo, headers: cab, body: cuerpo, signal: ctl.signal })
  } catch {
    throw new ErrorRed(`${new URL(url).hostname} no permite consultas desde el navegador; usa la app Android.`)
  } finally { clearTimeout(t) }
  const tipo = r.headers.get('content-type') || ''
  return { status: r.status, url: r.url || url, tipo, ...(binario ? { bytes: await r.arrayBuffer() } : { texto: await r.text() }) }
}

export function json(r) {
  try { return JSON.parse(r.texto) } catch { return null }
}

/** Describe una respuesta que no es lo esperado (bloqueos anti-robots, dominios aparcados…). */
export function describir(r) {
  const t = (r.texto || '').slice(0, 4000).toLowerCase()
  if (t.includes('c_token=') || t.includes('diamwall') || [513, 517].includes(r.status)) return 'protección anti-robots (DiamWall)'
  if (t.includes('just a moment') || t.includes('cf-chl')) return 'reto anti-robots de Cloudflare'
  if (t.includes('domain is for sale') || t.includes('forsale')) return 'dominio aparcado'
  return `HTTP ${r.status}`
}

export const esPdf = (buf) => {
  if (!buf) return false
  const v = new Uint8Array(buf, 0, Math.min(1024, buf.byteLength))
  for (let i = 0; i < v.length - 4; i++) if (v[i] === 0x25 && v[i + 1] === 0x50 && v[i + 2] === 0x44 && v[i + 3] === 0x46) return true
  return false
}

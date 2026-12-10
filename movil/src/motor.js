// Motor de IA. Dos modos:
//  · «pc»: FreeLLMAPI (o cualquier servidor compatible con OpenAI) en tu PC o en la red.
//  · «integrado»: el teléfono habla directamente con proveedores gratuitos compatibles con OpenAI
//    (Groq, Gemini, OpenRouter…), con rotación y respaldo automático ante 429/5xx, como hace FreeLLMAPI.
// En el APK, `fetch` pasa por la capa HTTP nativa (CapacitorHttp): no le afectan CORS ni el contenido mixto,
// así que el teléfono puede hablar con el FreeLLMAPI de tu PC por la Wi-Fi (http://IP:31415).
// La clave se guarda solo en este dispositivo; la contraseña de tu cuenta nunca se guarda.

export const PUERTO = 31415

const nativo = () => typeof window !== 'undefined' && !!window.Capacitor?.isNativePlatform?.()

/** «192.168.1.50», «192.168.1.50:31415», «http://pc.local:3001/v1» o «/freellmapi» → { panel, api } */
export function normalizarUrl(entrada, origen = typeof location !== 'undefined' ? location.origin : 'http://localhost') {
  let s = String(entrada || '').trim().replace(/\/+$/, '')
  if (!s || /^https?:\/*$/i.test(s)) return null
  if (s.startsWith('/')) s = origen + s // ruta en este mismo servidor (proxy de desarrollo)
  else if (!/^https?:\/\//i.test(s)) s = `http://${s}`
  let url
  try { url = new URL(s) } catch { return null }
  if (!url.hostname) return null
  if (!url.port && url.protocol === 'http:' && url.origin !== origen && !url.pathname.replace(/\/v1$/, '').replace(/\/$/, '')) url.port = String(PUERTO)
  const panel = (url.origin + url.pathname.replace(/\/v1$/, '')).replace(/\/$/, '')
  return { panel, api: `${panel}/v1` }
}

/** Explica por qué el navegador no podrá llegar a esa dirección (solo versión web). */
export function avisoNavegador(panel) {
  if (nativo() || !panel || typeof location === 'undefined') return ''
  let u
  try { u = new URL(panel) } catch { return '' }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
  if (location.protocol === 'https:' && u.protocol === 'http:' && !local) {
    return 'El navegador bloquea una página https que llama a un servidor http de tu red. Usa la app Android, o abre esta web en el mismo PC que FreeLLMAPI (http://localhost).'
  }
  if (u.origin !== location.origin) {
    return `FreeLLMAPI solo acepta páginas autorizadas. Si no conecta, añade «${location.origin}» a la variable DASHBOARD_ORIGINS de FreeLLMAPI y reinícialo (ver ayuda).`
  }
  return ''
}

const cab = (clave, extra = {}) => ({ 'Content-Type': 'application/json', ...(clave ? { Authorization: `Bearer ${clave}` } : {}), ...extra })

async function pedir(url, { metodo = 'GET', clave, cuerpo, ms = 15000, signal } = {}) {
  const c = new AbortController()
  const t = setTimeout(() => c.abort(new Error('tiempo agotado')), ms)
  signal?.addEventListener('abort', () => c.abort(signal.reason), { once: true })
  try {
    const r = await fetch(url, { method: metodo, headers: cab(clave), body: cuerpo ? JSON.stringify(cuerpo) : undefined, signal: c.signal })
    const texto = await r.text()
    let datos = null
    try { datos = texto ? JSON.parse(texto) : null } catch { /* no es JSON */ }
    return { ok: r.ok, status: r.status, datos, texto }
  } catch (e) {
    if (signal?.aborted) throw signal.reason || new Error('Cancelado')
    const msg = e?.message === 'tiempo agotado' ? 'no respondió a tiempo' : 'no se pudo conectar'
    throw Object.assign(new Error(`FreeLLMAPI ${msg} (${url.replace(/\/v1.*|\/api.*/, '')}).`), { red: true })
  } finally { clearTimeout(t) }
}

const errorDe = (r) => r.datos?.error?.message || r.datos?.error || r.datos?.message || r.texto?.slice(0, 160) || `HTTP ${r.status}`

/** Estado del panel: { needsSetup, authenticated, desktop } o null si no responde. */
export async function estadoPanel(panel) {
  try { const r = await pedir(`${panel}/api/auth/status`, { ms: 6000 }); return r.ok ? r.datos : null } catch { return null }
}

/** Inicia sesión en el panel (o crea la primera cuenta) y devuelve el token de sesión. La contraseña no se guarda. */
export async function iniciarSesion(panel, { correo, contrasena, crear = false, codigo = '' }) {
  const st = await estadoPanel(panel)
  if (!st) throw new Error(`FreeLLMAPI no responde en ${panel}. Revisa la IP, el puerto y que tenga activado el acceso por red.`)
  if (!correo) throw new Error('Escribe el correo de tu cuenta de FreeLLMAPI.')
  if ((st.needsSetup || crear) && String(contrasena || '').length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres.')
  const cuerpo = { email: correo, password: contrasena, ...(codigo ? { setupCode: codigo } : {}) }
  const r = await pedir(`${panel}/api/auth/${st.needsSetup || crear ? 'setup' : 'login'}`, { metodo: 'POST', cuerpo })
  if (r.status === 403 && /setup/i.test(r.texto)) throw new Error('Para crear la primera cuenta desde otro equipo hace falta el código de configuración que FreeLLMAPI muestra al arrancar.')
  if (!r.ok) throw new Error(`FreeLLMAPI rechazó el acceso: ${errorDe(r)}`)
  const token = r.datos?.token
  if (!token) throw new Error('FreeLLMAPI no devolvió una sesión.')
  return token
}

export const cerrarSesion = (panel, token) => pedir(`${panel}/api/auth/logout`, { metodo: 'POST', clave: token, ms: 5000 }).catch(() => {})

/** Proveedores de chat que conoce el FreeLLMAPI del PC, con cuántas claves tiene cada uno. */
export async function proveedoresPanel(panel, token) {
  const r = await pedir(`${panel}/api/keys/providers`, { clave: token })
  if (!r.ok) throw new Error(`No pude leer los proveedores: ${errorDe(r)}`)
  const lista = Array.isArray(r.datos) ? r.datos : r.datos?.providers || []
  return lista.filter((p) => p.kind !== 'search' && p.supportsChat !== false)
    .map((p) => ({ platform: p.platform, nombre: p.name || p.platform, claves: p.keyCount || 0, activas: p.enabledKeyCount || 0, sinClave: !!p.keyless, modelos: p.modelCount || 0 }))
}

/** Añade la clave de un proveedor al FreeLLMAPI del PC (se guarda cifrada allí). */
export async function agregarClavePanel(panel, token, platform, key, label = 'desde Puente móvil') {
  const r = await pedir(`${panel}/api/keys`, { metodo: 'POST', clave: token, cuerpo: { platform, key: String(key || '').trim(), label } })
  if (!r.ok) throw new Error(`FreeLLMAPI no aceptó la clave de ${platform}: ${errorDe(r)}`)
  return r.datos
}

/** Lee la clave unificada (freellmapi-…) con una sesión abierta. */
export async function claveUnificada(panel, token) {
  const k = await pedir(`${panel}/api/settings/api-key`, { clave: token })
  if (!k.ok) throw new Error(`No pude leer la clave unificada: ${errorDe(k)}`)
  const apiKey = String(k.datos?.apiKey || '')
  if (!apiKey.startsWith('freellmapi-')) throw new Error('FreeLLMAPI devolvió una clave con un formato inesperado.')
  return apiKey
}

/** Inicia sesión, lee la clave unificada y cierra la sesión del panel. */
export async function claveConCuenta(panel, datos) {
  const token = await iniciarSesion(panel, datos)
  try { return await claveUnificada(panel, token) } finally { cerrarSesion(panel, token) }
}

export async function listarModelos(cfg) {
  const u = normalizarUrl(cfg.url)
  if (!u) throw new Error('Escribe la dirección de FreeLLMAPI.')
  const r = await pedir(`${u.api}/models`, { clave: cfg.clave, ms: 12000 })
  if (r.status === 401 || r.status === 403) throw new Error('La clave de FreeLLMAPI no es válida.')
  if (!r.ok) throw new Error(`FreeLLMAPI respondió ${r.status}: ${errorDe(r)}`)
  return (r.datos?.data || []).map((m) => m.id).filter(Boolean)
}

// ------------------------------------------------------------------ motor integrado

/** Proveedores gratuitos compatibles con OpenAI. `fl` = nombre del mismo proveedor en FreeLLMAPI. */
export const CATALOGO = [
  { id: 'pollinations', nombre: 'Pollinations', url: 'https://text.pollinations.ai/openai/chat/completions', modelo: 'openai-fast', sinClave: true, claveOpcional: true, sinClaveSoloApp: true, web: 'https://enter.pollinations.ai', nota: 'En la app Android funciona sin clave (1 respuesta cada 45 s). En la versión web, o para quitar la espera, necesita una clave gratuita.' },
  { id: 'groq', nombre: 'Groq', url: 'https://api.groq.com/openai/v1/chat/completions', modelo: 'llama-3.3-70b-versatile', web: 'https://console.groq.com/keys', fl: 'groq' },
  { id: 'gemini', nombre: 'Google Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', modelo: 'gemini-2.5-flash', web: 'https://aistudio.google.com/apikey', fl: 'google' },
  { id: 'openrouter', nombre: 'OpenRouter', url: 'https://openrouter.ai/api/v1/chat/completions', modelo: 'openrouter/free', web: 'https://openrouter.ai/keys', fl: 'openrouter', nota: 'Usa modelos que terminen en «:free».' },
  { id: 'cerebras', nombre: 'Cerebras', url: 'https://api.cerebras.ai/v1/chat/completions', modelo: 'gpt-oss-120b', web: 'https://cloud.cerebras.ai', fl: 'cerebras' },
  { id: 'mistral', nombre: 'Mistral', url: 'https://api.mistral.ai/v1/chat/completions', modelo: 'mistral-small-latest', web: 'https://console.mistral.ai/api-keys', fl: 'mistral' },
  { id: 'github', nombre: 'GitHub Models', url: 'https://models.github.ai/inference/chat/completions', modelo: 'openai/gpt-4.1-mini', web: 'https://github.com/settings/tokens' },
  { id: 'propio', nombre: 'Otro (compatible con OpenAI)', url: '', modelo: '', web: '' },
]

export const deCatalogo = (id) => CATALOGO.find((c) => c.id === id) || CATALOGO[CATALOGO.length - 1]

/** Proveedores listos para usar, en el orden elegido. */
export function proveedoresActivos(cfg) {
  return (cfg.proveedores || []).map((p) => {
    const c = deCatalogo(p.id)
    return { ...c, ...p, nombre: p.nombre || c.nombre, url: p.url || c.url, modelo: p.modelo || c.modelo, sinClave: c.sinClave }
  }).filter((p) => p.activo !== false && p.url && (p.clave || (p.sinClave && !(p.sinClaveSoloApp && !nativo()))))
}

export const motorListo = (cfg) => (cfg.modo === 'integrado' ? proveedoresActivos(cfg).length > 0 : !!normalizarUrl(cfg.url))
export const nombreMotor = (cfg) => (cfg.modo === 'integrado' ? `integrado · ${proveedoresActivos(cfg).length} prov.` : cfg.url ? 'FreeLLMAPI' : 'sin motor')

/** Lista los modelos de un proveedor (si expone /models). */
export async function modelosProveedor(p) {
  const url = String(p.url || '').replace(/\/chat\/completions$/, '/models')
  const r = await pedir(url, { clave: p.clave, ms: 12000 })
  if (r.status === 401 || r.status === 403) throw new Error(`${p.nombre}: la clave no es válida.`)
  if (!r.ok) throw new Error(`${p.nombre} respondió ${r.status}: ${errorDe(r)}`)
  const lista = r.datos?.data || r.datos?.models || (Array.isArray(r.datos) ? r.datos : [])
  return lista.map((m) => (typeof m === 'string' ? m : m.id || m.name)).filter(Boolean).map((x) => String(x).replace(/^models\//, ''))
}

let preferido = '' // id del último proveedor que respondió bien (sesiones «pegajosas»)

async function conversarIntegrado(cfg, mensajes, { signal, temperatura, alAvisar }) {
  const lista = proveedoresActivos(cfg)
  if (!lista.length) throw Object.assign(new Error('Activa al menos un proveedor en Ajustes › Motor integrado.'), { config: true })
  const fallos = []
  const inicio = Math.max(0, lista.findIndex((p) => (p.url + p.modelo) === preferido))
  let espera = 0 // segundos que pide esperar un proveedor con límite («Retry after 39s»)
  for (let ronda = 0; ronda < 2; ronda++) {
    if (ronda) {
      const seg = Math.min(60, Math.max(ESPERAS[1] / 1000, espera))
      alAvisar(`Proveedores ocupados o con límite. Reintento en ${seg} s…`)
      await new Promise((ok) => setTimeout(ok, seg * 1000))
      if (signal?.aborted) throw signal.reason || new Error('Cancelado')
    }
    for (let k = 0; k < lista.length; k++) {
      const idx = (inicio + k) % lista.length
      const p = lista[idx]
      let r
      try {
        r = await pedir(p.url, {
          metodo: 'POST', clave: p.sinClave ? p.clave || '' : p.clave, signal, ms: (cfg.espera || 120) * 1000,
          cuerpo: { model: p.modelo, messages: mensajes, temperature: temperatura },
        })
      } catch (e) {
        if (signal?.aborted) throw e
        fallos.push(`${p.nombre}: sin conexión`); alAvisar(`${p.nombre} no responde; pruebo el siguiente…`); continue
      }
      const txt = r.datos?.choices?.[0]?.message?.content
      if (r.ok && txt && String(txt).trim()) { preferido = p.url + p.modelo; return String(txt).trim() }
      const pide = Number((r.texto || '').match(/retry after (\d+)\s*s/i)?.[1] || 0)
      if (pide) espera = Math.max(espera, pide + 1)
      const motivo = r.status === 401 || r.status === 403 ? 'clave no válida' : r.status === 402 || r.status === 429 ? 'límite alcanzado' : r.ok ? 'respuesta vacía' : `HTTP ${r.status}`
      fallos.push(`${p.nombre}: ${motivo}`)
      if (r.status === 400 || r.status === 404) fallos[fallos.length - 1] += ` (${errorDe(r).slice(0, 80)})`
      if (k < lista.length - 1) alAvisar(`${p.nombre}: ${motivo}. Pruebo con ${lista[(idx + 1) % lista.length].nombre}…`)
      if (r.status === 401 || r.status === 403 || r.status === 400 || r.status === 404) lista[idx] = { ...p, url: '' } // no reintentar
    }
    if (lista.every((p) => !p.url)) break
    for (let i = 0; i < lista.length; i++) if (!lista[i].url) { lista.splice(i, 1); i-- }
    if (!lista.length) break
  }
  throw new Error(`Ningún proveedor pudo responder (${[...new Set(fallos)].slice(-4).join('; ')}).`)
}

const ESPERAS = [3000, 8000, 16000]

/** Conversación con el modelo. Reintenta si el servidor está saturado (429/5xx). */
export async function conversar(cfg, mensajes, { signal, temperatura = 0.2, alAvisar = () => {} } = {}) {
  if (cfg.modo === 'integrado') return conversarIntegrado(cfg, mensajes, { signal, temperatura, alAvisar })
  const u = normalizarUrl(cfg.url)
  if (!u) throw Object.assign(new Error('Configura el motor de IA en Ajustes.'), { config: true })
  let ultimo
  for (let i = 0; i <= ESPERAS.length; i++) {
    if (i) {
      alAvisar(`Servidor ocupado (${ultimo}). Reintento ${i}/${ESPERAS.length}…`)
      await new Promise((ok) => setTimeout(ok, ESPERAS[i - 1]))
      if (signal?.aborted) throw signal.reason || new Error('Cancelado')
    }
    const r = await pedir(`${u.api}/chat/completions`, {
      metodo: 'POST', clave: cfg.clave, signal, ms: (cfg.espera || 120) * 1000,
      cuerpo: { model: cfg.modelo || 'auto', messages: mensajes, temperature: temperatura },
    })
    if (r.status === 401 || r.status === 403) throw Object.assign(new Error('La clave de FreeLLMAPI no es válida. Revísala en Ajustes.'), { config: true })
    if (r.status === 429 || r.status >= 500) { ultimo = `HTTP ${r.status}`; continue }
    if (!r.ok) throw new Error(`FreeLLMAPI respondió ${r.status}: ${errorDe(r)}`)
    const txt = r.datos?.choices?.[0]?.message?.content
    if (txt && String(txt).trim()) return String(txt).trim()
    ultimo = 'respuesta vacía'
  }
  throw new Error(`FreeLLMAPI no pudo responder (${ultimo}). ¿Tiene claves de proveedores activas?`)
}

/** Extrae el primer objeto JSON de la respuesta de un modelo (tolera ```json y texto alrededor). */
export function leerJson(texto) {
  const s = String(texto || '').replace(/```(?:json)?/gi, '')
  const a = s.indexOf('{')
  if (a < 0) return null
  let nivel = 0, enCadena = false, esc = false
  for (let i = a; i < s.length; i++) {
    const c = s[i]
    if (enCadena) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') enCadena = false; continue }
    if (c === '"') enCadena = true
    else if (c === '{') nivel++
    else if (c === '}' && --nivel === 0) { try { return JSON.parse(s.slice(a, i + 1)) } catch { return null } }
  }
  return null
}

// ------------------------------------------------------------------ detección en la red

const privada = (h) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)

/** Prueba una dirección: ¿hay un FreeLLMAPI ahí? (tiempo corto; en el APK usa HTTP nativo). */
async function sondear(host, ms) {
  const url = `http://${host}:${PUERTO}/api/auth/status`
  try {
    let datos
    if (nativo()) {
      const { CapacitorHttp } = await import('@capacitor/core')
      const r = await Promise.race([
        CapacitorHttp.get({ url, connectTimeout: ms, readTimeout: ms }),
        new Promise((_, no) => setTimeout(() => no(new Error('t')), ms + 300)),
      ])
      if (r.status !== 200) return null
      datos = typeof r.data === 'string' ? JSON.parse(r.data) : r.data
    } else {
      const c = new AbortController()
      const t = setTimeout(() => c.abort(), ms)
      try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) return null; datos = await r.json() } finally { clearTimeout(t) }
    }
    return datos && typeof datos === 'object' && 'needsSetup' in datos ? { host, panel: `http://${host}:${PUERTO}`, ...datos } : null
  } catch { return null }
}

/** Busca FreeLLMAPI en la Wi-Fi (puerto 31415). Devuelve las direcciones encontradas. */
export async function buscarEnRed({ pista = '', alProgreso = () => {}, signal } = {}) {
  const redes = []
  const h = (() => { try { return new URL(normalizarUrl(pista)?.panel || 'http://x').hostname } catch { return '' } })()
  if (privada(h)) redes.push(h.split('.').slice(0, 3).join('.'))
  for (const r of ['192.168.1', '192.168.0', '192.168.100', '10.0.0', '192.168.2', '192.168.10', '10.0.1', '192.168.68', '192.168.86', '192.168.50'])
    if (!redes.includes(r)) redes.push(r)
  const encontrados = []
  const directos = ['10.0.2.2', '127.0.0.1'] // emulador Android / este mismo equipo
  for (const d of directos) { const x = await sondear(d, 1200); if (x) encontrados.push(x) }
  if (encontrados.length) return encontrados
  const total = redes.length * 254
  let hechos = 0
  for (const red of redes) {
    const hosts = Array.from({ length: 254 }, (_, i) => `${red}.${i + 1}`)
    let pos = 0
    const trabajador = async () => {
      while (pos < hosts.length) {
        if (signal?.aborted) return
        const host = hosts[pos++]
        const x = await sondear(host, 1500)
        hechos++
        if (x && !encontrados.some((e) => e.host === host)) encontrados.push(x)
        if (hechos % 16 === 0) alProgreso(hechos, total, red, encontrados.length)
      }
    }
    await Promise.all(Array.from({ length: 48 }, trabajador))
    if (signal?.aborted || encontrados.some((e) => e.host.startsWith(red + '.'))) break
  }
  alProgreso(total, total, '', encontrados.length)
  return encontrados
}

// ------------------------------------------------------------------ traducción

export const IDIOMAS = { es: 'español', en: 'inglés', pt: 'portugués', fr: 'francés', de: 'alemán', it: 'italiano' }

/** Agrupa párrafos en lotes de ~max caracteres para no exceder el contexto del modelo. */
export function lotes(parrafos, max = 2800) {
  const out = []
  let act = []
  let n = 0
  for (const p of parrafos) {
    if (act.length && n + p.length > max) { out.push(act); act = []; n = 0 }
    act.push(p); n += p.length
  }
  if (act.length) out.push(act)
  return out
}

/** Lee la respuesta numerada «[1] …» del modelo y devuelve exactamente `n` párrafos. */
export function leerNumerados(texto, n) {
  const res = Array(n).fill('')
  const partes = String(texto).split(/^\s*\[(\d+)\]\s*/m)
  for (let i = 1; i < partes.length; i += 2) {
    const k = Number(partes[i]) - 1
    if (k >= 0 && k < n) res[k] = partes[i + 1].trim()
  }
  if (res.every((x) => !x)) { // el modelo ignoró la numeración: reparte por líneas en blanco
    const bloques = String(texto).split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean)
    bloques.forEach((b, i) => { if (i < n) res[i] = b })
  }
  return res
}

export function promptTraduccion(parrafos, idioma, glosario = []) {
  const g = glosario.filter((x) => x.origen && x.destino).map((x) => `- ${x.origen} → ${x.destino}`).join('\n')
  return [
    { role: 'system', content: `Eres un traductor científico profesional. Traduce al ${IDIOMAS[idioma] || idioma} con precisión técnica y estilo natural. Conserva fórmulas, unidades, cifras, nombres propios y referencias tal cual. No añadas comentarios.` },
    { role: 'user', content: `${g ? `Usa este glosario obligatorio:\n${g}\n\n` : ''}Traduce cada párrafo y responde con el mismo formato numerado «[n] texto», un párrafo por número, sin omitir ninguno:\n\n${parrafos.map((p, i) => `[${i + 1}] ${p}`).join('\n\n')}` },
  ]
}

export async function traducirParrafos(cfg, parrafos, { idioma = 'es', glosario = [], signal, alProgreso = () => {}, alAvisar } = {}) {
  const grupos = lotes(parrafos)
  const out = []
  for (let i = 0; i < grupos.length; i++) {
    alProgreso(i, grupos.length)
    const txt = await conversar(cfg, promptTraduccion(grupos[i], idioma, glosario), { signal, alAvisar })
    const leidos = leerNumerados(txt, grupos[i].length)
    out.push(...leidos.map((t, j) => t || grupos[i][j]))
  }
  alProgreso(grupos.length, grupos.length)
  return out
}

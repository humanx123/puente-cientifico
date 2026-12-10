// Motor de IA: FreeLLMAPI (o cualquier servidor compatible con OpenAI).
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

/** Inicia sesión (o crea la primera cuenta), lee la clave unificada y cierra la sesión del panel. */
export async function claveConCuenta(panel, { correo, contrasena, crear = false, codigo = '' }) {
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
  try {
    const k = await pedir(`${panel}/api/settings/api-key`, { clave: token })
    if (!k.ok) throw new Error(`No pude leer la clave unificada: ${errorDe(k)}`)
    const apiKey = String(k.datos?.apiKey || '')
    if (!apiKey.startsWith('freellmapi-')) throw new Error('FreeLLMAPI devolvió una clave con un formato inesperado.')
    return apiKey
  } finally {
    pedir(`${panel}/api/auth/logout`, { metodo: 'POST', clave: token, ms: 5000 }).catch(() => {})
  }
}

export async function listarModelos(cfg) {
  const u = normalizarUrl(cfg.url)
  if (!u) throw new Error('Escribe la dirección de FreeLLMAPI.')
  const r = await pedir(`${u.api}/models`, { clave: cfg.clave, ms: 12000 })
  if (r.status === 401 || r.status === 403) throw new Error('La clave de FreeLLMAPI no es válida.')
  if (!r.ok) throw new Error(`FreeLLMAPI respondió ${r.status}: ${errorDe(r)}`)
  return (r.datos?.data || []).map((m) => m.id).filter(Boolean)
}

const ESPERAS = [3000, 8000, 16000]

/** Conversación con el modelo. Reintenta si el servidor está saturado (429/5xx). */
export async function conversar(cfg, mensajes, { signal, temperatura = 0.2, alAvisar = () => {} } = {}) {
  const u = normalizarUrl(cfg.url)
  if (!u) throw Object.assign(new Error('Configura FreeLLMAPI en Ajustes › Motor de IA.'), { config: true })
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

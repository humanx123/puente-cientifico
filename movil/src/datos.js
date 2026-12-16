// Almacenamiento local (IndexedDB): los PDF, sus datos y las traducciones viven solo en este dispositivo.
const NOMBRE = 'puente-cientifico'
let _db

function abrir() {
  if (_db) return _db
  _db = new Promise((ok, mal) => {
    const req = indexedDB.open(NOMBRE, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      db.createObjectStore('docs', { keyPath: 'id' })
      db.createObjectStore('archivos')
      db.createObjectStore('traducciones')
    }
    req.onsuccess = () => ok(req.result)
    req.onerror = () => mal(req.error)
  })
  return _db
}

async function op(almacen, modo, fn) {
  const db = await abrir()
  return new Promise((ok, mal) => {
    const tx = db.transaction(almacen, modo)
    const req = fn(tx.objectStore(almacen))
    tx.oncomplete = () => ok(req?.result)
    tx.onerror = () => mal(tx.error)
    tx.onabort = () => mal(tx.error || new Error('Sin espacio de almacenamiento'))
  })
}

export const listarDocs = async () => (await op('docs', 'readonly', (s) => s.getAll())).sort((a, b) => (b.abierto || b.agregado) - (a.abierto || a.agregado))
export const leerDoc = (id) => op('docs', 'readonly', (s) => s.get(id))
export const guardarDoc = (doc) => op('docs', 'readwrite', (s) => s.put(doc))
export const leerArchivo = (id) => op('archivos', 'readonly', (s) => s.get(id))

export async function agregarDoc(doc, bytes) {
  await op('archivos', 'readwrite', (s) => s.put(bytes, doc.id))
  await guardarDoc(doc)
  return doc
}

export async function borrarDoc(id) {
  await op('docs', 'readwrite', (s) => s.delete(id))
  await op('archivos', 'readwrite', (s) => s.delete(id))
  const db = await abrir()
  await new Promise((ok) => {
    const tx = db.transaction('traducciones', 'readwrite')
    tx.objectStore('traducciones').delete(IDBKeyRange.bound(`${id}:`, `${id}:￿`))
    tx.oncomplete = ok
    tx.onerror = ok
  })
}

const clave = (id, pagina, idioma) => `${id}:${pagina}:${idioma}`
export const leerTraduccion = (id, pagina, idioma) => op('traducciones', 'readonly', (s) => s.get(clave(id, pagina, idioma)))
export const guardarTraduccion = (id, pagina, idioma, datos) => op('traducciones', 'readwrite', (s) => s.put(datos, clave(id, pagina, idioma)))

// ------------------------------------------------------------ preferencias
const PREF = 'pc.'
export function leerPref(k, def) {
  try { const v = localStorage.getItem(PREF + k); return v === null ? def : JSON.parse(v) } catch { return def }
}
export function guardarPref(k, v) {
  try { localStorage.setItem(PREF + k, JSON.stringify(v)) } catch { /* sin almacenamiento */ }
}

export const AJUSTES_INICIALES = {
  modo: 'pc', // 'pc' = FreeLLMAPI en el PC · 'telefono' = FreeLLMAPI en este teléfono (Termux) · 'integrado' = proveedores directos
  proveedores: [{ id: 'pollinations', activo: true }, { id: 'llm7', activo: true }, { id: 'groq', activo: true, clave: '' }, { id: 'gemini', activo: true, clave: '' }, { id: 'openrouter', activo: true, clave: '' }],
  url: import.meta.env?.DEV ? '/freellmapi' : '',
  clave: '',
  modelo: 'auto',
  claveTel: '', // clave unificada del FreeLLMAPI de este teléfono
  puertoTel: 3001, // puerto del servidor propio (lo elige «puente-ia» y llega con «conectar»)
  modeloTel: 'auto',
  modelosAuto: true, // motor integrado: cada proveedor elige y alterna sus modelos
  combinar: true, // motor integrado: varios proveedores traducen y uno fusiona lo mejor
  deepl: { claves: [], uso: 'revisar' }, // claves de DeepL en rotación: 'revisar' (DeepL + revisión IA) · 'solo' · 'no'
  idioma: 'es',
  espera: 120,
  tema: 'claro',
}

/** Ajustes guardados + valores nuevos. Una vez, añade el proveedor sin registro LLM7 a listas antiguas. */
export function cargarAjustes() {
  const a = { ...AJUSTES_INICIALES, ...leerPref('ajustes', {}) }
  if (!a.sinRegistro) {
    const ids = new Set((a.proveedores || []).map((p) => p.id))
    const extra = ['llm7'].filter((id) => !ids.has(id)).map((id) => ({ id, activo: true }))
    const i = (a.proveedores || []).findIndex((p) => p.id === 'pollinations')
    const l = [...(a.proveedores || [])]
    l.splice(i + 1, 0, ...extra)
    Object.assign(a, { proveedores: l, sinRegistro: true })
  }
  return a
}

export const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

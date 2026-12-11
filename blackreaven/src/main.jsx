import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BookOpen, Download, Library, Search, Shield, Trash2, Wifi, WifiOff } from 'lucide-react'
import { bajarLibro, buscarLibgen, buscarZlib, enlaceLibro, EXTENSIONES, IDIOMAS_LIBROS, entrarZ, salirZ, cuotaZ, conectadoZ } from '../../movil/src/libros.js'
import { estadoTor, fijarTor, nativo, torPedido, TorHttp } from '../../movil/src/red.js'
import './style.css'

const DB = 'blackreaven-library-v1'
const STORE = 'books'
function dbOpen() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
async function allBooks() { const db = await dbOpen(); return new Promise((resolve, reject) => { const r = db.transaction(STORE).objectStore(STORE).getAll(); r.onsuccess = () => resolve(r.result.sort((a,b) => b.saved - a.saved)); r.onerror = () => reject(r.error) }) }
async function putBook(book) { const db = await dbOpen(); return new Promise((resolve, reject) => { const r = db.transaction(STORE, 'readwrite').objectStore(STORE).put(book); r.onsuccess = resolve; r.onerror = () => reject(r.error) }) }
async function removeBook(id) { const db = await dbOpen(); return new Promise((resolve, reject) => { const r = db.transaction(STORE, 'readwrite').objectStore(STORE).delete(id); r.onsuccess = resolve; r.onerror = () => reject(r.error) }) }
const size = (n) => n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`
const extSafe = (e) => /^[a-z0-9]{1,8}$/i.test(e || '') ? e.toLowerCase() : 'bin'

function App() {
  const [tab, setTab] = useState('buscar')
  const [fuente, setFuente] = useState('libgen')
  const [q, setQ] = useState('')
  const [filtros, setFiltros] = useState({ modo: 'todo', temas: ['libros'], extension: '', idioma: '', anio: '' })
  const [tor, setTor] = useState({ pedido: torPedido(), instalado: false, listo: false })
  const [items, setItems] = useState([])
  const [books, setBooks] = useState([])
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const [page, setPage] = useState(1)
  const [more, setMore] = useState(false)
  const [zLogin, setZLogin] = useState(false)
  const [zEmail, setZEmail] = useState('')
  const [zPassword, setZPassword] = useState('')
  const [zAccount, setZAccount] = useState({ connected: conectadoZ(), remaining: null })

  const refresh = async () => setBooks(await allBooks())
  useEffect(() => {
    refresh()
    const poll = () => estadoTor().then((s) => setTor((old) => ({ ...old, ...s }))).catch(() => {})
    poll(); const timer = setInterval(poll, 2500)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => { const id = setTimeout(() => setMessage(''), 4200); return () => clearTimeout(id) }, [message])

  const toggleTor = async () => {
    if (!nativo()) return setMessage('Tor está disponible en la APK Android con Orbot instalado.')
    if (tor.pedido) { fijarTor(false); setTor((s) => ({ ...s, pedido: false })); setMessage('Búsquedas en conexión directa.'); return }
    if (!tor.instalado) { await TorHttp.instalar().catch(() => {}); setMessage('Instala Orbot para usar Tor y vuelve a esta app.'); return }
    fijarTor(true); setTor((s) => ({ ...s, pedido: true }));
    if (!tor.listo) { await TorHttp.iniciar({ abrir: true }).catch(() => {}); setMessage('Orbot se está iniciando. Activa la conexión y vuelve aquí.') }
    else setMessage('Tor activado para búsqueda y descarga.')
  }

  const search = async (e, p = 1) => {
    e?.preventDefault()
    if (!q.trim()) return
    setBusy('Buscando…')
    try {
      const r = fuente === 'libgen' ? await buscarLibgen(q, { ...filtros, pagina: p }) : await buscarZlib(q, { ...filtros, pagina: p })
      setItems((old) => p > 1 ? [...old, ...r.libros.filter((b) => !old.some((x) => (x.md5 || x.zid) === (b.md5 || b.zid)))] : r.libros)
      setPage(p); setMore(r.hayMas)
      if (!r.libros.length && p === 1) setMessage('No encontré resultados. Prueba otro término o quita filtros.')
    } catch (err) { setMessage(err.message || 'Falló la búsqueda.') } finally { setBusy('') }
  }

  const download = async (book) => {
    const id = book.md5 || book.zid
    setBusy(`Descargando ${book.titulo}…`)
    try {
      const { url, via } = await enlaceLibro(book)
      const bytes = await bajarLibro(url)
      const name = `${String(book.titulo || 'ebook').replace(/[\\/:*?"<>|]/g, '_').slice(0, 100)}.${extSafe(book.extension)}`
      const item = { id, nombre: name, titulo: book.titulo, autor: book.autor || '', extension: extSafe(book.extension), bytes, tamano: bytes.byteLength, via, saved: Date.now(), origen: book.fuente }
      await putBook(item); await refresh(); setMessage(`Guardado en la biblioteca interna · ${via}`)
    } catch (err) { setMessage(err.message || 'No se pudo descargar el archivo.') } finally { setBusy('') }
  }
  const exportBook = (book) => {
    const url = URL.createObjectURL(new Blob([book.bytes], { type: book.extension === 'pdf' ? 'application/pdf' : 'application/octet-stream' }))
    const a = document.createElement('a'); a.href = url; a.download = book.nombre; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000)
  }
  const loginZ = async (e) => {
    e.preventDefault(); setBusy('Conectando con Z-Library…')
    try { const session = await entrarZ(zEmail, zPassword); setZPassword(''); setZAccount({ connected: true, remaining: session.restantes ?? null }); setZLogin(false); setMessage('Sesión de Z-Library conectada en este dispositivo.') }
    catch (err) { setMessage(err.message || 'No se pudo iniciar sesión.') }
    finally { setBusy('') }
  }

  return <main>
    <header><div className="brand"><span className="mark">B</span><div><strong>Blackreaven</strong><small>for free e-Books</small></div></div><button className={`tor ${tor.pedido && tor.listo ? 'on' : ''}`} onClick={toggleTor}><Shield size={17}/>{tor.pedido ? tor.listo ? 'Tor conectado' : 'Tor · esperando Orbot' : 'Activar Tor'}</button></header>
    <div className="intro"><span className="eyebrow">LECTURA LIBRE · DESCARGAS LOCALES</span><h1>Encuentra tu próximo libro.</h1><p>Busca en repositorios gratuitos y guarda tus archivos dentro del dispositivo. Sin cuenta en Blackreaven.</p></div>
    <nav><button className={tab === 'buscar' ? 'selected' : ''} onClick={() => setTab('buscar')}><Search size={16}/>Buscar</button><button className={tab === 'biblioteca' ? 'selected' : ''} onClick={() => { setTab('biblioteca'); refresh() }}><Library size={16}/>Mi biblioteca <span>{books.length}</span></button></nav>
    {tab === 'buscar' ? <section>
      <div className="sources">{[['libgen','Library Genesis'],['zlib','Z-Library']].map(([id,label]) => <button key={id} className={fuente === id ? 'active' : ''} onClick={() => { setFuente(id); setItems([]) }}>{label}</button>)}</div>
      {fuente === 'zlib' && <div className="account">{zAccount.connected
        ? <span>Z-Library conectada{zAccount.remaining !== null ? ` · ${zAccount.remaining} descargas restantes hoy` : ''} <button onClick={() => { salirZ(); setZAccount({ connected: false, remaining: null }); setMessage('Sesión local de Z-Library eliminada.') }}>Desconectar</button></span>
        : <><button className="account-toggle" onClick={() => setZLogin(!zLogin)}>{zLogin ? 'Cancelar inicio de sesión' : 'Conectar cuenta opcional de Z-Library'}</button>{zLogin && <form className="login" onSubmit={loginZ}><input type="email" required value={zEmail} onChange={(e) => setZEmail(e.target.value)} placeholder="Correo"/><input type="password" required value={zPassword} onChange={(e) => setZPassword(e.target.value)} placeholder="Contraseña (no se guarda)"/><button disabled={!!busy}>Conectar</button><small>Solo se almacena el token de sesión en este dispositivo.</small></form>}</>}
      </div>}
      <form className="search" onSubmit={search}><Search size={19}/><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Título, autor o ISBN"/><button disabled={!!busy || q.trim().length < 2}>Buscar</button></form>
      <details className="filters"><summary>Filtros de búsqueda</summary><div className="filter-grid">
        <label>Buscar en<select value={filtros.modo} onChange={(e) => setFiltros({ ...filtros, modo: e.target.value })}><option value="todo">Todo</option><option value="titulo">Título</option><option value="autor">Autor</option></select></label>
        <label>Formato<select value={filtros.extension} onChange={(e) => setFiltros({ ...filtros, extension: e.target.value })}>{EXTENSIONES.map((x) => <option key={x} value={x}>{x ? x.toUpperCase() : 'Cualquiera'}</option>)}</select></label>
        <label>Idioma<select value={filtros.idioma} onChange={(e) => setFiltros({ ...filtros, idioma: e.target.value })}>{IDIOMAS_LIBROS.map(([id,label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <label>Año<input inputMode="numeric" maxLength={4} value={filtros.anio} onChange={(e) => setFiltros({ ...filtros, anio: e.target.value.replace(/\D/g,'') })} placeholder="2020"/></label>
      </div></details>
      {busy && <div className="status"><span className="spinner"/>{busy}</div>}
      <div className="results">{items.map((b) => <article key={b.md5 || b.zid}>
        <div className="cover">{b.portada ? <img src={b.portada} alt="" loading="lazy"/> : <BookOpen/>}</div><div className="book-info"><h2>{b.titulo}</h2><p>{b.autor}{b.anio ? ` · ${b.anio}` : ''}{b.editorial ? ` · ${b.editorial}` : ''}</p><div className="chips"><span>{b.extension?.toUpperCase() || 'EBOOK'}</span>{b.tamano && <span>{b.tamano}</span>}{b.idioma && <span>{b.idioma}</span>}</div><button className="download" disabled={!!busy} onClick={() => download(b)}><Download size={15}/>Guardar en mi dispositivo</button></div>
      </article>)}</div>
      {more && <button className="more" disabled={!!busy} onClick={() => search(null, page + 1)}>Cargar más resultados</button>}
      {!items.length && !busy && <div className="empty"><BookOpen/><p>Busca un libro por título, autor o ISBN.</p></div>}
    </section> : <section><h2 className="section-title">Guardados en este dispositivo <small>{books.length} archivos</small></h2>
      {books.length ? <div className="results">{books.map((b) => <article key={b.id}><div className="cover"><BookOpen/></div><div className="book-info"><h2>{b.titulo}</h2><p>{b.autor || 'Autor no indicado'}</p><div className="chips"><span>{b.extension.toUpperCase()}</span><span>{size(b.tamano)}</span></div><div className="actions"><button className="download" onClick={() => exportBook(b)}><Download size={15}/>Exportar archivo</button><button className="remove" aria-label="Eliminar" onClick={async () => { await removeBook(b.id); await refresh() }}><Trash2 size={16}/></button></div></div></article>)}</div> : <div className="empty"><Library/><p>Tus descargas aparecerán aquí y se guardan solo en este dispositivo.</p><button onClick={() => setTab('buscar')}>Buscar libros</button></div>}
    </section>}
    {message && <div className="toast" role="status">{message}</div>}
    <footer><span><Wifi size={14}/>Archivos en almacenamiento interno del dispositivo</span><span><WifiOff size={14}/>Sin IA · sin traducción</span></footer>
  </main>
}

createRoot(document.getElementById('root')).render(<App />)

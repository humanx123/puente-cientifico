// Pestañas LibGen, Z-Library y Directa de Literatura, y el interruptor de Tor (como en la app de escritorio).
import { useEffect, useRef, useState } from 'react'
import { editorialesDe, filtrarEditorial } from '../editorial.js'
import { Download, ExternalLink, Loader2, Search, ShieldAlert, SlidersHorizontal, Square, Zap } from 'lucide-react'
import { EXTENSIONES, IDIOMAS_LIBROS, TEMAS_LIBGEN, ZLIB_OFICIAL, bajarLibro, buscarLibgen, buscarZlib, conectadoZ, enlaceLibro } from '../libros.js'
import { expandir, resolver, tipoConsulta } from '../directa.js'
import { TorHttp, estadoTor, fijarTor, nativo, torPedido } from '../red.js'
import { esPdf, pedir } from '../red.js'
import { guardarPref, leerPref } from '../datos.js'
import { importarBytes } from './Biblioteca.jsx'
import { abrirFuera, useAviso } from '../ui.jsx'

// ---------------------------------------------------------------------------
// Tor (Orbot)
// ---------------------------------------------------------------------------
export function useTor() {
  const [pedido, setPedido] = useState(torPedido())
  const [st, setSt] = useState({ disponible: nativo(), instalado: false, listo: false })
  useEffect(() => {
    let vivo = true
    const leer = () => estadoTor().then((x) => { if (vivo) setSt(x) })
    leer()
    const t = setInterval(leer, 3000)
    const sinc = () => setPedido(torPedido())
    window.addEventListener('pc-tor', sinc)
    return () => { vivo = false; clearInterval(t); window.removeEventListener('pc-tor', sinc) }
  }, [])
  const cambiar = (v) => { fijarTor(v); setPedido(v); window.dispatchEvent(new Event('pc-tor')) }
  return { pedido, ...st, cambiar }
}

export function TorChip() {
  const avisar = useAviso()
  const tor = useTor()
  const clic = async () => {
    if (!tor.disponible) return avisar('Tor solo está en la app Android (con Orbot). En el navegador la conexión es directa.', 'info', 6000)
    if (tor.pedido) { tor.cambiar(false); return avisar('Conexión directa.', 'info') }
    if (!tor.instalado && !tor.listo) {
      avisar('Tor necesita Orbot, la app oficial de Tor para Android. Te llevo a instalarla.', 'info', 7000)
      return TorHttp.instalar().catch(() => abrirFuera('https://play.google.com/store/apps/details?id=org.torproject.android'))
    }
    tor.cambiar(true)
    if (!tor.listo) {
      await TorHttp.iniciar({ abrir: true }).catch(() => {})
      avisar('Activa la conexión en Orbot y vuelve: Puente usará Tor para LibGen, Z-Library y Sci-Hub.', 'info', 8000)
    } else avisar('Tor activado para LibGen, Z-Library y Sci-Hub.', 'ok')
  }
  const estado = !tor.pedido ? '' : tor.listo ? 'listo' : 'iniciando'
  const etiqueta = !tor.disponible ? 'Conexión directa' : !tor.pedido ? 'Tor en espera' : tor.listo ? 'Tor conectado' : 'Tor: esperando a Orbot'
  return (
    <button className={`tor-chip ${estado}`} onClick={clic} title="Activa o desactiva Tor (solo LibGen, Z-Library y Sci-Hub)">
      <span className="punto" /><ShieldAlert size={14} />{etiqueta}
    </button>
  )
}

// Portadas: en la app se piden por la misma ruta que la búsqueda (Tor si está activo) y solo al verse en pantalla.
const portadas = new Map()
function Portada({ url }) {
  const ref = useRef(null)
  const [src, setSrc] = useState(() => (nativo() ? portadas.get(url) || '' : url))
  const [mal, setMal] = useState(false)
  useEffect(() => {
    if (!nativo() || src || !url) return
    const el = ref.current
    let vivo = true
    const io = new IntersectionObserver(async ([e]) => {
      if (!e.isIntersecting) return
      io.disconnect()
      try {
        let p = portadas.get(url)
        if (!p) {
          const r = await pedir(url, { binario: true, tiempo: 30000 })
          if (r.status >= 400 || /text\/html|json/.test(r.tipo || '')) throw new Error()
          p = URL.createObjectURL(new Blob([r.bytes], { type: /^image\//.test(r.tipo || '') ? r.tipo : 'image/jpeg' }))
          portadas.set(url, p)
        }
        if (vivo) setSrc(p)
      } catch { if (vivo) setMal(true) }
    }, { rootMargin: '200px' })
    if (el) io.observe(el)
    return () => { vivo = false; io.disconnect() }
  }, [url, src])
  if (!url || mal) return <div className="sin-portada" />
  return src ? <img src={src} alt="" loading="lazy" onError={() => setMal(true)} /> : <div ref={ref} className="sin-portada" />
}

// Resultados y progreso en memoria: se conservan al cambiar de vista mientras la app siga abierta.
const memoria = {}

const soloApp = (
  <div className="nota">LibGen, Z-Library y Sci-Hub no permiten consultas desde el navegador. Funcionan en la <b>app Android</b> (con Tor opcional mediante Orbot).</div>
)

// ---------------------------------------------------------------------------
// LibGen / Z-Library
// ---------------------------------------------------------------------------
export function Libros({ fuente, alAgregar, abrirDoc }) {
  const avisar = useAviso()
  const esZ = fuente === 'zlib'
  const clavePref = `lit.${fuente}`
  const [f, setF] = useState(() => ({ q: '', modo: 'todo', temas: ['libros'], extension: '', idioma: '', anio: '', orden: 'relevancia', ...leerPref(clavePref, {}) }))
  const [verFiltros, setVerFiltros] = useState(false)
  const [editorial, setEditorial] = useState('')
  const [res, setRes] = useState(() => memoria[fuente]?.res || null)
  const [pagina, setPagina] = useState(() => memoria[fuente]?.pagina || 1)
  const [bajando, setBajando] = useState(() => memoria[fuente]?.bajando || {})
  useEffect(() => { memoria[fuente] = { res, pagina, bajando } }, [fuente, res, pagina, bajando])
  const [buscando, setBuscando] = useState(false)
  const poner = (k, v) => setF((x) => { const n = { ...x, [k]: v }; guardarPref(clavePref, { ...n, q: n.q }); return n })

  const buscar = async (e, pag = 1) => {
    e?.preventDefault()
    if (!f.q.trim()) return
    setBuscando(true)
    try {
      const r = await (esZ ? buscarZlib : buscarLibgen)(f.q, { ...f, pagina: pag })
      setRes((prev) => (pag > 1 && prev ? { ...r, libros: [...prev.libros, ...r.libros.filter((l) => !prev.libros.some((p) => (p.md5 || p.zid) === (l.md5 || l.zid)))] } : r))
      setPagina(pag)
      if (!r.libros.length && pag === 1) avisar('Sin resultados. Prueba con menos palabras, otro idioma o sin filtros.', 'info')
    } catch (err) { avisar(err.message, 'error', 10000) } finally { setBuscando(false) }
  }

  // Actualiza también la memoria, para que una descarga que termina con la vista cerrada no quede «en curso».
  const marcar = (id, v) => {
    if (memoria[fuente]) memoria[fuente].bajando = { ...memoria[fuente].bajando, [id]: v }
    setBajando((b) => ({ ...b, [id]: v }))
  }

  const descargar = async (l) => {
    const id = l.md5 || l.zid
    marcar(id, 'Buscando enlace…')
    try {
      const { url, via } = await enlaceLibro(l)
      if (l.extension && l.extension !== 'pdf') {
        // El lector de la app solo abre PDF: los EPUB, DJVU, MOBI… se descargan con el navegador del sistema.
        abrirFuera(url)
        avisar(`${l.extension.toUpperCase()}: se abre la descarga en el navegador (el lector solo abre PDF).`, 'info', 7000)
        marcar(id, false)
        return
      }
      marcar(id, `Descargando (${via})…`)
      const bytes = await bajarLibro(url)
      if (!esPdf(bytes)) throw new Error('El archivo descargado no es un PDF.')
      const d = await importarBytes(bytes, `${l.titulo}.pdf`, { titulo: l.titulo, autores: l.autores?.join(', '), anio: l.anio, doi: l.doi })
      alAgregar(d.id)
      avisar(`Libro añadido a la biblioteca (${via}).`, 'ok')
      marcar(id, 'ok:' + d.id)
    } catch (err) {
      avisar(err.message, 'error', 10000)
      marcar(id, false)
    }
  }

  const lista = res ? filtrarEditorial(res.libros, editorial) : null
  const filtrosActivos = [editorial && `editorial: ${editorial}`, f.modo !== 'todo' && (f.modo === 'titulo' ? 'título' : 'autor'), f.extension, f.idioma && IDIOMAS_LIBROS.find(([c]) => c === f.idioma)?.[1], f.anio].filter(Boolean)

  return (
    <>
      {!nativo() && soloApp}
      <p className="tenue">
        {esZ
          ? <>Millones de libros mediante la API de Z-Library. Buscar no necesita cuenta. Para descargar directamente inicia sesión en <b>Ajustes → Literatura</b> (cuenta gratuita con límite diario); sin sesión se descarga por md5 desde LibGen.{conectadoZ() ? <b> · Sesión iniciada.</b> : <> <button type="button" className="enlace" onClick={() => abrirFuera(`${ZLIB_OFICIAL}/login`)}>Iniciar sesión en la web oficial (z-library.sk)</button></>}</>
          : <>Library Genesis: libros, ficción, artículos, revistas, cómics y normas. El espejo se cambia en <b>Ajustes → Literatura</b>.</>}
      </p>
      <form className="fila" onSubmit={buscar}>
        <input className="entrada" style={{ flex: 1, minWidth: 200 }} value={f.q} onChange={(e) => poner('q', e.target.value)} placeholder={esZ ? 'Título, autor o ISBN' : 'Título, autor, ISBN o serie (mín. 3 letras)'} />
        <button className="btn primario" disabled={buscando || !f.q.trim()}>{buscando ? <Loader2 size={16} className="girar" /> : <Search size={16} />}Buscar</button>
      </form>
      <div className="fila">
        <button type="button" className={`btn chico ${verFiltros ? 'activo' : ''}`} onClick={() => setVerFiltros(!verFiltros)}><SlidersHorizontal size={14} />Filtros{filtrosActivos.length ? ` (${filtrosActivos.length})` : ''}</button>
        {filtrosActivos.length > 0 && <span className="tenue">{filtrosActivos.join(' · ')}</span>}
      </div>
      {verFiltros && (
        <div className="caja"><div className="caja-cuerpo col">
          <div className="fila">
            <label className="campo"><span>Buscar en</span>
              <select className="entrada" value={f.modo} onChange={(e) => poner('modo', e.target.value)}><option value="todo">Todo</option><option value="titulo">Título</option><option value="autor">Autor</option></select></label>
            <label className="campo"><span>Tipo de archivo</span>
              <select className="entrada" value={f.extension} onChange={(e) => poner('extension', e.target.value)}>{EXTENSIONES.map((x) => <option key={x} value={x}>{x ? x.toUpperCase() : 'Cualquiera'}</option>)}</select></label>
            <label className="campo"><span>Idioma</span>
              <select className="entrada" value={f.idioma} onChange={(e) => poner('idioma', e.target.value)}>{IDIOMAS_LIBROS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>
            <label className="campo"><span>Año</span><input className="entrada" inputMode="numeric" maxLength={4} style={{ width: 90 }} value={f.anio} onChange={(e) => poner('anio', e.target.value.replace(/\D/g, ''))} placeholder="2020" /></label>
            <label className="campo"><span>Editorial</span><input className="entrada" list="editoriales-libros" style={{ width: 170 }} value={editorial} onChange={(e) => setEditorial(e.target.value)} placeholder="Springer, Elsevier…" autoCapitalize="off" />
              <datalist id="editoriales-libros">{editorialesDe(res?.libros).map((e) => <option key={e} value={e} />)}</datalist></label>
            {esZ && <label className="campo"><span>Ordenar</span>
              <select className="entrada" value={f.orden} onChange={(e) => poner('orden', e.target.value)}><option value="relevancia">Relevancia</option><option value="populares">Populares</option><option value="recientes">Recientes</option><option value="anio">Año</option><option value="titulo">Título</option></select></label>}
          </div>
          {!esZ && (
            <div className="chips">
              {TEMAS_LIBGEN.map(([id, , nombre]) => (
                <button type="button" key={id} className={`chip-btn ${f.temas.includes(id) ? 'on' : ''}`}
                  onClick={() => poner('temas', f.temas.includes(id) ? (f.temas.length > 1 ? f.temas.filter((x) => x !== id) : f.temas) : [...f.temas, id])}>{nombre}</button>
              ))}
            </div>
          )}
          <button type="button" className="enlace" onClick={() => setF((x) => { const n = { ...x, modo: 'todo', extension: '', idioma: '', anio: '', temas: ['libros'] }; guardarPref(clavePref, n); setEditorial(''); return n })}>quitar filtros</button>
        </div></div>
      )}
      {res && <p className="tenue mono" style={{ fontSize: 11.5 }}>{editorial ? `${lista.length} de ${res.libros.length}` : res.libros.length} resultado(s){editorial ? ` · editorial «${editorial}»` : ''}{res.ruta}</p>}
      {res && editorial && !lista.length && <p className="tenue">Ninguno de estos resultados es de esa editorial. <button type="button" className="enlace" onClick={() => setEditorial('')}>Quitar el filtro</button></p>}
      {lista?.map((l) => {
        const id = l.md5 || l.zid
        const b = bajando[id]
        return (
          <article key={id} className="obra libro">
            <Portada url={l.portada} />
            <div className="col" style={{ gap: 6 }}>
              <h4>{l.titulo}</h4>
              <p className="tenue">{l.autor}{l.anio ? ` · ${l.anio}` : ''}{l.editorial ? ` · ${l.editorial}` : ''}</p>
              <div className="chips">
                {l.extension && <span className={`chip ${l.extension === 'pdf' ? 'verde' : ''}`}>{l.extension.toUpperCase()}</span>}
                {l.tamano && <span className="chip">{l.tamano}</span>}
                {l.idioma && <span className="chip">{l.idioma}</span>}
                {l.paginas && l.paginas !== '0' && <span className="chip">{l.paginas} PÁG.</span>}
              </div>
              <div className="fila">
                {typeof b === 'string' && b.startsWith('ok:')
                  ? <button className="btn chico primario" onClick={() => abrirDoc(b.slice(3))}>Abrir en el lector</button>
                  : <button className="btn chico primario" disabled={!!b || !nativo()} onClick={() => descargar(l)}>{b ? <Loader2 size={14} className="girar" /> : <Download size={14} />}{b || (l.extension === 'pdf' || !l.extension ? 'Añadir a la biblioteca' : `Descargar ${l.extension.toUpperCase()}`)}</button>}
                {l.pagina && <button className="btn chico" onClick={() => abrirFuera(l.pagina)}><ExternalLink size={14} />Ver</button>}
              </div>
            </div>
          </article>
        )
      })}
      {res?.hayMas && <button className="btn" disabled={buscando} onClick={() => buscar(null, pagina + 1)}>{buscando ? <Loader2 size={16} className="girar" /> : null}Cargar más</button>}
      <p className="aviso-legal tenue" style={{ fontSize: 12 }}><ShieldAlert size={13} style={{ verticalAlign: -2 }} /> Usa LibGen, Z-Library y Sci-Hub conforme a la legislación de derechos de autor de tu país.</p>
    </>
  )
}

// ---------------------------------------------------------------------------
// Directa (lote de DOI / PMID / URL / títulos)
// ---------------------------------------------------------------------------
export function Directa({ alAgregar, abrirDoc }) {
  const avisar = useAviso()
  const [texto, setTexto] = useState(() => leerPref('lit.lote', ''))
  const [fuente, setFuente] = useState(() => leerPref('lit.lote.fuente', 'auto'))
  const [items, setItems] = useState(() => memoria.directa || [])
  useEffect(() => { memoria.directa = items }, [items])
  const [activo, setActivo] = useState(false)
  const parar = useRef(false)
  const act = (i, cambios) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, ...cambios } : x)))

  const empezar = async () => {
    let lista
    try { lista = expandir(texto) } catch (e) { return avisar(e.message, 'error') }
    if (!lista.length) return
    guardarPref('lit.lote', texto)
    setItems(lista.map((q) => ({ q, tipo: tipoConsulta(q), estado: 'espera', msg: 'En cola' })))
    setActivo(true); parar.current = false
    let ok = 0
    for (let i = 0; i < lista.length; i++) {
      if (parar.current) { act(i, { estado: 'mal', msg: 'Detenido' }); continue }
      act(i, { estado: 'curso', msg: 'Empezando…' })
      try {
        const r = await resolver(lista[i], { fuente, alPaso: (m) => act(i, { msg: m }) })
        const titulo = r.meta?.titulo || lista[i]
        const d = await importarBytes(r.bytes, `${titulo.slice(0, 80)}.pdf`, { titulo: r.meta?.titulo, autores: r.meta?.autores, anio: r.meta?.anio, doi: r.meta?.doi })
        alAgregar(d.id); ok++
        act(i, { estado: 'ok', msg: `Añadido (${r.via})`, doc: d.id })
      } catch (e) { act(i, { estado: 'mal', msg: e.message }) }
    }
    setActivo(false)
    avisar(`${ok} de ${lista.length} PDF añadidos a la biblioteca.`, ok ? 'ok' : 'error')
  }

  return (
    <>
      <div className="caja">
        <div className="caja-cab"><span>Consultas · una por línea</span></div>
        <div className="caja-cuerpo col">
          <textarea className="entrada mono" rows={7} value={texto} onChange={(e) => setTexto(e.target.value)}
            placeholder={'10.1038/s41586-020-2012-7\n32015507\nhttps://doi.org/10.1126/science.abb2507\nhttps://ejemplo.org/articulo.pdf\n10.1371/journal.pone.{0000200-0000205}'} />
          <p className="tenue" style={{ fontSize: 12.5 }}>Admite <b>DOI</b>, <b>PMID</b>, <b>URL</b> de artículo o de PDF y <b>títulos</b>. Los rangos <span className="mono">{'{1-10}'}</span> generan una consulta por número. Máximo 500.</p>
          <div className="fila">
            <label className="campo"><span>Fuente</span>
              <select className="entrada" value={fuente} onChange={(e) => { setFuente(e.target.value); guardarPref('lit.lote.fuente', e.target.value) }}>
                <option value="auto">Automática: acceso abierto y luego Sci-Hub</option>
                <option value="abierto">Solo acceso abierto</option>
                <option value="scihub">Solo Sci-Hub</option>
              </select></label>
            {activo
              ? <button className="btn" onClick={() => { parar.current = true }}><Square size={15} />Detener</button>
              : <button className="btn primario" disabled={!texto.trim()} onClick={empezar}><Zap size={15} />Descargar todo</button>}
          </div>
          {!nativo() && <div className="nota">En el navegador solo se descargan copias de acceso abierto que lo permitan. Sci-Hub y Tor funcionan en la app Android.</div>}
        </div>
      </div>
      {items.length > 0 && (
        <div className="caja"><div className="caja-cab"><span>Progreso</span><span className="tenue mono">{items.filter((x) => x.estado === 'ok').length}/{items.length}</span></div>
          <div className="caja-cuerpo">
            {items.map((x, i) => (
              <div key={i} className="lote-item">
                {x.estado === 'curso' ? <Loader2 size={15} className="girar" /> : <span className={x.estado === 'ok' ? 'ok' : x.estado === 'mal' ? 'mal' : 'tenue'}>{x.estado === 'ok' ? '✓' : x.estado === 'mal' ? '✕' : '·'}</span>}
                <div className="col" style={{ gap: 2, flex: 1 }}>
                  <span className="mono">{x.q} <span className="tenue">({x.tipo})</span></span>
                  <span className={x.estado === 'mal' ? 'mal' : 'tenue'}>{x.msg}</span>
                </div>
                {x.doc && <button className="btn chico" onClick={() => abrirDoc(x.doc)}>Abrir</button>}
              </div>
            ))}
          </div>
        </div>
      )}
      <p className="aviso-legal tenue" style={{ fontSize: 12 }}><ShieldAlert size={13} style={{ verticalAlign: -2 }} /> La app prioriza copias de acceso abierto. Usa Sci-Hub conforme a la legislación de tu país. Espejos y Tor se configuran en <b>Ajustes → Literatura</b>.</p>
    </>
  )
}

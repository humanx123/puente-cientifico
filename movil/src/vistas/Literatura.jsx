import { useRef, useState } from 'react'
import { BookOpen, Library, Zap, Search, Download, ExternalLink, Loader2, Languages, SlidersHorizontal, Sparkles, X } from 'lucide-react'
import { descargarPdf } from '../literatura.js'
import { FUENTES, TIPOS, buscarEn, disponible, fuente, ordenar } from '../fuentes.js'
import { buscarConIA } from '../busquedaIA.js'
import { conversar, IDIOMAS, motorListo } from '../motor.js'
import { guardarPref, leerPref } from '../datos.js'
import { importarBytes } from './Biblioteca.jsx'
import { Cabecera, abrirFuera, useAviso } from '../ui.jsx'
import { Directa, Libros, TorChip } from './LiteraturaLibros.jsx'

const FILTROS_INICIALES = { titulo: '', autor: '', desde: '', hasta: '', tipo: '', soloPdf: false, soloAbiertos: false, orden: 'relevancia' }
const soloAnio = (v) => v.replace(/\D/g, '').slice(0, 4)

function Articulos({ cfg, alAgregar, abrirDoc, irA }) {
  const avisar = useAviso()
  const [modo, setModoE] = useState(() => leerPref('lit.modo', 'normal'))
  const [q, setQ] = useState('')
  const [pregunta, setPregunta] = useState('')
  const [sel, setSelE] = useState(() => leerPref('lit.fuentes', []))
  const [f, setF] = useState(() => ({ ...FILTROS_INICIALES, ...leerPref('lit.filtros', {}) }))
  const [verFiltros, setVerFiltros] = useState(false)
  const [res, setRes] = useState(null)
  const [buscando, setBuscando] = useState('')
  const [bajando, setBajando] = useState({})
  const [resumenes, setResumenes] = useState({})
  const cancelar = useRef(null)

  const setModo = (m) => { setModoE(m); guardarPref('lit.modo', m) }
  const setSel = (s) => { setSelE(s); guardarPref('lit.fuentes', s) }
  const cambiar = (k, v) => setF((x) => { const n = { ...x, [k]: v }; guardarPref('lit.filtros', n); return n })
  const disponibles = FUENTES.filter(disponible)
  const todas = sel.length === 0
  const alternar = (id) => setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id])
  const activos = [f.titulo && 'título', f.autor && 'autor', (f.desde || f.hasta) && 'año', f.tipo && TIPOS[f.tipo].toLowerCase(), f.soloPdf && 'con PDF', f.soloAbiertos && 'abiertos'].filter(Boolean)
  const quitarFiltros = () => { const n = { ...FILTROS_INICIALES, orden: f.orden }; setF(n); guardarPref('lit.filtros', n) }

  const ids = () => (todas ? disponibles.map((x) => x.id) : sel)
  const buscar = async (mas = false) => {
    if (!q.trim() && !f.titulo.trim() && !f.autor.trim()) { avisar('Escribe un tema, o un título o autor en los filtros.', 'error'); return }
    setBuscando(mas ? 'Cargando más…' : 'Buscando…')
    try {
      const r = await buscarEn(ids(), { ...f, consulta: q }, mas ? res : null)
      setRes((prev) => (mas && prev ? { ...r, ia: null, obras: [...prev.obras, ...r.obras.filter((o) => !prev.obras.some((p) => p.id === o.id))] } : { ...r, ia: null }))
      const errores = Object.values(r.porFuente).filter((v) => v.error)
      if (errores.length && !r.obras.length) avisar(errores.map((v) => v.error).join(' '), 'error', 8000)
    } catch (e) { avisar(e.message, 'error') } finally { setBuscando('') }
  }

  const buscarIA = async () => {
    if (!pregunta.trim()) return
    if (!motorListo(cfg)) { avisar('Primero configura el motor de IA en Ajustes.', 'error'); irA?.('ajustes'); return }
    const c = new AbortController()
    cancelar.current = c
    setBuscando('Interpretando la pregunta…')
    try {
      const r = await buscarConIA(cfg, pregunta.trim(), { fuentesForzadas: todas ? null : sel, alPaso: setBuscando, signal: c.signal, alAvisar: (t) => avisar(t, 'info', 3500) })
      setRes({ obras: r.obras, porFuente: r.porFuente, quedan: false, ia: r })
      if (!r.obras.length) avisar('No encontré resultados. Prueba a reformular la pregunta.', 'error')
    } catch (e) { if (!c.signal.aborted) avisar(e.message, 'error', 9000) } finally { setBuscando(''); cancelar.current = null }
  }

  const agregar = async (o) => {
    setBajando((b) => ({ ...b, [o.id]: true }))
    try {
      const bytes = await descargarPdf(o.pdf)
      const d = await importarBytes(bytes, `${o.titulo}.pdf`, { titulo: o.titulo, autores: o.autores, anio: o.anio, doi: o.doi })
      alAgregar(d.id)
      avisar('PDF añadido a la biblioteca.', 'ok')
      setBajando((b) => ({ ...b, [o.id]: 'ok:' + d.id }))
    } catch (e) {
      avisar(e.message, 'error', 9000)
      setBajando((b) => ({ ...b, [o.id]: false }))
    }
  }

  const resumir = async (o) => {
    setResumenes((r) => ({ ...r, [o.id]: '…' }))
    try {
      const t = await conversar(cfg, [{ role: 'user', content: `Traduce al ${IDIOMAS[cfg.idioma] || 'español'} y resume en 3–4 frases claras este resumen científico. Responde solo con el texto.\n\nTítulo: ${o.titulo}\n\n${o.resumen}` }])
      setResumenes((r) => ({ ...r, [o.id]: t }))
    } catch (e) { avisar(e.message, 'error', 8000); setResumenes((r) => ({ ...r, [o.id]: '' })) }
  }

  const obras = res ? (res.ia ? res.obras : ordenar(res.obras, f.orden)) : []
  const plan = res?.ia?.plan

  const tarjeta = (o, i, numerar = false) => {
    const b = bajando[o.id]
    return (
      <article key={o.id} className="obra">
        <h4>{numerar && <span className="num">{i + 1}</span>}{o.titulo}</h4>
        <p className="tenue">{o.autores}{o.anio ? ` · ${o.anio}` : ''}{o.revista ? ` · ${o.revista}` : ''}</p>
        {o.motivo && <p className="motivo"><Sparkles size={13} /> {o.motivo}</p>}
        <div className="chips">
          {(o.fuentes || [o.fuente]).map((x) => <span key={x} className="chip">{fuente(x)?.nombre || x}</span>)}
          {o.tipo && TIPOS[o.tipo] && <span className="chip">{TIPOS[o.tipo].toUpperCase()}</span>}
          {o.pdf ? <span className="chip verde">PDF</span> : o.abierto ? <span className="chip verde">ACCESO ABIERTO</span> : null}
          {o.citas > 0 && <span className="chip">{o.citas} CITAS</span>}
          {o.doi && <span className="chip mono">{o.doi}</span>}
        </div>
        {resumenes[o.id] && <p className="resumen">{resumenes[o.id]}</p>}
        <div className="fila">
          {o.pdf && (typeof b === 'string'
            ? <button className="btn chico primario" onClick={() => abrirDoc(b.slice(3))}>Abrir en el lector</button>
            : <button className="btn chico primario" disabled={!!b} onClick={() => agregar(o)}>{b ? <Loader2 size={14} className="girar" /> : <Download size={14} />}Añadir PDF</button>)}
          {o.resumen && !resumenes[o.id] && <button className="btn chico" onClick={() => resumir(o)}><Languages size={14} />Resumen en {IDIOMAS[cfg.idioma]}</button>}
          {o.enlace && !o.pdf && <button className="btn chico" onClick={async () => { await navigator.clipboard?.writeText(o.enlace); avisar('Enlace copiado; no se abrió ninguna página externa.', 'info') }}><ExternalLink size={14} />Copiar enlace</button>}
        </div>
      </article>
    )
  }

  return (
    <>
      <div className="fila entre">
        <span className="tenue mono" style={{ fontSize: 11.5 }}>{todas ? 'Todas las fuentes' : sel.map((x) => fuente(x)?.nombre).join(', ')}</span>
        <div className="segmentos">
          <button className={modo === 'normal' ? 'on' : ''} onClick={() => setModo('normal')}><Search size={13} /> Normal</button>
          <button className={modo === 'ia' ? 'on' : ''} onClick={() => setModo('ia')}><Sparkles size={13} /> Con IA</button>
        </div>
      </div>

      <div className="caja">
        <div className="caja-cab"><span>Buscar en</span><span className="tenue mono">{todas ? 'todas' : `${sel.length} de ${disponibles.length}`}</span></div>
        <div className="caja-cuerpo">
          <div className="chips">
            <button type="button" className={`chip-btn ${todas ? 'on' : ''}`} onClick={() => setSel([])}>Todas</button>
            {FUENTES.map((x) => {
              const ok = disponible(x)
              return (
                <button type="button" key={x.id} className={`chip-btn ${!todas && sel.includes(x.id) ? 'on' : ''}`} disabled={!ok} title={ok ? x.desc : 'Solo en la app Android'} onClick={() => alternar(x.id)}>
                  {x.nombre}{!ok && ' · solo app'}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {modo === 'normal' ? (
        <form className="col" onSubmit={(e) => { e.preventDefault(); buscar(false) }}>
          <div className="fila nowrap">
            <input className="entrada" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tema o palabras clave (en inglés da más resultados)" />
            <button className="btn primario" disabled={!!buscando}>{buscando ? <Loader2 size={16} className="girar" /> : <Search size={16} />}Buscar</button>
          </div>
          <div className="fila">
            <button type="button" className={`btn chico ${verFiltros ? 'primario' : ''}`} onClick={() => setVerFiltros((v) => !v)}><SlidersHorizontal size={14} />Filtros{activos.length ? ` (${activos.length})` : ''}</button>
            {activos.length > 0 && <span className="tenue">{activos.join(' · ')}</span>}
            {activos.length > 0 && <button type="button" className="enlace" onClick={quitarFiltros}>quitar filtros</button>}
          </div>
          {verFiltros && (
            <div className="caja">
              <div className="caja-cuerpo col">
                <label className="campo"><span>Título contiene</span><input className="entrada" value={f.titulo} onChange={(e) => cambiar('titulo', e.target.value)} placeholder="p. ej. gut microbiota" /></label>
                <label className="campo"><span>Autor</span><input className="entrada" value={f.autor} onChange={(e) => cambiar('autor', e.target.value)} placeholder="Apellido (y nombre)" /></label>
                <div className="fila">
                  <label className="campo"><span>Año desde</span><input className="entrada corta" inputMode="numeric" value={f.desde} onChange={(e) => cambiar('desde', soloAnio(e.target.value))} placeholder="2015" /></label>
                  <label className="campo"><span>Hasta</span><input className="entrada corta" inputMode="numeric" value={f.hasta} onChange={(e) => cambiar('hasta', soloAnio(e.target.value))} placeholder={String(new Date().getFullYear())} /></label>
                  <label className="campo"><span>Tipo de documento</span>
                    <select className="entrada" value={f.tipo} onChange={(e) => cambiar('tipo', e.target.value)}>
                      {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </label>
                  <label className="campo"><span>Ordenar</span>
                    <select className="entrada" value={f.orden} onChange={(e) => cambiar('orden', e.target.value)}>
                      <option value="relevancia">Relevancia</option><option value="recientes">Más recientes</option><option value="citas">Más citados</option>
                    </select>
                  </label>
                </div>
                <div className="fila">
                  <label className="casilla"><input type="checkbox" checked={f.soloPdf} onChange={(e) => cambiar('soloPdf', e.target.checked)} />Archivo: solo con PDF descargable</label>
                  <label className="casilla"><input type="checkbox" checked={f.soloAbiertos} onChange={(e) => cambiar('soloAbiertos', e.target.checked)} />Solo acceso abierto</label>
                </div>
              </div>
            </div>
          )}
        </form>
      ) : (
        <form className="col" onSubmit={(e) => { e.preventDefault(); buscarIA() }}>
          <textarea className="entrada" rows={3} value={pregunta} onChange={(e) => setPregunta(e.target.value)}
            placeholder="Pregunta en lenguaje natural. Ej.: estudios desde 2020 sobre microbiota intestinal y depresión, con PDF gratis" />
          <div className="fila">
            {buscando && cancelar.current
              ? <button type="button" className="btn peligro" onClick={() => cancelar.current?.abort()}><X size={16} />Detener</button>
              : <button className="btn primario" disabled={!pregunta.trim()}><Sparkles size={16} />Buscar con IA</button>}
            <span className="tenue">La IA elige términos, filtros y fuentes{todas ? '' : ' (entre las que marcaste)'}, busca y ordena por pertinencia.</span>
          </div>
        </form>
      )}

      {buscando && <p className="nota"><Loader2 size={14} className="girar" /> {buscando}</p>}

      {plan && (
        <div className="caja">
          <div className="caja-cab"><span>Síntesis de la IA</span></div>
          <div className="caja-cuerpo col">
            {res.ia.sintesis && <p className="resumen">{res.ia.sintesis}</p>}
            {res.ia.aviso && <div className="nota error">No pude ordenar los resultados con IA ({res.ia.aviso}). Se muestran en el orden de las fuentes.</div>}
            <div className="chips">
              <span className="chip senal">«{plan.consulta}»</span>
              {plan.autor && <span className="chip">autor: {plan.autor}</span>}
              {(plan.desde || plan.hasta) && <span className="chip">{plan.desde || '…'}–{plan.hasta || '…'}</span>}
              {plan.tipo && <span className="chip">{TIPOS[plan.tipo]}</span>}
              {plan.soloPdf && <span className="chip verde">con PDF</span>}
              {plan.fuentes.map((x) => <span key={x} className="chip">{fuente(x)?.nombre}</span>)}
            </div>
            {plan.explicacion && <p className="tenue">{plan.explicacion}</p>}
          </div>
        </div>
      )}

      {res && (
        <p className="tenue mono estado-fuentes">
          {Object.entries(res.porFuente).map(([id, v]) => (
            <span key={id} className={v.error ? 'mal' : ''} title={v.error || ''}>{fuente(id)?.nombre}: {v.error ? 'error' : v.omitida ? v.omitida : (v.total || 0).toLocaleString('es-MX')}</span>
          ))}
        </p>
      )}
      <div className="col">{obras.map((o, i) => tarjeta(o, i, !!res?.ia && !!o.motivo))}</div>
      {res?.ia?.resto?.length > 0 && (
        <details className="mas-resultados">
          <summary>Otros {res.ia.resto.length} resultados encontrados</summary>
          <div className="col">{res.ia.resto.map((o, i) => tarjeta(o, i))}</div>
        </details>
      )}
      {res && !res.ia && res.quedan && <button className="btn" disabled={!!buscando} onClick={() => buscar(true)}>Cargar más</button>}
      {!res && !buscando && (
        <div className="vacio chico">
          {modo === 'ia'
            ? 'Describe lo que necesitas y la IA buscará por ti en las fuentes abiertas.'
            : `Busca en ${disponibles.length} fuentes abiertas: ${disponibles.map((x) => x.nombre).join(', ')}.`}
        </div>
      )}
    </>
  )
}

const PESTANAS = [['articulos', 'Artículos', Search], ['libgen', 'LibGen', BookOpen], ['zlib', 'Z-Library', Library], ['directa', 'Directa', Zap]]

export default function Literatura(props) {
  const [pestana, setPestana] = useState(() => leerPref('lit.pestana', 'articulos'))
  const cambiar = (p) => { setPestana(p); guardarPref('lit.pestana', p) }
  const comun = { alAgregar: props.alAgregar, abrirDoc: props.abrirDoc }
  return (
    <section className="vista">
      <Cabecera eti={`literatura · ${PESTANAS.find(([id]) => id === pestana)?.[1] || ''}`} titulo="Literatura">
        <TorChip />
      </Cabecera>
      <div className="pestanas">
        {PESTANAS.map(([id, nombre, Icono]) => (
          <button key={id} className={pestana === id ? 'on' : ''} onClick={() => cambiar(id)}><Icono size={14} />{nombre}</button>
        ))}
      </div>
      {pestana === 'articulos' && <Articulos {...props} />}
      {pestana === 'libgen' && <Libros key="libgen" fuente="libgen" {...comun} irA={props.irA} />}
      {pestana === 'zlib' && <Libros key="zlib" fuente="zlib" {...comun} irA={props.irA} />}
      {pestana === 'directa' && <Directa {...comun} />}
    </section>
  )
}

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ChevronLeft, ChevronRight, Languages, MessageSquare, Copy, Loader2, ZoomIn, ZoomOut, X, Send, Square, BookOpen, MoreVertical,
  Download, ListTree, Type, Minus, Plus, Check, Share2, ExternalLink, RefreshCw, Trash2, FileText,
} from 'lucide-react'
import { guardarDoc, guardarTraduccion, leerArchivo, leerDoc, leerPref, guardarPref, leerTraduccion } from '../datos.js'
import { abrirPdf, dibujarPagina, textoPagina } from '../pdf.js'
import { abrirLibro } from '../formatos.js'
import { IDIOMAS, SIGUE_IA, conversar, terminosDocumento, traducirParrafos } from '../motor.js'
import { nivelTitulo } from '../epub.js'
import { Modal, Progreso, useAviso } from '../ui.jsx'

const LECTURA = { tam: 18, fuente: 'serif', auto: false }
const ESCRIBIENDO = 'input,textarea,select,[contenteditable]'

/** Deslizar a los lados para pasar página; toque corto para las zonas del modo libro. */
function useGestos({ siguiente, anterior, toque, activo = true }) {
  const ini = useRef(null)
  return {
    onPointerDown: (e) => {
      if (!activo || (e.pointerType === 'mouse' && e.button !== 0)) return
      ini.current = { x: e.clientX, y: e.clientY, t: Date.now() }
    },
    onPointerUp: (e) => {
      const s = ini.current
      ini.current = null
      if (!s) return
      const dx = e.clientX - s.x
      const dy = e.clientY - s.y
      const dt = Date.now() - s.t
      if (e.pointerType === 'mouse' && String(window.getSelection?.() || '').length) return // seleccionando texto
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4 && dt < 900) { (dx < 0 ? siguiente : anterior)(); return }
      if (toque && Math.abs(dx) < 10 && Math.abs(dy) < 10 && dt < 400 && !e.target.closest('button,a,input,select,summary,details,label')) toque(e)
    },
    onPointerCancel: () => { ini.current = null },
  }
}

export default function Lector({ doc: sel, cfg, glosario, irA }) {
  const avisar = useAviso()
  const [doc, setDocE] = useState(null)
  const docRef = useRef(null)
  const [pdf, setPdf] = useState(null)
  const [pag, setPag] = useState(1)
  const [dir, setDir] = useState('')
  const [modo, setModo] = useState('ambos')
  const [zoom, setZoom] = useState(1)
  const [original, setOriginal] = useState([])
  const [trad, setTrad] = useState(null)
  const [tradOrig, setTradOrig] = useState(null)
  const [trabajo, setTrabajo] = useState(null) // { fase, valor, aviso }
  const [chat, setChat] = useState(false)
  const [menu, setMenu] = useState(false)
  const [libro, setLibro] = useState(false)
  const [controles, setControles] = useState(true)
  const [exportar, setExportar] = useState(false)
  const [verTerminos, setVerTerminos] = useState(false)
  const [lect, setLectE] = useState(() => ({ ...LECTURA, ...leerPref('lectura', {}) }))
  const lienzo = useRef(null)
  const caja = useRef(null)
  const cancelar = useRef(null)
  const cola = useRef(Promise.resolve())
  const intentadas = useRef(new Set())
  const [ancho, setAncho] = useState(360)
  const pagRef = useRef(1)
  pagRef.current = pag

  const setLect = (k, v) => setLectE((l) => { const n = { ...l, [k]: v }; guardarPref('lectura', n); return n })
  const actualizarDoc = (cambios) => {
    const nd = { ...docRef.current, ...cambios }
    docRef.current = nd
    setDocE(nd)
    guardarDoc(nd)
    return nd
  }
  const verTexto = modo !== 'pdf'
  const verPdf = !libro && modo !== 'traduccion'

  // Abrir el documento elegido
  useEffect(() => {
    if (!sel?.id) return
    let vivo = true
    let abierto
    ;(async () => {
      try {
        const [d, bytes] = await Promise.all([leerDoc(sel.id), leerArchivo(sel.id)])
        if (!d || !bytes) throw new Error('No encontré el archivo en este dispositivo.')
        // Older PDF records were saved without `formato`; recognize their file signature so they
        // are not accidentally passed to abrirLibro(), which expects doc.textos.
        const raw = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
        const header = new TextDecoder('ascii').decode(raw.subarray(0, Math.min(raw.length, 1024)))
        const esPdf = d.formato === 'pdf' || header.includes('%PDF-')
        if (esPdf) {
          if (d.formato !== 'pdf') d.formato = 'pdf'
          abierto = await abrirPdf(bytes)
        } else if (Array.isArray(d.textos)) abierto = abrirLibro(d)
        else throw new Error(`No pude abrir este ${String(d.formato || 'archivo').toUpperCase()}: faltan los datos de lectura. Vuelve a importarlo desde la biblioteca.`)
        if (!vivo) return abierto.destroy()
        docRef.current = d
        actualizarDoc({ abierto: Date.now() })
        intentadas.current = new Set()
        setPdf(abierto); setLibro(d.formato !== 'pdf'); setModo(d.formato !== 'pdf' ? 'traduccion' : 'ambos'); setPag(Math.min(d.pagina || 1, abierto.numPages)); setTrad(null)
      } catch (e) { avisar(e.message, 'error') }
    })()
    // Cambiar de sección no cancela la traducción: el motor guarda cada página en IndexedDB.
    // Solo se cierra el visor; el trabajo continúa y se reanuda desde las páginas ya guardadas.
    return () => { vivo = false; abierto?.destroy() }
  }, [sel?.id, sel?.t]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!caja.current) return
    const ro = new ResizeObserver(([e]) => setAncho(Math.max(240, Math.min(libro ? 900 : 4000, e.contentRect.width - (libro ? 24 : 4)))))
    ro.observe(caja.current)
    return () => ro.disconnect()
  }, [pdf, modo, libro])

  // Botón «atrás» de Android y tecla Escape: salir del modo libro
  useEffect(() => {
    window.__puenteAtras = () => { if (libro) { setLibro(false); return true } return false }
    return () => { window.__puenteAtras = null }
  }, [libro])

  const ir = useCallback((n) => {
    setDir(n > 0 ? 'der' : 'izq')
    setPag((p) => Math.max(1, Math.min(pdf?.numPages || 1, p + n)))
  }, [pdf])
  const irA_ = (n) => { setDir(n > pag ? 'der' : 'izq'); setPag(Math.max(1, Math.min(pdf?.numPages || 1, n))) }

  // Teclado: flechas y avance de página
  useEffect(() => {
    const h = (e) => {
      if (e.target.closest?.(ESCRIBIENDO) || chat) return
      if (['ArrowRight', 'PageDown'].includes(e.key) || (libro && e.key === ' ')) { e.preventDefault(); ir(1) }
      else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); ir(-1) }
      else if (e.key === 'Escape' && libro) setLibro(false)
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [ir, libro, chat])

  // Página: dibujo, texto y traducción guardada
  const traducirRef = useRef(null)
  useEffect(() => {
    if (!pdf || !doc) return
    let vivo = true
    if (verPdf) cola.current = cola.current.then(() => (vivo && lienzo.current ? dibujarPagina(pdf, pag, lienzo.current, ancho * zoom) : null)).catch(() => {})
    textoPagina(pdf, pag).then((t) => vivo && setOriginal(t)).catch(() => vivo && setOriginal([]))
    leerTraduccion(doc.id, pag, cfg.idioma).then((t) => {
      if (!vivo) return
      setTrad(t?.parrafos || null); setTradOrig(t?.original || null)
      if (!t && lect.auto && verTexto && !cancelar.current && !intentadas.current.has(pag)) {
        intentadas.current.add(pag)
        traducirRef.current?.(pag, Math.min(pag + 1, pdf.numPages), { auto: true })
      }
    })
    if (doc.pagina !== pag) actualizarDoc({ pagina: pag })
    return () => { vivo = false }
  }, [pdf, pag, ancho, zoom, modo, libro, cfg.idioma]) // eslint-disable-line react-hooks/exhaustive-deps

  const contarTraducidas = async () => {
    const d = docRef.current
    let n = 0
    for (let p = 1; p <= d.paginas; p++) if (await leerTraduccion(d.id, p, cfg.idioma)) n++
    actualizarDoc({ traducidas: n })
  }

  /** Glosario del usuario + glosario del documento (manda el del usuario). */
  const glosarioTotal = () => {
    const propio = new Set(glosario.map((g) => String(g.origen || '').toLowerCase()))
    return [...glosario, ...(docRef.current?.terminos || []).filter((t) => !propio.has(t.origen.toLowerCase()))]
  }

  const crearTerminos = async (signal) => {
    const muestra = []
    for (let p = 1; p <= Math.min(pdf.numPages, 4) && muestra.join(' ').length < 9000; p++) muestra.push(...await textoPagina(pdf, p))
    if (!muestra.length) return []
    const t = await terminosDocumento(cfg, muestra, cfg.idioma, { signal })
    actualizarDoc({ terminos: t, terminosIdioma: cfg.idioma })
    return t
  }

  const textoVecino = async (p, final) => {
    if (p < 1 || p > pdf.numPages) return ''
    const t = (await textoPagina(pdf, p).catch(() => [])).join('\n')
    return final ? t.slice(-300) : t.slice(0, 300)
  }

  const traducir = async (desde, hasta, { auto = false, todo = false } = {}) => {
    if (cancelar.current) return
    const ctl = new AbortController()
    cancelar.current = ctl
    const d = docRef.current
    try {
      if (todo && (!d.terminos?.length || d.terminosIdioma !== cfg.idioma)) {
        setTrabajo({ fase: 'Creando el glosario del documento…', valor: 2 })
        try {
          const t = await crearTerminos(ctl.signal)
          if (t.length) avisar(`Glosario del documento: ${t.length} términos.`, 'info')
        } catch (e) { if (ctl.signal.aborted) throw e }
      }
      let avisadoIA = false // el cambio de DeepL a la IA se avisa una sola vez
      for (let p = desde; p <= hasta; p++) {
        if (ctl.signal.aborted) break
        if ((hasta > desde || auto) && await leerTraduccion(d.id, p, cfg.idioma)) continue
        const textos = await textoPagina(pdf, p)
        if (!textos.length) { if (p === pag && !auto) avisar('Esta página no tiene texto (¿es una imagen escaneada?).', 'info'); continue }
        const contexto = { antes: await textoVecino(p - 1, true), despues: await textoVecino(p + 1, false) }
        const parrafos = await traducirParrafos(cfg, textos, {
          idioma: cfg.idioma, glosario: glosarioTotal(), signal: ctl.signal, contexto,
          alAvisar: (m) => {
            setTrabajo((t) => ({ ...t, aviso: m }))
            if (m.endsWith(SIGUE_IA) && !avisadoIA) { avisadoIA = true; avisar(m, 'info') }
          },
          alProgreso: (i, n) => setTrabajo({ fase: hasta > desde ? `Página ${p} de ${hasta}` : `Traduciendo página ${p}`, valor: hasta > desde ? ((p - desde + i / n) / (hasta - desde + 1)) * 100 : (i / n) * 100 }),
        })
        await guardarTraduccion(d.id, p, cfg.idioma, { parrafos, original: textos, fecha: Date.now() })
        if (pagRef.current === p) { setTrad(parrafos); setTradOrig(textos) }
      }
      await contarTraducidas()
      if (!ctl.signal.aborted && !auto) avisar(todo ? 'Documento traducido.' : 'Página traducida.', 'ok')
    } catch (e) {
      if (!ctl.signal.aborted) { avisar(e.message, 'error', 9000); if (e.config) irA('ajustes') }
    } finally { setTrabajo(null); cancelar.current = null }
  }
  traducirRef.current = traducir

  const copiar = async () => {
    try { await navigator.clipboard.writeText((trad || []).join('\n\n')); avisar('Traducción copiada.', 'ok') } catch { avisar('No pude copiar al portapapeles.', 'error') }
  }

  const gestos = useGestos({
    siguiente: () => ir(1), anterior: () => ir(-1), activo: !(verPdf && zoom > 1.05),
    toque: libro ? (e) => {
      const r = e.currentTarget.getBoundingClientRect()
      const x = (e.clientX - r.left) / r.width
      if (x < 0.25) ir(-1); else if (x > 0.75) ir(1); else setControles((c) => !c)
    } : null,
  })

  if (!sel?.id) return <section className="vista"><div className="vacio"><h3>Ningún documento abierto</h3><p>Elige un libro de tu biblioteca.</p><button className="btn primario" onClick={() => irA('biblioteca')}>Ir a la biblioteca</button></div></section>
  if (!pdf || !doc) return <section className="vista"><div className="vacio"><Loader2 className="girar" /> Abriendo…</div></section>

  const N = pdf.numPages
  const idiomaCorto = IDIOMAS[cfg.idioma]?.slice(0, 3).toUpperCase() || 'TRAD'
  const estiloTexto = { '--tam-lectura': `${lect.tam}px`, '--fuente-lectura': lect.fuente === 'serif' ? "Georgia, 'Noto Serif', 'Times New Roman', serif" : 'var(--sans)' }

  const textoPaginaJsx = (
    <div className="pagina-texto" style={estiloTexto}>
      {trad
        ? trad.map((p, i) => (nivelTitulo(tradOrig?.[i], p) ? <h4 key={i} className="titulo-sec">{p}</h4> : <p key={i}>{p}</p>))
        : <div className="vacio chico">
            <p>Esta página aún no está traducida al {IDIOMAS[cfg.idioma]}.</p>
            {!trabajo && <button className="btn chico primario" onClick={() => traducir(pag, pag)}><Languages size={14} />Traducir página</button>}
            {!trabajo && !lect.auto && <button className="enlace" onClick={() => { setLect('auto', true); traducir(pag, Math.min(pag + 1, N), { auto: true }) }}>Traducir automáticamente al pasar página</button>}
            {trabajo && <small className="tenue"><Loader2 size={12} className="girar" /> {trabajo.aviso || trabajo.fase}</small>}
            {original.length > 0 && <details><summary>Ver texto original</summary>{original.map((p, i) => <p key={i} className="tenue">{p}</p>)}</details>}
          </div>}
    </div>
  )

  const menuJsx = menu && (
    <>
      <div className="menu-velo" onClick={() => setMenu(false)} />
      <div className={`menu-lector ${libro ? 'en-libro' : ''}`} onClick={(e) => e.target.closest('.menu-item') && !e.target.closest('.no-cierra') && setMenu(false)}>
        <button className="menu-item" disabled={!!trabajo} onClick={() => traducir(1, N, { todo: true })}><Languages size={15} />Traducir todo el documento</button>
        <label className="menu-item no-cierra"><input type="checkbox" checked={lect.auto} onChange={(e) => setLect('auto', e.target.checked)} />Traducir al pasar página</label>
        <button className="menu-item" onClick={() => setExportar(true)}><Download size={15} />Exportar EPUB o PDF</button>
        {trad && <button className="menu-item" onClick={copiar}><Copy size={15} />Copiar traducción de la página</button>}
        <button className="menu-item" onClick={() => setChat(true)}><MessageSquare size={15} />Preguntar al asistente</button>
        <button className="menu-item" onClick={() => setVerTerminos(true)}><ListTree size={15} />Glosario del documento ({doc.terminos?.length || 0})</button>
        <div className="menu-item no-cierra menu-fila"><Type size={15} />Texto
          <button className="btn mini" aria-label="Letra más pequeña" onClick={() => setLect('tam', Math.max(13, lect.tam - 1))}><Minus size={13} /></button>
          <span className="mono">{lect.tam}</span>
          <button className="btn mini" aria-label="Letra más grande" onClick={() => setLect('tam', Math.min(30, lect.tam + 1))}><Plus size={13} /></button>
          <button className="btn mini" onClick={() => setLect('fuente', lect.fuente === 'serif' ? 'sans' : 'serif')}>{lect.fuente === 'serif' ? 'Serif' : 'Sans'}</button>
        </div>
        {verPdf && <div className="menu-item no-cierra menu-fila"><FileText size={15} />Zoom PDF
          <button className="btn mini" aria-label="Alejar" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(1)))}><ZoomOut size={13} /></button>
          <span className="mono">{Math.round(zoom * 100)}%</span>
          <button className="btn mini" aria-label="Acercar" onClick={() => setZoom((z) => Math.min(3, +(z + 0.2).toFixed(1)))}><ZoomIn size={13} /></button>
        </div>}
      </div>
    </>
  )

  const modales = <>
    {chat && <Asistente cfg={cfg} pdf={pdf} doc={doc} pag={pag} onCerrar={() => setChat(false)} irA={irA} />}
    {exportar && <Exportar doc={doc} cfg={cfg} onCerrar={() => setExportar(false)} traducirFaltan={() => { setExportar(false); traducir(1, N, { todo: true }) }} ocupado={!!trabajo} />}
    {verTerminos && <Terminos doc={doc} cfg={cfg} onCerrar={() => setVerTerminos(false)} actualizar={(t) => actualizarDoc({ terminos: t, terminosIdioma: cfg.idioma })} crear={() => crearTerminos()} />}
  </>

  // ------------------------------------------------------------------ modo libro (pantalla completa)
  if (libro) {
    return (
      <div className={`modo-libro ${controles ? 'con-controles' : ''}`}>
        {trabajo && <div className="libro-progreso"><div style={{ width: `${Math.max(3, trabajo.valor || 0)}%` }} /></div>}
        {controles && (
          <div className="libro-cab">
            <button className="btn mini" aria-label="Salir del modo libro" onClick={() => setLibro(false)}><X size={15} /></button>
            <span className="libro-titulo">{doc.titulo}</span>
            <div className="segmentos mini">
              {!libro && [['traduccion', idiomaCorto], ['pdf', 'PDF']].map(([k, t]) => <button key={k} className={(k === 'pdf') === (modo === 'pdf') ? 'on' : ''} onClick={() => setModo(k)}>{t}</button>)}
            </div>
            {trabajo
              ? <button className="btn mini peligro" aria-label="Detener" onClick={() => cancelar.current?.abort()}><Square size={13} /></button>
              : <button className="btn mini primario" aria-label={trad ? 'Retraducir página' : 'Traducir página'} title={trad ? 'Retraducir página' : 'Traducir página'} onClick={() => traducir(pag, pag)}><Languages size={14} /></button>}
            <button className="btn mini" aria-label="Más opciones" onClick={() => setMenu(!menu)}><MoreVertical size={15} /></button>
          </div>
        )}
        {menuJsx}
        <div className="libro-hoja" ref={caja} {...gestos}>
          <div key={pag} className={`libro-pagina entra-${dir}`}>
            {verPdf ? <div className="pagina-pdf centro"><canvas ref={lienzo} /></div> : textoPaginaJsx}
          </div>
        </div>
        {controles
          ? <div className="libro-pie">
              <button className="btn mini" aria-label="Página anterior" onClick={() => ir(-1)} disabled={pag <= 1}><ChevronLeft size={16} /></button>
              <input type="range" min="1" max={N} value={pag} onChange={(e) => irA_(Number(e.target.value))} aria-label="Ir a la página" />
              <span className="mono">{pag}/{N}</span>
              <button className="btn mini" aria-label="Página siguiente" onClick={() => ir(1)} disabled={pag >= N}><ChevronRight size={16} /></button>
            </div>
          : <div className="libro-num mono">{pag} / {N}</div>}
        {modales}
      </div>
    )
  }

  // ------------------------------------------------------------------ vista normal
  return (
    <section className="vista lector">
      <div className="barra-lector">
        <div className="titulo-doc" title={doc.titulo}>{doc.titulo}</div>
        <div className="barra-fila">
          <button className="btn mini" aria-label="Página anterior" onClick={() => ir(-1)} disabled={pag <= 1}><ChevronLeft size={16} /></button>
          <span className="num-pag"><NumPagina pag={pag} total={N} ir={irA_} /></span>
          <button className="btn mini" aria-label="Página siguiente" onClick={() => ir(1)} disabled={pag >= N}><ChevronRight size={16} /></button>
          <div className="segmentos mini">
            {(libro ? [['traduccion', idiomaCorto]] : [['pdf', 'PDF'], ['ambos', 'Ambos'], ['traduccion', idiomaCorto]]).map(([k, t]) => <button key={k} className={modo === k ? 'on' : ''} onClick={() => setModo(k)}>{t}</button>)}
          </div>
          <span className="hueco" />
          {trabajo
            ? <button className="btn mini peligro" aria-label="Detener" title="Detener" onClick={() => cancelar.current?.abort()}><Square size={13} /></button>
            : <button className="btn mini primario" aria-label={trad ? 'Retraducir página' : 'Traducir página'} title={trad ? 'Retraducir página' : 'Traducir página'} onClick={() => traducir(pag, pag)}><Languages size={14} /></button>}
          <button className="btn mini" aria-label="Modo libro" title="Modo libro (pantalla completa, desliza para pasar página)" onClick={() => { setLibro(true); setControles(true); if (modo === 'ambos') setModo('traduccion') }}><BookOpen size={15} /></button>
          <button className="btn mini" aria-label="Más opciones" title="Más opciones" onClick={() => setMenu(!menu)}><MoreVertical size={15} /></button>
        </div>
        {trabajo && <div className="col apretada"><Progreso valor={trabajo.valor} /><small className="tenue">{trabajo.aviso || trabajo.fase}</small></div>}
        {menuJsx}
      </div>

      <div className={`hoja modo-${modo}`} ref={caja} {...gestos}>
        {verPdf && <div className="pagina-pdf"><canvas ref={lienzo} /></div>}
        {verTexto && textoPaginaJsx}
      </div>
      {modales}
    </section>
  )
}

function NumPagina({ pag, total, ir }) {
  const [v, setV] = useState(String(pag))
  useEffect(() => setV(String(pag)), [pag])
  const ok = () => { const n = parseInt(v, 10); if (n >= 1 && n <= total) ir(n); else setV(String(pag)) }
  return (
    <>
      <input className="mini-num" inputMode="numeric" aria-label="Página" value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, ''))} onBlur={ok} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} onFocus={(e) => e.target.select()} />
      <span className="mono tenue">/{total}</span>
    </>
  )
}

// ------------------------------------------------------------------ exportar

function Exportar({ doc, cfg, onCerrar, traducirFaltan, ocupado }) {
  const avisar = useAviso()
  const [formato, setFormato] = useState('epub')
  const [bilingue, setBilingue] = useState(false)
  const [hechas, setHechas] = useState(null)
  const [creando, setCreando] = useState(false)
  const [res, setRes] = useState(null)
  useEffect(() => {
    let vivo = true
    ;(async () => { let n = 0; for (let p = 1; p <= doc.paginas; p++) if (await leerTraduccion(doc.id, p, cfg.idioma)) n++; if (vivo) setHechas(n) })()
    return () => { vivo = false }
  }, [doc.id, doc.paginas, cfg.idioma])

  const crear = async () => {
    setCreando(true); setRes(null)
    try {
      const { crearArchivo, guardarArchivo } = await import('../exportar.js')
      const a = await crearArchivo(formato, { doc, idioma: cfg.idioma, bilingue })
      const g = await guardarArchivo(a)
      setRes({ ...g, paginas: a.paginas, tam: a.bytes.length })
    } catch (e) { avisar(e.message || String(e), 'error', 9000) } finally { setCreando(false) }
  }
  const accion = async (fn) => {
    try { const m = await import('../exportar.js'); await m[fn](res) } catch (e) { avisar(e.message || String(e), 'error', 8000) }
  }
  const faltan = hechas === null ? 0 : doc.paginas - hechas

  return (
    <Modal titulo="Exportar traducción" onCerrar={onCerrar} pie={<>
      <button className="btn chico" onClick={onCerrar}>Cerrar</button>
      <button className="btn chico primario" disabled={creando || !hechas} onClick={crear}>{creando ? <Loader2 size={14} className="girar" /> : <Download size={14} />}Exportar {formato.toUpperCase()}</button>
    </>}>
      <p className="tenue">{hechas === null ? 'Contando páginas traducidas…' : `${hechas} de ${doc.paginas} páginas traducidas al ${IDIOMAS[cfg.idioma]}.`}</p>
      {faltan > 0 && hechas !== null && (
        <div className="nota">
          {hechas ? `El libro incluirá solo las páginas traducidas; faltan ${faltan}.` : 'Aún no hay páginas traducidas.'}{' '}
          <button className="enlace" disabled={ocupado} onClick={traducirFaltan}>Traducir las que faltan</button>
        </div>
      )}
      <label className="campo"><span>Formato</span>
        <div className="segmentos">
          <button className={formato === 'epub' ? 'on' : ''} onClick={() => setFormato('epub')}>EPUB</button>
          <button className={formato === 'pdf' ? 'on' : ''} onClick={() => setFormato('pdf')}>PDF</button>
        </div>
      </label>
      <small className="tenue">{formato === 'epub'
        ? 'Recomendado para leer en el móvil: el texto se adapta a la pantalla, con índice de secciones y salto a cada página del original (Google Play Libros, Lithium, ReadEra, Apple Books…).'
        : 'Formato A5 fácil de leer en el móvil, con índice enlazado, marcadores por sección y la página del original en cada bloque.'}</small>
      <label className="casilla"><input type="checkbox" checked={bilingue} onChange={(e) => setBilingue(e.target.checked)} /><span><b>Edición bilingüe</b>: cada párrafo original encima de su traducción.</span></label>
      {res && (
        <div className="nota"><div style={{ minWidth: 0 }}>
          <b><Check size={14} /> {res.nombre}</b><br />
          {res.paginas} {res.paginas === 1 ? 'página' : 'páginas'} · {(res.tam / 1024).toFixed(0)} KB · {res.web ? 'descargado por el navegador.' : res.descargas ? `guardado en ${res.descargas.replace(/\/[^/]*$/, '')}.` : 'guardado en la app; usa «Compartir» para guardarlo donde quieras.'}
          {!res.web && <div className="fila" style={{ marginTop: 8 }}>
            <button className="btn chico primario" onClick={() => accion('abrirArchivo')}><ExternalLink size={14} />Abrir</button>
            <button className="btn chico" onClick={() => accion('compartirArchivo')}><Share2 size={14} />Compartir</button>
          </div>}
        </div></div>
      )}
    </Modal>
  )
}

// ------------------------------------------------------------------ glosario del documento

function Terminos({ doc, cfg, onCerrar, actualizar, crear }) {
  const avisar = useAviso()
  const [creando, setCreando] = useState(false)
  const lista = doc.terminos || []
  const regenerar = async () => {
    setCreando(true)
    try { const t = await crear(); avisar(t.length ? `${t.length} términos.` : 'No encontré términos.', t.length ? 'ok' : 'info') } catch (e) { avisar(e.message, 'error', 8000) } finally { setCreando(false) }
  }
  return (
    <Modal titulo="Glosario del documento" onCerrar={onCerrar} pie={<>
      <button className="btn chico" disabled={creando} onClick={regenerar}>{creando ? <Loader2 size={14} className="girar" /> : <RefreshCw size={14} />}{lista.length ? 'Regenerar' : 'Crear'}</button>
      <button className="btn chico primario" onClick={onCerrar}>Listo</button>
    </>}>
      <p className="tenue">Términos técnicos que la IA traduce siempre igual en este documento (se crean al «Traducir todo»). Tu glosario general tiene prioridad.</p>
      {lista.length
        ? <div className="tabla">{lista.map((t, i) => (
            <div key={i} className="tabla-fila">
              <span>{t.origen}</span><span className="tenue">→</span><span>{t.destino}</span>
              <button className="btn mini" aria-label="Quitar" onClick={() => actualizar(lista.filter((_, k) => k !== i))}><Trash2 size={13} /></button>
            </div>))}
          </div>
        : <p>Todavía no hay términos para {IDIOMAS[cfg.idioma]}.</p>}
    </Modal>
  )
}

// ------------------------------------------------------------------ asistente

function Asistente({ cfg, pdf, doc, pag, onCerrar, irA }) {
  const avisar = useAviso()
  const [msgs, setMsgs] = useState([])
  const [texto, setTexto] = useState('')
  const [pensando, setPensando] = useState(false)
  const fin = useRef(null)
  useEffect(() => { fin.current?.scrollIntoView({ behavior: 'smooth' }) }, [msgs, pensando])

  const contexto = async () => {
    const paginas = [pag, pag + 1, pag - 1, pag + 2].filter((p) => p >= 1 && p <= pdf.numPages)
    let s = ''
    for (const p of paginas) {
      const t = (await textoPagina(pdf, p)).join('\n')
      if (s.length + t.length > 14000) break
      s += `\n--- Página ${p} ---\n${t}`
    }
    return s
  }

  const enviar = async (pregunta) => {
    const q = (pregunta ?? texto).trim()
    if (!q || pensando) return
    setTexto('')
    const nuevos = [...msgs, { role: 'user', content: q }]
    setMsgs(nuevos)
    setPensando(true)
    try {
      const ctx = await contexto()
      const r = await conversar(cfg, [
        { role: 'system', content: `Eres un asistente de lectura científica. Responde en ${IDIOMAS[cfg.idioma] || 'español'}, con claridad y rigor, basándote en el documento «${doc.titulo}». Cita la página cuando uses el texto. Si la respuesta no está en el fragmento, dilo.\n\nFragmento del documento (alrededor de la página ${pag}):${ctx}` },
        ...nuevos.slice(-8),
      ], { temperatura: 0.3 })
      setMsgs((m) => [...m, { role: 'assistant', content: r }])
    } catch (e) {
      avisar(e.message, 'error', 8000)
      if (e.config) irA('ajustes')
      setMsgs((m) => m.slice(0, -1)); setTexto(q)
    } finally { setPensando(false) }
  }

  return (
    <div className="panel-chat">
      <div className="modal-cab"><h3>Asistente · pág. {pag}</h3><button aria-label="Cerrar" onClick={onCerrar}><X size={20} /></button></div>
      <div className="chat-cuerpo">
        {!msgs.length && (
          <div className="col">
            <p className="tenue">Pregunta sobre esta parte del documento. La IA lee la página actual y las cercanas.</p>
            {['Resume esta página en 5 puntos', 'Explica los términos técnicos', '¿Cuál es la conclusión principal?'].map((s) => (
              <button key={s} className="btn chico" onClick={() => enviar(s)}>{s}</button>
            ))}
          </div>
        )}
        {msgs.map((m, i) => <div key={i} className={`burbuja ${m.role}`}>{m.content}</div>)}
        {pensando && <div className="burbuja assistant"><Loader2 size={16} className="girar" /> Pensando…</div>}
        <div ref={fin} />
      </div>
      <form className="chat-entrada" onSubmit={(e) => { e.preventDefault(); enviar() }}>
        <input className="entrada" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escribe tu pregunta…" />
        <button className="btn primario" aria-label="Enviar" disabled={pensando || !texto.trim()}><Send size={16} /></button>
      </form>
    </div>
  )
}

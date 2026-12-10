import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Languages, MessageSquare, Copy, Loader2, ZoomIn, ZoomOut, X, Send, Square } from 'lucide-react'
import { guardarDoc, guardarTraduccion, leerArchivo, leerDoc, leerTraduccion } from '../datos.js'
import { abrirPdf, dibujarPagina, textoPagina } from '../pdf.js'
import { IDIOMAS, conversar, traducirParrafos } from '../motor.js'
import { Progreso, useAviso } from '../ui.jsx'

export default function Lector({ doc: sel, cfg, glosario, irA }) {
  const avisar = useAviso()
  const [doc, setDoc] = useState(null)
  const [pdf, setPdf] = useState(null)
  const [pag, setPag] = useState(1)
  const [modo, setModo] = useState('ambos')
  const [zoom, setZoom] = useState(1)
  const [original, setOriginal] = useState([])
  const [trad, setTrad] = useState(null)
  const [trabajo, setTrabajo] = useState(null) // { fase, valor }
  const [chat, setChat] = useState(false)
  const lienzo = useRef(null)
  const caja = useRef(null)
  const cancelar = useRef(null)
  const cola = useRef(Promise.resolve())
  const [ancho, setAncho] = useState(360)

  // Abrir el documento elegido
  useEffect(() => {
    if (!sel?.id) return
    let vivo = true
    let abierto
    ;(async () => {
      try {
        const [d, bytes] = await Promise.all([leerDoc(sel.id), leerArchivo(sel.id)])
        if (!d || !bytes) throw new Error('No encontré el PDF en este dispositivo.')
        abierto = await abrirPdf(bytes)
        if (!vivo) return abierto.destroy()
        const nd = { ...d, abierto: Date.now() }
        guardarDoc(nd)
        setDoc(nd); setPdf(abierto); setPag(Math.min(d.pagina || 1, abierto.numPages)); setTrad(null)
      } catch (e) { avisar(e.message, 'error') }
    })()
    return () => { vivo = false; cancelar.current?.abort(); abierto?.destroy() }
  }, [sel?.id, sel?.t]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!caja.current) return
    const ro = new ResizeObserver(([e]) => setAncho(Math.max(240, e.contentRect.width - 4)))
    ro.observe(caja.current)
    return () => ro.disconnect()
  }, [pdf, modo])

  // Página: dibujo, texto y traducción guardada
  useEffect(() => {
    if (!pdf || !doc) return
    let vivo = true
    // Un dibujo a la vez sobre el mismo lienzo (pdf.js no admite dos a la vez)
    if (modo !== 'traduccion') cola.current = cola.current.then(() => (vivo && lienzo.current ? dibujarPagina(pdf, pag, lienzo.current, ancho * zoom) : null)).catch(() => {})
    textoPagina(pdf, pag).then((t) => vivo && setOriginal(t)).catch(() => vivo && setOriginal([]))
    leerTraduccion(doc.id, pag, cfg.idioma).then((t) => vivo && setTrad(t?.parrafos || null))
    if (doc.pagina !== pag) { const nd = { ...doc, pagina: pag }; setDoc(nd); guardarDoc(nd) }
    return () => { vivo = false }
  }, [pdf, pag, ancho, zoom, modo, cfg.idioma]) // eslint-disable-line react-hooks/exhaustive-deps

  const contarTraducidas = async (d) => {
    let n = 0
    for (let p = 1; p <= d.paginas; p++) if (await leerTraduccion(d.id, p, cfg.idioma)) n++
    const nd = { ...d, traducidas: n }
    setDoc(nd); guardarDoc(nd)
  }

  const traducir = async (desde, hasta) => {
    const ctl = new AbortController()
    cancelar.current = ctl
    try {
      for (let p = desde; p <= hasta; p++) {
        if (ctl.signal.aborted) break
        if (hasta > desde && await leerTraduccion(doc.id, p, cfg.idioma)) continue
        const textos = p === pag ? original : await textoPagina(pdf, p)
        if (!textos.length) { if (p === pag) avisar('Esta página no tiene texto (¿es una imagen escaneada?).', 'info'); continue }
        const parrafos = await traducirParrafos(cfg, textos, {
          idioma: cfg.idioma, glosario, signal: ctl.signal,
          alAvisar: (m) => setTrabajo((t) => ({ ...t, aviso: m })),
          alProgreso: (i, n) => setTrabajo({ fase: hasta > desde ? `Página ${p} de ${hasta}` : `Traduciendo página ${p}`, valor: hasta > desde ? ((p - desde + i / n) / (hasta - desde + 1)) * 100 : (i / n) * 100 }),
        })
        await guardarTraduccion(doc.id, p, cfg.idioma, { parrafos, original: textos, fecha: Date.now() })
        if (p === pag) setTrad(parrafos)
      }
      await contarTraducidas(doc)
      if (!ctl.signal.aborted) avisar(hasta > desde ? 'Documento traducido.' : 'Página traducida.', 'ok')
    } catch (e) {
      if (!ctl.signal.aborted) { avisar(e.message, 'error', 9000); if (e.config) irA('ajustes') }
    } finally { setTrabajo(null); cancelar.current = null }
  }

  const copiar = async () => {
    try { await navigator.clipboard.writeText((trad || []).join('\n\n')); avisar('Traducción copiada.', 'ok') } catch { avisar('No pude copiar al portapapeles.', 'error') }
  }

  const ir = useCallback((n) => setPag((p) => Math.max(1, Math.min(pdf?.numPages || 1, p + n))), [pdf])

  if (!sel?.id) return <section className="vista"><div className="vacio"><h3>Ningún documento abierto</h3><p>Elige un PDF de tu biblioteca.</p><button className="btn primario" onClick={() => irA('biblioteca')}>Ir a la biblioteca</button></div></section>
  if (!pdf || !doc) return <section className="vista"><div className="vacio"><Loader2 className="girar" /> Abriendo…</div></section>

  return (
    <section className="vista lector">
      <div className="barra-lector">
        <h3 className="titulo-doc" title={doc.titulo}>{doc.titulo}</h3>
        <div className="fila">
          <button className="btn chico" aria-label="Página anterior" onClick={() => ir(-1)} disabled={pag <= 1}><ChevronLeft size={16} /></button>
          <span className="mono">{pag} / {pdf.numPages}</span>
          <button className="btn chico" aria-label="Página siguiente" onClick={() => ir(1)} disabled={pag >= pdf.numPages}><ChevronRight size={16} /></button>
          <div className="segmentos">
            {[['pdf', 'PDF'], ['ambos', 'Ambos'], ['traduccion', IDIOMAS[cfg.idioma]?.slice(0, 3).toUpperCase() || 'TRAD']].map(([k, t]) => (
              <button key={k} className={modo === k ? 'on' : ''} onClick={() => setModo(k)}>{t}</button>
            ))}
          </div>
          {modo !== 'traduccion' && <>
            <button className="btn chico" aria-label="Alejar" onClick={() => setZoom((z) => Math.max(0.6, z - 0.2))}><ZoomOut size={16} /></button>
            <button className="btn chico" aria-label="Acercar" onClick={() => setZoom((z) => Math.min(3, z + 0.2))}><ZoomIn size={16} /></button>
          </>}
        </div>
        <div className="fila">
          {trabajo
            ? <button className="btn chico peligro" onClick={() => cancelar.current?.abort()}><Square size={14} />Detener</button>
            : <>
                <button className="btn chico primario" onClick={() => traducir(pag, pag)}><Languages size={14} />{trad ? 'Retraducir' : 'Traducir'} página</button>
                <button className="btn chico" onClick={() => traducir(1, pdf.numPages)}>Traducir todo</button>
              </>}
          {trad && <button className="btn chico" onClick={copiar}><Copy size={14} />Copiar</button>}
          <button className="btn chico" onClick={() => setChat(true)}><MessageSquare size={14} />Preguntar</button>
        </div>
        {trabajo && <div className="col"><Progreso valor={trabajo.valor} /><small className="tenue">{trabajo.aviso || trabajo.fase}</small></div>}
      </div>

      <div className={`hoja modo-${modo}`} ref={caja}>
        {modo !== 'traduccion' && <div className="pagina-pdf"><canvas ref={lienzo} /></div>}
        {modo !== 'pdf' && (
          <div className="pagina-texto">
            {trad
              ? trad.map((p, i) => <p key={i}>{p}</p>)
              : <div className="vacio chico">
                  <p>Esta página aún no está traducida al {IDIOMAS[cfg.idioma]}.</p>
                  {!trabajo && <button className="btn primario" onClick={() => traducir(pag, pag)}><Languages size={16} />Traducir con FreeLLMAPI</button>}
                  {original.length > 0 && <details><summary>Ver texto original</summary>{original.map((p, i) => <p key={i} className="tenue">{p}</p>)}</details>}
                </div>}
          </div>
        )}
      </div>
      {chat && <Asistente cfg={cfg} pdf={pdf} doc={doc} pag={pag} onCerrar={() => setChat(false)} irA={irA} />}
    </section>
  )
}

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
            <p className="tenue">Pregunta sobre esta parte del documento. FreeLLMAPI lee la página actual y las cercanas.</p>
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

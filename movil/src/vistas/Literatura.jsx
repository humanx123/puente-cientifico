import { useState } from 'react'
import { Search, Download, ExternalLink, Loader2, Languages } from 'lucide-react'
import { buscarObras, descargarPdf } from '../literatura.js'
import { conversar, IDIOMAS } from '../motor.js'
import { importarBytes } from './Biblioteca.jsx'
import { Cabecera, abrirFuera, useAviso } from '../ui.jsx'

export default function Literatura({ cfg, alAgregar, abrirDoc }) {
  const avisar = useAviso()
  const [q, setQ] = useState('')
  const [abiertos, setAbiertos] = useState(true)
  const [desde, setDesde] = useState('')
  const [res, setRes] = useState(null)
  const [pagina, setPagina] = useState(1)
  const [buscando, setBuscando] = useState(false)
  const [bajando, setBajando] = useState({})
  const [resumenes, setResumenes] = useState({})

  const buscar = async (p = 1) => {
    if (!q.trim()) return
    setBuscando(true)
    try {
      const r = await buscarObras(q.trim(), { soloAbiertos: abiertos, desde, pagina: p })
      setRes((prev) => (p > 1 && prev ? { ...r, obras: [...prev.obras, ...r.obras] } : r))
      setPagina(p)
    } catch (e) { avisar(e.message || 'No pude consultar OpenAlex.', 'error') } finally { setBuscando(false) }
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

  return (
    <section className="vista">
      <Cabecera eti="literatura · OpenAlex" titulo="Literatura" />
      <form className="col" onSubmit={(e) => { e.preventDefault(); buscar(1) }}>
        <div className="fila nowrap">
          <input className="entrada" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tema, título, autor o DOI (en inglés da más resultados)" />
          <button className="btn primario" disabled={buscando || !q.trim()}>{buscando ? <Loader2 size={16} className="girar" /> : <Search size={16} />}Buscar</button>
        </div>
        <div className="fila">
          <label className="casilla"><input type="checkbox" checked={abiertos} onChange={(e) => setAbiertos(e.target.checked)} />Solo acceso abierto</label>
          <label className="casilla">Desde el año <input className="entrada corta" inputMode="numeric" value={desde} onChange={(e) => setDesde(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="2015" /></label>
        </div>
      </form>
      {res && <p className="tenue mono">{res.total.toLocaleString('es-MX')} resultados</p>}
      <div className="col">
        {res?.obras.map((o) => {
          const b = bajando[o.id]
          return (
            <article key={o.id} className="obra">
              <h4>{o.titulo}</h4>
              <p className="tenue">{o.autores}{o.anio ? ` · ${o.anio}` : ''}{o.revista ? ` · ${o.revista}` : ''}</p>
              <div className="chips">
                {o.abierto && <span className="chip verde">ACCESO ABIERTO</span>}
                <span className="chip">{o.citas} CITAS</span>
                {o.doi && <span className="chip mono">{o.doi}</span>}
              </div>
              {resumenes[o.id] && <p className="resumen">{resumenes[o.id]}</p>}
              <div className="fila">
                {o.pdf && (typeof b === 'string'
                  ? <button className="btn chico primario" onClick={() => abrirDoc(b.slice(3))}>Abrir en el lector</button>
                  : <button className="btn chico primario" disabled={!!b} onClick={() => agregar(o)}>{b ? <Loader2 size={14} className="girar" /> : <Download size={14} />}Añadir PDF</button>)}
                {o.resumen && !resumenes[o.id] && <button className="btn chico" onClick={() => resumir(o)}><Languages size={14} />Resumen en {IDIOMAS[cfg.idioma]}</button>}
                <button className="btn chico" onClick={() => abrirFuera(o.enlace)}><ExternalLink size={14} />Ver</button>
              </div>
            </article>
          )
        })}
      </div>
      {res && res.obras.length < res.total && <button className="btn" disabled={buscando} onClick={() => buscar(pagina + 1)}>Cargar más</button>}
    </section>
  )
}

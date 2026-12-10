import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Cabecera } from '../ui.jsx'

export default function Glosario({ glosario, setGlosario }) {
  const [origen, setOrigen] = useState('')
  const [destino, setDestino] = useState('')
  const [filtro, setFiltro] = useState('')
  const agregar = (e) => {
    e.preventDefault()
    if (!origen.trim() || !destino.trim()) return
    setGlosario([{ origen: origen.trim(), destino: destino.trim() }, ...glosario.filter((g) => g.origen.toLowerCase() !== origen.trim().toLowerCase())])
    setOrigen(''); setDestino('')
  }
  const f = filtro.toLowerCase()
  return (
    <section className="vista">
      <Cabecera eti={`glosario · ${glosario.length} términos`} titulo="Glosario" />
      <p className="tenue">Los términos del glosario se imponen en cada traducción: útil para nombres técnicos de tu área.</p>
      <form className="fila nowrap" onSubmit={agregar}>
        <input className="entrada" value={origen} onChange={(e) => setOrigen(e.target.value)} placeholder="Término original (p. ej. «gut microbiota»)" />
        <input className="entrada" value={destino} onChange={(e) => setDestino(e.target.value)} placeholder="Traducción («microbiota intestinal»)" />
        <button className="btn primario" aria-label="Añadir término" disabled={!origen.trim() || !destino.trim()}><Plus size={16} /></button>
      </form>
      {glosario.length > 6 && <input className="entrada" value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Filtrar" />}
      <div className="tabla">
        {glosario.filter((g) => !f || `${g.origen} ${g.destino}`.toLowerCase().includes(f)).map((g) => (
          <div key={g.origen} className="tabla-fila">
            <span>{g.origen}</span><span className="tenue">→</span><b>{g.destino}</b>
            <button className="btn chico peligro" aria-label="Quitar" onClick={() => setGlosario(glosario.filter((x) => x !== g))}><Trash2 size={14} /></button>
          </div>
        ))}
      </div>
    </section>
  )
}

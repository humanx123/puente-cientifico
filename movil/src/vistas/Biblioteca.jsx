import { useEffect, useRef, useState } from 'react'
import { FileUp, Trash2, Search, BookOpen, Loader2 } from 'lucide-react'
import { agregarDoc, borrarDoc, listarDocs, nuevoId } from '../datos.js'
import { datosPdf } from '../pdf.js'
import { datosLibro, esFormatoLectura } from '../formatos.js'
import { Cabecera, useAviso } from '../ui.jsx'

export async function importarBytes(bytes, nombre, extra = {}) {
  const meta = /\.pdf$/i.test(nombre) ? await datosPdf(bytes, nombre) : datosLibro(bytes, nombre)
  const doc = { id: nuevoId(), ...meta, ...Object.fromEntries(Object.entries(extra).filter(([, v]) => v)), tamano: bytes.byteLength, agregado: Date.now(), abierto: 0, pagina: 1 }
  await agregarDoc(doc, bytes)
  return doc
}

export default function Biblioteca({ abrirDoc, version, irA }) {
  const avisar = useAviso()
  const [docs, setDocs] = useState(null)
  const [filtro, setFiltro] = useState('')
  const [importando, setImportando] = useState(0)
  const entrada = useRef(null)

  const cargar = () => listarDocs().then(setDocs).catch((e) => { avisar(e.message, 'error'); setDocs([]) })
  useEffect(() => { cargar() }, [version]) // eslint-disable-line react-hooks/exhaustive-deps

  const importar = async (archivos) => {
    const lista = [...archivos].filter((f) => esFormatoLectura(f.name))
    if (!lista.length) return avisar('Elige PDF, EPUB, MOBI, FB2, CBZ, XPS u OXPS.', 'error')
    setImportando(lista.length)
    let ok = 0
    for (const f of lista) {
      try { await importarBytes(await f.arrayBuffer(), f.name); ok++ } catch (e) { avisar(`${f.name}: ${e.message || 'no es un PDF válido'}`, 'error', 7000) }
      setImportando((n) => n - 1)
    }
    if (ok) avisar(`${ok} PDF añadido${ok > 1 ? 's' : ''} a la biblioteca.`, 'ok')
    cargar()
  }

  const borrar = async (d) => {
    if (!window.confirm(`¿Quitar «${d.titulo}» y sus traducciones de este dispositivo?`)) return
    await borrarDoc(d.id)
    cargar()
  }

  const f = filtro.trim().toLowerCase()
  const vis = (docs || []).filter((d) => !f || `${d.titulo} ${d.autores || ''} ${d.doi || ''}`.toLowerCase().includes(f))

  return (
    <section className="vista" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); importar(e.dataTransfer.files) }}>
      <Cabecera eti={`biblioteca · ${docs?.length ?? 0} documentos`} titulo="Biblioteca">
        <button className="btn primario" onClick={() => entrada.current?.click()} disabled={importando > 0}>
          {importando ? <Loader2 size={16} className="girar" /> : <FileUp size={16} />}Importar libro
        </button>
        <button className="btn" onClick={() => irA('literatura')}><Search size={16} />Buscar literatura</button>
        <input ref={entrada} type="file" accept=".pdf,.epub,.mobi,.fb2,.cbz,.xps,.oxps" multiple hidden onChange={(e) => { importar(e.target.files); e.target.value = '' }} />
      </Cabecera>
      {docs?.length > 0 && <input className="entrada" placeholder="Filtrar por título, autor o DOI" value={filtro} onChange={(e) => setFiltro(e.target.value)} />}
      {docs && !docs.length && (
        <div className="vacio">
          <h3>Tu biblioteca está vacía</h3>
          <p>Importa PDF desde el dispositivo o búscalos en <b>Literatura</b> (OpenAlex, acceso abierto). Los archivos se guardan solo aquí.</p>
          <button className="btn primario" onClick={() => entrada.current?.click()}><FileUp size={16} />Importar libro</button>
        </div>
      )}
      <div className="rejilla">
        {vis.map((d) => (
          <article key={d.id} className="tarjeta">
            <button className="tarjeta-cuerpo" onClick={() => abrirDoc(d.id)}>
              <h4>{d.titulo}</h4>
              {d.autores && <p className="tenue">{d.autores}</p>}
              <div className="chips">
                <span className="chip">{d.paginas} PÁG</span>
                {d.anio && <span className="chip">{d.anio}</span>}
                {d.traducidas > 0 && <span className="chip senal">{d.traducidas} TRAD</span>}
                <span className="chip">{(d.tamano / 1048576).toFixed(1)} MB</span>
              </div>
            </button>
            <div className="tarjeta-pie">
              <button className="btn chico" onClick={() => abrirDoc(d.id)}><BookOpen size={14} />Abrir</button>
              <button className="btn chico peligro" aria-label="Quitar" onClick={() => borrar(d)}><Trash2 size={14} /></button>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

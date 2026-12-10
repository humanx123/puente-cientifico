import { createContext, useCallback, useContext, useState } from 'react'
import { X } from 'lucide-react'

const Ctx = createContext(() => {})
export const useAviso = () => useContext(Ctx)

export function ProveedorAvisos({ children }) {
  const [lista, setLista] = useState([])
  const avisar = useCallback((texto, tipo = 'info', ms = 4500) => {
    const id = Math.random()
    setLista((l) => [...l.slice(-2), { id, texto, tipo }])
    setTimeout(() => setLista((l) => l.filter((a) => a.id !== id)), ms)
  }, [])
  return (
    <Ctx.Provider value={avisar}>
      {children}
      <div className="avisos">{lista.map((a) => <div key={a.id} className={`aviso ${a.tipo}`} onClick={() => setLista((l) => l.filter((x) => x.id !== a.id))}>{a.texto}</div>)}</div>
    </Ctx.Provider>
  )
}

export function Modal({ titulo, onCerrar, children, pie }) {
  return (
    <div className="velo" onMouseDown={(e) => e.target === e.currentTarget && onCerrar?.()}>
      <div className="modal">
        <div className="modal-cab"><h3>{titulo}</h3>{onCerrar && <button aria-label="Cerrar" onClick={onCerrar}><X size={20} /></button>}</div>
        <div className="modal-cuerpo">{children}</div>
        {pie && <div className="modal-pie">{pie}</div>}
      </div>
    </div>
  )
}

export function Cabecera({ eti, titulo, children }) {
  return (
    <header className="cabecera">
      <div><div className="eti">// {eti}</div><h2>{titulo}</h2></div>
      {children && <div className="fila">{children}</div>}
    </header>
  )
}

export const Progreso = ({ valor }) => <div className="progreso"><div style={{ width: `${Math.max(0, Math.min(100, valor))}%` }} /></div>

/** Abre un enlace fuera de la app: en Android, en el navegador del sistema. */
export function abrirFuera(url) {
  if (window.Capacitor?.isNativePlatform?.()) window.location.href = url
  else window.open(url, '_blank', 'noopener')
}

import { useEffect, useState } from 'react'
import { App as CapApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { Library, BookOpen, Search, BookA, Settings } from 'lucide-react'
import { cargarAjustes, guardarPref, leerPref } from './datos.js'
import { leerEnlaceConexion, nombreMotor, traduccionLista } from './motor.js'
import Biblioteca from './vistas/Biblioteca.jsx'
import Lector from './vistas/Lector.jsx'
import Literatura from './vistas/Literatura.jsx'
import Glosario from './vistas/Glosario.jsx'
import Ajustes from './vistas/Ajustes.jsx'

const VISTAS = [
  { id: 'biblioteca', texto: 'Biblioteca', icono: Library },
  { id: 'lector', texto: 'Lector', icono: BookOpen },
  { id: 'literatura', texto: 'Literatura', icono: Search },
  { id: 'glosario', texto: 'Glosario', icono: BookA },
  { id: 'ajustes', texto: 'Ajustes', icono: Settings },
]

export default function App() {
  const [vista, setVista] = useState(() => (traduccionLista(cargarAjustes()) ? 'biblioteca' : 'ajustes'))
  const [doc, setDoc] = useState(null)
  const [ajustes, setAjustesE] = useState(cargarAjustes)
  const [glosario, setGlosarioE] = useState(() => leerPref('glosario', []))
  const [version, setVersion] = useState(0)

  const setAjustes = (a) => { setAjustesE(a); guardarPref('ajustes', a) }
  const setGlosario = (g) => { setGlosarioE(g); guardarPref('glosario', g) }
  useEffect(() => { document.documentElement.dataset.tema = ajustes.tema }, [ajustes.tema])

  // Botón «atrás» de Android: vuelve a la biblioteca; en la biblioteca, sale de la app
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const h = CapApp.addListener('backButton', () => window.__puenteAtras?.() || setVista((v) => { if (v === 'biblioteca') CapApp.exitApp(); return 'biblioteca' }))
    return () => { h.then((x) => x.remove()) }
  }, [])

  // «puente-ia conectar» (Termux) abre la app con la dirección y la clave del servidor propio. Se pregunta antes.
  const [recarga, setRecarga] = useState(0)
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const tomar = (url) => {
      const c = leerEnlaceConexion(url)
      if (!c || sessionStorage.getItem('enlace') === url) return
      sessionStorage.setItem('enlace', url)
      if (!window.confirm(`¿Conectar Puente Científico con el servidor de IA de este teléfono (127.0.0.1:${c.puerto})?\n\nLa clave sólo se guarda en esta app.`)) return
      setAjustes({ ...cargarAjustes(), modo: 'telefono', puertoTel: c.puerto, claveTel: c.clave, modeloTel: cargarAjustes().modeloTel || 'auto' })
      setRecarga((x) => x + 1)
      setVista('ajustes')
    }
    CapApp.getLaunchUrl().then((r) => r?.url && tomar(r.url)).catch(() => {})
    const h = CapApp.addListener('appUrlOpen', (e) => tomar(e.url))
    return () => { h.then((x) => x.remove()) }
  }, [])

  const abrirDoc = (id) => { setDoc({ id, t: Date.now() }); setVista('lector') }
  const cfg = { ...ajustes }

  return (
    <div className="app">
      <nav className="nav">
        <div className="marca"><div className="marca-cuadro">P</div><h1>Puente<br />Científico</h1></div>
        {VISTAS.map((v) => {
          const I = v.icono
          return (
            <button key={v.id} className={`nav-item ${vista === v.id ? 'activo' : ''}`} onClick={() => setVista(v.id)}>
              <I size={20} strokeWidth={2.4} /><span>{v.texto}</span>
            </button>
          )
        })}
        <div className="nav-pie">v{__VERSION__} · {nombreMotor(ajustes)}</div>
      </nav>
      <main className="principal">
        {vista === 'biblioteca' && <Biblioteca abrirDoc={abrirDoc} version={version} irA={setVista} />}
        {vista === 'lector' && <Lector doc={doc} cfg={cfg} glosario={glosario} irA={setVista} />}
        {vista === 'literatura' && <Literatura cfg={cfg} alAgregar={(id) => { setVersion((x) => x + 1); return id }} abrirDoc={abrirDoc} irA={setVista} />}
        {vista === 'glosario' && <Glosario glosario={glosario} setGlosario={setGlosario} />}
        {vista === 'ajustes' && <Ajustes key={recarga} ajustes={ajustes} setAjustes={setAjustes} />}
      </main>
    </div>
  )
}

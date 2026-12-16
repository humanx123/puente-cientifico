import { useEffect, useRef, useState } from 'react'
import { Plug, KeyRound, Loader2, RefreshCw, Eye, EyeOff, HelpCircle, Wifi, Server, Smartphone, ArrowUp, ArrowDown, Trash2, Plus, Send, Check, ExternalLink, Terminal, Copy, Play, Square, Download, Sparkles } from 'lucide-react'
import {
  CATALOGO, IDIOMAS, agregarClavePanel, avisoNavegador, buscarEnRed, cerrarSesion, claveConCuenta, claveUnificada, conversar, deCatalogo,
  estadoPanel, iniciarSesion, listarModelos, modelosDe, modelosProveedor, normalizarUrl, proveedoresActivos, proveedoresPanel, urlTelefono,
} from '../motor.js'
import { Cabecera, Modal, Progreso, abrirFuera, useAviso } from '../ui.jsx'
import { AJUSTES_LIBROS, ZLIB_OFICIAL, ajustesLibros, conectadoZ, cuotaZ, entrarZ, guardarAjustesLibros, salirZ, sesionZ } from '../libros.js'
import { TorHttp, nativo as esNativo } from '../red.js'
import { registerPlugin } from '@capacitor/core'
import { useTor } from './LiteraturaLibros.jsx'
import { clavesDe, clavesDeepl, usoDeepl as cuotaDeepl } from '../deepl.js'

const nativo = () => !!window.Capacitor?.isNativePlatform?.()
const Termux = registerPlugin('Termux')
const GUIA = 'https://humanx123.github.io/puente-cientifico/guia-freellmapi.html'
// La primera vez se pega a mano en Termux: instala el servidor propio y deja que los botones de la app le manden órdenes
const CMD_TERMUX = 'curl -fsSL https://humanx123.github.io/puente-cientifico/instalar/puente-ia-termux.sh | bash -s -- --botones'
const CMD_PC = 'irm https://humanx123.github.io/puente-cientifico/instalar/freellmapi-pc.ps1 | iex'

async function copiarTexto(texto) {
  if (nativo()) { await Termux.copiar({ texto }); return }
  await navigator.clipboard.writeText(texto)
}

export default function Ajustes({ ajustes, setAjustes }) {
  const avisar = useAviso()
  const [a, setA] = useState(ajustes)
  const [ayuda, setAyuda] = useState(false)
  const set = (k, v) => setA((x) => ({ ...x, [k]: v }))
  const cambios = JSON.stringify(a) !== JSON.stringify(ajustes)
  const guardar = (x = a, msg = 'Ajustes guardados.') => { setA(x); setAjustes(x); if (msg) avisar(msg, 'ok') }

  return (
    <section className="vista">
      <Cabecera eti="ajustes · se guardan en este dispositivo" titulo="Ajustes">
        {cambios && <button className="btn primario" onClick={() => guardar()}>Guardar</button>}
      </Cabecera>

      <div className="caja">
        <div className="caja-cab"><span><Plug size={16} /> Motor de IA</span><button className="enlace" style={{ color: 'inherit' }} onClick={() => setAyuda(true)}><HelpCircle size={14} /> Ayuda</button></div>
        <div className="caja-cuerpo col">
          <div className="segmentos">
            <button className={a.modo === 'pc' || !a.modo ? 'on' : ''} onClick={() => guardar({ ...a, modo: 'pc' }, '')}><Server size={13} /> FreeLLMAPI en el PC</button>
            {nativo() && <button className={a.modo === 'telefono' ? 'on' : ''} onClick={() => guardar({ ...a, modo: 'telefono' }, '')}><Terminal size={13} /> En este teléfono</button>}
            <button className={a.modo === 'integrado' ? 'on' : ''} onClick={() => guardar({ ...a, modo: 'integrado' }, '')}><Smartphone size={13} /> Motor integrado</button>
          </div>
          <p className="tenue">
            {a.modo === 'integrado'
              ? 'La app habla directamente con proveedores gratuitos de IA, sin instalar nada. Algunos funcionan sin registro; con claves gratuitas hay más modelos. Elige los modelos sola y puede combinar varios proveedores para mejorar la traducción.'
              : a.modo === 'telefono'
                ? 'FreeLLMAPI instalado dentro de este teléfono con Termux, siguiendo la guía oficial de FreeLLMAPI para Android. No necesita PC; la instalación tarda unos minutos.'
                : 'Usa el FreeLLMAPI de tu PC (en la Wi-Fi o en este mismo equipo). Desde aquí puedes instalarlo, encontrarlo, conectarte y configurarlo.'}
          </p>
        </div>
      </div>

      {a.modo === 'integrado'
        ? <MotorIntegrado a={a} set={set} guardar={guardar} avisar={avisar} />
        : a.modo === 'telefono' && nativo()
          ? <MotorTelefono a={a} set={set} guardar={guardar} avisar={avisar} />
          : <><MotorPc a={a} set={set} guardar={guardar} avisar={avisar} /><InstalarPc avisar={avisar} /></>}

      <AjustesDeepl a={a} set={set} guardar={guardar} avisar={avisar} />

      <AjustesLiteratura />

      <div className="caja">
        <div className="caja-cab">Traducción y lectura</div>
        <div className="caja-cuerpo col">
          <label className="campo"><span>Traducir al</span>
            <select className="entrada" value={a.idioma} onChange={(e) => set('idioma', e.target.value)}>
              {Object.entries(IDIOMAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="campo"><span>Espera máxima por respuesta (segundos)</span>
            <input className="entrada corta" type="number" min="30" max="600" value={a.espera} onChange={(e) => set('espera', Number(e.target.value) || 120)} />
          </label>
          <label className="campo"><span>Tema</span>
            <div className="segmentos">
              {[['claro', 'Claro'], ['oscuro', 'Oscuro']].map(([k, t]) => <button key={k} className={a.tema === k ? 'on' : ''} onClick={() => guardar({ ...a, tema: k }, '')}>{t}</button>)}
            </div>
          </label>
        </div>
      </div>

      <div className="caja">
        <div className="caja-cab">Acerca de</div>
        <div className="caja-cuerpo col">
          <p>Puente Científico v{__VERSION__} · versión {nativo() ? 'Android' : 'web'} de la app de escritorio para Windows.</p>
          <p className="tenue">Tus PDF, traducciones, ajustes y claves se guardan solo en este dispositivo. El texto que traduces o preguntas se envía al motor de IA que elijas: tu FreeLLMAPI o los proveedores del motor integrado.</p>
          <div className="fila">
            <button className="btn chico" onClick={() => abrirFuera('https://github.com/humanx123/puente-cientifico')}>Código en GitHub</button>
            <button className="btn chico" onClick={() => abrirFuera('https://github.com/humanx123/puente-cientifico/releases')}>Descargas (Windows y Android)</button>
          </div>
        </div>
      </div>

      {ayuda && <Ayuda onCerrar={() => setAyuda(false)} />}
    </section>
  )
}

// ------------------------------------------------------------------ FreeLLMAPI en el PC

function MotorPc({ a, set, guardar, avisar }) {
  const [ver, setVer] = useState(false)
  const [probando, setProbando] = useState(false)
  const [modelos, setModelos] = useState([])
  const [cuenta, setCuenta] = useState(false)
  const [admin, setAdmin] = useState(false)
  const [red, setRed] = useState(null) // { progreso, encontrados, buscando }
  const parar = useRef(null)
  const u = normalizarUrl(a.url)
  const aviso = u ? avisoNavegador(u.panel) : ''

  const probar = async () => {
    if (!u) return avisar('Escribe la IP o la dirección de FreeLLMAPI.', 'error')
    setProbando(true)
    try {
      const m = await listarModelos(a)
      setModelos(m)
      guardar(a, `Conectado: ${m.length} modelos disponibles.`)
    } catch (e) {
      const st = await estadoPanel(u.panel)
      avisar(st && !a.clave ? 'FreeLLMAPI responde, pero falta la clave: pégala u obtenla con tu cuenta.' : e.message, 'error', 9000)
    } finally { setProbando(false) }
  }

  const buscarRed = async () => {
    const c = new AbortController()
    parar.current = c
    setRed({ progreso: 0, encontrados: [], buscando: true, red: '' })
    try {
      const enc = await buscarEnRed({ pista: a.url, signal: c.signal, alProgreso: (h, t, r, n) => setRed((x) => ({ ...x, progreso: (h / t) * 100, red: r, n })) })
      setRed({ progreso: 100, encontrados: enc, buscando: false })
      if (enc.length === 1) { guardar({ ...a, url: enc[0].host }, `FreeLLMAPI encontrado en ${enc[0].host}.`) }
      else if (!enc.length) avisar('No encontré FreeLLMAPI en la red. ¿Está encendido y con «Permitir acceso LAN» activado?', 'error', 9000)
    } finally { parar.current = null }
  }

  return (
    <div className="caja">
      <div className="caja-cab"><span><Server size={16} /> FreeLLMAPI en el PC</span></div>
      <div className="caja-cuerpo col">
        <p className="tenue">
          {nativo()
            ? 'Escribe la IP del PC donde corre FreeLLMAPI (misma Wi-Fi) o búscalo automáticamente. En el PC, activa «Permitir acceso LAN (0.0.0.0)» en el icono de FreeLLMAPI de la bandeja.'
            : 'Dirección de tu FreeLLMAPI. En el mismo PC: localhost:31415. Desde otro equipo, mejor usa la app Android.'}
        </p>
        <label className="campo">
          <span>IP o dirección</span>
          <div className="fila nowrap">
            <input className="entrada mono" value={a.url} onChange={(e) => set('url', e.target.value)} placeholder={nativo() ? '192.168.1.50' : 'localhost:31415'} autoCapitalize="off" autoCorrect="off" inputMode="url" />
            {red?.buscando
              ? <button className="btn chico peligro" type="button" onClick={() => parar.current?.abort()}>Parar</button>
              : <button className="btn chico" type="button" onClick={buscarRed} title="Buscar FreeLLMAPI en mi Wi-Fi"><Wifi size={14} />Buscar</button>}
          </div>
          {u && <small className="tenue mono">{u.api}</small>}
        </label>
        {red?.buscando && <div className="col"><Progreso valor={red.progreso} /><small className="tenue mono">Buscando en {red.red || 'la red'}.x … {red.n ? `${red.n} encontrado(s)` : ''}</small></div>}
        {red && !red.buscando && red.encontrados.length > 1 && (
          <div className="lista-red">
            <small className="tenue">Encontré varios. Elige uno:</small>
            {red.encontrados.map((x) => <button key={x.host} className="btn chico" onClick={() => guardar({ ...a, url: x.host }, `Usando ${x.host}.`)}><Server size={14} />{x.host}{x.needsSetup ? ' (sin cuenta aún)' : ''}</button>)}
          </div>
        )}
        {aviso && <div className="nota">{aviso}</div>}
        <label className="campo">
          <span>Clave unificada (freellmapi-…)</span>
          <div className="fila nowrap">
            <input className="entrada mono" type={ver ? 'text' : 'password'} value={a.clave} onChange={(e) => set('clave', e.target.value.trim())} placeholder="freellmapi-…" autoCapitalize="off" autoComplete="off" />
            <button className="btn chico" type="button" aria-label={ver ? 'Ocultar clave' : 'Ver clave'} onClick={() => setVer(!ver)}>{ver ? <EyeOff size={14} /> : <Eye size={14} />}</button>
          </div>
        </label>
        <div className="fila">
          <button className="btn primario" disabled={probando} onClick={probar}>{probando ? <Loader2 size={16} className="girar" /> : <RefreshCw size={16} />}Probar y guardar</button>
          <button className="btn" onClick={() => setCuenta(true)} disabled={!u}><KeyRound size={16} />Obtener clave con mi cuenta</button>
          <button className="btn" onClick={() => setAdmin(true)} disabled={!u}><Plug size={16} />Configurar FreeLLMAPI</button>
        </div>
        <label className="campo">
          <span>Modelo</span>
          <select className="entrada" value={a.modelo} onChange={(e) => set('modelo', e.target.value)}>
            <option value="auto">auto (FreeLLMAPI elige y cambia si uno falla)</option>
            {[...new Set([...(a.modelo !== 'auto' ? [a.modelo] : []), ...modelos.filter((m) => m !== 'auto')])].map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
      </div>
      {cuenta && <ModalCuenta panel={u.panel} onCerrar={() => setCuenta(false)} onClave={(k) => { guardar({ ...a, clave: k }, 'Clave obtenida y guardada. Ya puedes traducir.'); setCuenta(false) }} />}
      {admin && <ModalAdmin panel={u.panel} a={a} onCerrar={() => setAdmin(false)} onClave={(k) => guardar({ ...a, clave: k }, 'Clave unificada guardada en esta app.')} />}
    </div>
  )
}

function CamposCuenta({ correo, setCorreo, contrasena, setContrasena, crear, setCrear, codigo, setCodigo }) {
  return (
    <>
      <label className="campo"><span>Correo</span><input className="entrada" type="email" autoComplete="username" value={correo} onChange={(e) => setCorreo(e.target.value)} required /></label>
      <label className="campo"><span>Contraseña</span><input className="entrada" type="password" autoComplete={crear ? 'new-password' : 'current-password'} value={contrasena} onChange={(e) => setContrasena(e.target.value)} required /></label>
      <label className="casilla"><input type="checkbox" checked={crear} onChange={(e) => setCrear(e.target.checked)} />Es la primera vez: crear la cuenta (mínimo 8 caracteres)</label>
      {crear && <label className="campo"><span>Código de configuración (solo si lo pide; FreeLLMAPI lo muestra al arrancar)</span><input className="entrada mono" value={codigo} onChange={(e) => setCodigo(e.target.value)} /></label>}
    </>
  )
}

function useCuenta(panel) {
  const [correo, setCorreo] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [crear, setCrear] = useState(false)
  const [codigo, setCodigo] = useState('')
  // Si el FreeLLMAPI del PC todavía no tiene cuenta, se marca «crear la cuenta».
  useEffect(() => { if (panel) estadoPanel(panel).then((st) => { if (st) setCrear(!!st.needsSetup) }).catch(() => {}) }, [panel])
  return { correo, setCorreo, contrasena, setContrasena, crear, setCrear, codigo, setCodigo, datos: () => ({ correo: correo.trim(), contrasena, crear, codigo: codigo.trim() }) }
}

function ModalCuenta({ panel, onCerrar, onClave }) {
  const c = useCuenta(panel)
  const [error, setError] = useState('')
  const [enCurso, setEnCurso] = useState(false)
  const entrar = async (e) => {
    e.preventDefault()
    setError(''); setEnCurso(true)
    try { onClave(await claveConCuenta(panel, c.datos())) }
    catch (err) { setError(err.message) } finally { setEnCurso(false); c.setContrasena('') }
  }
  return (
    <Modal titulo="Cuenta de FreeLLMAPI" onCerrar={onCerrar}>
      <form className="col" onSubmit={entrar}>
        <p className="tenue">Inicia sesión con la cuenta del panel de FreeLLMAPI en <span className="mono">{panel}</span>. La app solo guarda la clave unificada; la contraseña no se guarda y la sesión se cierra al terminar.</p>
        <CamposCuenta {...c} />
        {error && <div className="nota error">{error}</div>}
        <button className="btn primario" disabled={enCurso || !c.correo || !c.contrasena}>{enCurso ? <Loader2 size={16} className="girar" /> : <KeyRound size={16} />}{c.crear ? 'Crear cuenta y conectar' : 'Iniciar sesión y conectar'}</button>
      </form>
    </Modal>
  )
}

/** Configura el FreeLLMAPI del PC desde el teléfono: ver proveedores y añadirles claves. */
function ModalAdmin({ panel, a, onCerrar, onClave, titulo = 'Configurar FreeLLMAPI del PC' }) {
  const c = useCuenta(panel)
  const [token, setToken] = useState('')
  const [lista, setLista] = useState([])
  const [error, setError] = useState('')
  const [enCurso, setEnCurso] = useState(false)
  const [plataforma, setPlataforma] = useState('')
  const [clave, setClave] = useState('')
  const [hecho, setHecho] = useState('')
  const avisar = useAviso()

  const cargar = async (t = token) => setLista(await proveedoresPanel(panel, t))
  const entrar = async (e) => {
    e.preventDefault()
    setError(''); setEnCurso(true)
    try {
      const t = await iniciarSesion(panel, c.datos())
      setToken(t)
      await cargar(t)
      if (!a.clave) { try { onClave(await claveUnificada(panel, t)) } catch { /* se puede pegar a mano */ } }
    } catch (err) { setError(err.message) } finally { setEnCurso(false); c.setContrasena('') }
  }
  const cerrar = () => { if (token) cerrarSesion(panel, token); onCerrar() }
  const anadir = async (plat, key) => {
    setError(''); setEnCurso(true)
    try {
      await agregarClavePanel(panel, token, plat, key)
      await cargar()
      setHecho(`Clave añadida a ${plat}.`); setClave('')
    } catch (err) { setError(err.message) } finally { setEnCurso(false) }
  }
  const delTelefono = (a.proveedores || []).map((p) => ({ ...deCatalogo(p.id), ...p })).filter((p) => p.fl && p.clave)
  const enviarTodas = async () => {
    setError(''); setEnCurso(true)
    let n = 0
    const errores = []
    for (const p of delTelefono) {
      try { await agregarClavePanel(panel, token, p.fl, p.clave); n++ } catch (err) { errores.push(err.message) }
    }
    try { await cargar() } catch { /* nada */ }
    setEnCurso(false)
    if (n) { setHecho(`${n} clave(s) del motor integrado añadidas a FreeLLMAPI.`); avisar(`${n} clave(s) enviadas a FreeLLMAPI.`, 'ok') }
    if (errores.length) setError(errores.join(' '))
  }

  return (
    <Modal titulo={titulo} onCerrar={cerrar} pie={token && <button className="btn" onClick={cerrar}>Cerrar sesión y salir</button>}>
      {!token ? (
        <form className="col" onSubmit={entrar}>
          <p className="tenue">Entra con tu cuenta del panel de <span className="mono">{panel}</span> para ver sus proveedores y añadir claves (se guardan cifradas en FreeLLMAPI). La contraseña no se guarda; la sesión se cierra al salir.</p>
          <CamposCuenta {...c} />
          {error && <div className="nota error">{error}</div>}
          <button className="btn primario" disabled={enCurso || !c.correo || !c.contrasena}>{enCurso ? <Loader2 size={16} className="girar" /> : <KeyRound size={16} />}Entrar</button>
        </form>
      ) : (
        <div className="col">
          <div className="tabla">
            {lista.filter((p) => p.claves > 0 || ['groq', 'google', 'openrouter', 'cerebras', 'mistral', 'nvidia', 'cohere', 'github', 'huggingface', 'cloudflare', 'zhipu', 'sambanova'].includes(p.platform)).map((p) => (
              <div key={p.platform} className="tabla-fila">
                <span><b>{p.nombre}</b> <span className="tenue mono">{p.platform}</span></span>
                <span className={p.activas ? 'chip verde' : 'chip'}>{p.sinClave ? 'sin clave' : `${p.activas}/${p.claves} claves`}</span>
              </div>
            ))}
          </div>
          <label className="campo"><span>Añadir clave a un proveedor</span>
            <select className="entrada" value={plataforma} onChange={(e) => setPlataforma(e.target.value)}>
              <option value="">Elige proveedor…</option>
              {lista.filter((p) => !p.sinClave).map((p) => <option key={p.platform} value={p.platform}>{p.nombre}</option>)}
            </select>
          </label>
          {plataforma && <input className="entrada mono" type="password" value={clave} onChange={(e) => setClave(e.target.value)} placeholder="Pega la clave del proveedor" autoComplete="off" />}
          <div className="fila">
            <button className="btn primario" disabled={enCurso || !plataforma || !clave.trim()} onClick={() => anadir(plataforma, clave)}>{enCurso ? <Loader2 size={16} className="girar" /> : <Plus size={16} />}Añadir a FreeLLMAPI</button>
            {delTelefono.length > 0 && <button className="btn" disabled={enCurso} onClick={enviarTodas}><Send size={16} />Enviar mis {delTelefono.length} claves del motor integrado</button>}
          </div>
          {hecho && <div className="nota"><Check size={14} /> {hecho}</div>}
          {error && <div className="nota error">{error}</div>}
        </div>
      )}
    </Modal>
  )
}

// ------------------------------------------------------------------ instalar FreeLLMAPI en el PC

function Comando({ texto, avisar, etiqueta = 'Copiar' }) {
  return (
    <div className="col">
      <pre className="codigo" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all', userSelect: 'all' }}>{texto}</pre>
      <div className="fila">
        <button className="btn chico" onClick={() => copiarTexto(texto).then(() => avisar('Comando copiado.', 'ok'), () => avisar('No pude copiar: mantén pulsado el texto para copiarlo.', 'error'))}><Copy size={14} />{etiqueta}</button>
      </div>
    </div>
  )
}

function InstalarPc({ avisar }) {
  const [abierto, setAbierto] = useState(false)
  return (
    <div className="caja">
      <div className="caja-cab"><span><Download size={16} /> Instalar FreeLLMAPI en el PC</span><button className="enlace" style={{ color: 'inherit' }} onClick={() => setAbierto(!abierto)}>{abierto ? 'ocultar' : 'ver cómo'}</button></div>
      {abierto && <div className="caja-cuerpo col">
        <ol className="pasos">
          <li>En el PC con Windows abre <b>PowerShell</b> (menú Inicio → escribe «PowerShell»).</li>
          <li>Pega este comando y pulsa Enter:</li>
        </ol>
        <Comando texto={CMD_PC} avisar={avisar} etiqueta={nativo() ? 'Copiar (para enviarlo al PC)' : 'Copiar comando'} />
        <p className="tenue">Descarga el instalador oficial de FreeLLMAPI desde GitHub, comprueba su SHA-256, lo instala sin permisos de administrador, autoriza esta app web, activa el acceso desde la Wi-Fi y lo arranca. Al terminar muestra la dirección que debes escribir arriba (<span className="mono">localhost:31415</span> en el mismo PC o <span className="mono">IP:31415</span> desde el teléfono).</p>
        <p className="tenue">Después pulsa <b>«Obtener clave con mi cuenta»</b> (la primera vez crea la cuenta) y <b>«Configurar FreeLLMAPI»</b> para añadir claves de proveedores. Si ya tienes la app de escritorio de Puente Científico, su botón «Instalar FreeLLMAPI» hace lo mismo.</p>
        <button className="enlace" onClick={() => abrirFuera(GUIA)}>Guía con capturas</button>
      </div>}
    </div>
  )
}

// ------------------------------------------------------------------ Servidor de IA propio en este teléfono (Termux)
// Un toque abre Termux y ejecuta una orden fija de «puente-ia». Cada teléfono crea su servidor: cuenta y clave únicas.
// Al terminar, «puente-ia conectar» abre esta app con la dirección y la clave (se pregunta antes de guardarlas).

function MotorTelefono({ a, set, guardar, avisar }) {
  const [st, setSt] = useState(null) // { instalado, enMarcha, permiso, play }
  const [ocupado, setOcupado] = useState('')
  const [externas, setExternas] = useState(false) // Termux aún no admite órdenes de otras apps
  const [admin, setAdmin] = useState(false)
  const [ver, setVer] = useState(false)
  const [avanzado, setAvanzado] = useState(false)
  const [modelos, setModelos] = useState([])
  const url = urlTelefono(a)

  useEffect(() => {
    let vivo = true
    const leer = async () => {
      try { const e = await Termux.estado({ puerto: Number(a.puertoTel) || 3001 }); if (vivo) setSt(e) } catch { if (vivo) setSt({ instalado: false, enMarcha: false }) }
    }
    leer()
    const t = setInterval(leer, 4000)
    return () => { vivo = false; clearInterval(t) }
  }, [a.puertoTel])

  const TEXTOS = {
    activar: 'Termux instala o enciende tu servidor y te guía con las claves. Al terminar vuelve aquí con la conexión lista.',
    claves: 'En Termux elige un proveedor gratuito y pega su clave.',
    actualizar: 'Termux descarga la versión nueva del servidor y lo vuelve a conectar.',
    probar: 'Termux hace una traducción de prueba.',
    panel: 'Termux muestra el usuario y la contraseña del panel web y lo abre.',
    detener: 'Apagando el servidor.',
  }
  const ejecutar = async (accion) => {
    setOcupado(accion)
    try {
      await Termux.ejecutar({ accion })
      setExternas(false)
      avisar(TEXTOS[accion] || 'Abriendo Termux…', 'info', 9000)
    } catch (e) {
      if (e.code === 'externas') setExternas(true)
      else if (e.code === 'falta') setSt((s) => ({ ...s, instalado: false }))
      else avisar(e.message || String(e), 'error', 10000)
    } finally { setTimeout(() => setOcupado(''), 2500) }
  }
  // Primera vez: Termux no deja que otras apps le manden órdenes hasta que se ejecuta esto dentro (lo activa «--botones»).
  const pegarPrimeraVez = async () => {
    try { await Termux.copiar({ texto: CMD_TERMUX }) } catch { /* se puede copiar a mano */ }
    avisar('Comando copiado. En Termux mantén pulsado → «Paste» → Enter. Después los botones funcionan solos.', 'ok', 12000)
    await Termux.abrir()
  }
  const probar = async () => {
    try { const m = await listarModelos({ ...a, modo: 'telefono' }); setModelos(m); guardar({ ...a, modo: 'telefono' }, `Conectado: ${m.length} modelos.`) }
    catch (e) { avisar(e.message, 'error', 9000) }
  }
  const boton = (accion, icono, texto, primario) => (
    <button className={`btn ${primario ? 'primario' : 'chico'}`} disabled={!!ocupado} onClick={() => ejecutar(accion)}>
      {ocupado === accion ? <Loader2 size={15} className="girar" /> : icono}{texto}
    </button>
  )
  const listo = st?.enMarcha && !!a.claveTel

  return (
    <div className="caja">
      <div className="caja-cab"><span><Terminal size={16} /> Servidor de IA en este teléfono</span>
        <span className={`chip ${st?.enMarcha ? 'verde' : ''}`}>{!st ? '…' : st.enMarcha ? 'en marcha' : st.instalado ? 'apagado' : 'falta Termux'}</span></div>
      <div className="caja-cuerpo col">
        <p className="tenue" style={{ margin: 0 }}>
          Tu propio FreeLLMAPI dentro del teléfono, <b>nuevo y único para este equipo</b> (su cuenta y su clave se crean solas). Traduce sin PC y sin enviar tus claves a nadie.
        </p>
        {st && !st.instalado ? <>
          <p className="tenue">Paso 1: instala <b>Termux</b> desde F-Droid (la versión de Play Store no sirve) y vuelve aquí.</p>
          <div className="fila"><button className="btn primario" onClick={() => Termux.abrir()}><Download size={15} />Descargar Termux (F-Droid)</button></div>
        </> : <>
          <div className="fila" style={{ flexWrap: 'wrap', gap: 8 }}>
            {boton('activar', <Play size={15} />, st?.enMarcha ? 'Reconectar' : 'Instalar o activar', true)}
            {boton('claves', <KeyRound size={14} />, 'Claves de proveedores')}
            {boton('actualizar', <Download size={14} />, 'Actualizar')}
            {boton('probar', <RefreshCw size={14} />, 'Probar')}
            {st?.enMarcha && boton('detener', <Square size={14} />, 'Apagar')}
          </div>
          {externas && <div className="proveedor">
            <p style={{ margin: '0 0 6px' }}><b>Una sola vez:</b> Termux aún no acepta botones de otras apps. Pulsa abajo: se copia el comando y se abre Termux; mantén pulsado → <b>Paste</b> → Enter. Instala el servidor y activa los botones.</p>
            <Comando texto={CMD_TERMUX} avisar={avisar} />
            <div className="fila"><button className="btn primario" onClick={pegarPrimeraVez}><Terminal size={15} />Copiar y abrir Termux</button></div>
          </div>}
          {st?.play && <small className="tenue">Tu Termux es la de Play Store: puede fallar. Mejor instala la de F-Droid.</small>}
          {st && !st.permiso && <small className="tenue">Al primer toque Android pide el permiso «Ejecutar comandos en Termux»: acéptalo.</small>}
          {listo
            ? <small className="tenue"><Check size={13} style={{ color: 'var(--verde)', verticalAlign: -2 }} /> Conectado a <span className="mono">{url.replace('http://', '')}</span>. Si el servidor se apaga, pulsa «Instalar o activar».</small>
            : st?.enMarcha && <small className="tenue">El servidor responde en <span className="mono">{url.replace('http://', '')}</span> pero falta su clave: pulsa «Reconectar» y la app la recibe sola.</small>}
        </>}
        <div className="fila">
          <button className="btn primario" disabled={!st?.enMarcha || !a.claveTel} onClick={probar}><RefreshCw size={15} />Comprobar y usar</button>
          {st?.instalado && <button className="btn" onClick={() => Termux.abrir()}><Terminal size={15} />Abrir Termux</button>}
          <button className="btn chico" onClick={() => setAvanzado(!avanzado)}>{avanzado ? 'Ocultar' : 'Opciones'}</button>
        </div>
        {avanzado && <>
          <label className="campo">
            <span>Clave de este servidor (llega sola con «Instalar o activar»)</span>
            <div className="fila nowrap">
              <input className="entrada mono" type={ver ? 'text' : 'password'} value={a.claveTel || ''} onChange={(e) => set('claveTel', e.target.value.trim())} placeholder="freellmapi-…" autoCapitalize="off" autoComplete="off" />
              <button className="btn chico" type="button" aria-label={ver ? 'Ocultar clave' : 'Ver clave'} onClick={() => setVer(!ver)}>{ver ? <EyeOff size={14} /> : <Eye size={14} />}</button>
            </div>
          </label>
          <label className="campo"><span>Puerto</span>
            <input className="entrada mono" inputMode="numeric" value={a.puertoTel || 3001} onChange={(e) => set('puertoTel', Number(e.target.value.replace(/\D/g, '')) || 3001)} />
          </label>
          <label className="campo"><span>Modelo</span>
            <select className="entrada" value={a.modeloTel || 'auto'} onChange={(e) => set('modeloTel', e.target.value)}>
              <option value="auto">auto (FreeLLMAPI elige y cambia si uno falla)</option>
              {modelos.filter((m) => m !== 'auto').map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <div className="fila">
            <button className="btn chico" disabled={!st?.enMarcha || !a.claveTel} onClick={() => setAdmin(true)}><Plug size={14} />Enviar claves del motor integrado</button>
            {boton('panel', <Plug size={14} />, 'Panel web')}
          </div>
        </>}
        <small className="tenue">Consejo: en Ajustes de Android quita la optimización de batería a Termux para que el servidor no se apague con la pantalla apagada. <button className="enlace" onClick={() => abrirFuera(GUIA)}>Guía con capturas</button></small>
      </div>
      {admin && <ModalAdmin panel={url} a={{ ...a, clave: a.claveTel }} titulo="Configurar el servidor del teléfono" onCerrar={() => setAdmin(false)} onClave={(k) => guardar({ ...a, claveTel: k, modo: 'telefono' }, 'Clave unificada guardada.')} />}
    </div>
  )
}

// ------------------------------------------------------------------ motor integrado

function MotorIntegrado({ a, set, guardar, avisar }) {
  const lista = a.proveedores || []
  const [ver, setVer] = useState({})
  const [modelos, setModelos] = useState({})
  const [estado, setEstado] = useState({})
  const [nuevo, setNuevo] = useState('')
  const cambiar = (i, k, v) => set('proveedores', lista.map((p, j) => (j === i ? { ...p, [k]: v } : p)))
  const mover = (i, d) => { const l = [...lista]; const [x] = l.splice(i, 1); l.splice(i + d, 0, x); set('proveedores', l) }
  const quitar = (i) => set('proveedores', lista.filter((_, j) => j !== i))
  const anadir = () => { if (!nuevo) return; set('proveedores', [...lista, { id: nuevo, activo: true, clave: '' }]); setNuevo('') }
  const disponiblesNuevos = CATALOGO.filter((c) => c.id === 'propio' || !lista.some((p) => p.id === c.id))

  const probar = async (i) => {
    const p = { ...lista[i], activo: true }
    setEstado((s) => ({ ...s, [i]: '…' }))
    try {
      const t0 = Date.now()
      const r = await conversar({ ...a, modo: 'integrado', proveedores: [p], espera: 40 }, [{ role: 'user', content: 'Responde solo: OK' }])
      setEstado((s) => ({ ...s, [i]: `ok · ${((Date.now() - t0) / 1000).toFixed(1)} s · «${r.slice(0, 20)}»` }))
    } catch (e) { setEstado((s) => ({ ...s, [i]: `error: ${e.message.replace(/^Ningún proveedor pudo responder \(|\)\.$/g, '')}` })) }
  }
  const verModelos = async (i) => {
    const p = { ...deCatalogo(lista[i].id), ...lista[i] }
    try {
      const m = await modelosProveedor({ ...p, url: p.url || deCatalogo(p.id).url })
      setModelos((x) => ({ ...x, [i]: m }))
      avisar(`${m.length} modelos de ${p.nombre || deCatalogo(p.id).nombre}.`, 'ok')
    } catch (e) { avisar(e.message, 'error', 8000) }
  }
  const listos = proveedoresActivos(a)

  return (
    <div className="caja">
      <div className="caja-cab"><span><Smartphone size={16} /> Motor integrado</span><span className="tenue mono">{listos.length} listos</span></div>
      <div className="caja-cuerpo col">
        <p className="tenue">Se prueban en este orden; si uno falla (límite, saturación o clave mala) se pasa al siguiente. Pollinations y LLM7 funcionan <b>sin registro</b> (con límites por hora). Con claves gratuitas («Obtener clave») hay más modelos y límites mayores; <b>Kimi</b> está en Api.Airforce y Groq (añádelos abajo). Las claves se guardan solo en este dispositivo.</p>
        <label className="casilla"><input type="checkbox" checked={a.modelosAuto !== false} onChange={(e) => set('modelosAuto', e.target.checked)} /><span><b>Modelos automáticos</b> (recomendado): cada proveedor usa sus mejores modelos y, si uno llega al límite o desaparece, cambia a otro.</span></label>
        <label className="casilla"><input type="checkbox" checked={a.combinar !== false} onChange={(e) => set('combinar', e.target.checked)} /><span><b>Combinar proveedores al traducir</b>: hasta 3 proveedores traducen cada fragmento a la vez y un modelo fusiona lo mejor de cada traducción. Más preciso, algo más lento y gasta más cuota.{a.combinar !== false && listos.length < 2 ? ' (Necesita 2 o más proveedores listos.)' : ''}</span></label>
        {lista.map((p, i) => {
          const c = deCatalogo(p.id)
          const url = p.url || c.url
          const usable = !!url && !!(p.clave || (c.sinClave && !(c.sinClaveSoloApp && !nativo())))
          return (
            <div key={i} className={`proveedor ${p.activo === false ? 'apagado' : ''}`}>
              <div className="proveedor-cab">
                <label className="casilla"><input type="checkbox" checked={p.activo !== false} onChange={(e) => cambiar(i, 'activo', e.target.checked)} /><strong>{i + 1}. {p.nombre || c.nombre}</strong></label>
                <div className="fila">
                  <button className="btn chico" disabled={i === 0} onClick={() => mover(i, -1)} aria-label="Subir"><ArrowUp size={14} /></button>
                  <button className="btn chico" disabled={i === lista.length - 1} onClick={() => mover(i, 1)} aria-label="Bajar"><ArrowDown size={14} /></button>
                  <button className="btn chico peligro" onClick={() => quitar(i)} aria-label="Quitar"><Trash2 size={14} /></button>
                </div>
              </div>
              {c.nota && <small className="tenue">{c.nota}</small>}
              {p.id === 'propio' && (
                <>
                  <input className="entrada" value={p.nombre || ''} onChange={(e) => cambiar(i, 'nombre', e.target.value)} placeholder="Nombre" />
                  <input className="entrada mono" value={p.url || ''} onChange={(e) => cambiar(i, 'url', e.target.value.trim())} placeholder="https://…/v1/chat/completions" autoCapitalize="off" inputMode="url" />
                </>
              )}
              {(!c.sinClave || c.claveOpcional) && (
                <div className="fila nowrap">
                  <input className="entrada mono" type={ver[i] ? 'text' : 'password'} value={p.clave || ''} onChange={(e) => cambiar(i, 'clave', e.target.value.trim())} placeholder={c.claveOpcional ? 'Clave (opcional)' : `Clave de ${p.nombre || c.nombre}`} autoCapitalize="off" autoComplete="off" />
                  <button className="btn chico" type="button" onClick={() => setVer((v) => ({ ...v, [i]: !v[i] }))} aria-label="Ver clave">{ver[i] ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                </div>
              )}
              <div className="fila nowrap">
                <input className="entrada mono" list={`modelos-${i}`} value={p.modelo ?? ''} onChange={(e) => cambiar(i, 'modelo', e.target.value.trim())} placeholder={a.modelosAuto !== false && c.modelos ? `auto: ${modelosDe(a, { ...c, ...p, url }).slice(0, 2).join(', ')}…` : `Modelo (${c.modelo || 'p. ej. llama-3.3-70b'})`} autoCapitalize="off" />
                <datalist id={`modelos-${i}`}>{(modelos[i] || []).map((m) => <option key={m} value={m} />)}</datalist>
                <button className="btn chico" type="button" disabled={!usable} onClick={() => verModelos(i)}>Modelos</button>
              </div>
              <div className="fila">
                <button className="btn chico" disabled={!usable} onClick={() => probar(i)}>{estado[i] === '…' ? <Loader2 size={14} className="girar" /> : <RefreshCw size={14} />}Probar</button>
                {c.web && (!c.sinClave || c.claveOpcional) && <button className="btn chico" onClick={() => abrirFuera(c.web)}><KeyRound size={14} />Obtener clave</button>}
                {estado[i] && estado[i] !== '…' && <small className={estado[i].startsWith('ok') ? 'mono' : 'mono'} style={{ color: estado[i].startsWith('ok') ? 'var(--verde)' : 'var(--rojo)' }}>{estado[i]}</small>}
              </div>
            </div>
          )
        })}
        <div className="fila nowrap">
          <select className="entrada" value={nuevo} onChange={(e) => setNuevo(e.target.value)}>
            <option value="">Añadir proveedor…</option>
            {disponiblesNuevos.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
          <button className="btn chico" disabled={!nuevo} onClick={anadir}><Plus size={14} />Añadir</button>
        </div>
        <div className="fila">
          <button className="btn primario" onClick={() => guardar(a, listos.length ? `Motor integrado listo con ${listos.length} proveedor(es).` : 'Guardado. Añade al menos una clave o activa Pollinations.')}>Guardar motor</button>
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ DeepL

function AjustesDeepl({ a, set, guardar, avisar }) {
  const d = a.deepl || {}
  const [texto, setTexto] = useState(() => clavesDe(a).join('\n'))
  const [ver, setVer] = useState(false)
  const [filas, setFilas] = useState(null)
  const [probando, setProbando] = useState(false)
  const setD = (k, v) => set('deepl', { ...d, [k]: v })
  const escribir = (v) => { setTexto(v); setFilas(null); set('deepl', { uso: d.uso || 'revisar', claves: clavesDeepl(v) }) }
  const probar = async () => {
    const claves = clavesDeepl(texto)
    if (!claves.length) return avisar('Pega al menos una clave de la API de DeepL.', 'error')
    setProbando(true)
    const nuevo = { ...a, deepl: { uso: d.uso || 'revisar', claves } }
    try {
      const r = await cuotaDeepl(claves)
      setFilas(r)
      const ok = r.filter((f) => f.estado === 'ok').length
      guardar(nuevo, '')
      avisar(`${ok} de ${r.length} clave(s) de DeepL listas. Guardado.`, ok ? 'ok' : 'error', 8000)
    } catch (e) { guardar(nuevo, ''); avisar(`Claves guardadas. ${e.message}`, 'error', 8000) } finally { setProbando(false) }
  }
  return (
    <div className="caja">
      <div className="caja-cab"><span><Sparkles size={16} /> DeepL</span></div>
      <div className="caja-cuerpo col">
        <p className="tenue">DeepL traduce primero. Si una clave agota su cuota o falla, se usa la siguiente; cuando no queda ninguna, sigue el motor de IA elegido arriba.{!nativo() && ' En el navegador DeepL no está disponible (no admite estas llamadas) y traduce el motor de IA; úsalo en la app Android o en la de Windows.'}</p>
        <label className="campo"><span>Claves de la API de DeepL (una por línea)</span>
          <textarea className="entrada mono" style={ver ? undefined : { WebkitTextSecurity: 'disc' }} rows={Math.max(2, Math.min(6, texto.split('\n').length + 1))} value={texto} onChange={(e) => escribir(e.target.value)} placeholder="xxxxxxxx-xxxx-…:fx" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
        </label>
        <div><button className="btn chico" onClick={() => setVer(!ver)}>{ver ? <EyeOff size={14} /> : <Eye size={14} />}{ver ? 'Ocultar claves' : 'Mostrar claves'}</button></div>
        <label className="campo"><span>Cómo usar DeepL</span>
          <div className="segmentos">
            {[['revisar', 'DeepL + revisión IA'], ['solo', 'DeepL sin revisión'], ['no', 'Desactivado']].map(([k, t]) => <button key={k} className={(d.uso || 'revisar') === k ? 'on' : ''} onClick={() => setD('uso', k)}>{t}</button>)}
          </div>
        </label>
        {filas?.map((f, i) => (
          <div className="col" key={i}>
            <small className="tenue mono">{f.clave} · {f.estado}{f.limite ? ` · ${f.usados.toLocaleString('es')} de ${f.limite.toLocaleString('es')} caracteres` : ''}</small>
            {!!f.limite && <Progreso valor={(f.usados / f.limite) * 100} />}
          </div>
        ))}
        <div className="fila">
          <button className="btn chico primario" disabled={probando} onClick={probar}>{probando ? <Loader2 size={14} className="girar" /> : <Check size={14} />}Probar y guardar</button>
          <button className="btn chico" onClick={() => abrirFuera('https://www.deepl.com/es/pro-api')}><ExternalLink size={14} />Clave gratuita</button>
        </div>
        <small className="tenue">Las claves se guardan solo en este dispositivo.</small>
      </div>
    </div>
  )
}

function Ayuda({ onCerrar }) {
  return (
    <Modal titulo="Motor de IA" onCerrar={onCerrar}>
      <ol className="pasos">
        <li><b>Motor integrado</b> (sin instalar nada): Pollinations y LLM7 funcionan sin registro. Para más calidad y límites mayores crea claves gratuitas en Groq, Google AI Studio (Gemini), OpenRouter o Api.Airforce (Kimi) con «Obtener clave». Con «Modelos automáticos» y «Combinar proveedores» la app elige los modelos y fusiona varias traducciones.</li>
        <li><b>FreeLLMAPI en el PC:</b> en «Instalar FreeLLMAPI en el PC» copia el comando y pégalo en PowerShell del PC: instala, autoriza esta app y activa la Wi-Fi. Luego pulsa <b>Buscar</b> (o escribe la IP), «Obtener clave con mi cuenta» y «Configurar FreeLLMAPI».</li>
        <li><b>FreeLLMAPI en este teléfono</b> (app Android): instala Termux desde F-Droid, pulsa «Copiar comando y abrir Termux», pega y pulsa Enter. Después crea la cuenta y añade claves de proveedores desde la app.</li>
        <li><b>Versión web</b>: en el mismo PC que FreeLLMAPI usa <span className="mono">localhost:31415</span>. El instalador ya autoriza esta página; si lo instalaste de otra forma, añade <span className="mono">{typeof location !== 'undefined' ? location.origin : ''}</span> a la variable DASHBOARD_ORIGINS y reinicia FreeLLMAPI.</li>
      </ol>
      <p className="nota">Guía paso a paso con capturas: <button className="enlace" onClick={() => abrirFuera(GUIA)}>abrir la guía</button></p>
    </Modal>
  )
}

/** Literatura: Tor (Orbot), espejo de LibGen, dominios y cuenta de Z-Library, espejos de Sci-Hub. */
function AjustesLiteratura() {
  const avisar = useAviso()
  const tor = useTor()
  const [cfg, setCfg] = useState(ajustesLibros)
  const [correo, setCorreo] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [enCurso, setEnCurso] = useState(false)
  const [z, setZ] = useState(() => (conectadoZ() ? { conectado: true, nombre: sesionZ()?.nombre } : { conectado: false }))
  const poner = (k, v) => { const n = { ...cfg, [k]: v }; setCfg(n); guardarAjustesLibros({ [k]: v }) }
  const lista = (t) => t.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean)

  const entrar = async (e) => {
    e.preventDefault(); setEnCurso(true)
    try { const r = await entrarZ(correo, contrasena); setZ({ conectado: true, ...r }); avisar('Sesión de Z-Library iniciada.', 'ok') }
    catch (err) { avisar(err.message, 'error', 9000) } finally { setEnCurso(false); setContrasena('') }
  }
  const verCuota = async () => { try { setZ(await cuotaZ()) } catch (err) { avisar(err.message, 'error', 8000) } }

  return (
    <div className="caja">
      <div className="caja-cab">Literatura: Tor, LibGen, Z-Library y Sci-Hub</div>
      <div className="caja-cuerpo col">
        <b>Tor</b>
        {!tor.disponible
          ? <p className="tenue">Tor solo está en la app Android. En el navegador la conexión es directa.</p>
          : <>
            <p className="tenue">Tor oculta tu IP y evita bloqueos al usar LibGen, Z-Library y Sci-Hub (la IA y la búsqueda de artículos van directas). En Android funciona con <b>Orbot</b>, la app oficial de Tor: instálala, pulsa «Iniciar» en Orbot y activa Tor aquí o en Literatura.</p>
            <div className="fila">
              <span className="chip">{tor.instalado ? 'Orbot instalado' : tor.listo ? 'Proxy Tor detectado' : 'Orbot no instalado'}</span>
              <span className={`chip ${tor.listo ? 'verde' : ''}`}>{tor.listo ? 'Tor conectado (127.0.0.1:9050)' : 'Tor sin conectar'}</span>
            </div>
            <div className="fila">
              {!tor.instalado && !tor.listo && <button className="btn primario" onClick={() => TorHttp.instalar()}><Plus size={15} />Instalar Orbot</button>}
              {tor.instalado && !tor.listo && <button className="btn" onClick={() => TorHttp.iniciar({ abrir: true })}><Plug size={15} />Abrir Orbot e iniciar</button>}
              <label className="casilla"><input type="checkbox" checked={tor.pedido} onChange={(e) => tor.cambiar(e.target.checked)} />Usar Tor para LibGen, Z-Library y Sci-Hub</label>
            </div>
          </>}

        <b>LibGen</b>
        <label className="campo"><span>Espejo (dominio de libgen.*)</span>
          <div className="fila"><span className="mono">libgen.</span><input className="entrada mono" style={{ width: 90 }} value={cfg.libgen_espejo} onChange={(e) => poner('libgen_espejo', e.target.value.replace(/[^a-z.]/gi, ''))} />
            <span className="tenue">li, gs, vg, la, bz…</span></div></label>

        <b>Z-Library</b>
        <label className="campo"><span>Dominios (en orden)</span>
          <input key={`z${cfg.zlib_dominios.join()}`} className="entrada mono" defaultValue={cfg.zlib_dominios.join(', ')} onBlur={(e) => poner('zlib_dominios', lista(e.target.value))} /></label>
        {z.conectado
          ? <div className="fila">
            <span className="chip verde">Sesión iniciada{z.nombre ? `: ${z.nombre}` : ''}</span>
            {z.limite ? <span className="chip">{z.restantes} de {z.limite} descargas hoy</span> : null}
            <button className="btn chico" onClick={verCuota}><RefreshCw size={14} />Ver cuota</button>
            <button className="btn chico" onClick={() => { salirZ(); setZ({ conectado: false }) }}>Cerrar sesión</button>
          </div>
          : <form className="col" onSubmit={entrar}>
            <p className="tenue">Opcional: con una cuenta gratuita de Z-Library se descarga directamente (con límite diario). La contraseña no se guarda: solo la sesión.</p>
            <div className="fila">
              <button type="button" className="btn chico" onClick={() => abrirFuera(`${ZLIB_OFICIAL}/login`)}><ExternalLink size={14} />Iniciar sesión en la web oficial</button>
              <button type="button" className="btn chico" onClick={() => abrirFuera(`${ZLIB_OFICIAL}/registration`)}><Plus size={14} />Crear cuenta gratis</button>
            </div>
            <small className="tenue">Web oficial: <span className="mono">{ZLIB_OFICIAL.replace('https://', '')}</span>. Crea la cuenta allí y escribe aquí el mismo correo y contraseña.</small>
            <div className="fila">
              <input className="entrada" type="email" autoComplete="username" placeholder="Correo" value={correo} onChange={(e) => setCorreo(e.target.value)} />
              <input className="entrada" type="password" autoComplete="current-password" placeholder="Contraseña" value={contrasena} onChange={(e) => setContrasena(e.target.value)} />
              <button className="btn" disabled={enCurso || !correo || !contrasena || !esNativo()}>{enCurso ? <Loader2 size={15} className="girar" /> : <KeyRound size={15} />}Iniciar sesión</button>
            </div>
          </form>}

        <b>Sci-Hub</b>
        <label className="campo"><span>Espejos (en orden)</span>
          <input key={`s${cfg.scihub_espejos.join()}`} className="entrada mono" defaultValue={cfg.scihub_espejos.join(', ')} onBlur={(e) => poner('scihub_espejos', lista(e.target.value).map((x) => (x.startsWith('http') ? x : `https://${x}`)))} /></label>
        <button type="button" className="enlace" onClick={() => { guardarAjustesLibros(AJUSTES_LIBROS); setCfg({ ...AJUSTES_LIBROS }) }}>restaurar espejos por defecto</button>
      </div>
    </div>
  )
}

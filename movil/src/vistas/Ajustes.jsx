import { useEffect, useRef, useState } from 'react'
import { Plug, KeyRound, Loader2, RefreshCw, Eye, EyeOff, HelpCircle, Wifi, Server, Smartphone, ArrowUp, ArrowDown, Trash2, Plus, Send, Check, ExternalLink, Terminal, Copy, Play, Square, Download, Sparkles } from 'lucide-react'
import {
  CATALOGO, IDIOMAS, agregarClavePanel, avisoNavegador, buscarEnRed, cerrarSesion, claveConCuenta, claveUnificada, conversar, deCatalogo,
  estadoPanel, iniciarSesion, listarModelos, modelosDe, modelosProveedor, normalizarUrl, proveedoresActivos, proveedoresPanel, URL_TELEFONO,
} from '../motor.js'
import { Cabecera, Modal, Progreso, abrirFuera, useAviso } from '../ui.jsx'
import { AJUSTES_LIBROS, ZLIB_OFICIAL, ajustesLibros, conectadoZ, cuotaZ, entrarZ, guardarAjustesLibros, salirZ, sesionZ } from '../libros.js'
import { TorHttp, nativo as esNativo } from '../red.js'
import { registerPlugin } from '@capacitor/core'
import { useTor } from './LiteraturaLibros.jsx'
import { usoDeepl as cuotaDeepl } from '../deepl.js'

const nativo = () => !!window.Capacitor?.isNativePlatform?.()
const Termux = registerPlugin('Termux')
const GUIA = 'https://humanx123.github.io/puente-cientifico/guia-freellmapi.html'
const CMD_TERMUX = 'curl -fsSLo ~/i.sh https://humanx123.github.io/puente-cientifico/instalar/freellmapi-termux.sh && bash ~/i.sh'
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
        <label className="campo"><span>Claves DeepL para rotación</span>
          <textarea className="entrada mono" rows={Math.max(2, Math.min(6, claves.length + 1))} value={claves.join('\n')} onChange={(e) => setClaves(e.target.value.split(/\r?\n/))} placeholder="Una clave por línea" />
          <small className="tenue">Si una agota cuota o falla, se intenta la siguiente.</small>
        </label>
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

// ------------------------------------------------------------------ FreeLLMAPI en este teléfono (Termux)

function MotorTelefono({ a, set, guardar, avisar }) {
  const [st, setSt] = useState(null) // { instalado, enMarcha, permiso }
  const [ocupado, setOcupado] = useState('')
  const [panel, setPanel] = useState(null) // estado de la cuenta del panel
  const [cuenta, setCuenta] = useState(false)
  const [admin, setAdmin] = useState(false)
  const [ver, setVer] = useState(false)
  const [modelos, setModelos] = useState([])

  useEffect(() => {
    let vivo = true
    const leer = async () => {
      try {
        const e = await Termux.estado()
        if (!vivo) return
        setSt(e)
        setPanel(e.enMarcha ? await estadoPanel(URL_TELEFONO) : null)
      } catch { if (vivo) setSt({ instalado: false, enMarcha: false }) }
    }
    leer()
    const t = setInterval(leer, 4000)
    return () => { vivo = false; clearInterval(t) }
  }, [])

  const ejecutar = async (accion) => {
    setOcupado(accion)
    try {
      await Termux.ejecutar({ accion })
      avisar(accion === 'iniciar' ? 'Iniciando FreeLLMAPI en Termux… tarda unos segundos.' : 'Deteniendo FreeLLMAPI.', 'info', 6000)
    } catch (e) { avisar(e.message || String(e), 'error', 10000) } finally { setTimeout(() => setOcupado(''), 3000) }
  }
  const instalar = async () => {
    try { await Termux.copiar({ texto: CMD_TERMUX }) } catch { /* se puede copiar a mano */ }
    avisar('Comando copiado. En Termux mantén pulsado → «Paste» y pulsa Enter.', 'ok', 9000)
    await Termux.abrir()
  }
  const probar = async () => {
    try { const m = await listarModelos({ ...a, modo: 'telefono' }); setModelos(m); guardar({ ...a, modo: 'telefono' }, `Conectado: ${m.length} modelos.`) }
    catch (e) { avisar(e.message, 'error', 9000) }
  }
  const paso = (n, hecho, titulo, cuerpo) => (
    <div className={`proveedor ${hecho ? '' : ''}`}>
      <div className="proveedor-cab"><strong>{hecho ? <Check size={14} style={{ color: 'var(--verde)' }} /> : `${n}.`} {titulo}</strong></div>
      {cuerpo}
    </div>
  )

  return (
    <div className="caja">
      <div className="caja-cab"><span><Terminal size={16} /> FreeLLMAPI en este teléfono</span>
        <span className={`chip ${st?.enMarcha ? 'verde' : ''}`}>{!st ? '…' : st.enMarcha ? 'en marcha' : 'detenido'}</span></div>
      <div className="caja-cuerpo col">
        {paso(1, st?.instalado, 'Instala Termux', !st?.instalado && <>
          <p className="tenue">Termux es una terminal Linux para Android, libre y gratuita. Instálala desde <b>F-Droid</b> (la versión de Play Store está desactualizada) y vuelve aquí.</p>
          <div className="fila"><button className="btn primario" onClick={() => Termux.abrir()}><Download size={15} />Descargar Termux (F-Droid)</button></div>
        </>)}
        {paso(2, st?.enMarcha || !!panel, 'Instala FreeLLMAPI en Termux', st?.instalado && !st?.enMarcha && <>
          <p className="tenue">Pulsa el botón: se copia el comando y se abre Termux. Mantén pulsado en Termux → <b>Paste</b> → Enter. Instala Node.js y FreeLLMAPI (5–15 min, unos 400 MB) y lo deja en marcha. Si ya lo instalaste, pulsa «Iniciar».</p>
          <Comando texto={CMD_TERMUX} avisar={avisar} />
          <div className="fila">
            <button className="btn primario" onClick={instalar}><Terminal size={15} />Copiar comando y abrir Termux</button>
            <button className="btn" disabled={!!ocupado} onClick={() => ejecutar('iniciar')}>{ocupado === 'iniciar' ? <Loader2 size={15} className="girar" /> : <Play size={15} />}Iniciar</button>
          </div>
          {!st?.permiso && <small className="tenue">Para «Iniciar» y «Detener» desde aquí, Android pedirá el permiso «Ejecutar comandos en Termux».</small>}
        </>)}
        {paso(3, !!a.claveTel, 'Crea tu cuenta y obtén la clave', st?.enMarcha && <>
          <p className="tenue">FreeLLMAPI responde en <span className="mono">{URL_TELEFONO}</span>{panel?.needsSetup ? ' y aún no tiene cuenta: créala (correo y contraseña de al menos 8 caracteres; solo existen en este teléfono).' : '.'}</p>
          <div className="fila">
            <button className="btn primario" onClick={() => setCuenta(true)}><KeyRound size={15} />{panel?.needsSetup ? 'Crear cuenta y obtener clave' : 'Obtener clave con mi cuenta'}</button>
            <button className="btn" onClick={() => setAdmin(true)} disabled={!!panel?.needsSetup}><Plug size={15} />Añadir claves de proveedores</button>
          </div>
          <small className="tenue">FreeLLMAPI necesita al menos una clave gratuita de un proveedor (Groq, Gemini, OpenRouter…). Con «Añadir claves» puedes enviarle las del motor integrado.</small>
        </>)}
        <label className="campo">
          <span>Clave unificada de este teléfono</span>
          <div className="fila nowrap">
            <input className="entrada mono" type={ver ? 'text' : 'password'} value={a.claveTel || ''} onChange={(e) => set('claveTel', e.target.value.trim())} placeholder="freellmapi-…" autoCapitalize="off" autoComplete="off" />
            <button className="btn chico" type="button" aria-label={ver ? 'Ocultar clave' : 'Ver clave'} onClick={() => setVer(!ver)}>{ver ? <EyeOff size={14} /> : <Eye size={14} />}</button>
          </div>
        </label>
        <label className="campo"><span>Modelo</span>
          <select className="entrada" value={a.modeloTel || 'auto'} onChange={(e) => set('modeloTel', e.target.value)}>
            <option value="auto">auto (FreeLLMAPI elige y cambia si uno falla)</option>
            {modelos.filter((m) => m !== 'auto').map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <div className="fila">
          <button className="btn primario" disabled={!st?.enMarcha || !a.claveTel} onClick={probar}><RefreshCw size={15} />Probar y usar</button>
          {st?.enMarcha && <button className="btn" disabled={!!ocupado} onClick={() => ejecutar('detener')}><Square size={15} />Detener</button>}
          {st?.instalado && <button className="btn" onClick={() => Termux.abrir()}><Terminal size={15} />Abrir Termux</button>}
        </div>
        <small className="tenue">Consejo: en Ajustes de Android quita la optimización de batería a Termux para que FreeLLMAPI no se detenga con la pantalla apagada. <button className="enlace" onClick={() => abrirFuera(GUIA)}>Guía con capturas</button></small>
      </div>
      {cuenta && <ModalCuenta panel={URL_TELEFONO} onCerrar={() => setCuenta(false)} onClave={(k) => { guardar({ ...a, claveTel: k, modo: 'telefono' }, 'Clave obtenida y guardada.'); setCuenta(false) }} />}
      {admin && <ModalAdmin panel={URL_TELEFONO} a={{ ...a, clave: a.claveTel }} titulo="Configurar FreeLLMAPI del teléfono" onCerrar={() => setAdmin(false)} onClave={(k) => guardar({ ...a, claveTel: k, modo: 'telefono' }, 'Clave unificada guardada.')} />}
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
  const d = a.deepl || { clave: '', claves: [], uso: 'revisar' }
  const [ver, setVer] = useState(false)
  const [uso, setUso] = useState(null)
  const [probando, setProbando] = useState(false)
  const claves = Array.isArray(d.claves) && d.claves.length ? d.claves : (d.clave ? [d.clave] : [''])
  const setD = (k, v) => set('deepl', { ...d, [k]: v })
  const setClaves = (v) => set('deepl', { ...d, claves: v, clave: v[0] || '' })
  const probar = async () => {
    if (!claves.some((x) => x.trim())) return avisar('Pega al menos una clave de la API de DeepL.', 'error')
    setProbando(true)
    try {
      const u = await cuotaDeepl(claves)
      setUso(u)
      const nuevo = { ...a, deepl: { ...d, claves, clave: claves[0] || '' } }
      set('deepl', nuevo.deepl)
      guardar(nuevo, `DeepL conectado: ${u.usados.toLocaleString()} de ${u.limite.toLocaleString()} caracteres usados este mes.`)
    } catch (e) { avisar(e.message, 'error', 8000) } finally { setProbando(false) }
  }
  return (
    <div className="caja">
      <div className="caja-cab"><Sparkles size={16} /> DeepL (opcional)</div>
      <div className="caja-cuerpo col">
        <p className="tenue">DeepL traduce el texto y la IA lo revisa con tu glosario y el contexto de las páginas vecinas. El plan gratuito de la API de DeepL da 500 000 caracteres al mes.{!nativo() && ' DeepL no admite llamadas desde el navegador: funciona en la app Android.'}</p>
        <label className="campo"><span>Claves DeepL para rotaciÃ³n</span>
          <textarea className="entrada mono" rows={Math.max(2, Math.min(6, claves.length + 1))} value={claves.join('\n')} onChange={(e) => setClaves(e.target.value.split(/\r?\n/))} placeholder="Una clave por lÃ­nea" />
          <small className="tenue">Si una agota cuota o falla, se intenta la siguiente.</small>
        </label>
        <label className="campo"><span>Clave de la API de DeepL</span>
          <div className="fila nowrap">
            <input className="entrada" type={ver ? 'text' : 'password'} autoComplete="off" value={claves[0] || ''} onChange={(e) => setClaves([e.target.value, ...claves.slice(1)])} placeholder="xxxxxxxx-xxxx-…:fx" />
            <button className="btn chico" aria-label={ver ? 'Ocultar' : 'Mostrar'} onClick={() => setVer(!ver)}>{ver ? <EyeOff size={14} /> : <Eye size={14} />}</button>
          </div>
        </label>
        <label className="campo"><span>Cómo usar DeepL</span>
          <div className="segmentos">
            {[['revisar', 'DeepL + revisión IA'], ['solo', 'Solo DeepL'], ['no', 'Desactivado']].map(([k, t]) => <button key={k} className={(d.uso || 'revisar') === k ? 'on' : ''} onClick={() => setD('uso', k)}>{t}</button>)}
          </div>
        </label>
        {uso && <div className="col"><Progreso valor={uso.limite ? (uso.usados / uso.limite) * 100 : 0} /><small className="tenue">{uso.usados.toLocaleString()} / {uso.limite.toLocaleString()} caracteres este mes</small></div>}
        <div className="fila">
          <button className="btn chico primario" disabled={probando} onClick={probar}>{probando ? <Loader2 size={14} className="girar" /> : <Check size={14} />}Probar y guardar</button>
          <button className="btn chico" onClick={() => abrirFuera('https://www.deepl.com/es/pro-api')}><ExternalLink size={14} />Clave gratuita</button>
        </div>
        <small className="tenue">La clave se guarda solo en este dispositivo.</small>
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

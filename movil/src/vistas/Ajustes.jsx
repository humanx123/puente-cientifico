import { useState } from 'react'
import { Plug, KeyRound, Loader2, RefreshCw, Eye, EyeOff, HelpCircle } from 'lucide-react'
import { IDIOMAS, avisoNavegador, claveConCuenta, estadoPanel, listarModelos, normalizarUrl } from '../motor.js'
import { Cabecera, Modal, abrirFuera, useAviso } from '../ui.jsx'

const nativo = () => !!window.Capacitor?.isNativePlatform?.()

export default function Ajustes({ ajustes, setAjustes }) {
  const avisar = useAviso()
  const [a, setA] = useState(ajustes)
  const [ver, setVer] = useState(false)
  const [probando, setProbando] = useState(false)
  const [modelos, setModelos] = useState([])
  const [cuenta, setCuenta] = useState(false)
  const [ayuda, setAyuda] = useState(false)
  const set = (k, v) => setA((x) => ({ ...x, [k]: v }))
  const u = normalizarUrl(a.url)
  const aviso = u ? avisoNavegador(u.panel) : ''
  const cambios = JSON.stringify(a) !== JSON.stringify(ajustes)

  const guardar = (x = a) => { setAjustes(x); avisar('Ajustes guardados.', 'ok') }

  const probar = async () => {
    if (!u) return avisar('Escribe la IP o la dirección de FreeLLMAPI.', 'error')
    setProbando(true)
    try {
      const m = await listarModelos(a)
      setModelos(m)
      guardar()
      avisar(`Conectado: ${m.length} modelos disponibles.`, 'ok')
    } catch (e) {
      const st = await estadoPanel(u.panel)
      avisar(st && !a.clave ? 'FreeLLMAPI responde, pero falta la clave: pégala u obtenla con tu cuenta.' : e.message, 'error', 9000)
    } finally { setProbando(false) }
  }

  return (
    <section className="vista">
      <Cabecera eti="ajustes · se guardan en este dispositivo" titulo="Ajustes">
        {cambios && <button className="btn primario" onClick={() => guardar()}>Guardar</button>}
      </Cabecera>

      <div className="caja">
        <div className="caja-cab"><Plug size={16} />Motor de IA: FreeLLMAPI</div>
        <div className="caja-cuerpo col">
          <p className="tenue">
            {nativo()
              ? 'Escribe la IP del PC donde corre FreeLLMAPI (misma Wi-Fi). En la app de FreeLLMAPI del PC activa «Permitir acceso LAN (0.0.0.0)» en el icono de la bandeja.'
              : 'Dirección de tu FreeLLMAPI. En el mismo PC: localhost:31415. Desde otro equipo, mejor usa la app Android.'}
            {' '}<button className="enlace" onClick={() => setAyuda(true)}><HelpCircle size={13} /> Ayuda</button>
          </p>
          <label className="campo">
            <span>IP o dirección</span>
            <input className="entrada mono" value={a.url} onChange={(e) => set('url', e.target.value)} placeholder={nativo() ? '192.168.1.50' : 'localhost:31415'} autoCapitalize="off" autoCorrect="off" inputMode="url" />
            {u && <small className="tenue mono">{u.api}</small>}
          </label>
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
          </div>
          <label className="campo">
            <span>Modelo</span>
            <select className="entrada" value={a.modelo} onChange={(e) => set('modelo', e.target.value)}>
              <option value="auto">auto (FreeLLMAPI elige y cambia si uno falla)</option>
              {[...new Set([...(a.modelo !== 'auto' ? [a.modelo] : []), ...modelos.filter((m) => m !== 'auto')])].map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
        </div>
      </div>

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
              {[['claro', 'Claro'], ['oscuro', 'Oscuro']].map(([k, t]) => <button key={k} className={a.tema === k ? 'on' : ''} onClick={() => { const x = { ...a, tema: k }; setA(x); setAjustes(x) }}>{t}</button>)}
            </div>
          </label>
        </div>
      </div>

      <div className="caja">
        <div className="caja-cab">Acerca de</div>
        <div className="caja-cuerpo col">
          <p>Puente Científico v{__VERSION__} · versión {nativo() ? 'Android' : 'web'} de la app de escritorio para Windows.</p>
          <p className="tenue">Tus PDF, traducciones y ajustes se guardan solo en este dispositivo. El texto que traduces o preguntas se envía a tu servidor FreeLLMAPI.</p>
          <div className="fila">
            <button className="btn chico" onClick={() => abrirFuera('https://github.com/humanx123/puente-cientifico')}>Código en GitHub</button>
            <button className="btn chico" onClick={() => abrirFuera('https://github.com/humanx123/puente-cientifico/releases/latest')}>Descargas (Windows y Android)</button>
          </div>
        </div>
      </div>

      {cuenta && <ModalCuenta panel={u.panel} onCerrar={() => setCuenta(false)} onClave={(k) => { const x = { ...a, clave: k }; setA(x); setAjustes(x); setCuenta(false); avisar('Clave obtenida y guardada. Ya puedes traducir.', 'ok', 6000) }} />}
      {ayuda && <Ayuda onCerrar={() => setAyuda(false)} />}
    </section>
  )
}

function ModalCuenta({ panel, onCerrar, onClave }) {
  const [correo, setCorreo] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [crear, setCrear] = useState(false)
  const [codigo, setCodigo] = useState('')
  const [error, setError] = useState('')
  const [enCurso, setEnCurso] = useState(false)
  const entrar = async (e) => {
    e.preventDefault()
    setError(''); setEnCurso(true)
    try { onClave(await claveConCuenta(panel, { correo: correo.trim(), contrasena, crear, codigo: codigo.trim() })) }
    catch (err) { setError(err.message) } finally { setEnCurso(false); setContrasena('') }
  }
  return (
    <Modal titulo="Cuenta de FreeLLMAPI" onCerrar={onCerrar}>
      <form className="col" onSubmit={entrar}>
        <p className="tenue">Inicia sesión con la cuenta del panel de FreeLLMAPI en <span className="mono">{panel}</span>. La app solo guarda la clave unificada; la contraseña no se guarda y la sesión se cierra al terminar.</p>
        <label className="campo"><span>Correo</span><input className="entrada" type="email" autoComplete="username" value={correo} onChange={(e) => setCorreo(e.target.value)} required /></label>
        <label className="campo"><span>Contraseña</span><input className="entrada" type="password" autoComplete={crear ? 'new-password' : 'current-password'} value={contrasena} onChange={(e) => setContrasena(e.target.value)} required /></label>
        <label className="casilla"><input type="checkbox" checked={crear} onChange={(e) => setCrear(e.target.checked)} />Es la primera vez: crear la cuenta (mínimo 8 caracteres)</label>
        {crear && <label className="campo"><span>Código de configuración (solo si lo pide; FreeLLMAPI lo muestra al arrancar)</span><input className="entrada mono" value={codigo} onChange={(e) => setCodigo(e.target.value)} /></label>}
        {error && <div className="nota error">{error}</div>}
        <button className="btn primario" disabled={enCurso || !correo || !contrasena}>{enCurso ? <Loader2 size={16} className="girar" /> : <KeyRound size={16} />}{crear ? 'Crear cuenta y conectar' : 'Iniciar sesión y conectar'}</button>
      </form>
    </Modal>
  )
}

function Ayuda({ onCerrar }) {
  const origen = typeof location !== 'undefined' ? location.origin : ''
  return (
    <Modal titulo="Conectar con FreeLLMAPI" onCerrar={onCerrar}>
      <ol className="pasos">
        <li>Instala FreeLLMAPI en tu PC (la app de escritorio de Puente Científico tiene un botón «Instalar FreeLLMAPI») y añade claves de proveedores en su panel.</li>
        <li><b>Android:</b> en el icono de FreeLLMAPI de la bandeja del PC, activa <b>«Permitir acceso LAN (0.0.0.0)»</b>. Busca la IP del PC (<span className="mono">ipconfig</span> → «Dirección IPv4») y escríbela aquí; el puerto es 31415. El teléfono y el PC deben estar en la misma Wi-Fi.</li>
        <li>Copia la clave unificada del panel de FreeLLMAPI (empieza por <span className="mono">freellmapi-</span>) o pulsa «Obtener clave con mi cuenta».</li>
        <li><b>Versión web</b> (en el mismo PC que FreeLLMAPI): FreeLLMAPI solo acepta páginas autorizadas. Autoriza esta página una vez en PowerShell y reinicia FreeLLMAPI:
          <pre className="codigo">[Environment]::SetEnvironmentVariable('DASHBOARD_ORIGINS', '{origen}', 'User')</pre>
          Si el navegador pregunta si la página puede acceder a dispositivos de tu red local, acepta.
        </li>
      </ol>
    </Modal>
  )
}

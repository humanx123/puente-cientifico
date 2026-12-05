import { useState } from 'react'
import { Download, ExternalLink, Loader2 } from 'lucide-react'
import { api, abrirUrl } from './api.js'
import { Modal, Progreso, useAviso, usePeriodico } from './ui.jsx'

// Aviso de versión nueva: notas de la release, «Descargar e instalar» y enlace a GitHub.
export function ModalActualizacion({ info: inicial, onCerrar }) {
  const avisar = useAviso()
  const [info, setInfo] = useState(inicial)
  const d = info?.descarga || {}
  const enCurso = !!d.activa

  // Mientras se descarga, sigue el progreso
  usePeriodico(async () => {
    if (!enCurso) return
    try { setInfo(await api.get('/api/actualizacion')) } catch { /* la app se está cerrando */ }
  }, 800, [enCurso])

  const instalar = async () => {
    try {
      const desc = await api.post('/api/actualizacion/instalar')
      setInfo((x) => ({ ...x, descarga: desc }))
    } catch (e) { avisar(e.message, 'error', 8000) }
  }

  const fecha = info?.publicada ? new Date(info.publicada).toLocaleDateString('es-MX', { day: '2-digit', month: 'long', year: 'numeric' }) : ''
  return (
    <Modal titulo={`Actualización v${info?.ultima} disponible`} onCerrar={enCurso ? undefined : onCerrar} pie={<>
      <button className="btn" onClick={() => abrirUrl(info?.pagina)}><ExternalLink size={15} />Ver en GitHub</button>
      {info?.instalador
        ? <button className="btn primario" disabled={enCurso} onClick={instalar}>
            {enCurso ? <Loader2 size={15} className="girar" /> : <Download size={15} />}{enCurso ? 'Actualizando…' : 'Descargar e instalar'}
          </button>
        : null}
    </>}>
      <p style={{ margin: 0 }}>
        Tienes la versión <b>{info?.actual}</b>; en GitHub está la <b>{info?.ultima}</b>{fecha ? ` (publicada el ${fecha})` : ''}.
        {info?.tamano ? ` Instalador: ${(info.tamano / 1048576).toFixed(0)} MB.` : ''}
      </p>
      <p className="tenue" style={{ margin: 0 }}>
        La app se cerrará, se actualizará y volverá a abrirse sola. Tu biblioteca, glosarios y ajustes se conservan.
        El instalador se comprueba con el SHA-256 que publica GitHub antes de abrirlo.
      </p>
      {(enCurso || d.fase) && <div className="col" style={{ gap: 6 }}><Progreso valor={(d.progreso || 0) * 100} /><small>{d.fase}</small></div>}
      {d.error && <div className="chip rojo" style={{ whiteSpace: 'normal' }}>{d.error}</div>}
      {info?.notas && <div className="caja"><div className="caja-cab">Novedades</div>
        <div className="caja-cuerpo" style={{ whiteSpace: 'pre-wrap', fontSize: 13, maxHeight: 280, overflow: 'auto' }}>{info.notas}</div></div>}
    </Modal>
  )
}

// Para Ajustes › Acerca de: buscar ahora y activar o desactivar el aviso automático.
export function BuscarActualizaciones({ onNueva }) {
  const avisar = useAviso()
  const [buscando, setBuscando] = useState(false)
  const buscar = async () => {
    setBuscando(true)
    try {
      const r = await api.get('/api/actualizacion?forzar=true')
      if (r.error) avisar(r.error, 'error', 8000)
      else if (r.hay_nueva) onNueva(r)
      else avisar(`Tienes la última versión (v${r.actual}).`, 'ok')
    } catch (e) { avisar(e.message, 'error') } finally { setBuscando(false) }
  }
  return (
    <button className="btn chico" disabled={buscando} onClick={buscar}>
      {buscando ? <Loader2 size={14} className="girar" /> : <Download size={14} />}Buscar actualizaciones
    </button>
  )
}

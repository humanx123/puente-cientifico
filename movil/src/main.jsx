import React from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/space-grotesk/400.css'
import '@fontsource/space-grotesk/700.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/archivo-black/400.css'
import './estilos.css'
import App from './App.jsx'
import { ProveedorAvisos } from './ui.jsx'

createRoot(document.getElementById('root')).render(<ProveedorAvisos><App /></ProveedorAvisos>)

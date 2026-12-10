import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

// base './': los archivos se cargan igual desde el APK, GitHub Pages (/puente-cientifico/app/) o un servidor local.
// En desarrollo, /freellmapi se reenvía al FreeLLMAPI de este equipo para probar sin CORS.
export default defineConfig({
  base: './',
  plugins: [react()],
  define: { __VERSION__: JSON.stringify(pkg.version) },
  build: { target: 'es2022', outDir: 'dist', chunkSizeWarningLimit: 1500 },
  server: {
    proxy: {
      '/freellmapi': {
        target: process.env.FREELLM || 'http://127.0.0.1:31415',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/freellmapi/, ''),
      },
    },
  },
})

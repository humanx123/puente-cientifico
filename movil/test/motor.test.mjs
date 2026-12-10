import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizarUrl, lotes, leerNumerados, promptTraduccion } from '../src/motor.js'

const O = 'https://humanx123.github.io'
test('normalizarUrl: IP sola usa el puerto 31415 y /v1', () => {
  assert.deepEqual(normalizarUrl('192.168.1.50', O), { panel: 'http://192.168.1.50:31415', api: 'http://192.168.1.50:31415/v1' })
})
test('normalizarUrl: respeta puerto, esquema y quita /v1', () => {
  assert.equal(normalizarUrl('http://pc.local:3001/v1/', O).panel, 'http://pc.local:3001')
  assert.equal(normalizarUrl('https://ia.ejemplo.com', O).api, 'https://ia.ejemplo.com/v1')
  assert.equal(normalizarUrl('localhost:31415', O).api, 'http://localhost:31415/v1')
})
test('normalizarUrl: ruta relativa (proxy de desarrollo)', () => {
  assert.equal(normalizarUrl('/freellmapi', 'http://localhost:5173').api, 'http://localhost:5173/freellmapi/v1')
})
test('normalizarUrl: vacío o inválido', () => {
  assert.equal(normalizarUrl('', O), null)
  assert.equal(normalizarUrl('http://', O), null)
})
test('lotes agrupa sin pasar del máximo', () => {
  const r = lotes(['a'.repeat(1500), 'b'.repeat(1500), 'c'.repeat(100)], 2800)
  assert.equal(r.length, 2)
  assert.equal(r[1].length, 2)
})
test('leerNumerados lee [n] y rellena huecos', () => {
  assert.deepEqual(leerNumerados('[1] Hola\n\n[3] Adiós', 3), ['Hola', '', 'Adiós'])
  assert.deepEqual(leerNumerados('Uno\n\nDos', 2), ['Uno', 'Dos'])
})
test('el glosario entra en el prompt', () => {
  const m = promptTraduccion(['gut microbiota matters'], 'es', [{ origen: 'gut microbiota', destino: 'microbiota intestinal' }])
  assert.match(m[1].content, /gut microbiota → microbiota intestinal/)
  assert.match(m[1].content, /\[1\] gut microbiota matters/)
})

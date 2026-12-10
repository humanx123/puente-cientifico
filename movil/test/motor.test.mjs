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

test('leerJson tolera texto y bloques de código', async () => {
  const { leerJson } = await import('../src/motor.js')
  assert.deepEqual(leerJson('Claro:\n```json\n{"a": "x}y", "b": [1, {"c": 2}]}\n```'), { a: 'x}y', b: [1, { c: 2 }] })
  assert.equal(leerJson('sin json'), null)
})

test('motor integrado: solo cuenta proveedores con clave (o sin clave necesaria)', async () => {
  const { proveedoresActivos, motorListo } = await import('../src/motor.js')
  const cfg = { modo: 'integrado', proveedores: [{ id: 'groq', clave: '' }, { id: 'gemini', clave: 'k' }, { id: 'pollinations', activo: false }, { id: 'pollinations' }] }
  assert.deepEqual(proveedoresActivos(cfg).map((p) => p.id), ['gemini']) // Pollinations sin clave: solo en la app (fuera de ella pide CAPTCHA)
  assert.equal(motorListo(cfg), true)
  assert.deepEqual(proveedoresActivos({ proveedores: [{ id: 'pollinations', clave: 'k' }] }).map((p) => p.id), ['pollinations'])
  assert.equal(motorListo({ modo: 'integrado', proveedores: [{ id: 'groq' }] }), false)
  assert.equal(motorListo({ modo: 'pc', url: '' }), false)
})

test('búsqueda IA: plan saneado y síntesis renumerada', async () => {
  const { leerPlan, leerOrden, renumerar } = await import('../src/busquedaIA.js')
  const p = leerPlan('{"consulta":"gut microbiota","desde":2024,"hasta":2019,"tipo":"novela","fuentes":["OpenAlex","inventada"],"soloPdf":true}', 'x')
  assert.equal(p.desde, 2019); assert.equal(p.hasta, 2024); assert.equal(p.tipo, ''); assert.deepEqual(p.fuentes, ['openalex']); assert.equal(p.soloPdf, true)
  const o = leerOrden('{"sintesis":"s","orden":[{"n":3,"motivo":"a"},{"n":3},{"n":99},{"n":1}]}', 5)
  assert.deepEqual(o.orden.map((x) => x.n), [2, 0])
  assert.equal(renumerar('Ver [3] y [1, 4].', o.orden), 'Ver [1] y [2].')
})

test('fusionar quita duplicados por DOI y combina PDF', async () => {
  const { fusionar } = await import('../src/fuentes.js')
  const r = fusionar([[{ id: 'a', fuente: 'openalex', doi: '10.1/X', titulo: 'T', pdf: '' }], [{ id: 'b', fuente: 'crossref', doi: '10.1/x', titulo: 'T', pdf: 'p.pdf' }, { id: 'c', fuente: 'crossref', titulo: 'Otro' }]])
  assert.equal(r.length, 2); assert.equal(r[0].pdf, 'p.pdf'); assert.deepEqual(r[0].fuentes, ['openalex', 'crossref'])
})

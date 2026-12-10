import test from 'node:test'
import assert from 'node:assert/strict'
import { unidades, modelosDe, promptFusion, traducirParrafos, combinando } from '../src/motor.js'

const cfg = (extra = {}) => ({ modo: 'integrado', modelosAuto: true, combinar: true, espera: 5, proveedores: [
  { id: 'groq', activo: true, clave: 'k1' }, { id: 'llm7', activo: true }, { id: 'airforce', activo: true, clave: 'k2' },
], ...extra })

test('modelos automáticos: candidatos del catálogo; sin clave, solo los gratuitos', () => {
  assert.ok(modelosDe(cfg(), { id: 'groq', clave: 'x', url: 'u' }).length > 2)
  assert.equal(modelosDe(cfg(), { id: 'airforce', clave: 'k', url: 'u3' })[0], 'kimi-k2.7-code')
  assert.deepEqual(modelosDe(cfg({ modelosAuto: false }), { id: 'groq', modelo: 'mi-modelo', url: 'u' }), ['mi-modelo'])
})

test('unidades alterna proveedores antes de repetir proveedor', () => {
  const u = unidades(cfg())
  assert.deepEqual(u.slice(0, 3).map((x) => x.id), ['groq', 'llm7', 'airforce'])
  assert.equal(u[3].id, 'groq')
})

test('promptFusion incluye original y candidatas', () => {
  const m = promptFusion(['Hello'], [['Hola'], ['Buenas']], 'es')
  assert.match(m[1].content, /TRADUCCIÓN A:[\s\S]*Hola[\s\S]*TRADUCCIÓN B:[\s\S]*Buenas/)
})

test('traducción combinada: varios proveedores traducen y uno fusiona', async () => {
  const llamadas = []
  globalThis.fetch = async (url, op) => {
    const cuerpo = JSON.parse(op.body)
    const fusion = cuerpo.messages[1].content.includes('TRADUCCIÓN A')
    llamadas.push({ url, fusion })
    const txt = fusion ? '[1] Hola mundo (final)' : `[1] Hola mundo de ${new URL(url).host}`
    return new Response(JSON.stringify({ choices: [{ message: { content: txt } }] }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  assert.ok(combinando(cfg()))
  const r = await traducirParrafos(cfg(), ['Hello world'], { idioma: 'es' })
  assert.deepEqual(r, ['Hola mundo (final)'])
  assert.equal(llamadas.filter((l) => !l.fusion).length, 3)
  assert.equal(llamadas.filter((l) => l.fusion).length, 1)
})

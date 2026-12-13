import test from 'node:test'
import assert from 'node:assert/strict'
import { olvidarEstadoDeepl, traducirDeepl, usoDeepl } from '../src/deepl.js'
import { traduccionLista, traducirParrafos } from '../src/motor.js'

/** DeepL y FreeLLMAPI simulados: `codigos` da el HTTP de cada clave. */
function simular(codigos, { ia = true } = {}) {
  olvidarEstadoDeepl()
  const usadas = []
  globalThis.fetch = async (url, o = {}) => {
    if (String(url).includes('deepl.com')) {
      const clave = o.headers.Authorization.split(' ')[1]
      usadas.push(clave)
      const c = codigos[clave]
      if (String(url).endsWith('/usage')) return new Response(JSON.stringify({ character_count: 10, character_limit: c === 456 ? 10 : 500 }), { status: c === 403 ? 403 : 200 })
      const textos = new URLSearchParams(o.body).getAll('text')
      return new Response(JSON.stringify({ translations: textos.map((t) => ({ text: `D:${t}` })) }), { status: c })
    }
    usadas.push('IA')
    if (!ia) throw new TypeError('caído')
    return new Response(JSON.stringify({ choices: [{ message: { content: '[1] IA' } }] }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  return usadas
}
const cfg = (claves, uso) => ({ modo: 'pc', url: 'http://127.0.0.1:3001', clave: 'prueba', modelo: 'auto', deepl: { claves, uso } })
const op = { pausa: 0 }

test('rota al agotarse una clave y no vuelve a probarla', async () => {
  const usadas = simular({ a: 456, b: 200 })
  assert.deepEqual(await traducirDeepl(['a', 'b'], ['x'], 'es', op), ['D:x'])
  await traducirDeepl(['a', 'b'], ['x'], 'es', op)
  assert.deepEqual(usadas, ['a', 'b', 'b'])
})

test('rechazada o saturada: sigue con otra clave', async () => {
  simular({ a: 403, b: 503, c: 200 })
  assert.deepEqual(await traducirDeepl(['a', 'b', 'c'], ['x'], 'es', op), ['D:x'])
})

test('todas agotadas: lo indica, y la traducción sigue con FreeLLMAPI en ambos modos', async () => {
  for (const uso of ['solo', 'revisar']) {
    const usadas = simular({ a: 456, b: 456 })
    await assert.rejects(traducirDeepl(['a', 'b'], ['x'], 'es', op), (e) => e.agotado === true)
    const avisos = []
    assert.deepEqual(await traducirParrafos(cfg(['a', 'b'], uso), ['hello'], { alAvisar: (m) => avisos.push(m) }), ['IA'])
    assert.deepEqual(usadas, ['a', 'b', 'IA'])
    assert.match(avisos.join(' '), /Se agotó la cuota.*Sigue el motor de IA/)
  }
})

test('sin revisión no llama a la IA; si la IA cae al revisar, queda DeepL', async () => {
  let usadas = simular({ a: 200 })
  assert.deepEqual(await traducirParrafos(cfg(['a'], 'solo'), ['hello'], {}), ['D:hello'])
  assert.deepEqual(usadas, ['a'])
  simular({ a: 200 }, { ia: false })
  assert.deepEqual(await traducirParrafos(cfg(['a'], 'revisar'), ['hello'], {}), ['D:hello'])
})

test('uso por clave sin mostrarla entera', async () => {
  simular({ 'secreta-1111:fx': 200, 'secreta-2222': 456, 'secreta-3333': 403 })
  const r = await usoDeepl(['secreta-1111:fx', 'secreta-2222', 'secreta-3333'])
  assert.deepEqual(r.map((f) => [f.clave, f.estado]), [['…1111', 'ok'], ['…2222', 'agotada'], ['…3333', 'rechazada']])
})

test('con DeepL basta para traducir', () => {
  assert.equal(traduccionLista({ modo: 'pc', url: '', deepl: { claves: ['a'] } }), true)
  assert.equal(traduccionLista({ modo: 'pc', url: '' }), false)
})

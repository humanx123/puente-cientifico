import test from 'node:test'
import assert from 'node:assert/strict'
import { leerEnlaceConexion, destino, urlTelefono } from '../src/motor.js'

test('enlace de «puente-ia conectar»: acepta 127.0.0.1 con puerto y clave', () => {
  assert.deepEqual(leerEnlaceConexion('puentecientifico://conectar?h=127.0.0.1:3002&k=freellmapi-abc123XYZ'), { puerto: 3002, clave: 'freellmapi-abc123XYZ' })
})
test('enlace: rechaza otros equipos, claves raras y esquemas ajenos', () => {
  assert.equal(leerEnlaceConexion('puentecientifico://conectar?h=10.0.0.5:3001&k=freellmapi-abc123XYZ'), null)
  assert.equal(leerEnlaceConexion('puentecientifico://conectar?h=127.0.0.1:3001&k=<script>'), null)
  assert.equal(leerEnlaceConexion('https://conectar?h=127.0.0.1:3001&k=freellmapi-abc123XYZ'), null)
  assert.equal(leerEnlaceConexion('puentecientifico://conectar?h=127.0.0.1:99999&k=freellmapi-abc123XYZ'), null)
})
test('modo teléfono usa el puerto guardado', () => {
  assert.equal(urlTelefono({ puertoTel: 3005 }), 'http://127.0.0.1:3005')
  assert.equal(destino({ modo: 'telefono', puertoTel: 3005, claveTel: 'k' }).url, 'http://127.0.0.1:3005')
  assert.equal(urlTelefono({}), 'http://127.0.0.1:3001')
})

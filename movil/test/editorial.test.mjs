import test from 'node:test'
import assert from 'node:assert/strict'
import { editorialesDe, filtrarEditorial } from '../src/editorial.js'

const L = [{ editorial: 'Springer Nature' }, { editorial: 'Éditions Gallimard' }, { editorial: 'springer' }, { editorial: '' }, {}]
test('filtro por editorial: parcial, sin mayúsculas ni acentos', () => {
  assert.equal(filtrarEditorial(L, 'SPRINGER').length, 2)
  assert.equal(filtrarEditorial(L, 'editions').length, 1)
  assert.equal(filtrarEditorial(L, '').length, 5)
  assert.deepEqual(filtrarEditorial(null, 'x'), [])
})
test('editoriales sugeridas: sin vacías, las más repetidas primero', () => {
  assert.deepEqual(editorialesDe([...L, { editorial: 'springer' }]), ['springer', 'Éditions Gallimard', 'Springer Nature'])
})

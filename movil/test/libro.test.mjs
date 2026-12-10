import test from 'node:test'
import assert from 'node:assert/strict'
import { crearEpub, crearZip, indiceLibro, nivelTitulo, nombreArchivo } from '../src/epub.js'
import { glosarioDe, promptFusion, promptTraduccion, usoDeepl } from '../src/motor.js'

test('detecta títulos de sección', () => {
  assert.equal(nivelTitulo('2.1 Materials and methods', '2.1 Materiales y métodos'), 2)
  assert.equal(nivelTitulo('1 Introduction'), 1)
  assert.equal(nivelTitulo('Abstract'), 2)
  assert.equal(nivelTitulo('RESULTS AND DISCUSSION'), 2)
  assert.equal(nivelTitulo('Chapter 3 The cell'), 1)
  assert.equal(nivelTitulo('The results show that the treatment reduced mortality by 20% in the cohort.'), 0)
  assert.equal(nivelTitulo('Results show this.'), 0)
})

test('índice: títulos o una entrada por página', () => {
  const p = [{ pagina: 1, parrafos: ['Uno', 'Texto'], original: ['One', 'Text'] }, { pagina: 2, parrafos: ['Dos'], original: ['Two'] }]
  assert.deepEqual(indiceLibro(p).map((e) => e.texto), ['Página 1', 'Página 2'])
  const q = [{ pagina: 3, parrafos: ['1 Introducción', 'bla bla.', '2 Métodos'], original: ['1 Introduction', 'blah.', '2 Methods'] }]
  assert.deepEqual(indiceLibro(q).map((e) => [e.pagina, e.i, e.nivel]), [[3, 0, 1], [3, 2, 1]])
})

test('zip: cabeceras y directorio central', () => {
  const z = crearZip([{ nombre: 'mimetype', datos: 'application/epub+zip' }, { nombre: 'a/ñ.txt', datos: 'hola' }])
  const v = new DataView(z.buffer)
  assert.equal(v.getUint32(0, true), 0x04034b50)
  assert.equal(new TextDecoder().decode(z.slice(30, 38)), 'mimetype')
  assert.equal(new TextDecoder().decode(z.slice(38, 58)), 'application/epub+zip')
  assert.equal(v.getUint32(z.length - 22, true), 0x06054b50)
  assert.equal(v.getUint16(z.length - 12, true), 2)
})

test('epub: contiene índice, páginas y escapa el texto', () => {
  const bytes = crearEpub({ titulo: 'A <b> & C', idioma: 'es', paginas: [{ pagina: 1, parrafos: ['1 Introducción', 'x < y'], original: ['1 Introduction', 'x < y'] }, { pagina: 2, parrafos: ['2 Métodos'], original: ['2 Methods'] }] })
  const txt = new TextDecoder().decode(bytes)
  for (const s of ['OEBPS/nav.xhtml', 'OEBPS/p0001.xhtml', 'OEBPS/p0002.xhtml', 'epub:type="toc"', 'epub:type="page-list"', 'A &lt;b&gt; &amp; C', 'x &lt; y', '<h1 id="t0">']) assert.ok(txt.includes(s), s)
})

test('nombre de archivo seguro', () => {
  assert.equal(nombreArchivo('Árbol: ¿qué es?/v2', 'epub'), 'Arbol_que_esv2.epub')
})

test('glosario solo con términos presentes en el fragmento', () => {
  const g = [{ origen: 'stem cell', destino: 'célula madre' }, { origen: 'ribosome', destino: 'ribosoma' }, { origen: 'Stem Cell', destino: 'otra' }]
  assert.deepEqual(glosarioDe(g, ['The stem cell niche']).map((x) => x.destino), ['célula madre'])
})

test('prompts con contexto vecino y revisión de una sola traducción', () => {
  const p = promptTraduccion(['Hello'], 'es', [], { antes: 'previous text', despues: 'next text' })
  assert.match(p[1].content, /CONTEXTO VECINO/)
  assert.match(p[1].content, /previous text/)
  assert.match(p[0].content, /¿…\?/)
  const f = promptFusion(['Hello'], [['Hola']], 'es')
  assert.match(f[0].content, /Revisas una traducción/)
  assert.equal(usoDeepl({}), 'no')
  assert.equal(usoDeepl({ deepl: { clave: 'x:fx' } }), 'revisar')
})

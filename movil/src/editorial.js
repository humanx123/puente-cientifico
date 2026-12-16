/** Filtro por editorial sobre los resultados ya cargados (sin volver a buscar). Ignora mayúsculas y acentos. */
const normEd = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
export function filtrarEditorial(lista, editorial) {
  const q = normEd(editorial)
  return q ? (lista || []).filter((l) => normEd(l.editorial).includes(q)) : (lista || [])
}
/** Editoriales presentes en los resultados, las más repetidas primero (para sugerirlas). */
export function editorialesDe(lista) {
  const n = new Map()
  for (const l of lista || []) { const e = String(l.editorial || '').trim(); if (e) n.set(e, (n.get(e) || 0) + 1) }
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([e]) => e).slice(0, 80)
}

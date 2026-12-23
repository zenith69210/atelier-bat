import test from 'node:test'
import assert from 'node:assert/strict'
import { vectoriser, decaler } from '../src/commun/trace.mjs'
import { boiteSubs, aplatir, airePoly } from '../src/commun/geo.mjs'

// image de test avec anticrénelage (4×4 échantillons)
export function dessiner (l, h, fn) {
  const px = new Uint8ClampedArray(l * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) {
    const s = [0, 0, 0, 0]
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const c = fn(x + (i + 0.5) / 4, y + (j + 0.5) / 4); const a = c[3] ?? 255; for (let z = 0; z < 3; z++) s[z] += c[z] * a; s[3] += a }
    const k = (y * l + x) * 4
    if (s[3]) for (let z = 0; z < 3; z++) px[k + z] = s[z] / s[3]
    px[k + 3] = s[3] / 16
  }
  return px
}
const aire = subs => subs.reduce((a, s) => a + airePoly(aplatir(s)), 0)
const B = [255, 255, 255], N = [0, 0, 0], R = [220, 20, 40]

test('disque : un cercle exact en 4 points', () => {
  const r = vectoriser(dessiner(200, 200, (x, y) => Math.hypot(x - 100, y - 100) < 60 ? R : B), 200, 200, { retirerFond: true })
  assert.equal(r.formes.length, 1)
  assert.equal(r.formes[0].subs[0].p.length, 4)
  const b = boiteSubs(r.formes[0].subs)
  assert.ok(Math.abs(b[0] - 40) < 0.4 && Math.abs(b[2] - 160) < 0.4, b.join())
})
test('rectangle : quatre coins vifs au bon endroit', () => {
  const r = vectoriser(dessiner(200, 160, (x, y) => x > 30.5 && x < 150.25 && y > 40 && y < 120 ? N : B), 200, 160, { retirerFond: true })
  const s = r.formes[0].subs
  assert.equal(s.length, 1); assert.equal(s[0].p.length, 4)
  const b = boiteSubs(s)
  for (const [a, v] of [[b[0], 30.5], [b[1], 40], [b[2], 150.25], [b[3], 120]]) assert.ok(Math.abs(a - v) < 0.4, b.join())
})
test('anneau : le trou est conservé, la surface est juste', () => {
  const r = vectoriser(dessiner(200, 200, (x, y) => { const d = Math.hypot(x - 100, y - 100); return d < 80 && d > 50 ? N : B }), 200, 200, { retirerFond: true })
  const v = Math.PI * (6400 - 2500), a = aire(r.formes[0].subs)
  assert.equal(r.formes[0].subs.length, 2)
  assert.ok(Math.abs(a - v) / v < 0.01, `${a} ${v}`)
})
test('trois couleurs : pas de couleur parasite sur les bords', () => {
  const r = vectoriser(dessiner(240, 160, (x, y) => Math.hypot(x - 80, y - 80) < 40 ? R : x > 130 && x < 200 && y > 40 && y < 120 ? N : B), 240, 160, {})
  assert.equal(r.formes.length, 3)
  assert.ok(r.formes[0].fond)
})
test('trait fin de 1,5 pixel : pas perdu', () => {
  const r = vectoriser(dessiner(200, 100, (x, y) => Math.abs(y - 50) < 0.75 && x > 20 && x < 180 ? N : B), 200, 100, { bruit: false, detail: 4, retirerFond: true })
  assert.ok(r.formes.length >= 1)
  const b = boiteSubs(r.formes.at(-1).subs)
  assert.ok(b[2] - b[0] > 150, b.join())
})
test('fond transparent', () => {
  const r = vectoriser(dessiner(120, 120, (x, y) => Math.hypot(x - 60, y - 60) < 40 ? R : [0, 0, 0, 0]), 120, 120, {})
  assert.equal(r.formes.length, 1)
  assert.ok(Math.abs(r.formes[0].rvb[0] * 255 - 220) < 4)
})
test('contour de découpe à 10 pixels autour d\'un disque', () => {
  const m = new Uint8Array(200 * 200), p = dessiner(200, 200, (x, y) => Math.hypot(x - 100, y - 100) < 50 ? N : [0, 0, 0, 0])
  for (let i = 0; i < m.length; i++) m[i] = p[i * 4 + 3]
  for (const [d, r] of [[10, 60], [-5, 45]]) {
    const b = boiteSubs(decaler(m, 200, 200, d))
    assert.ok(Math.abs((b[2] - b[0]) / 2 - r) < 0.7, `${d}: ${b}`)
  }
})

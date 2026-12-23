import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { N, entree, detourer } from '../src/moteur/detourer.mjs'
// disque rouge sur fond bleu, bord adouci comme sur une vraie photo
const photo = (l, h, cx, cy, r) => { const o = new Uint8Array(l * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) { const a = Math.max(0, Math.min(1, r - Math.hypot(x + 0.5 - cx, y + 0.5 - cy) + 0.5)), k = (y * l + x) * 4; o[k] = 220 * a + 20 * (1 - a); o[k + 1] = 20; o[k + 2] = 20 * a + 200 * (1 - a); o[k + 3] = 255 } return o }
// faux modèle : « rouge » = sujet, comme le vrai il répond en 1024 × 1024, avant sigmoïde
const faux = async x => { const m = new Float32Array(N * N); for (let i = 0; i < m.length; i++) m[i] = (x[i] * 0.229 + 0.485 - 0.47) * 30; return m }
const px = (o, l, x, y) => [...o.slice((y * l + x) * 4, (y * l + x) * 4 + 4)]

test('mise à la taille : couleurs justes, transparent vu blanc', () => {
  const e = entree(new Uint8Array([255, 0, 0, 255, 0, 0, 0, 0]), 2, 1); assert.equal(e.length, 3 * N * N)
  const v = (z, x) => e[z * N * N + 500 * N + x] * [0.229, 0.224, 0.225][z] + [0.485, 0.456, 0.406][z]
  assert.ok(Math.abs(v(0, 5) - 1) < 0.01 && v(1, 5) < 0.01); assert.ok(Math.abs(v(1, N - 5) - 1) < 0.01)
  const g = entree(photo(3000, 2000, 1500, 1000, 600), 3000, 2000); assert.ok(g.every(Number.isFinite))
})
for (const [n, l, h, r] of [['petite', 300, 200, 60], ['moyenne', 1500, 1000, 300], ['grande', 3000, 2200, 900]]) test(`contour juste, fond chassé des bords : image ${n}`, async () => {
  const cx = l / 2, cy = h / 2, o = photo(l, h, cx, cy, r), s = await detourer(o, l, h, faux)
  assert.equal(px(o, l, 2, 2)[3], 0); assert.deepEqual(px(o, l, cx, cy), [220, 20, 20, 255])
  let a = 0; for (let i = 3; i < o.length; i += 4) a += o[i] / 255
  assert.ok(Math.abs(a / (Math.PI * r * r) - 1) < 0.02, `surface ${a / (Math.PI * r * r)}`); assert.ok(Math.abs(s.garde - Math.PI * r * r / l / h) < 0.01)
  let bleu = 0, bord = 0; for (let i = 0; i < o.length; i += 4) if (o[i + 3] > 60 && o[i + 3] < 250) { bord++; if (o[i + 2] > 120) bleu++ }
  assert.ok(bord > 10 && bleu / bord < 0.06, `liseré bleu ${bleu}/${bord}`)
})
test('petit sujet : regardé de plus près', async () => {
  const l = 3000, h = 2000, o = photo(l, h, 700, 600, 150); let n = 0; const s = await detourer(o, l, h, x => { n++; return faux(x) })
  assert.equal(n, 2); assert.ok(s.rapproche); assert.equal(px(o, l, 700, 600)[3], 255); assert.equal(px(o, l, 2500, 1500)[3], 0)
})
test('la vue rapprochée est écartée si elle voit autre chose', async () => { let n = 0; const o = photo(3000, 2000, 700, 600, 150), s = await detourer(o, 3000, 2000, async x => n++ ? new Float32Array(N * N).fill(-9).fill(9, 0, 9000) : faux(x)); assert.equal(n, 2); assert.ok(!s.rapproche); assert.equal(px(o, 3000, 700, 600)[3], 255) })
test('pas de sujet, image démesurée : refus clairs ; transparence d\'origine gardée', async () => {
  await assert.rejects(detourer(photo(100, 100, -500, 0, 1), 100, 100, faux), /Aucun sujet/); await assert.rejects(detourer(new Uint8Array(4), 10000, 7000, faux), /trop grande/)
  const o = photo(200, 200, 100, 100, 60); for (let i = 3; i < 200 * 100 * 4; i += 4) o[i] = 0; await detourer(o, 200, 200, faux); assert.equal(px(o, 200, 100, 80)[3], 0); assert.equal(px(o, 200, 100, 120)[3], 255)
  const f = new Uint8Array(4).fill(255); await detourer(f, 1, 1, async () => new Float32Array(N * N).fill(9)); assert.equal(f[3], 255)
})
test('fiche des empreintes : quatre fichiers', () => { const e = JSON.parse(fs.readFileSync(new URL('../src/detourage.json', import.meta.url))); assert.equal(Object.keys(e).length, 4); for (const v of Object.values(e)) assert.match(v, /^[0-9a-f]{64}$/) })

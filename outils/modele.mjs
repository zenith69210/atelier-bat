// node outils/modele.mjs [fichier déjà téléchargé] : prépare le dossier detourage/ (modèle de détourage et son moteur).
// Modèle : BiRefNet_lite de Peng Zheng, licence MIT, version ONNX fp16. Ses convolutions déformables, converties en
// milliers de lectures d'indices, demandaient plus de 4 Go : elles redeviennent ici l'opération DeformConv, mêmes poids.
import crypto from 'node:crypto'
import fs from 'node:fs'
import { build } from 'esbuild'
const URL_ = 'https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/de15b22ba131738a16dff04aab8bdf8dc32e3ac1/onnx/model_fp16.onnx'
const SOURCE = 'd39b897ceb16ae654c1731f3dba0cf9b368d9cae74b5a57459b455cc8bfec402'
const sha = o => crypto.createHash('sha256').update(o).digest('hex'), D = 'detourage'
const attendu = () => { try { return JSON.parse(fs.readFileSync('src/detourage.json')) } catch { return {} } }

export function alleger (b) {
  const vi = p => { let r = 0, m = 1, c; do { c = b[p++]; r += (c & 127) * m; m *= 128 } while (c > 127); return [r, p] }
  function * champs (p, e) { while (p < e) { const d = p; let k, v; [k, p] = vi(p); const t = k % 8; if (t === 0) [v, p] = vi(p); else { let n = t === 5 ? 4 : 8; if (t === 2) [n, p] = vi(p); v = [p, p + n]; p += n } yield { f: k >> 3, t, v, d, e: p } } }
  const s = v => b.toString('utf8', v[0], v[1])
  const varint = n => { const o = []; do { const c = n % 128; n = Math.floor(n / 128); o.push(n ? c | 128 : c) } while (n); return Buffer.from(o) }
  const ch = (f, o) => { o = Buffer.from(o); return Buffer.concat([varint(f * 8 + 2), varint(o.length), o]) }
  const liste = (nom, l) => ch(5, Buffer.concat([ch(1, nom), ...l.map(x => Buffer.concat([varint(64), varint(x)])), varint(160), varint(7)]))
  const G = [...champs(0, b.length)].find(x => x.f === 7), N = []
  for (const x of champs(...G.v)) {
    if (x.f !== 1) continue
    const n = { i: [], o: [], k: null, d: x.d, e: x.e }
    for (const y of champs(...x.v)) {
      if (y.f === 1) n.i.push(s(y.v)); else if (y.f === 2) n.o.push(s(y.v)); else if (y.f === 3) n.nom = s(y.v); else if (y.f === 4) n.op = s(y.v)
      else if (y.f === 5) { const a = [...champs(...y.v)]; if (s(a.find(z => z.f === 1).v) === 'kernel_shape') n.k = a.filter(z => z.f === 8).flatMap(z => { if (z.t === 0) return [z.v]; const r = []; for (let p = z.v[0]; p < z.v[1];) { let q; [q, p] = vi(p); r.push(q) } return r }) }
    }
    N.push(n)
  }
  const de = new Map(N.flatMap(n => n.o.map(o => [o, n]))), vers = new Map(), nom = new Map(N.map(n => [n.nom, n])), neuf = new Map()
  for (const n of N) for (const i of n.i) vers.has(i) ? vers.get(i).push(n) : vers.set(i, [n])
  const seul = (o, op) => { const l = vers.get(o); if (l?.length !== 1 || l[0].op !== op) throw new Error('Modèle inattendu près de ' + o); return l[0].o[0] }
  for (const n of N) {
    if (n.op !== 'Conv' || !n.nom.endsWith('atrous_conv/Conv')) continue
    const pre = n.nom.slice(0, -5), off = nom.get(pre + '/offset_conv/Conv'), mod = nom.get(pre + '/modulator_conv/Conv')
    const i = [off.i[0], n.i[1], off.o[0], n.i[2] || '', seul(seul(mod.o[0], 'Sigmoid'), 'Mul')], [h, l] = n.k.map(k => k >> 1)
    neuf.set(n, { i, o: Buffer.concat([...i.map(x => ch(1, x)), ch(2, n.o[0]), ch(3, pre + '/DeformConv'), ch(4, 'DeformConv'), liste('kernel_shape', n.k), liste('strides', [1, 1]), liste('dilations', [1, 1]), liste('pads', [h, l, h, l]), ch(5, Buffer.concat([ch(1, 'group'), Buffer.from([24, 1, 160, 1, 2])]))]) })
  }
  if (neuf.size !== 20) throw new Error('Modèle inattendu')
  const utiles = new Set(), vus = new Set(), pile = ['output_image']
  while (pile.length) { const t = pile.pop(); if (vus.has(t)) continue; vus.add(t); const n = de.get(t); if (n) { utiles.add(n); pile.push(...(neuf.get(n)?.i || n.i)) } }
  let k = 0; const g = [], sortie = []
  for (const x of champs(...G.v)) { if (x.f === 13) continue; const n = x.f === 1 ? N[k++] : null; if (n && !utiles.has(n)) continue; g.push(neuf.has(n) ? ch(1, neuf.get(n).o) : b.subarray(x.d, x.e)) }
  for (const x of champs(0, b.length)) sortie.push(x.f === 7 ? ch(7, Buffer.concat(g)) : x.f === 8 ? ch(8, Buffer.from([16, 19])) : x.f === 1 ? Buffer.from([8, 9]) : b.subarray(x.d, x.e))
  return Buffer.concat(sortie)
}

if (process.argv[1]?.endsWith('modele.mjs')) {
  fs.mkdirSync(D, { recursive: true })
  const a = attendu(), f = D + '/modele.onnx'
  if (!fs.existsSync(f) || sha(fs.readFileSync(f)) !== a['modele.onnx']) {
    const o = process.argv[2] ? fs.readFileSync(process.argv[2]) : Buffer.from(await (await fetch(URL_)).arrayBuffer())
    if (sha(o) !== SOURCE) throw new Error('Le modèle téléchargé n\'est pas celui attendu.')
    fs.writeFileSync(f, alleger(o))
  }
  const R = 'node_modules/onnxruntime-web/'
  await build({ entryPoints: [R + 'dist/ort.node.min.mjs'], bundle: true, format: 'esm', platform: 'node', outfile: D + '/ort.mjs', external: ['./ort-wasm-simd-threaded.mjs'], logLevel: 'error' })
  for (const n of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) fs.copyFileSync(R + 'dist/' + n, `${D}/${n}`)
  const e = Object.fromEntries(['modele.onnx', 'ort.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm'].map(n => [n, sha(fs.readFileSync(`${D}/${n}`))]))
  fs.writeFileSync('src/detourage.json', JSON.stringify(e, null, 1) + '\n'); console.log(e)
}

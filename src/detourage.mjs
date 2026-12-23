// Processus de détourage : à part du moteur, car le modèle prend beaucoup de mémoire. main.js le ferme quand il ne sert plus.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { detourer, N } from './moteur/detourer.mjs'
const D = process.argv[2], empreintes = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'detourage.json')))
let session = null
async function ouvrir () {
  const o = {}
  for (const [n, e] of Object.entries(empreintes)) { try { o[n] = fs.readFileSync(path.join(D, n)) } catch {} if (!o[n] || crypto.createHash('sha256').update(o[n]).digest('hex') !== e) throw new Error('Le détourage est absent ou abîmé : réinstallez Atelier BAT.') }
  const ort = await import(pathToFileURL(path.join(D, 'ort.mjs')).href)
  const c = os.availableParallelism() // la moitié des cœurs ; sur un petit ordinateur, tous sauf un
  ort.env.logLevel = 'error'; ort.env.wasm.numThreads = Math.max(1, Math.min(8, Math.ceil(c / 2)), Math.min(4, c - 1))
  const s = await ort.InferenceSession.create(o['modele.onnx'], { executionProviders: ['wasm'], logSeverityLevel: 3 })
  return async x => { const r = await s.run({ input_image: new ort.Tensor('float32', x, [1, 3, N, N]) }); return r.output_image.data.slice() }
}
process.parentPort.on('message', async ({ data: { id, args: { rgba, l, h } } }) => {
  try {
    session ||= ouvrir()
    const u = rgba instanceof Uint8Array ? rgba : new Uint8Array(rgba.buffer || rgba, rgba.byteOffset || 0, rgba.byteLength)
    process.parentPort.postMessage({ id, ok: true, valeur: await detourer(u, l, h, await session) })
  } catch (e) {
    const t = String(e?.message || e)
    process.parentPort.postMessage({ id, ok: false, erreur: /bad_alloc|memory|allocation/i.test(t) ? 'Pas assez de mémoire libre pour détourer. Fermez d\'autres logiciels et recommencez.' : t })
  }
})

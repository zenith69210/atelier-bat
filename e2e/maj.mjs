// node e2e/maj.mjs <exécutable de l'ancienne version> <dossier des fichiers à servir> : fausses mises à jour refusées, vraie installée
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import crypto from 'node:crypto'
import { lancer, dossier } from './outils.mjs'
const [exe, dist] = process.argv.slice(2), vraie = fs.readFileSync(dist + '/maj.json'), sig = fs.readFileSync(dist + '/maj.json.sig'), M = JSON.parse(vraie)
let mode = '', vus = [], detours = 0
const srv = http.createServer((q, r) => {
  const n = path.basename(q.url); vus.push(n)
  if (mode === 'panne') return q.socket.destroy()
  if (mode === 'detour') { r.writeHead(302, { location: `http://localhost:${srv.address().port}/${n}` }); mode = 'detour2'; return r.end() }
  if (mode === 'detour2' && q.headers.host.startsWith('localhost')) detours++
  if (n === 'maj.json') return r.end(mode === 'fiche' ? Buffer.from(vraie.toString().replace(M.version, '9.9.9')) : vraie)
  if (n === 'maj.json.sig') return r.end(mode === 'signature' ? crypto.sign(null, vraie, crypto.generateKeyPairSync('ed25519').privateKey).toString('base64') : sig)
  if (!fs.existsSync(path.join(dist, n))) { r.statusCode = 404; return r.end() }
  if (mode === 'altere') { const o = fs.readFileSync(path.join(dist, n)); o[o.length >> 1] ^= 1; return r.end(o) }
  fs.createReadStream(path.join(dist, n)).pipe(r)
}).listen(0, '127.0.0.1'); await new Promise(r => srv.once('listening', r))
process.env.ATELIER_MAJ_URL = `http://127.0.0.1:${srv.address().port}`
const { app, p, photo } = await lancer({ exe })
await app.evaluate(({ dialog }) => { globalThis.__b = []; dialog.showMessageBox = async (f, o) => { globalThis.__b.push(o.message + ' | ' + (o.detail || '')); return { response: 0 } } })
const boites = () => app.evaluate(() => globalThis.__b.splice(0))
const chercher = () => app.evaluate(({ Menu }) => { Menu.getApplicationMenu().getMenuItemById('maj').click() })
const attendre = async (n = 1, ms = 60000) => { const t = Date.now(), l = []; while (l.length < n && Date.now() - t < ms) { l.push(...await boites()); await new Promise(r => setTimeout(r, 200)) } return l }
console.log('version de départ', await app.evaluate(({ app }) => app.getVersion()))
for (const [m, motif, n] of [['panne', /connexion à Internet/, 1], ['detour', /connexion à Internet/, 1], ['signature', /Signature invalide/, 1], ['fiche', /Signature invalide/, 1], ['altere', /incomplet ou modifié/, 2]]) { mode = m; vus = []; await chercher(); const l = await attendre(n); assert.match(l.at(-1) || 'rien', motif, m); await new Promise(r => setTimeout(r, 400)); console.log('ok - refusé :', m) }
assert.equal(await p.evaluate(u => fetch(u).then(() => 'OUVERT', () => 'refusé'), process.env.ATELIER_MAJ_URL), 'refusé')
assert.equal(detours, 0, 'une adresse non chiffrée a été contactée'); mode = 'vraie'; await photo('maj'); const fin = new Promise(r => app.on('close', r)); await chercher()
let l = []; const t = setInterval(async () => { try { l.push(...await boites()) } catch {} }, 150)
await Promise.race([fin, new Promise((_, ko) => setTimeout(() => ko(new Error('pas fermée : ' + l.join(' / '))), 60000))]); clearInterval(t)
console.log(l.join('\n')); console.log('ok - vraie mise à jour acceptée, application fermée pour installer', dossier); srv.close(); process.exit(0)

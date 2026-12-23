// Fichiers piégés : rien ne doit s'exécuter, rien ne doit sortir vers le réseau, et l'application doit rester utilisable.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { zipSync, strToU8 } from 'fflate'
import { lancer, dossier } from './outils.mjs'
process.env.ATELIER_DELAI = '5000'
let touches = 0
const srv = http.createServer((q, r) => { touches++; r.end('x') }).listen(0, '127.0.0.1'); await new Promise(r => srv.once('listening', r)); const U = `http://127.0.0.1:${srv.address().port}`
const { app, p, erreurs, choisir, repondre, cmd, calme, photo, exporter } = await lancer({ exe: process.argv[2] }); p.setDefaultTimeout(15000)
const D = n => path.join(dossier, n), P = 'window.__pirate=1', X = `<img src=x onerror="${P}">`
let ko = 0
const pas = async (t, f) => { try { await f(); assert.equal(await p.evaluate(() => window.__pirate), undefined, 'code exécuté'); assert.equal(touches, 0, 'contact réseau'); console.log('ok -', t) } catch (e) { ko++; console.log('ÉCHEC -', t, e.message.slice(0, 300)) } }
const ouvrir = async f => { await repondre(2); await choisir(f); await p.evaluate(() => { window.__d = window.atelier.S.doc }); await cmd('ouvrir'); await p.waitForFunction(() => window.atelier.S.doc !== window.__d); await calme(); for (const o of ['objet', 'calques', 'bat', 'controle']) { const b = p.locator(`[data-onglet=${o}]`); if (await b.count()) await b.click() } await p.waitForTimeout(150) }
await pas('SVG piégé (scripts, liens extérieurs, animations)', async () => {
  fs.writeFileSync(D('p.svg'), `<?xml version="1.0"?><?xml-stylesheet href="${U}/s.css"?><!DOCTYPE svg [<!ENTITY e SYSTEM "file:///etc/hosts">]><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:h="http://www.w3.org/1999/xhtml" width="100" height="100" onload="${P}"><script>${P}</script><style>@import url(${U}/a);rect{fill:url(${U}/b)} @font-face{font-family:z;src:url(${U}/f)} text{font-family:z}</style><h:script>${P}</h:script><h:img src="${U}/h" onerror="${P}"/><h:iframe src="${U}/i"/><h:link rel="stylesheet" href="${U}/l"/><image href="${U}/c" width="9" height="9"/><image xlink:href="file:///etc/hosts" width="9" height="9"/><use href="${U}/d#x"/><a href="javascript:${P}"><rect width="50" height="50" fill="red" style="mask:url(${U}/m);filter:url(${U}/n)" data-nom='${X.replace(/</g, '&lt;')}'/></a><text x="5" y="80">a &amp; b</text></svg>`)
  await ouvrir(D('p.svg')); assert.ok(!(await p.evaluate(() => JSON.stringify(window.atelier.S.doc))).includes('localhost'))
})
await pas('document Atelier BAT avec des noms piégés', async () => {
  const n = { id: 'a', type: 'chemin', nom: X, visible: true, m: [1, 0, 0, 1, 0, 0], opacite: 1, fusion: 'normal', subs: [{ f: true, p: [[0, 0, 0, 0, 0, 0], [50, 0, 50, 0, 50, 0], [50, 50, 50, 50, 50, 50]] }], fond: { t: 'ton', nom: X, teinte: 1, alt: [0, 1, 1, 0], rvb: [1, 0, 0] }, contour: null, ep: 0, tirets: [], bout: 0, joint: 0, limite: 4 }
  const doc = JSON.parse(await p.evaluate(() => JSON.stringify(window.atelier.S.doc))); doc.nom = X; doc.bat = { client: X, quantite: X, produit: X, numero: X }; doc.pages[0].nom = X; doc.pages[0].calques[0].nom = X; doc.pages[0].calques[0].enfants = [n]
  fs.writeFileSync(D('p.atelierbat'), zipSync({ 'document.json': strToU8(JSON.stringify({ format: 'atelier-bat', images: {}, doc })), '../../../evasion.txt': strToU8('x') }))
  await ouvrir(D('p.atelierbat')); await exporter('svg', D('sortie.svg')); const s = fs.readFileSync(D('sortie.svg'), 'utf8'); assert.ok(!s.includes('<img'), 'SVG exporté non échappé'); await exporter('pdf', D('sortie.pdf')); await exporter('eps', D('sortie.eps')); assert.ok(!fs.existsSync(path.resolve(dossier, '../../../evasion.txt')))
  await cmd('deselectionner'); await cmd('bat'); await p.waitForSelector('#apercuBat canvas'); await p.waitForTimeout(200); await p.locator('.fenetre .fermer').click()
})
await pas('PDF avec script, lien et ouverture automatique', async () => {
  const o = [`<</Type/Catalog/Pages 2 0 R/OpenAction<</S/JavaScript/JS(app.launchURL\\("${U}/js"\\))>>/Names<</JavaScript<</Names[(a)<</S/JavaScript/JS(app.launchURL\\("${U}/n"\\))>>]>>>>>>`, '<</Type/Pages/Kids[3 0 R]/Count 1>>', `<</Type/Page/Parent 2 0 R/MediaBox[0 0 100 100]/Contents 4 0 R/AA<</O<</S/URI/URI(${U}/u)>>>>/Annots[<</Type/Annot/Subtype/Link/Rect[0 0 99 99]/A<</S/Launch/F(/bin/ls)>>>>]>>`, '<</Length 20>>stream\n1 0 0 rg 9 9 50 50 re f\nendstream']
  let t = '%PDF-1.7\n'; const x = []; o.forEach((s, i) => { x.push(t.length); t += `${i + 1} 0 obj${s}endobj\n` }); const d = t.length; t += `xref\n0 5\n0000000000 65535 f \n${x.map(v => String(v).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size 5/Root 1 0 R>>\nstartxref\n${d}\n%%EOF`
  fs.writeFileSync(D('p.pdf'), t, 'latin1'); await ouvrir(D('p.pdf'))
})
await pas('la fenêtre ne peut ni naviguer, ni appeler Internet, ni lire un fichier non choisi', async () => {
  const r = await p.evaluate(async u => { const e = async f => { try { await f(); return 'OUVERT' } catch { return 'refusé' } }; const w = window.open(u); return [await e(() => fetch(u)), await e(() => window.api.lire('/etc/hosts')), await e(() => window.api.ecrire('/tmp/atelier-pirate', new Uint8Array(1))), w ? 'OUVERT' : 'refusé', typeof require, typeof process, await window.api.ressource('../../../../package.json').then(() => 'OUVERT', () => 'refusé')] }, U)
  assert.deepEqual(r, ['refusé', 'refusé', 'refusé', 'refusé', 'undefined', 'undefined', 'refusé'])
})
await pas('un calcul bloqué est arrêté et le moteur repart', async () => {
  const r = await p.evaluate(async () => { const l = 4500, rgba = new Uint8ClampedArray(l * l * 4); for (let i = 0; i < rgba.length; i += 65536) crypto.getRandomValues(rgba.subarray(i, i + 65536)); const t = Date.now(), a = await window.api.moteur('vectoriser', { rgba, l, h: l, options: { couleurs: 16 } }); const b = await window.api.moteur('decaler', { masque: new Uint8Array(400).fill(255), l: 20, h: 20, d: 2, options: {} }); return { a: a.ok, e: a.erreur, b: b.ok, ms: Date.now() - t } })
  assert.equal(r.a, false, JSON.stringify(r)); assert.match(r.e, /interrompu/); assert.equal(r.b, true)
})
await pas('l\'application marche encore après', async () => { await repondre(2); await cmd('nouveau'); await p.click('#creer'); await calme(); assert.ok(await p.evaluate(() => window.atelier.S.doc.pages.length === 1)) })
console.log(ko ? ko + ' ÉCHEC(S)' : 'SÉCURITÉ : TOUT EST REFUSÉ COMME PRÉVU'); process.exitCode = ko ? 1 : 0
srv.close(); await app.evaluate(({ app }) => app.exit(0)).catch(() => {})

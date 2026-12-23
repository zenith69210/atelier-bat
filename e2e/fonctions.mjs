// Toutes les fonctions que le parcours principal n'emploie pas. Chaque étape est indépendante : une panne n'arrête pas les suivantes.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { writePsdUint8Array } from 'ag-psd'
import { lancer, dossier } from './outils.mjs'
const L = await lancer({ exe: process.argv[2] })
const { app, p, erreurs, choisir, sortie, repondre, cmd, calme, ecran, photo, exporter } = L
const D = n => path.join(dossier, n), etat = (f, a) => p.evaluate(f, a)
let ko = 0
// PARTIE=1/3 : ne lance qu'un tiers des étapes, pour en faire tourner plusieurs en même temps
const [partie, parties] = (process.env.PARTIE || '1/1').split('/').map(Number)
let rang = 0
p.setDefaultTimeout(process.env.LENT ? 60000 : 8000)
const pas = async (t, f) => { if (rang++ % parties !== partie - 1) return; try { await f(); console.log('ok -', t) } catch (e) { ko++; console.log('ÉCHEC -', t, '\n   ', e.message.slice(0, 600)); await photo('f-echec-' + ko).catch(() => {}); await etat(() => document.querySelectorAll('.voile').forEach(v => v.remove())); await etat(() => window.atelier.T.choisirOutil('selection')) } }
const glisser = async (a, b, n = 8, opt = {}) => { const A = await ecran(...a), B = await ecran(...b); if (opt.touche) await p.keyboard.down(opt.touche); await p.mouse.move(...A); await p.mouse.down(); await p.mouse.move(...B, { steps: n }); await p.mouse.up(); if (opt.touche) await p.keyboard.up(opt.touche); await p.waitForTimeout(60) }
const clic = async (x, y, o) => { await p.mouse.click(...await ecran(x, y), o); await p.waitForTimeout(80) }
const outil = o => p.click(`[data-outil=${o}]`)
const sel = () => etat(() => window.atelier.noeuds().map(n => ({ id: n.id, type: n.type, nom: n.nom, l: n.l, h: n.h, asset: n.asset, clip: !!n.clip, nb: n.enfants?.length, subs: n.subs?.length, pts: n.subs?.map(s => s.p.length) })))
const boite = () => etat(() => { const f = n => n.enfants ? n.enfants.flatMap(f) : n.subs ? n.subs.flatMap(s => s.p.map(q => [q[0], q[1]])) : [[0, 0], [n.l, 0], [n.l, n.h], [0, n.h]].map(([x, y]) => [n.m[0] * x + n.m[2] * y + n.m[4], n.m[1] * x + n.m[3] * y + n.m[5]]); const q = window.atelier.noeuds().flatMap(f), k = 25.4 / 72; return [Math.min(...q.map(a => a[0])), Math.min(...q.map(a => a[1])), Math.max(...q.map(a => a[0])), Math.max(...q.map(a => a[1]))].map(v => v * k) })
const pixel = (mmx, mmy) => etat(([x, y]) => { const n = window.atelier.noeuds()[0], k = 72 / 25.4, c = window.atelier.images.get(n.asset).c, X = (x * k - n.m[4]) / n.m[0], Y = (y * k - n.m[5]) / n.m[3]; return [...c.getContext('2d').getImageData(Math.floor(X), Math.floor(Y), 1, 1).data] }, [mmx, mmy])
const nouveau = async (l, h, pages = 1) => { await repondre(2); await cmd('nouveau'); await p.waitForSelector('#creer'); const n = p.locator('.fenetre input[type=number]'); await n.nth(0).fill(String(l)); await n.nth(1).fill(String(h)); if (pages > 1) await p.locator('.fenetre label', { hasText: 'Pages' }).locator('select').selectOption('2'); await p.click('#creer'); await calme() }
const ouvrir = async f => { await repondre(2); await choisir(f); const v = await etat(() => { window.__d = window.atelier.S.doc; return 1 }); void v; await cmd('ouvrir'); await p.waitForFunction(() => window.atelier.S.doc !== window.__d, null, { timeout: 15000 }); await calme() }
const importerImage = async f => { await choisir(f); await cmd('importer'); await p.waitForFunction(() => window.atelier.noeuds()[0]?.type === 'image', null, { timeout: 15000 }); await calme() }
const near = (a, b, t = 0.6) => assert.ok(a.every((v, i) => Math.abs(v - b[i]) < t), a.map(v => v.toFixed(2)) + ' attendu ' + b)

// images d'essai : quatre carrés de couleur, le coin haut gauche en rouge
const b64 = await etat(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 200; const x = c.getContext('2d'); for (const [f, a, b] of [['#e01010', 0, 0], ['#10a010', 200, 0], ['#1010e0', 0, 100], ['#f0f0f0', 200, 100]]) { x.fillStyle = f; x.fillRect(a, b, 200, 100) } return c.toDataURL('image/jpeg', 0.95).split(',')[1] })
const jpg = Buffer.from(b64, 'base64'); fs.writeFileSync(D('quatre.jpg'), jpg)

await pas('taille et position au clavier, rotation', async () => {
  await nouveau(200, 200); await outil('rectangle'); await glisser([20, 20], [60, 50]); near(await boite(), [20, 20, 60, 50])
  await p.keyboard.press('ArrowRight'); near(await boite(), [20.1, 20, 60.1, 50], 0.55); await cmd('pivoterD'); await p.waitForTimeout(80); const b = await boite(); near([b[2] - b[0], b[3] - b[1]], [30, 40])
})
await pas('réunir, soustraire, intersection, exclure', async () => {
  for (const [c, l] of [['reunir', 40], ['soustraire', 20], ['intersection', 20]]) {
    await nouveau(200, 200); await outil('rectangle'); await glisser([20, 20], [60, 60]); await outil('rectangle'); await glisser([80, 20], [120, 60])
    await etat(() => { const e = window.atelier.page().calques.flatMap(q => q.enfants), k = 72 / 25.4; e[1].subs = structuredClone(e[1].subs); for (const s of e[1].subs) for (const q of s.p) for (const i of [0, 2, 4]) q[i] -= 40 * k; window.atelier.S.sel = e.map(n => n.id) })
    await cmd(c); await p.waitForTimeout(150); const s = await sel(), b = await boite(); assert.equal(s.length, 1, c); near([b[2] - b[0]], [c === 'reunir' ? 60 : l], 0.7)
  }
  await cmd('annuler'); await p.waitForTimeout(100); assert.equal(await etat(() => window.atelier.page().calques.flatMap(c => c.enfants).length), 2); await cmd('retablir')
})
await pas('masquer une image avec une forme, enlever le masque', async () => {
  await nouveau(200, 200); await importerImage(D('quatre.jpg')); await outil('ellipse'); await glisser([80, 80], [120, 120])
  await cmd('toutSelectionner'); await p.waitForTimeout(80); await cmd('masquer'); await p.waitForTimeout(150); await photo('f-masque'); const [g] = await sel(); assert.ok(g.type === 'groupe' && g.clip)
  const t = (await exporter('pdf', D('masque.pdf'))).join('|'); assert.match(t, /image/); await cmd('demasquer'); await p.waitForTimeout(100); assert.equal((await sel())[0].type, 'image')
})
await pas('recadrer une image', async () => {
  await nouveau(400, 200); await importerImage(D('quatre.jpg')); const b = await boite(), a = (await sel())[0], mx = (b[0] + b[2]) / 2; await outil('recadrer'); await glisser([b[0] + 1, b[1] + 1], [mx, b[3] - 1]); const c = (await sel())[0]; assert.ok(Math.abs(c.l / a.l - 0.5) < 0.05, `${a.l} → ${c.l}`); near([(await boite())[2]], [mx], 1)
})
await pas('baguette magique', async () => {
  await nouveau(400, 200); await importerImage(D('quatre.jpg')); const b = await boite(), q = [b[0] + 5, b[1] + 5]; assert.ok((await pixel(...q))[3] === 255); await outil('baguette'); await clic(...q); assert.equal((await pixel(...q))[3], 0); assert.equal((await pixel(b[2] - 5, b[1] + 5))[3], 255); await photo('f-baguette')
})
await pas('lasso : garder puis effacer', async () => {
  for (const [bt, dedans] of [['lassoGarder', 255], ['lassoEffacer', 0]]) {
    await nouveau(400, 200); await importerImage(D('quatre.jpg')); const b = await boite(), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, r = (b[3] - b[1]) / 4; await outil('lasso')
    await p.mouse.move(...await ecran(cx + r, cy)); await p.mouse.down(); for (let i = 1; i <= 16; i++) await p.mouse.move(...await ecran(cx + r * Math.cos(i * Math.PI / 8), cy + r * Math.sin(i * Math.PI / 8))); await p.mouse.up(); await p.click('#' + bt); await p.waitForTimeout(80)
    assert.equal((await pixel(cx + 1, cy + 1))[3], dedans, bt); assert.equal((await pixel(b[0] + 2, b[1] + 2))[3], 255 - dedans, bt)
  }
})
await pas('tampon et pinceau', async () => {
  await nouveau(400, 200); await importerImage(D('quatre.jpg')); const b = await boite(), A = [b[0] + (b[2] - b[0]) / 4, b[1] + (b[3] - b[1]) / 4], B = [b[0] + (b[2] - b[0]) * 0.75, A[1]]
  await outil('tampon'); await p.keyboard.down('Alt'); await clic(...A); await p.keyboard.up('Alt'); await glisser(B, [B[0] + 2, B[1]]); const c = await pixel(...B); assert.ok(c[0] > 180 && c[1] < 70, 'tampon ' + c)
  await outil('pinceau'); const C = [B[0], b[1] + (b[3] - b[1]) * 0.75]; await glisser(C, [C[0] + 2, C[1]]); const d = await pixel(...C); assert.ok(d[0] < 200, 'pinceau ' + d)
})
await pas('résolution et miroir', async () => {
  await nouveau(400, 200); await importerImage(D('quatre.jpg')); await cmd('miroirH'); await p.waitForTimeout(80); await cmd('resolution'); await p.waitForSelector('.fenetre'); await photo('f-resolution'); await p.keyboard.press('Escape'); await p.waitForTimeout(150); if (await p.locator('.fenetre').count()) await p.locator('.fenetre button').first().click()
})
await pas('modifier les points d\'un tracé', async () => {
  await nouveau(200, 200); await outil('rectangle'); await glisser([20, 20], [60, 50]); await outil('points'); await glisser([20, 20], [10, 10]); near((await boite()).slice(0, 2), [10, 10], 0.7)
  await p.mouse.dblclick(...await ecran(60, 35)); await p.waitForTimeout(80); assert.deepEqual((await sel())[0].pts, [5]); await p.keyboard.press('Delete'); await p.waitForTimeout(80); assert.deepEqual((await sel())[0].pts, [4]); await p.mouse.dblclick(...await ecran(60, 50)); await p.waitForTimeout(60); await photo('f-points'); await outil('selection')
})
await pas('cote manuelle', async () => { await nouveau(200, 200); await outil('cote'); await glisser([20, 100], [120, 100]); const t = await etat(() => JSON.stringify(window.atelier.noeuds())); assert.match(t, /100 mm/); await photo('f-cote') })
await pas('grouper, ordre, aligner, dupliquer, copier-coller', async () => {
  await nouveau(200, 200); await outil('rectangle'); await glisser([20, 20], [60, 50]); await outil('etoile'); await glisser([120, 120], [140, 120]); await cmd('toutSelectionner'); await p.waitForTimeout(60); await cmd('grouper'); await p.waitForTimeout(60); assert.equal((await sel())[0].nb, 2); await cmd('dupliquer'); await p.waitForTimeout(80); await cmd('degrouper'); await p.waitForTimeout(80); assert.equal((await sel()).length, 2); await cmd('copier'); await cmd('coller'); await p.waitForTimeout(200); assert.equal(await etat(() => window.atelier.page().calques.flatMap(c => c.enfants).length), 5); await cmd('derriere'); await cmd('devant')
})
await pas('contour de découpe automatique autour d\'un détourage', async () => {
  await nouveau(100, 100); await outil('ellipse'); await glisser([30, 30], [70, 70]); await cmd('decoupe'); await p.waitForSelector('#validerContour'); await p.click('#validerContour'); await p.waitForFunction(() => window.atelier.page().calques.some(c => c.role === 'decoupe' && c.enfants.length)); await calme(); await photo('f-decoupe')
  near([parseFloat((await p.inputValue('#largeurSel')).replace(',', '.'))], [44], 0.2)
})
await pas('recto-verso, PDF de deux pages, réouverture', async () => {
  await nouveau(85, 55, 2); assert.equal(await etat(() => window.atelier.S.doc.pages.length), 2); await outil('rectangle'); await glisser([10, 10], [40, 30]); const t = (await exporter('pdf', D('rv.pdf'))).join('|'); assert.match(t, /2 pages/); assert.match(t, /85 × 55/)
  await repondre(2); await choisir(D('rv.pdf')); await cmd('ouvrir'); await p.waitForSelector('.fenetre'); await p.waitForTimeout(700); assert.ok(await etat(() => document.getElementById('attente').hidden), 'voile par-dessus la question'); await photo('f-pages'); await p.click('.fenetre button:has-text("Tout choisir")'); if (await p.locator('.fenetre').count()) await p.locator('.fenetre button.principal').click(); await p.waitForFunction(() => window.atelier.S.doc.nom === 'rv'); await calme(); assert.equal(await etat(() => window.atelier.S.doc.pages.length), 2)
})
await pas('texte avec chaque police courante installée', async () => {
  await nouveau(200, 200); const r = await etat(async () => { const P = window.atelier.polices; await P.listerPolices(); const n = [...P.liste.keys()].filter(k => P.liste.get(k).donnees).slice(0, 40); await P.attendre(n); return { n: n.length, ko: n.filter(k => P.manque.has(k)) } }); assert.ok(r.n > 10); assert.ok(r.ko.length < 3, r.ko.join())
  const nom = await etat(() => [...window.atelier.polices.liste.keys()].find(k => /^(Arial|Verdana|Helvetica)( |$)/.test(k))); await outil('texte'); await clic(50, 100); await p.waitForSelector('#champTexte'); await etat(x => { const n = window.atelier.noeuds()[0]; n.police = x }, nom); await p.fill('#champTexte', 'ÉTÉ à Noël'); await p.waitForTimeout(400); await photo('f-police'); assert.equal(await p.locator('.alerte').count(), 0)
})
await pas('ouvrir un PSD avec calques', async () => {
  const cal = (n, x, c) => { const d = new Uint8ClampedArray(40 * 40 * 4); for (let i = 0; i < 1600; i++) d.set(c, i * 4); return { name: n, left: x, top: 10, imageData: { width: 40, height: 40, data: d } } }
  const plat = new Uint8ClampedArray(200 * 100 * 4).fill(255); fs.writeFileSync(D('essai.psd'), writePsdUint8Array({ width: 200, height: 100, imageData: { width: 200, height: 100, data: plat }, children: [cal('Rouge', 10, [255, 0, 0, 255]), cal('Bleu', 100, [0, 0, 255, 255])] }, { noBackground: true }))
  await ouvrir(D('essai.psd')); const r = await etat(() => JSON.stringify(window.atelier.page().calques.map(c => [c.nom, c.enfants.map(n => n.nom)]))); assert.match(r, /Rouge/); assert.match(r, /Bleu/); await photo('f-psd')
})
await pas('photo de téléphone couchée (EXIF)', async () => {
  const ex = Buffer.from('ffe1002245786966000049492a0008000000010012010300010000000600000000000000', 'hex'); fs.writeFileSync(D('exif.jpg'), Buffer.concat([jpg.subarray(0, 2), ex, jpg.subarray(2)])); await ouvrir(D('exif.jpg')); const r = await etat(() => { const p = window.atelier.page(); return p.hauteur > p.largeur }); assert.ok(r, 'image non redressée')
})
if (process.platform === 'darwin') await pas('TIFF, HEIC, JPEG CMJN', async () => {
  const s = (...a) => execFileSync('/usr/bin/sips', [...a], { stdio: 'pipe' })
  s('-s', 'format', 'tiff', D('quatre.jpg'), '--out', D('q.tif')); s('-s', 'format', 'heic', D('quatre.jpg'), '--out', D('q.heic')); s('--matchTo', path.resolve('src/ressources/FOGRA39L_coated.icc'), D('quatre.jpg'), '--out', D('q-cmjn.jpg'))
  for (const f of ['q.tif', 'q.heic', 'q-cmjn.jpg']) { await ouvrir(D(f)); await cmd('toutSelectionner'); await p.waitForTimeout(80); const c = await etat(() => { const n = window.atelier.page().calques[0].enfants[0], x = window.atelier.images.get(n.asset).c; return [x.width, x.height, ...x.getContext('2d').getImageData(20, 20, 1, 1).data] }); assert.deepEqual(c.slice(0, 2), [400, 200], f); assert.ok(c[2] > 170 && c[3] < 90 && c[4] < 90, f + ' ' + c) }
})
await pas('nuances Adobe (.ase) et profil ICC', async () => {
  const nom = Buffer.from('PANTONE 021 C\0', 'utf16le').swap16(), f4 = v => { const b = Buffer.alloc(4); b.writeFloatBE(v); return b }, u = (v, n) => { const b = Buffer.alloc(n); b.writeUIntBE(v, 0, n); return b }
  const corps = Buffer.concat([u(14, 2), nom, Buffer.from('CMYK'), f4(0), f4(0.65), f4(1), f4(0), u(1, 2)]); fs.writeFileSync(D('n.ase'), Buffer.concat([Buffer.from('ASEF'), u(1, 2), u(0, 2), u(1, 4), u(1, 2), u(corps.length, 4), corps]))
  await nouveau(100, 100); fs.copyFileSync('src/ressources/FOGRA39L_coated.icc', D('Mon profil.icc')); await cmd('reglages'); await p.waitForSelector('#validerReglages'); await photo('f-reglages')
  await choisir(D('n.ase')); await p.locator('.fenetre button', { hasText: /ase|nuance/i }).first().click(); await calme(); await choisir(D('Mon profil.icc')); await p.locator('.fenetre button', { hasText: /profil/i }).first().click(); await calme(); await p.click('#validerReglages'); await p.waitForTimeout(200); assert.match(await etat(() => JSON.stringify(window.atelier.S.doc) + JSON.stringify(window.atelier.S.reglages).slice(0, 4000)), /PANTONE 021 C/)
})
await pas('fichier abîmé : message clair, document intact', async () => {
  await nouveau(100, 100); fs.writeFileSync(D('casse.pdf'), 'ceci n\'est pas un pdf'); fs.writeFileSync(D('casse.png'), 'xx'); fs.writeFileSync(D('casse.svg'), '<svg'); fs.writeFileSync(D('casse.atelierbat'), 'zz')
  for (const f of ['pdf', 'png', 'svg', 'atelierbat']) { const a = await etat(() => window.atelier.S.doc.id || (window.__k = window.atelier.S.doc, 1)); void a; await choisir(D('casse.' + f)); await cmd('ouvrir'); await p.waitForTimeout(500); await calme(); assert.ok(await etat(() => window.atelier.S.doc === window.__k || !window.__k), f) } await photo('f-casse')
})
await pas('récupération après un arrêt brutal', async () => {
  await nouveau(100, 100); await outil('rectangle'); await glisser([20, 20], [60, 50]); await etat(() => window.atelier.F.secours()); await repondre(0); await p.reload(); await p.waitForFunction(() => window.atelier?.S.doc, null, { timeout: 10000 }); assert.equal(await etat(() => window.atelier.page().calques.flatMap(c => c.enfants).length), 1)
})
await pas('contrôler un PDF, aide', async () => { await nouveau(85, 55); await outil('rectangle'); await glisser([10, 10], [40, 30]); await exporter('pdf', D('ctl.pdf')); await choisir(D('ctl.pdf')); await cmd('controlerPdf'); await p.waitForSelector('#rapport'); await photo('f-controle'); await p.click('#finRapport'); await cmd('aide'); await p.waitForSelector('.fenetre'); await photo('f-aide'); await p.locator('.fenetre button').last().click() })
// les refus de fichiers abîmés sont attendus : ils sont notés dans la console
const graves = erreurs.filter(e => !/n'est pas un PDF lisible|could not be decoded|SVG est abîmé|Atelier BAT est abîmé/.test(e))
console.log(graves.length ? 'Messages d\'erreur : ' + graves.join('\n') : 'ok - aucune erreur dans l\'application')
console.log(ko ? ko + ' ÉCHEC(S)' : 'TOUTES LES FONCTIONS RÉUSSIES', dossier); process.exitCode = ko || graves.length ? 1 : 0
await app.evaluate(({ app }) => app.exit(0)).catch(() => {})

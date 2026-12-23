// node e2e/detourage.mjs [exécutable] : le vrai modèle dans l'application, sur une photo fabriquée
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { lancer, dossier } from './outils.mjs'
const { app, p, erreurs, choisir, repondre, cmd, calme, photo, exporter } = await lancer({ exe: process.argv[2] }); p.setDefaultTimeout(process.env.LENT ? 90000 : 20000)
const D = n => path.join(dossier, n), pas = async (t, f) => { const d = Date.now(); await f(); console.log('ok -', t, `(${((Date.now() - d) / 1000).toFixed(1)} s)`) }, etat = (f, a) => p.evaluate(f, a)
// ballon orange devant un décor flou
const fabriquer = async (f, l, h, r, vide) => fs.writeFileSync(D(f + '.jpg'), Buffer.from(await etat(([l, h, r, vide]) => {
  const c = document.createElement('canvas'); c.width = l; c.height = h; const x = c.getContext('2d'); let g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#8fb3c9'); g.addColorStop(0.6, '#b9c7bd'); g.addColorStop(1, '#7d8a72'); x.fillStyle = g; x.fillRect(0, 0, l, h)
  if (!vide) { x.fillStyle = '#0003'; x.beginPath(); x.ellipse(l / 2, h / 2 + r, r * 0.9, r * 0.15, 0, 0, 7); x.fill(); g = x.createRadialGradient(l / 2 - r / 3, h / 2 - r / 3, r / 10, l / 2, h / 2, r); g.addColorStop(0, '#ffc27a'); g.addColorStop(0.6, '#e8751a'); g.addColorStop(1, '#8d3c05'); x.fillStyle = g; x.beginPath(); x.arc(l / 2, h / 2, r, 0, 7); x.fill() }
  return c.toDataURL('image/jpeg', 0.93).split(',')[1]
}, [l, h, r, vide]), 'base64'))
const ouvrir = async n => { await repondre(2); await choisir(D(n + '.jpg')); await cmd('ouvrir'); await p.waitForFunction(m => window.atelier.S.doc?.nom === m, n); await calme(); await etat(() => { window.atelier.S.sel = [window.atelier.page().calques.flatMap(c => c.enfants).find(q => q.type === 'image').id] }) }
const lire = (sel, pts) => etat(([s, pts]) => { const a = window.atelier, c = s ? document.querySelector(s) : a.images.get(a.noeuds()[0].asset).c, x = c.getContext('2d'); return pts.map(([u, v]) => x.getImageData(Math.round(u * c.width), Math.round(v * c.height), 1, 1).data[3]) }, [sel, pts])
const glisser = async (a, b) => { const r = await p.locator('#toileDetourage').boundingBox(), q = ([u, v]) => [r.x + u * r.width, r.y + v * r.height]; await p.mouse.move(...q(a)); await p.mouse.down(); await p.mouse.move(...q(b), { steps: 8 }); await p.mouse.up() }
const asset = () => etat(() => window.atelier.noeuds()[0].asset)
try {
  await fabriquer('ballon', 1500, 1000, 300); await fabriquer('grande', 6000, 4000, 700); await fabriquer('vide', 900, 600, 0, true)
  await ouvrir('ballon'); const avant = await asset()
  await pas('détourer : le sujet reste, le fond part', async () => { await cmd('detourer'); await p.waitForSelector('#toileDetourage'); await photo('detourage'); const v = await lire('#toileDetourage', [[0.5, 0.45], [0.4, 0.5], [0.05, 0.05], [0.95, 0.5], [0.05, 0.95]]); assert.ok(v[0] > 250 && v[1] > 250, v.join()); assert.ok(v[2] < 5 && v[3] < 5 && v[4] < 5, v.join()) })
  await pas('pinceau : remettre, effacer, annuler', async () => {
    await glisser([0.05, 0.1], [0.2, 0.1]); assert.ok((await lire('#toileDetourage', [[0.12, 0.1]]))[0] > 250); await p.click('#modeEffacer'); await glisser([0.45, 0.45], [0.55, 0.45]); assert.equal((await lire('#toileDetourage', [[0.5, 0.45]]))[0], 0)
    await p.click('#annulerCoup'); await p.click('#annulerCoup'); assert.ok((await lire('#toileDetourage', [[0.5, 0.45]]))[0] > 250); assert.equal((await lire('#toileDetourage', [[0.12, 0.1]]))[0], 0)
    await p.locator('#zoomDetourage').fill('40'); await photo('zoom'); assert.ok(await etat(() => { const z = document.querySelector('.apercu.libre'); z.scrollLeft = z.scrollTop = 0; const a = z.getBoundingClientRect(), b = z.firstChild.getBoundingClientRect(); return b.left >= a.left && b.top >= a.top }), 'coin de l\'image inaccessible en zoom'); await p.locator('#zoomDetourage').fill('10')
  })
  await pas('garder, annuler, rétablir', async () => { await p.click('#validerDetourage'); await calme(); const n = await asset(); assert.notEqual(n, avant); assert.equal((await lire(null, [[0.05, 0.05]]))[0], 0); await cmd('annuler'); await p.waitForTimeout(150); assert.equal(await asset(), avant); await cmd('retablir'); await p.waitForTimeout(150); assert.equal(await asset(), n); await photo('garde') })
  await pas('exporter en PNG transparent et en PDF', async () => { await exporter('png', D('s.png')); await exporter('pdf', D('s.pdf')); assert.ok(fs.statSync(D('s.pdf')).size > 5000) })
  await pas('fermer la fenêtre ne change rien', async () => { await cmd('annuler'); await p.waitForTimeout(150); await cmd('detourer'); await p.waitForSelector('#toileDetourage'); await p.keyboard.press('Escape'); assert.equal(await asset(), avant) })
  await pas('photo de 24 millions de pixels, petit sujet', async () => { await ouvrir('grande'); await cmd('detourer'); await p.waitForSelector('#toileDetourage'); const v = await lire('#toileDetourage', [[0.5, 0.48], [0.1, 0.1], [0.9, 0.9]]); assert.ok(v[0] > 250 && v[1] < 5 && v[2] < 5, v.join()); await p.click('#validerDetourage'); await calme() })
  await pas('image sans sujet : l\'application reste utilisable', async () => { await ouvrir('vide'); await cmd('detourer'); await Promise.race([p.waitForSelector('#toileDetourage'), p.waitForFunction(() => /Aucun sujet/.test(document.getElementById('bulle').textContent))]); console.log('   ', await p.locator('#toileDetourage').count() ? 'fenêtre ouverte' : 'refus clair'); await p.keyboard.press('Escape') })
  const metr = () => app.evaluate(({ app }) => app.getAppMetrics().filter(m => /tourage/.test(m.name || m.serviceName || '')).map(m => [m.pid, Math.round(m.memory.workingSetSize / 1024)]))
  const m = await metr(); console.log('    mémoire du détourage, Mo :', JSON.stringify(m)); assert.equal(m.length, 1)
  await pas('détourage arrêté en plein calcul : message, puis il repart', async () => { await ouvrir('ballon'); await cmd('detourer'); await p.waitForTimeout(500); await app.evaluate((_, pid) => process.kill(pid), m[0][0]); await p.waitForFunction(() => /interrompu/.test(document.getElementById('bulle').textContent)); await calme(); await cmd('detourer'); await p.waitForSelector('#toileDetourage'); await p.keyboard.press('Escape') })
  if (process.env.LONG) await pas('mémoire rendue après une minute et demie', async () => { await p.waitForTimeout(95000); assert.equal((await metr()).length, 0) })
  assert.deepEqual(erreurs.filter(e => !/Aucun sujet|interrompu/.test(e)), []); console.log('DÉTOURAGE RÉUSSI')
} catch (e) { console.log('ÉCHEC', e.message.slice(0, 500), erreurs); await photo('echec').catch(() => {}); process.exitCode = 1 }
await app.evaluate(({ app }) => app.exit(0)).catch(() => {})

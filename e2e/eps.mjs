// Dans l'application : ouvrir un EPS, l'importer dans un document, refuser proprement un EPS piégé, bloqué ou non géré.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { lancer, dossier } from './outils.mjs'
const { app, p, erreurs, choisir, repondre, cmd, calme, photo, exporter } = await lancer({ exe: process.argv[2] })
const D = n => path.join(dossier, n), pas = async (t, f) => { await f(); console.log('ok -', t) }
const ps = (n, c) => fs.writeFileSync(D(n), `%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 200 100\n%%EndComments\n${c}\nshowpage\n%%EOF\n`, 'latin1')
ps('logo.eps', '[/Separation (PANTONE 186 C) /DeviceCMYK {dup 0 mul exch dup 1 mul exch dup .76 mul exch .04 mul}] setcolorspace 1 setcolor newpath 50 50 40 0 360 arc fill 1 .5 0 0 setcmykcolor 100 20 80 60 rectfill')
ps('police.eps', '/Bidon findfont 30 scalefont setfont 10 30 moveto (Bonjour) show')
ps('boucle.eps', '{} loop'); ps('casse.eps', '0 0 9 9 rectfill (/etc/hosts)(r)file'); fs.writeFileSync(D('faux.eps'), 'pas un eps')
const encres = () => p.evaluate(() => { const r = []; const v = l => l.forEach(n => { if (n.fond) r.push(n.fond.nom || n.fond.t); if (n.enfants) v(n.enfants) }); window.atelier.page().calques.forEach(c => v(c.enfants)); return r })
try {
  await pas('ouvrir un EPS : Pantone et tracés modifiables', async () => { await repondre(2); await choisir(D('logo.eps')); await cmd('ouvrir'); await p.waitForFunction(() => window.atelier.S.doc?.nom === 'logo'); await calme(); assert.deepEqual(await encres(), ['PANTONE 186 C', 'cmjn']); await photo('eps-ouvert') })
  await pas('le réexporter en PDF et en EPS', async () => { const t = await exporter('pdf', D('s.pdf')); assert.ok(t.join().includes('186 C'), t.join()); await exporter('eps', D('s.eps')); assert.ok(fs.statSync(D('s.eps')).size > 500) })
  await pas('importer un EPS dans un nouveau document', async () => { await cmd('nouveau'); await p.click('#creer'); await calme(); await choisir(D('logo.eps')); await cmd('importer'); await p.waitForFunction(() => window.atelier.S.sel.length > 0); await calme(); assert.ok((await encres()).includes('PANTONE 186 C')) })
  await pas('police absente : signalée', async () => { await repondre(2); await choisir(D('police.eps')); await cmd('ouvrir'); await p.waitForFunction(() => window.atelier.S.doc?.nom === 'police'); await p.waitForFunction(() => document.body.innerText.includes('« Bidon »')); await photo('eps-police') })
  await pas('EPS illisible ou piégé : refusé, document intact', async () => { for (const n of ['casse.eps', 'faux.eps']) { await choisir(D(n)); await cmd('ouvrir'); await p.waitForFunction(() => /logo faux|pas un EPS/.test(document.body.innerText)); await calme(); await photo('refus-' + n); assert.equal(await p.evaluate(() => window.atelier.S.doc.nom), 'police'); await p.keyboard.press('Escape'); await p.evaluate(() => document.querySelectorAll('.fenetre .fermer').forEach(b => b.click())) } })
  if (process.env.LONG) await pas('EPS en boucle : arrêté, l\'application continue', async () => { await choisir(D('boucle.eps')); await cmd('ouvrir'); await p.waitForFunction(() => document.body.innerText.includes('trop de calcul'), null, { timeout: 90000 }); await calme() })
  // les refus voulus sont notés dans la console ; toute autre erreur est un échec
  assert.deepEqual(erreurs.filter(e => !/logo faux|pas un EPS lisible|trop de calcul/.test(e)), []); console.log('EPS RÉUSSI')
} catch (e) { console.log('ÉCHEC', e.message.slice(0, 600), erreurs); await photo('echec').catch(() => {}); process.exitCode = 1 }
await app.evaluate(({ app }) => app.exit(0)).catch(() => {})

// node e2e/sacs.mjs [exécutable] : patrons de sacs, du choix au BAT
import assert from 'node:assert/strict'
import path from 'node:path'
import { lancer, dossier } from './outils.mjs'
const { app, p, erreurs, repondre, cmd, calme, photo, sortie, exporter } = await lancer({ exe: process.argv[2] })
const etat = f => p.evaluate(f), D = n => path.join(dossier, n)
try {
  await repondre(2); await cmd('nouveau'); await p.click('[data-famille=papier]'); await photo('s1-papier')
  await p.selectOption('#techniqueSac', 'Quadrichromie'); assert.ok(await p.locator('select[title*="recto seulement"]').isDisabled())
  await p.selectOption('#techniqueSac', '2 couleurs'); await p.selectOption('#couleurSac', 'Blanc'); await p.selectOption('#tailleSac', { index: 2 })
  await p.locator('.fenetre label', { hasText: 'Pages' }).locator('select').selectOption('2'); await p.click('#creer'); await calme(); await photo('s2-kraft-blanc')
  const r = await etat(() => { const { S } = window.atelier; return { pages: S.doc.pages.map(q => q.nom), l: Math.round(S.doc.pages[0].largeur / 72 * 25.4), h: Math.round(S.doc.pages[0].hauteur / 72 * 25.4), bat: S.doc.bat } })
  assert.deepEqual([r.pages.join(), r.l, r.h, r.bat.technique, r.bat.dimension], ['Face,Dos', 220, 360, '2 couleurs', 'L 22 × P 10 × H 36 cm']); assert.match(r.bat.produit, /poignées plates\nCouleur : Blanc/)
  await repondre(1); await cmd('nouveau'); await p.click('[data-famille=reutilisable]'); await photo('s3-reutilisables')
  await p.selectOption('#couleurSac', 'Marine'); assert.ok(!(await p.locator('#techniqueSac').innerText()).includes('numérique')); await p.click('#creer'); await calme(); await photo('s4-coton-marine')
  await cmd('bat'); await p.waitForSelector('#apercuBat canvas, #apercuBat img'); await p.waitForTimeout(500); await photo('s5-bat'); await p.keyboard.press('Escape')
  // tous les modèles se créent
  for (const f of ['papier', 'reutilisable']) {
    await cmd('nouveau'); await p.click(`[data-famille=${f}]`); const ids = await p.locator('[data-sac]').evaluateAll(l => l.map(b => b.dataset.sac)); await p.keyboard.press('Escape')
    for (const i of ids) { await cmd('nouveau'); await p.click(`[data-famille=${f}]`); await p.click(`[data-sac=${i}]`); await photo('m-' + i); await p.click('#creer'); await calme(); assert.ok(await etat(() => window.atelier.page().calques[0].enfants[0].nom.startsWith('Sac') || window.atelier.page().calques[0].enfants[0].nom.startsWith('Tote'))) }
  }
  assert.deepEqual(erreurs, []); console.log('SACS RÉUSSIS', dossier)
} catch (e) { await photo('erreur').catch(() => {}); console.error('ÉCHEC', e.message, erreurs); process.exitCode = 1 } finally { await app.evaluate(({ app }) => app.exit(0)).catch(() => {}) }

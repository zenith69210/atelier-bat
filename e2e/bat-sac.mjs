// node e2e/bat-sac.mjs [exécutable] : BAT complet à partir d'un patron (sac kraft recto verso, puis tote bag foncé)
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { lancer, dossier } from './outils.mjs'
const { app, p, erreurs, choisir, sortie, repondre, cmd, calme, photo, exporter } = await lancer({ exe: process.argv[2] })
const pas = async (t, f) => { await f(); console.log('ok -', t) }, D = n => path.join(dossier, n), etat = (f, a) => p.evaluate(f, a)
const boite = () => etat(() => { const e = n => n.enfants ? n.enfants.flatMap(e) : n.subs.flatMap(s => s.p.map(q => [q[0], q[1]])); const v = window.atelier.noeuds().flatMap(e), x = v.map(q => q[0] * 25.4 / 72), y = v.map(q => q[1] * 25.4 / 72); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)] })
const logo = async l => {
  await choisir(D('logo.jpg')); await p.click('[data-cmd=importer]'); await p.waitForFunction(() => window.atelier.S.sel.length === 1); await calme()
  await p.click('#panneau [data-cmd=vectoriser]'); await p.waitForFunction(() => /couleur/.test(document.getElementById('infoTrace')?.textContent)); await p.click('#validerTrace'); await calme()
  await p.fill('#largeurSel', String(l)); await p.press('#largeurSel', 'Enter'); await p.click('[data-cmd=alignerCH]'); await p.click('[data-cmd=alignerCV]'); await p.waitForTimeout(100)
}
const pantone = async (i, nom) => { await cmd('deselectionner'); await p.waitForSelector('.encre'); await p.locator('.encre .pastille').nth(i).click(); await p.click('#couleurs .onglets button:has-text("Pantone")'); await p.fill('#nomTon', nom); await p.mouse.click(700, 130); await p.waitForTimeout(100) }
const bat = async (f, champs) => {
  await cmd('deselectionner'); await cmd('bat'); await p.waitForSelector('#apercuBat canvas')
  for (const [k, v] of Object.entries(champs)) await p.fill(`.fenetre [data-bat=${k}]`, v)
  await p.waitForTimeout(500); await photo(f + '-apercu'); await sortie(D(f + '.pdf')); await p.click('#exporterBat'); await p.waitForSelector('#rapport'); const t = (await p.locator('#rapport li').allInnerTexts()).join(' | '); await p.click('#finRapport'); console.log('   BAT :', t); return t
}
const constats = async f => { await cmd('deselectionner'); await p.click('[data-onglet=controle]'); await p.waitForTimeout(250); await photo(f); const t = await p.locator('.constat').allInnerTexts(); console.log('   contrôle :', t.map(x => x.replace(/\s+/g, ' ')).join(' | ') || 'rien à signaler'); await p.click('[data-onglet=objet]'); return t }
try {
  await etat(() => { window.atelier.S.reglages.societe = { nom: 'IMPRIMEUR ESSAI', adresse: '1 rue de l\'Essai\n69000 LYON' } })
  const b = await etat(() => { const c = document.createElement('canvas'); c.width = 1200; c.height = 800; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1200, 800); x.fillStyle = '#c8102e'; x.beginPath(); x.arc(600, 270, 210, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(600, 130); x.lineTo(715, 370); x.lineTo(485, 370); x.fill(); x.fillStyle = '#1d1d1b'; x.font = 'bold 150px Arial'; x.textAlign = 'center'; x.fillText('BOUTIQUE', 600, 660); return c.toDataURL('image/jpeg', 0.9).split(',')[1] })
  fs.writeFileSync(D('logo.jpg'), Buffer.from(b, 'base64'))
  await pas('patron : sac kraft brun 32 × 14 × 42, 2 couleurs, recto verso', async () => {
    await p.click('#accueilNouveau'); await p.click('[data-famille=papier]'); await p.click('[data-sac=kraft-plates]'); await p.selectOption('#techniqueSac', '2 couleurs')
    await p.locator('.fenetre label', { hasText: 'Pages' }).locator('select').selectOption('2'); await p.click('#creer'); await calme()
  })
  await pas('logo importé, vectorisé, 200 mm, centré', async () => { await logo(200); const q = await boite(); assert.ok(Math.abs(q[2] - q[0] - 200) < 1 && Math.abs((q[0] + q[2]) / 2 - 160) < 1 && Math.abs((q[1] + q[3]) / 2 - 210) < 1, q.join()); await photo('k1-logo') })
  await pas('deux Pantone', async () => { const n = await p.locator('.encre').count(); await pantone(0, 'PANTONE 186 C'); await pantone(1, 'PANTONE Black C'); console.log('   encres :', (await p.locator('.encre').allInnerTexts()).map(x => x.replace(/\s+/g, ' ')).join(' | '), n) })
  await pas('même logo au dos', async () => {
    await cmd('toutSelectionner'); await cmd('copier'); await p.getByRole('button', { name: 'Dos', exact: true }).click(); await calme(); await cmd('coller'); await p.waitForTimeout(300)
    await p.click('[data-cmd=alignerCH]'); await p.click('[data-cmd=alignerCV]'); await photo('k2-dos')
    assert.ok(await etat(() => window.atelier.S.doc.pages.every(q => q.calques.some(c => c.role === 'impression' && c.enfants.length))))
  })
  await pas('contrôle : le logo passe sur un pli', async () => assert.ok((await constats('k3-controle')).some(t => /passe sur un pli/.test(t))))
  await pas('BAT du sac kraft', async () => { const t = await bat('bat-kraft', { client: 'CLIENT ESSAI', reference: 'ESSAI-01', quantite: '1000 exemplaires', livraison: '3 semaines après validation' }); assert.match(t, /2 pages/); assert.match(t, /PANTONE 186 C/); assert.match(t, /PANTONE Black C/) })
  await pas('PDF pour l\'imprimeur, sans le sac', async () => { const t = (await exporter('pdf', D('impression-kraft.pdf'))).join(' | '); console.log('   PDF :', t); assert.match(t, /2 pages/); assert.match(t, /320 × 420 mm/); assert.match(t, /Aucune couleur RVB/); assert.match(t, /Tout est vectoriel/); const e = /Encres : ([^|]*)/.exec(t)[1].trim().split(', ').sort(); assert.deepEqual(e, ['PANTONE 186 C', 'PANTONE Black C']) })
  await pas('enregistrer et rouvrir', async () => { await sortie(D('kraft.atelierbat')); await cmd('enregistrer'); await p.waitForFunction(() => !window.atelier.S.modifie); const a = await etat(() => JSON.stringify([window.atelier.S.doc.pages, window.atelier.S.doc.bat])); await choisir(D('kraft.atelierbat')); await cmd('ouvrir'); await p.waitForTimeout(600); await calme(); assert.equal(await etat(() => JSON.stringify([window.atelier.S.doc.pages, window.atelier.S.doc.bat])), a) })
  await pas('tote bag marine, logo dans la zone de marquage', async () => {
    await repondre(1); await cmd('nouveau'); await p.click('[data-famille=reutilisable]'); await p.selectOption('#couleurSac', 'Marine'); await p.click('#creer'); await calme(); await logo(240)
    const q = await boite(), z = await etat(() => { let r; const f = n => { if (n.nom === 'Zone de marquage') r = n; n.enfants?.forEach(f) }; window.atelier.page().calques.forEach(c => c.enfants.forEach(f)); const v = r.subs.flatMap(s => s.p), x = v.map(a => a[0] * 25.4 / 72), y = v.map(a => a[1] * 25.4 / 72); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)] })
    assert.ok(q[0] >= z[0] && q[1] >= z[1] && q[2] <= z[2] && q[3] <= z[3], q + ' / ' + z); await photo('t1-tote')
  })
  await pas('texte noir passé en blanc sur le sac foncé', async () => {
    await pantone(0, 'PANTONE 186 C'); await cmd('deselectionner'); await p.locator('.encre .pastille').nth(1).click(); await p.click('#couleurs .onglets button:has-text("CMJN")')
    const c = p.locator('#couleurs input[type=number]'); for (let i = 0; i < 4; i++) await c.nth(i).fill('0'); await p.mouse.click(700, 130); await p.waitForTimeout(150)
    console.log('   encres :', (await p.locator('.encre').allInnerTexts()).map(x => x.replace(/\s+/g, ' ')).join(' | ')); await photo('t1b-blanc')
  })
  await pas('contrôle du tote bag', async () => { const t = await constats('t2-controle'); assert.ok(t.some(x => /Aucun problème/.test(x)) && t.some(x => /Encre blanche/.test(x))) })
  await pas('logo trop grand : hors de la zone', async () => {
    await cmd('toutSelectionner'); await p.fill('#largeurSel', '320'); await p.press('#largeurSel', 'Enter'); await p.click('[data-cmd=alignerCH]'); await p.waitForTimeout(100); assert.ok((await constats('t3-hors-zone')).some(x => /Hors de la zone de marquage/.test(x)))
    await cmd('toutSelectionner'); await p.fill('#largeurSel', '240'); await p.press('#largeurSel', 'Enter'); await p.click('[data-cmd=alignerCH]'); await p.click('[data-cmd=alignerCV]'); await p.waitForTimeout(100)
  })
  await pas('BAT du tote bag', async () => { assert.match(await bat('bat-tote', { client: 'CLIENT ESSAI', quantite: '250 exemplaires' }), /1 page.*Encre blanche/) })
  await pas('PDF d\'impression du tote bag', async () => {
    for (const f of ['pdf', 'ai']) { const t = (await exporter(f, D('impression-tote.' + f))).join(' | '); console.log('   ' + f, ':', t); assert.deepEqual(/Encres : ([^|]*)/.exec(t)[1].trim().split(', ').sort(), ['Encre blanche', 'PANTONE 186 C']) }
    await exporter('eps', D('impression-tote.eps')); assert.match(fs.readFileSync(D('impression-tote.eps'), 'latin1'), /Separation \(Encre blanche\)/)
    await exporter('svg', D('impression-tote.svg')); assert.match(fs.readFileSync(D('impression-tote.svg'), 'utf8'), /#ffffff/i)
    assert.match((await exporter('jpg', D('impression-tote.jpg'))).join(' '), /blanc du visuel ne se voit pas/)
  })
  await pas('aucune erreur dans l\'application', () => assert.deepEqual(erreurs, [])); console.log('BAT DE SAC RÉUSSI', dossier)
} catch (e) { await photo('erreur').catch(() => {}); console.error('ÉCHEC', e.message.slice(0, 900), erreurs); process.exitCode = 1 } finally { await app.evaluate(({ app }) => app.exit(0)).catch(() => {}) }

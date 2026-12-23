// Parcours complet dans la vraie application : logo en image → vectoriser → retoucher → BAT → PDF, SVG, EPS → rouvrir et contrôler.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { lancer, dossier } from './outils.mjs'
const { app, p, erreurs, choisir, sortie, repondre, cmd, calme, ecran, photo, exporter } = await lancer({ exe: process.argv[2] })
const pas = async (t, f) => { await f(); console.log('ok -', t) }
const D = n => path.join(dossier, n)
const etat = f => p.evaluate(f)
try {
  await pas('accueil', () => photo('00-accueil'))
  await pas('fabriquer un logo d\'essai en JPEG', async () => {
    const b = await etat(async () => { const c = document.createElement('canvas'); c.width = 900; c.height = 600; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 900, 600); x.fillStyle = '#c8102e'; x.beginPath(); x.arc(300, 300, 200, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(300, 170); x.lineTo(410, 400); x.lineTo(190, 400); x.fill(); x.fillStyle = '#1d1d1b'; x.font = 'bold 130px Arial'; x.fillText('VÉLO', 530, 345); const u = c.toDataURL('image/jpeg', 0.85); return u.split(',')[1] })
    fs.writeFileSync(D('logo.jpg'), Buffer.from(b, 'base64'))
  })
  await pas('créer un sac 320 × 220 × 360', async () => {
    await p.click('#accueilNouveau'); await p.click('[data-format="Sac papier"]'); await photo('01-nouveau'); await p.click('#creer'); await calme()
    assert.equal(await etat(() => window.atelier.page().calques.length), 2); await photo('02-sac')
  })
  await pas('importer le logo', async () => {
    await choisir(D('logo.jpg')); await p.click('[data-cmd=importer]'); await p.waitForFunction(() => window.atelier.S.sel.length === 1); await calme(); await photo('03-importe')
    assert.equal(await etat(() => window.atelier.noeuds()[0].type), 'image')
  })
  await pas('retoucher : contraste, puis gomme et annulation', async () => {
    await p.locator('[data-reglage=contraste]').fill('30'); await p.waitForFunction(() => window.atelier.noeuds()[0].reglages?.contraste === 30)
    const a = await etat(() => window.atelier.noeuds()[0].asset)
    await p.click('[data-outil=gomme]'); const [x, y] = await ecran(160, 180); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 40, y, { steps: 6 }); await p.mouse.up()
    assert.notEqual(await etat(() => window.atelier.noeuds()[0].asset), a); await cmd('annuler'); await p.waitForTimeout(100); assert.equal(await etat(() => window.atelier.noeuds()[0].asset), a); await p.click('[data-outil=selection]')
  })
  await pas('vectoriser', async () => {
    await p.click('#panneau [data-cmd=vectoriser]'); await p.waitForFunction(() => /couleur/.test(document.getElementById('infoTrace')?.textContent)); await photo('04-vectoriser'); await p.click('#validerTrace'); await calme()
    const r = await etat(() => { const g = window.atelier.noeuds()[0]; return { t: g.type, n: g.enfants.length, pts: g.enfants.reduce((a, c) => a + c.subs.reduce((b, s) => b + s.p.length, 0), 0) } })
    assert.equal(r.t, 'groupe'); assert.equal(r.n, 2, JSON.stringify(r)); assert.ok(r.pts < 160, 'points : ' + r.pts)
  })
  await pas('redimensionner à 180 mm et centrer', async () => {
    await p.fill('#largeurSel', '180'); await p.press('#largeurSel', 'Enter'); await p.click('[data-cmd=alignerCH]'); await p.waitForTimeout(100)
    const b = await etat(() => { const f = n => n.enfants ? n.enfants.flatMap(f) : n.subs.flatMap(s => s.p.flatMap((a, i) => { const c = s.p[(i + 1) % s.p.length]; return Array.from({ length: 21 }, (_, k) => { const t = k / 20, u = 1 - t; return u * u * u * a[0] + 3 * u * u * t * a[4] + 3 * u * t * t * c[2] + t * t * t * c[0] }) })); const x = f(window.atelier.noeuds()[0]); return [Math.min(...x), Math.max(...x)].map(v => v * 25.4 / 72) })
    assert.ok(Math.abs(b[1] - b[0] - 180) < 0.5 && Math.abs((b[0] + b[1]) / 2 - 160) < 0.5, b.join())
  })
  await pas('déplacer à la souris', async () => {
    const [x, y] = await ecran(100, 180); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x, y + 60, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(100); await photo('05-place')
  })
  await pas('remplacer le rouge par un Pantone partout', async () => {
    await cmd('deselectionner'); await p.waitForSelector('.encre'); await p.click('.encre .pastille'); await p.click('#couleurs .onglets button:has-text("Pantone")'); await p.fill('#nomTon', 'PANTONE 186 C'); await photo('06-pantone'); await p.mouse.click(700, 130)
    assert.ok(await etat(() => JSON.stringify(window.atelier.page()).includes('PANTONE 186 C')))
  })
  await pas('ajouter un texte en arc', async () => {
    await p.click('[data-outil=texte]'); const [x, y] = await ecran(160, 330); await p.mouse.click(x, y); await p.waitForSelector('#champTexte'); await p.waitForTimeout(120); await p.fill('#champTexte', 'Réparation & vente'); await p.fill('#corps', '40'); await p.press('#corps', 'Enter'); await p.fill('#arc', '-60'); await p.press('#arc', 'Enter'); await p.waitForTimeout(100); await p.click('[data-cmd=alignerCH]'); await photo('07-texte')
    assert.equal(await etat(() => window.atelier.noeuds()[0].arc), -60)
  })
  await pas('dessiner à la plume et annuler', async () => {
    const n = await etat(() => window.atelier.page().calques[1].enfants.length)
    await p.click('[data-outil=plume]'); for (const q of [[60, 60], [120, 50], [110, 100]]) { const [x, y] = await ecran(...q); await p.mouse.click(x, y) } await p.keyboard.press('Enter'); await p.waitForTimeout(80)
    assert.equal(await etat(() => window.atelier.page().calques[1].enfants.length), n + 1); await cmd('annuler'); await p.waitForTimeout(80); assert.equal(await etat(() => window.atelier.page().calques[1].enfants.length), n); await p.click('[data-outil=selection]')
  })
  await pas('BAT : remplir, prévisualiser, exporter', async () => {
    await etat(() => { window.atelier.S.reglages.societe = { nom: 'IMPRIMEUR ESSAI', adresse: '1 rue de l\'Essai\n69000 LYON' } })
    await cmd('deselectionner'); await p.click('[data-onglet=bat]')
    for (const [k, v] of Object.entries({ client: 'CLIENT ESSAI', quantite: '250 exemplaires', livraison: '2/3 semaines à date de validation BAT' })) await p.fill(`#panneau [data-bat=${k}]`, v)
    await p.click('#panneau [data-cmd=bat]'); await p.waitForSelector('#apercuBat canvas'); await p.waitForTimeout(300); await photo('08-bat')
    await sortie(D('bat.pdf')); await p.click('#exporterBat'); await p.waitForSelector('#rapport'); await photo('09-bat-rapport'); const t = (await p.locator('#rapport li').allInnerTexts()).join(' | '); assert.match(t, /297 × 210 mm/); assert.match(t, /PANTONE 186 C/); await p.click('#finRapport')
  })
  let infos
  await pas('exporter PDF, SVG, EPS, AI, PNG, JPEG', async () => {
    infos = {}
    for (const f of ['pdf', 'svg', 'eps', 'ai', 'png', 'jpg']) infos[f] = (await exporter(f, D('sac.' + f), f === 'png' || f === 'jpg' ? () => p.fill('#ppp', '100') : null)).join(' | ')
    console.log(infos)
    assert.match(infos.pdf, /320 × 360 mm/); assert.match(infos.pdf, /Aucune couleur RVB/); assert.match(infos.pdf, /PANTONE 186 C/); assert.match(infos.pdf, /Tout est vectoriel/); assert.match(infos.svg, /320 × 360 mm/); assert.match(infos.eps, /320 × 360 mm/); assert.match(infos.png, /1260 × 1417 pixels, 100 ppp/)
  })
  await pas('enregistrer, rouvrir le document', async () => {
    await sortie(D('sac.atelierbat')); await cmd('enregistrer'); await p.waitForFunction(() => !window.atelier.S.modifie); const a = await etat(() => JSON.stringify(window.atelier.S.doc.pages))
    await choisir(D('sac.atelierbat')); await cmd('ouvrir'); await p.waitForTimeout(500); await calme(); assert.equal(await etat(() => JSON.stringify(window.atelier.S.doc.pages)), a)
  })
  for (const f of ['pdf', 'svg', 'ai']) await pas('rouvrir le ' + f.toUpperCase() + ' et comparer', async () => {
    await repondre(2); await choisir(D('sac.' + f)); await cmd('ouvrir'); await p.waitForFunction(n => window.atelier.S.doc.nom === n && window.atelier.S.fichier === null, 'sac'); await calme(); await p.waitForTimeout(200); await photo('10-rouvert-' + f)
    const r = await etat(() => { const q = window.atelier.page(), t = []; const v = n => { t.push(n.type); n.enfants?.forEach(v) }; q.calques.forEach(c => c.enfants.forEach(v)); return { l: Math.round(q.largeur / 72 * 25.4), h: Math.round(q.hauteur / 72 * 25.4), chemins: t.filter(x => x === 'chemin').length, images: t.filter(x => x === 'image').length, ton: JSON.stringify(q).includes('PANTONE 186 C') } })
    assert.deepEqual([r.l, r.h, r.images, r.ton], [320, 360, 0, true], JSON.stringify(r)); assert.ok(r.chemins >= 3)
  })
  await pas('étiquette ronde : contour de découpe, blanc, contrôle', async () => {
    await repondre(2); await cmd('nouveau'); await p.click('[data-format="Étiquette ronde"]'); await p.click('#creer'); await calme(); await choisir(D('logo.jpg')); await cmd('importer'); await p.waitForFunction(() => window.atelier.S.sel.length === 1); await calme()
    await cmd('fond'); await p.click('#validerFond'); await calme(); await cmd('soutien'); await p.click('#validerContour'); await p.waitForFunction(() => window.atelier.page().calques.some(c => c.role === 'blanc')); await calme()
    await p.click('[data-onglet=controle]'); await p.waitForTimeout(150); await photo('11-etiquette'); assert.ok(await p.locator('.constat').count() > 0)
    const t = (await exporter('pdf', D('etiquette.pdf'))).join(' | '); console.log(t); assert.match(t, /fond perdu 2 mm/); assert.match(t, /CutContour/); assert.match(t, /Blanc/)
  })
  await pas('aucune erreur dans l\'application', () => assert.deepEqual(erreurs, []))
  console.log('PARCOURS COMPLET RÉUSSI', dossier)
} catch (e) { await photo('erreur').catch(() => {}); console.error('ÉCHEC', e.message, erreurs); process.exitCode = 1 } finally { await app.evaluate(({ app }) => app.exit(0)).catch(() => {}) }

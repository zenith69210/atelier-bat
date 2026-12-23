import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as fontkit from 'fontkit'
import { composer, largeurTexte, boiteMonde } from '../src/commun/texte.mjs'
import { planche, controler, gabaritSac, AVERTISSEMENT, encres } from '../src/commun/bat.mjs'
import { nouveauDoc, nouveauCalque, chemin, texte, image, vectoriserTextes, visiterPage } from '../src/commun/modele.mjs'
import { rectangle, mm, transformerSubs, boiteSubs } from '../src/commun/geo.mjs'
import { ecrirePdf } from '../src/moteur/ecrire-pdf.mjs'
import { inspecter } from '../src/moteur/inspecter.mjs'
import { profilParDefaut, calculerTables } from '../src/moteur/tables.mjs'
import { poserTables } from '../src/commun/couleur.mjs'
profilParDefaut(); poserTables(calculerTables())
const R = fontkit.create(fs.readFileSync(new URL('../src/ressources/SourceSans3-Regular.ttf', import.meta.url)))
const G = fontkit.create(fs.readFileSync(new URL('../src/ressources/SourceSans3-Bold.ttf', import.meta.url)))
const pol = n => /Gras/.test(n) ? G : R
const outils = { boiteTexte: n => boiteMonde(composer(n, pol(n.police)).boite, n.m), largeur: (t, p, c) => largeurTexte(pol(p), t, c) }
const trace = n => transformerSubs(composer(n, pol(n.police)).subs, n.m)

test('texte : taille, alignement, accents, arc', () => {
  const a = composer(texte('Été à 50 €', 0, 0, { corps: 20 }), R)
  assert.equal(a.manque, 0); assert.ok(a.boite[2] > 60 && a.boite[2] < 120)
  const c = composer(texte('OO', 0, 0, { corps: 20, aligne: 'centre' }), R), b = boiteSubs(c.subs)
  assert.ok(Math.abs(b[0] + b[2]) < 0.5)
  const arc = composer(texte('MON VÉLO !', 0, 0, { corps: 20, aligne: 'centre', arc: 120 }), G), q = boiteSubs(arc.subs)
  assert.ok(q[3] - q[1] > 25 && q[1] < 0 && q[3] > 5, q.join())
  const inv = boiteSubs(composer(texte('MON VÉLO !', 0, 0, { corps: 20, aligne: 'centre', arc: -120 }), G).subs)
  assert.ok(inv[1] < -20, inv.join())
})
test('planche BAT d\'un sac : PDF complet', () => {
  const d = nouveauDoc({ largeur: mm(320), hauteur: mm(360) })
  d.pages[0].calques = [{ ...nouveauCalque('Sac', 'produit'), enfants: [gabaritSac({})] }, { ...nouveauCalque('Logo'), enfants: [chemin(rectangle(mm(100), mm(200), mm(120), mm(100)), { fond: { t: 'ton', nom: 'PANTONE 185 C', teinte: 1, alt: [0, 1, 0.8, 0], rvb: [0.9, 0, 0.16] } })] }]
  const bat = { numero: 2, client: 'CLIENT ESSAI', produit: 'Sac papier kraft\npoignées plates\nCouleur : Écru', quantite: '250 exemplaires', livraison: '2/3 semaines à date de validation BAT' }
  for (const format of ['A4', 'A3', '1/1']) {
    const { page, echelle } = planche(d, d.pages[0], bat, { nom: 'IMPRIMEUR', adresse: 'Rue de l\'Essai\n69000 LYON', avertissement: AVERTISSEMENT }, outils, { format })
    page.calques[0].enfants = vectoriserTextes(page.calques[0].enfants, trace)
    const o = ecrirePdf({ pages: [page] }), i = inspecter(o)
    if (process.env.APERCU) fs.writeFileSync(`${process.env.APERCU}/bat-${format.replace('/', '')}.png`, i.pages[0].apercu)
    assert.equal(echelle, { A4: '1/3', A3: '1/2', '1/1': '1/1' }[format]); assert.ok(i.encres.includes('PANTONE 185 C'))
    assert.equal(i.polices.length, 0)
  }
})
test('contrôle : trouve les défauts, se tait quand tout va bien', () => {
  const d = nouveauDoc({ largeur: mm(85), hauteur: mm(55), fondPerdu: mm(3) }), c = d.pages[0].calques[0]
  c.enfants = [chemin(rectangle(0, 0, mm(85), mm(55)), { fond: { t: 'rvb', v: [1, 0, 0] } }), image('x', 100, 100, [1, 0, 0, 1, 50, 20]), texte('petit', 4, 20, { corps: 4 })]
  const t = controler(d, outils).filter(q => q.niveau !== 'info').map(q => q.titre)
  for (const m of [/peu détaillée/, /jusqu'au fond perdu/, /RVB/, /très petit/, /près du bord/]) assert.ok(t.some(q => m.test(q)), m + ' dans ' + t)
  c.enfants = [chemin(rectangle(-mm(3), -mm(3), mm(91), mm(61)), { fond: { t: 'cmjn', v: [1, 0.5, 0, 0] } })]
  assert.equal(controler(d, outils)[0].niveau, 'ok')
})

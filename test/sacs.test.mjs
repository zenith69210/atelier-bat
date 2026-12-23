import test from 'node:test'
import assert from 'node:assert/strict'
import { SACS, TEINTES, patron, ficheBat, techniquesDe, rectoSeul } from '../src/commun/sacs.mjs'
import { boite, visiter } from '../src/commun/modele.mjs'
import { mm } from '../src/commun/geo.mjs'
test('patrons : chaque taille et couleur donne un sac aux bonnes dimensions', () => {
  assert.equal(new Set(SACS.map(m => m.id)).size, SACS.length)
  for (const m of SACS) for (const t of m.tailles) for (const c of m.couleurs) {
    assert.ok(TEINTES[c], c); const g = patron(m, t, c); let f, z
    visiter([g], n => { if (n.nom === 'Face du sac') f = n; if (n.nom === 'Zone de marquage') z = n })
    const b = boite(f, () => [0, 0, 1, 1]); assert.ok(Math.abs(b[2] - b[0] - mm(t[0])) < 0.01 && Math.abs(b[3] - b[1] - mm(t[2])) < 0.01, m.id)
    const d = t[4] || m.zone; assert.equal(!!z, !!d)
    if (z) { const q = boite(z, () => [0, 0, 1, 1]); assert.ok(Math.abs(q[2] - q[0] - mm(d[0])) < 0.01 && Math.abs(q[3] - q[1] - mm(d[1])) < 0.01); assert.ok(q[0] >= b[0] && q[1] >= b[1] && q[2] <= b[2] && q[3] <= b[3], 'zone hors du sac : ' + m.id) }
    assert.ok(ficheBat(m, t, c, '').dimension.includes('cm'))
  }
  const q = SACS.find(m => m.id === 'coton'); assert.ok(!techniquesDe(q, 'Noir').includes('Impression numérique')); assert.ok(rectoSeul(SACS[0], 'Quadrichromie') && !rectoSeul(SACS[0], '1 couleur'))
})
import { controler, encres, blancEnEncre, supportColore } from '../src/commun/bat.mjs'
import { nouveauDoc, nouveauCalque, chemin, image } from '../src/commun/modele.mjs'
import { rectangle } from '../src/commun/geo.mjs'
const doc = (id, couleur, enfants) => { const m = SACS.find(q => q.id === id), t = m.tailles[m.depart || 0], d = nouveauDoc({ largeur: mm(t[0]), hauteur: mm(t[2]) }); d.pages[0].calques = [{ ...nouveauCalque('Sac', 'produit'), enfants: [patron(m, t, couleur)] }, { ...nouveauCalque('Impression'), enfants }]; return d }
const B = { t: 'cmjn', v: [0, 0, 0, 0] }, N = { t: 'cmjn', v: [0, 0, 0, 1] }, R = (x, y, l, h, fond) => chemin(rectangle(mm(x), mm(y), mm(l), mm(h)), { fond }), titres = d => controler(d, { boiteTexte: () => [0, 0, 1, 1] }).map(q => q.titre).join('|')
test('blanc : encre sur un support coloré, papier sinon', () => {
  const marine = doc('coton', 'Marine', [R(100, 150, 50, 50, B), R(160, 150, 50, 50, { t: 'rvb', v: [1, 1, 1] })]), p = blancEnEncre(marine.pages[0])
  assert.ok(p.calques[1].enfants.every(n => n.fond.nom === 'Encre blanche')); assert.equal(marine.pages[0].calques[1].enfants[0].fond, B); assert.deepEqual(encres(marine.pages[0]).map(q => q.nom), ['Encre blanche'])
  const blanc = doc('coton', 'Blanc', [R(100, 150, 50, 50, B)]); assert.ok(!supportColore(blanc.pages[0])); assert.deepEqual(encres(blanc.pages[0]), [])
  const carte = nouveauDoc({ largeur: mm(85), hauteur: mm(55) }); carte.pages[0].calques[0].enfants = [R(10, 10, 10, 10, B)]; assert.equal(blancEnEncre(carte.pages[0]), carte.pages[0])
  assert.match(titres(doc('coton', 'Marine', [image('x', 100, 100, [0.2, 0, 0, 0.2, mm(150), mm(150)])])), /Image sur un support coloré/)
})
test('contrôle des sacs : plis, poignées, zone, débordement', () => {
  assert.match(titres(doc('kraft-plates', 'Brun', [R(100, 150, 100, 60, N)])), /^Aucun problème/)
  assert.match(titres(doc('kraft-plates', 'Brun', [R(40, 150, 100, 60, N)])), /passe sur un pli/); assert.match(titres(doc('kraft-plates', 'Brun', [R(100, 250, 100, 60, N)])), /passe sur un pli/)
  assert.match(titres(doc('kraft-plates', 'Brun', [R(80, 20, 100, 60, N)])), /zone non imprimable/); assert.match(titres(doc('kraft-plates', 'Brun', [R(280, 150, 100, 60, N)])), /dépasse du sac/)
  assert.match(titres(doc('coton', 'Marine', [R(20, 150, 100, 60, N)])), /Hors de la zone/); assert.match(titres(doc('coton', 'Marine', [R(100, 150, 100, 60, N)])), /^Aucun problème/)
})

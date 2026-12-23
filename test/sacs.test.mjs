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

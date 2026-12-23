import test from 'node:test'
import assert from 'node:assert/strict'
import * as mupdf from 'mupdf'
import { profilParDefaut, calculerTables, RVB } from '../src/moteur/tables.mjs'
import { poserTables, rvbVersCmjn, cmjnVersRvb } from '../src/commun/couleur.mjs'
import { ecrirePdf } from '../src/moteur/ecrire-pdf.mjs'
import { ecrireEps } from '../src/moteur/ecrire-eps.mjs'
import { importerPage, ouvrirPdf } from '../src/moteur/importer.mjs'
import { inspecter } from '../src/moteur/inspecter.mjs'
import { mm, boiteSubs } from '../src/commun/geo.mjs'
import { image, visiterPage } from '../src/commun/modele.mjs'
import { docEssai } from './essai.mjs'
import { ecrireSvg } from '../src/commun/svg.mjs'

profilParDefaut(); poserTables(calculerTables())
const pixel = (octets, xmm, ymm) => {
  const p = ouvrirPdf(octets).loadPage(0), t = p.getBounds('TrimBox'), px = p.toPixmap(mupdf.Matrix.identity, RVB, false)
  const x = Math.round(t[0] + mm(xmm)), y = Math.round(t[1] + mm(ymm)), k = y * px.getStride() + x * 3
  return [...px.getPixels().slice(k, k + 3)]
}
test('couleurs : noir pur en encre noire seule, aller-retour rouge', () => {
  assert.deepEqual(rvbVersCmjn([0, 0, 0]), [0, 0, 0, 1])
  assert.deepEqual(rvbVersCmjn([1, 1, 1]), [0, 0, 0, 0])
  const r = cmjnVersRvb(rvbVersCmjn([0.8, 0.2, 0.2]))
  assert.ok(Math.abs(r[0] - 0.8) < 0.05 && Math.abs(r[1] - 0.2) < 0.06, r.join())
})
test('PDF : formats, encres, tons directs, transparence', () => {
  const d = docEssai()
  const o = ecrirePdf({ pages: [{ ...d.page, marques: true }], images: d.images, titre: 'Étiquette d\'été' })
  const i = inspecter(o)
  assert.deepEqual(i.pages[0].fini, [100, 60]); assert.equal(i.pages[0].fondPerdu, 3); assert.equal(i.pages[0].page[0], 120)
  assert.ok(i.encres.includes('PANTONE 185 C') && i.encres.includes('CutContour'), i.encres.join())
  assert.equal(i.rvb, 0); assert.equal(i.titre, 'Étiquette d\'été'); assert.ok(i.transparence)
  assert.equal(i.images[0].espace, 'CMYK')
  const im = pixel(o, 14, 40), tr = pixel(o, 30, 40), rouge = pixel(o, 20, 20)
  assert.ok(Math.abs(im[0] - 200) < 14 && Math.abs(im[1] - 60) < 20, 'image ' + im)
  assert.ok(tr[0] > 150 && tr[2] > 220, 'zone transparente ' + tr)
  assert.ok(rouge[0] > 180 && rouge[1] < 80, 'ton direct ' + rouge)
})
test('PDF : photo en JPEG CMJN, couleurs justes', () => {
  const rgba = new Uint8ClampedArray(64 * 64 * 4)
  for (let i = 0; i < 4096; i++) rgba.set([40, 90, 180, 255], i * 4)
  const o = ecrirePdf({ pages: [{ largeur: mm(50), hauteur: mm(50), calques: [{ nom: 'a', role: 'impression', enfants: [image('p', 64, 64, [2, 0, 0, 2, 0, 0])] }] }], images: { p: { l: 64, h: 64, rgba, photo: true } } })
  const p = pixel(o, 20, 20)
  assert.ok(Math.abs(p[0] - 40) < 40 && Math.abs(p[1] - 90) < 25 && Math.abs(p[2] - 180) < 30, p.join())
})
test('PDF relu : objets modifiables, ton direct et position conservés', () => {
  const d = docEssai(), o = ecrirePdf({ pages: [d.page], images: d.images })
  const r = importerPage(o, 0), page = r.doc.pages[0]
  assert.ok(Math.abs(page.largeur - mm(100)) < 0.01); assert.ok(Math.abs(r.doc.fondPerdu - mm(3)) < 0.02)
  assert.deepEqual(page.calques.map(c => c.nom), ['Impression', 'Découpe'])
  const n = []; visiterPage(page, q => n.push(q))
  const c = n.find(q => q.fond?.nom === 'PANTONE 185 C')
  assert.ok(c && c.contour.v[3] === 1 && Math.abs(c.ep - 2) < 0.01)
  assert.ok(Math.abs(boiteSubs(c.subs)[0] - mm(10)) < 0.01)
  assert.ok(n.some(q => q.type === 'image' && q.l === 40))
  // aller-retour visuel
  const o2 = ecrirePdf({ pages: [{ ...page, fondPerdu: r.doc.fondPerdu }], images: Object.fromEntries(Object.entries(r.assets).map(([k, a]) => { const p = new mupdf.Image(a.png).toPixmap(), nb = p.getNumberOfComponents(), s = p.getPixels(), q = new Uint8ClampedArray(a.l * a.h * 4); for (let y = 0; y < a.h; y++) for (let x = 0; x < a.l; x++) { const i = y * p.getStride() + x * nb; q.set([s[i], s[i + 1], s[i + 2], nb > 3 ? s[i + 3] : 255], (y * a.l + x) * 4) } return [k, { l: a.l, h: a.h, rgba: q }] })) })
  for (const [x, y] of [[20, 20], [50, 20], [80, 20], [5, 50], [14, 40]]) { const a = pixel(o, x, y), b = pixel(o2, x, y); assert.ok(a.every((v, i) => Math.abs(v - b[i]) < 20), `${x},${y} : ${a} / ${b}`) }
})
test('EPS : en-tête, encres, avertissement de transparence', () => {
  const d = docEssai(), r = ecrireEps({ page: d.page, images: d.images, titre: 'Été' })
  const s = r.octets.toString('latin1')
  assert.match(s, /^%!PS-Adobe-3\.0 EPSF-3\.0/); assert.match(s, /DocumentCustomColors: \(PANTONE 185 C\)/)
  assert.ok(r.avis.length >= 1)
})
test('SVG : taille en mm et encre notée', () => {
  const d = docEssai(), s = ecrireSvg({ zone: [0, 0, mm(100), mm(60)], calques: d.page.calques, images: { a: { url: 'data:,' } } })
  assert.match(s, /width="100mm" height="60mm"/); assert.match(s, /data-encre="PANTONE 185 C"/)
})

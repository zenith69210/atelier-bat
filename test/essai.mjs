import { rectangle, ellipse, mm } from '../src/commun/geo.mjs'
import { chemin, groupe, image } from '../src/commun/modele.mjs'
import { DECOUPE } from '../src/commun/couleur.mjs'
const PMS = { t: 'ton', nom: 'PANTONE 185 C', teinte: 1, alt: [0, 0.98, 0.82, 0.03], rvb: [0.91, 0.02, 0.16] }
const C = (...v) => ({ t: 'cmjn', v })
export function docEssai () {
  const rgba = new Uint8ClampedArray(40 * 20 * 4)
  for (let i = 0; i < 800; i++) { rgba[i * 4] = 200; rgba[i * 4 + 1] = 60; rgba[i * 4 + 2] = 30; rgba[i * 4 + 3] = i % 40 < 20 ? 255 : 0 }
  return {
    images: { a: { l: 40, h: 20, rgba } },
    page: { largeur: mm(100), hauteur: mm(60), fondPerdu: mm(3), calques: [
      { nom: 'Impression', role: 'impression', enfants: [
        chemin(rectangle(-mm(3), -mm(3), mm(106), mm(66)), { fond: C(0.2, 0, 0, 0) }),
        chemin(rectangle(mm(10), mm(10), mm(20), mm(20)), { fond: PMS, contour: C(0, 0, 0, 1), ep: 2 }),
        chemin(ellipse(mm(50), mm(20), mm(10)), { fond: { t: 'deg', genre: 'lin', a: [mm(40), 0], b: [mm(60), 0], etapes: [{ o: 0, c: C(1, 0, 0, 0) }, { o: 1, c: C(0, 1, 0, 0) }] } }),
        groupe([chemin(rectangle(mm(70), mm(10), mm(20), mm(20)), { fond: C(0, 0, 1, 0) })], { opacite: 0.5, clip: { subs: ellipse(mm(80), mm(20), mm(8)), pairImpair: false } }),
        image('a', 40, 20, [2, 0, 0, 2, mm(10), mm(35)])
      ] },
      { nom: 'Découpe', role: 'decoupe', enfants: [chemin(rectangle(0, 0, mm(100), mm(60), 10), { contour: DECOUPE, ep: 0.7 })] }
    ] }
  }
}

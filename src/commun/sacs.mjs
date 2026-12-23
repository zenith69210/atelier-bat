// Patrons de sacs prêts à personnaliser. Dimensions et zones de marquage en mm ; couleurs indicatives.
import { mm, polygone, rectangle, constructeur } from './geo.mjs'
import { chemin, groupe, texte, visiter } from './modele.mjs'
import { gabaritSac, cote, TEXTE } from './bat.mjs'

const T = (c, m, j, n) => ({ t: 'cmjn', v: [c, m, j, n] })
export const TEINTES = {
  Blanc: T(0, 0, 0, 0.02), Brun: T(0.22, 0.33, 0.52, 0.06), 'Brun vergé': T(0.2, 0.32, 0.52, 0.08), Naturel: T(0.05, 0.07, 0.17, 0.02), 'Naturel (jute)': T(0.2, 0.3, 0.5, 0.05), 'Naturel (kraft brut)': T(0.3, 0.42, 0.68, 0.18),
  Gris: T(0, 0, 0, 0.45), 'Gris moyen': T(0, 0, 0, 0.5), Argent: T(0, 0, 0, 0.28), Noir: T(0, 0, 0, 0.92), Marron: T(0.35, 0.65, 0.8, 0.45), Beige: T(0.08, 0.13, 0.27, 0.03),
  Jaune: T(0, 0.12, 0.9, 0), Orange: T(0, 0.6, 0.95, 0), Rouge: T(0.05, 1, 0.9, 0.05), 'Rouge Lips': T(0.1, 1, 0.65, 0.1), Rose: T(0, 0.65, 0.1, 0), Fuchsia: T(0.1, 0.95, 0.1, 0), Violet: T(0.65, 0.85, 0, 0),
  Turquoise: T(0.75, 0.05, 0.25, 0), 'Bleu océan': T(0.85, 0.35, 0.15, 0.05), Bleu: T(0.95, 0.65, 0, 0.05), 'Bleu royal': T(1, 0.75, 0, 0.02), Marine: T(1, 0.85, 0.3, 0.4), 'Bleu Marine': T(1, 0.85, 0.3, 0.4),
  Vert: T(0.8, 0.1, 0.95, 0.05), 'Vert anglais': T(0.9, 0.35, 0.85, 0.4), Anis: T(0.35, 0, 0.95, 0), 'Vert Anis': T(0.35, 0, 0.95, 0)
}
const clair = q => q.v[0] * 0.3 + q.v[1] * 0.45 + q.v[2] * 0.1 + q.v[3] < 0.3
const KRAFT = ['Brun', 'Blanc'], UNE = '1 couleur', DEUX = '2 couleurs', QUADRI = 'Quadrichromie'
const SERI1 = 'Sérigraphie 1 couleur', SERI = 'Sérigraphie (4 couleurs maximum)', NUM = 'Impression numérique', TRANS = 'Transfert'
const kraft = { type: 'papier', couleurs: KRAFT, techniques: [UNE, DEUX, QUADRI], rectoSeul: [QUADRI] }
// tailles : [largeur, profondeur, hauteur, précision]
export const SACS = [
  { id: 'kraft-plates', nom: 'Sac kraft poignées plates', ...kraft, poignees: 'plates', tailles: [[180, 80, 220], [220, 100, 280], [220, 100, 360], [260, 140, 320], [320, 140, 420], [400, 160, 450], [450, 170, 480]], depart: 4 },
  { id: 'kraft-torsadees', nom: 'Sac kraft poignées torsadées', ...kraft, poignees: 'torsadées', tailles: [[180, 80, 240], [240, 100, 320], [280, 120, 360], [320, 140, 420], [360, 140, 400], [450, 170, 480], [550, 150, 490], [360, 330, 320, 'fond extra large']], depart: 3 },
  { id: 'kraft-couleur', nom: 'Sac kraft coloré', type: 'papier', poignees: 'torsadées', couleurs: ['Rouge', 'Gris', 'Jaune', 'Bleu océan', 'Fuchsia', 'Orange', 'Anis', 'Noir', 'Marron'], techniques: [], tailles: [[180, 80, 220], [230, 120, 300], [350, 140, 400]], depart: 1 },
  { id: 'traiteur', nom: 'Sac traiteur kraft', ...kraft, poignees: 'plates', tailles: [[260, 170, 250], [320, 220, 240]] },
  { id: 'bouteille', nom: 'Sac bouteille kraft', ...kraft, couleurs: ['Brun vergé', 'Blanc'], poignees: 'torsadées', tailles: [[160, 80, 395]] },
  { id: 'luxe', nom: 'Sac luxe pelliculé brillant', type: 'papier', poignees: 'cordelettes', couleurs: ['Blanc', 'Noir', 'Rouge', 'Bleu Marine'], techniques: [SERI1, 'Marquage à chaud'], tailles: [[140, 70, 140], [160, 80, 250], [220, 100, 270], [320, 100, 270], [320, 130, 400], [380, 130, 310], [420, 130, 370], [540, 140, 440]], depart: 2 },
  { id: 'luxe-brut', nom: 'Sac luxe naturel brut', type: 'papier', poignees: 'cordelettes', couleurs: ['Naturel (kraft brut)', 'Noir'], techniques: [], tailles: [[220, 100, 275, 'rabat 5 cm'], [320, 100, 275, 'rabat 5 cm'], [420, 130, 370, 'rabat 6 cm'], [540, 140, 445, 'rabat 6 cm']] },
  { id: 'coton', nom: 'Tote bag coton 130 g', type: 'reutilisable', anses: [650, 25], zone: [280, 280], couleurs: ['Naturel', 'Blanc', 'Rouge', 'Rose', 'Orange', 'Turquoise', 'Bleu royal', 'Marine', 'Vert', 'Noir', 'Gris moyen'], techniques: [SERI, NUM, TRANS], numerique: ['Naturel', 'Blanc'], tailles: [[380, 0, 420]] },
  { id: 'coton-soufflets', nom: 'Tote bag coton 150 g à soufflets', type: 'reutilisable', anses: [650, 25], zone: [280, 280], couleurs: ['Naturel', 'Marine', 'Noir'], techniques: [SERI, NUM, TRANS], numerique: ['Naturel'], tailles: [[380, 100, 420]] },
  { id: 'coton-tricolore', nom: 'Tote bag coton 180 g anses tricolores', type: 'reutilisable', anses: [650, 30], tricolore: true, zone: [280, 280], couleurs: ['Naturel', 'Blanc', 'Bleu royal'], techniques: [SERI, NUM, TRANS, 'Broderie'], numerique: ['Naturel', 'Blanc'], tailles: [[450, 120, 350]] },
  { id: 'non-tisse', nom: 'Tote bag non tissé 80 g', type: 'reutilisable', anses: [600, 25], zone: [280, 280], couleurs: ['Blanc', 'Rouge', 'Rose', 'Violet', 'Jaune', 'Orange', 'Turquoise', 'Bleu royal', 'Marine', 'Beige', 'Vert', 'Noir', 'Gris moyen'], techniques: [SERI1, TRANS], tailles: [[380, 0, 420]] },
  { id: 'non-tisse-grand', nom: 'Sac non tissé grand format', type: 'reutilisable', anses: [600, 30], zone: [280, 280], couleurs: ['Blanc', 'Rouge', 'Rose', 'Jaune', 'Orange', 'Turquoise', 'Bleu royal', 'Marine', 'Vert', 'Vert anglais', 'Noir', 'Gris moyen'], techniques: [SERI1, TRANS], tailles: [[500, 150, 400]] },
  { id: 'jute', nom: 'Sac shopping jute', type: 'reutilisable', anses: [400, 20], rondes: true, couleurs: ['Naturel (jute)'], techniques: [SERI1, TRANS], tailles: [[360, 200, 270, '', [280, 170]], [430, 190, 330, '', [280, 240]]] },
  { id: 'polypro', nom: 'Sac polypro tissé mat', type: 'reutilisable', couleurs: ['Blanc', 'Marron', 'Noir', 'Argent', 'Orange', 'Rouge Lips', 'Rouge', 'Fuchsia', 'Bleu', 'Vert Anis'], techniques: [UNE, DEUX], tailles: [[360, 200, 270], [450, 180, 350]] },
  { id: 'isotherme-jute', nom: 'Sac isotherme jute, poche coton', type: 'reutilisable', anses: [690, 35], anseClaire: true, zone: [180, 200], poche: true, couleurs: ['Naturel (jute)'], techniques: [SERI, NUM, TRANS], recto: true, tailles: [[320, 170, 390]] },
  { id: 'isotherme-zip', nom: 'Sac isotherme à zip', type: 'reutilisable', couleurs: ['Blanc', 'Marron', 'Noir', 'Rouge Lips', 'Rouge', 'Bleu'], techniques: [UNE], recto: true, tailles: [[360, 200, 300]] },
  { id: 'isotherme-velcro', nom: 'Sac isotherme à Velcro', type: 'reutilisable', couleurs: ['Blanc', 'Noir', 'Rouge'], techniques: [UNE], recto: true, tailles: [[400, 200, 300]] }
]
const cm = v => (v / 10).toLocaleString('fr-FR')
export const nomTaille = t => `L ${cm(t[0])} × ${t[1] ? `P ${cm(t[1])} × ` : ''}H ${cm(t[2])} cm${t[3] ? ` (${t[3]})` : ''}`
export const techniquesDe = (m, couleur) => m.techniques.filter(t => t !== NUM || !m.numerique || m.numerique.includes(couleur))
export const rectoSeul = (m, technique) => !!m.recto || !!m.rectoSeul?.includes(technique)

export function patron (m, taille = m.tailles[0], couleur = m.couleurs[0], { cotes = true } = {}) {
  const [L, P, H, , z] = taille, zone = z || m.zone, q = TEINTES[couleur], bord = clair(q) ? T(0, 0, 0, 0.4) : T(0, 0, 0, 0.08), l = mm(L), h = mm(H)
  let e
  if (m.type === 'papier') {
    const g = gabaritSac({ L, P, H, poignees: m.poignees === 'cordelettes' ? 'aucune' : m.poignees, couleur: q }); e = g.enfants
    visiter(e, n => { if (/^Pli/.test(n.nom)) n.contour = bord; if (n.nom === 'Face du sac') { n.contour = bord; n.ep = mm(0.4) } if (n.nom === 'Poignée' && clair(q)) { if (n.fond) { n.contour = bord; n.ep = mm(0.4) } else n.contour = couleur === 'Blanc' ? T(0, 0, 0, 0.18) : q } })
    if (m.poignees === 'cordelettes') { const c = constructeur(), a = l * 0.33, b = l * 0.67, k = Math.max(mm(110), h * 0.45); c.M(a, mm(12)); c.C(a, -k * 1.33, b, -k * 1.33, b, mm(12)); e.unshift(chemin(c.subs, { nom: 'Cordelette', contour: couleur === 'Blanc' ? T(0, 0, 0, 0.18) : q, ep: mm(5), bout: 1 })) }
  } else {
    e = []
    // anses : longueur et largeur réelles si connues ; leur écartement est indicatif
    const [lon, lar] = m.anses || [380, 25], a = l * 0.3, b = l * 0.7, w = mm(lar), haut = Math.max(mm(70), (mm(lon) - (b - a)) / 2)
    const ruban = (d, ep, k, nom = 'Anse') => { const c = constructeur(), r = Math.min(haut * 0.7, (b - a) / 2), t = 0.45; c.M(a + d, mm(20)); c.L(a + d, -haut + r); c.C(a + d, -haut + r * t + d, a + r * t + d, -haut + d, a + r, -haut + d); c.L(b - r, -haut + d); c.C(b - r * t - d, -haut + d, b - d, -haut + r * t + d, b - d, -haut + r); c.L(b - d, mm(20)); return chemin(c.subs, { nom, contour: k, ep, bout: m.rondes ? 1 : 0 }) }
    const teinte = m.anseClaire ? TEINTES.Naturel : q
    if (m.tricolore) e.push(ruban(-w / 3, w / 3, TEINTES['Bleu royal']), ruban(0, w / 3, TEINTES.Blanc), ruban(w / 3, w / 3, TEINTES.Rouge))
    else { if (clair(teinte)) e.push(ruban(0, w + mm(1), bord, 'Bord de l\'anse')); e.push(ruban(0, w, teinte)) }
    e.push(chemin(rectangle(0, 0, l, h), { nom: 'Face du sac', fond: q, contour: bord, ep: mm(0.4) }), chemin([polygone([[0, mm(25)], [l, mm(25)]], false)], { nom: 'Ourlet', contour: bord, ep: mm(0.3), tirets: [mm(3), mm(2)] }))
    if (zone) {
      const [zl, zh] = zone.map(mm), x = (l - zl) / 2, y = m.poche ? h - zh - mm(25) : Math.min((h - zh) / 2 + mm(8), h - zh - mm(12))
      e.push(chemin(rectangle(x, y, zl, zh), { nom: 'Zone de marquage', fond: m.poche ? TEINTES.Naturel : null, contour: m.poche ? T(0, 0, 0, 0.4) : bord, ep: mm(0.5), tirets: [mm(4), mm(3)] }))
      if (cotes) e.push(texte(`Zone de marquage ${zone[0]} × ${zone[1]} mm`, l / 2, y + zh + mm(10), { nom: 'Zone', police: TEXTE, corps: mm(8), aligne: 'centre', fond: clair(q) ? T(0, 0, 0, 0.6) : T(0, 0, 0, 0.05) }))
    }
    const corps = mm(Math.max(L, H) / 55), d = corps * 3.5
    if (cotes) e.push(cote([0, 0], [0, h], { decal: d, corps, libelle: H + ' mm' }), cote([0, h], [l, h], { decal: d, corps, libelle: L + ' mm' }))
  }
  if (!cotes) e = e.filter(n => !n.cote && n.nom !== 'Non imprimable')
  return groupe(e, { nom: `${m.nom} ${nomTaille(taille)}` })
}
export const ficheBat = (m, taille, couleur, technique) => ({
  produit: `${m.nom}\nCouleur : ${couleur}`, dimension: nomTaille(taille), technique: (technique || '').replace(/ \(.*\)$/, ''),
  remarques: m.anses ? `Anses ${m.rondes ? 'rondes ' : ''}${cm(m.anses[0])} × ${cm(m.anses[1])} cm` : ''
})

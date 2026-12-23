// Le métier : cotes, gabarits, planche de BAT, contrôle avant impression.
import { mm, enMm, polygone, rectangle, ellipse, union, VIDE, estVide, constructeur, facteur, gonfler, boiteSubs } from './geo.mjs'
import { chemin, groupe, texte, visiter, boites, boite, transformer, cloner, couleursDe, nouveauCalque, nouvellePage } from './modele.mjs'
import { NOIR, BLANC, DECOUPE, enRvb, cle, nomCouleur, enCmjn, estBlanc, ENCRE_BLANCHE } from './couleur.mjs'

const T = (c, m, j, n) => ({ t: 'cmjn', v: [c, m, j, n] })
const GRIS = T(0, 0, 0, 0.6), COTE = T(0.35, 0.3, 0, 0.1)
const nb = v => (Math.round(v * 10) / 10).toLocaleString('fr-FR')
export const TEXTE = 'Atelier Sans', TEXTE_GRAS = 'Atelier Sans Gras'

// Ligne de cote entre deux points, avec flèches et longueur en mm
export function cote (a, b, { decal = 0, libelle, corps = 9, couleur = COTE, texteCouleur = NOIR, echelle = 1, dessus = false } = {}) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], v = [-u[1], u[0]]
  const A = [a[0] + v[0] * decal, a[1] + v[1] * decal], B = [b[0] + v[0] * decal, b[1] + v[1] * decal]
  const f = Math.min(corps * 0.6, l / 3), ep = Math.max(0.25, corps * 0.05)
  const pointe = (p, s) => chemin([polygone([p, [p[0] + u[0] * f * s + v[0] * f * 0.35, p[1] + u[1] * f * s + v[1] * f * 0.35], [p[0] + u[0] * f * s - v[0] * f * 0.35, p[1] + u[1] * f * s - v[1] * f * 0.35]])], { nom: 'Flèche', fond: couleur })
  const e = [chemin([polygone([A, B], false)], { nom: 'Ligne de cote', contour: couleur, ep }), pointe(A, 1), pointe(B, -1)]
  if (decal) for (const [p, q] of [[a, A], [b, B]]) e.push(chemin([polygone([p, [q[0] + v[0] * Math.sign(decal) * 2, q[1] + v[1] * Math.sign(decal) * 2]], false)], { nom: 'Rappel', contour: couleur, ep: ep * 0.6 }))
  let ang = Math.atan2(u[1], u[0])
  if (ang > Math.PI / 2 + 0.01 || ang <= -Math.PI / 2 + 0.01) ang += Math.PI
  const co = Math.cos(ang), si = Math.sin(ang), h = dessus ? -corps * 0.35 : corps * 1.05
  const cx = (A[0] + B[0]) / 2 - si * h, cy = (A[1] + B[1]) / 2 + co * h
  const t = texte(libelle || nb(enMm(l) / echelle) + ' mm', 0, 0, { nom: 'Longueur', police: TEXTE, corps, aligne: 'centre', fond: texteCouleur })
  t.m = [co, si, -si, co, cx, cy]
  e.push(t)
  return groupe(e, { nom: 'Cote ' + t.texte, cote: { a, b, decal } })
}

// Sac papier à plat, vu de face : L largeur, P profondeur (soufflet), H hauteur, en mm
export function gabaritSac ({ L = 320, P = 220, H = 360, poignees = 'plates', couleur = T(0.22, 0.33, 0.52, 0.06) }) {
  const l = mm(L), h = mm(H), e = [], corps = mm(Math.max(L, H) / 55), trait = { contour: BLANC, ep: mm(0.35) }
  const hp = mm(Math.min(53, H * 0.15)), larg = mm(Math.min(18, L * 0.06)), ecart = l * 0.366
  const x1 = l / 2 - ecart / 2 - larg, x2 = l / 2 + ecart / 2
  if (poignees === 'plates') e.push(chemin([polygone([[x1, 0], [x1, -hp], [x2 + larg, -hp], [x2 + larg, 0], [x2, 0], [x2, -hp + larg], [x1 + larg, -hp + larg], [x1 + larg, 0]])], { nom: 'Poignée', fond: couleur }))
  else if (poignees === 'torsadées') { const c = constructeur(); c.M(x1 + larg / 2, 0); c.C(x1 + larg / 2, -hp * 1.3, x2 + larg / 2, -hp * 1.3, x2 + larg / 2, 0); e.push(chemin(c.subs, { nom: 'Poignée', contour: couleur, ep: mm(4), bout: 1 })) }
  e.push(chemin(rectangle(0, 0, l, h), { nom: 'Face du sac', fond: couleur }))
  const demi = mm(P / 2)
  if (P > 0) {
    if (demi < l / 2) for (const x of [demi, l - demi]) e.push(chemin([polygone([[x, 0], [x, h]], false)], { nom: 'Pli du soufflet', ...trait }))
    if (mm(P) < h) e.push(chemin([polygone([[0, h - mm(P)], [l, h - mm(P)]], false)], { nom: 'Pli du fond', ...trait }))
  }
  if (poignees === 'plates') for (const x of [x1, x2]) {
    const hz = Math.min(mm(80), h * 0.25)
    e.push(chemin(rectangle(x, 0, larg, hz), { nom: 'Zone non imprimable', fond: T(0.05, 0.3, 0.12, 0.1), contour: BLANC, ep: mm(0.3) }))
    const t = texte('Surépaisseur des poignées\nNon imprimable', 0, 0, { nom: 'Non imprimable', police: TEXTE, corps: Math.min(corps * 0.6, larg * 0.26) })
    t.m = [0, -1, 1, 0, x + larg * 0.42, hz * 0.92]
    e.push(t)
  }
  const d = corps * 1.6
  e.push(cote([0, 0], [0, h], { decal: d * 2.2, corps, libelle: H + ' mm' }))
  if (P > 0 && mm(P) < h) e.push(cote([0, h - mm(P)], [0, h], { decal: d * 0.6, corps: corps * 0.7, libelle: `Soufflet de fond ${P} mm`, texteCouleur: GRIS }))
  if (P > 0 && demi < l / 2) { e.push(cote([0, h], [demi, h], { decal: d * 0.6, corps: corps * 0.7, libelle: `Soufflet de ${P / 2} mm`, texteCouleur: GRIS })); e.push(cote([l - demi, h], [l, h], { decal: d * 0.6, corps: corps * 0.7, libelle: `Soufflet de ${P / 2} mm`, texteCouleur: GRIS })) }
  e.push(cote([0, h], [l, h], { decal: d * 2.2, corps, libelle: L + ' mm' }))
  return groupe(e, { nom: `Sac ${L} × ${P} × ${H} mm` })
}
// T-shirt à plat, vu de face, largeur de poitrine en mm
export function gabaritTshirt ({ L = 520, couleur = T(0, 0, 0, 0.08) }) {
  const u = mm(L) / 100, c = constructeur(), P = (x, y) => [x * u, y * u]
  c.M(...P(36, 0)); c.C(...P(42, 9), ...P(58, 9), ...P(64, 0)); c.L(...P(77, 4)); c.C(...P(88, 9), ...P(98, 20), ...P(112, 38)); c.L(...P(96, 50)); c.L(...P(85, 38)); c.C(...P(84, 70), ...P(86, 110), ...P(86, 138)); c.L(...P(14, 138))
  c.C(...P(14, 110), ...P(16, 70), ...P(15, 38)); c.L(...P(4, 50)); c.L(...P(-12, 38)); c.C(...P(2, 20), ...P(12, 9), ...P(23, 4)); c.Z()
  const d = constructeur(); d.M(...P(34, 0.7)); d.C(...P(41, 13), ...P(59, 13), ...P(66, 0.7))
  const g = T(0, 0, 0, 0.45)
  return groupe([chemin(c.subs, { nom: 'T-shirt', fond: couleur, contour: g, ep: u * 0.35, joint: 1 }), chemin(d.subs, { nom: 'Encolure', contour: g, ep: u * 0.3 })], { nom: 'T-shirt' })
}

const ECHELLES = [[5, 1], [4, 1], [3, 1], [2, 1], [1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [1, 8], [1, 10], [1, 15], [1, 20], [1, 25], [1, 50], [1, 100]]
export const dateFr = (d = new Date()) => d.toLocaleDateString('fr-FR')
// Le support (sac, t-shirt…) est-il coloré ? Alors le blanc doit être imprimé.
export function supportColore (page) {
  let aire = 0, q = null
  for (const c of page.calques) if (c.role === 'produit' && c.visible !== false) visiter(c.enfants, n => {
    if (n.type !== 'chemin' || n.visible === false || !n.fond || n.fond.t === 'deg') return
    const b = boiteSubs(n.subs), a = estVide(b) ? 0 : (b[2] - b[0]) * (b[3] - b[1]); if (a > aire) { aire = a; q = n.fond }
  })
  return !!q && enCmjn(q).reduce((a, v) => a + v, 0) > 0.15
}
// Page prête à imprimer : sur un support coloré, le blanc devient une encre
export function blancEnEncre (page) {
  if (!supportColore(page)) return page
  const v = n => ({ ...n, ...(n.enfants ? { enfants: n.enfants.map(v) } : {}), ...(estBlanc(n.fond) ? { fond: ENCRE_BLANCHE } : {}), ...(estBlanc(n.contour) ? { contour: ENCRE_BLANCHE } : {}) })
  return { ...page, calques: page.calques.map(c => c.role === 'impression' ? { ...c, enfants: c.enfants.map(v) } : c) }
}
// Encres vraiment utilisées dans la partie imprimée
export function encres (page) {
  const vus = new Map(), colore = supportColore(page)
  for (const c of page.calques) {
    if (c.visible === false || c.role === 'produit' || c.role === 'decoupe') continue
    for (let q of couleursDe(c.enfants)) { if (colore && c.role === 'impression' && estBlanc(q)) q = { ...ENCRE_BLANCHE, alt: [0, 0, 0, 0], rvb: [1, 1, 1] }; const k = q.t === 'ton' ? 'ton ' + q.nom : cle(q); if (!vus.has(k)) vus.set(k, q.t === 'ton' ? { ...q, teinte: 1 } : q) }
    visiter(c.enfants, n => { if (n.type === 'image' && n.visible !== false) vus.set('photo', null) })
  }
  return [...vus].filter(([k, c]) => !c || c.t === 'ton' || nomCouleur(c) !== 'Blanc').map(([k, c]) => ({ nom: c ? (c.nom === 'Blanc' ? 'Blanc de soutien' : nomCouleur(c)) : 'Quadrichromie (image)', couleur: c }))
}
export function boitePage (page, boiteTexte, roles) {
  return page.calques.filter(c => c.visible !== false && (!roles || roles.includes(c.role))).reduce((b, c) => { const q = boites(c.enfants, boiteTexte, true); return estVide(q) ? b : union(b, q) }, VIDE)
}
// outils : { boiteTexte(n), largeur(texte, police, corps) }
export function planche (doc, page, bat, societe, outils, { format = 'A4', cotes = true, nbPages = 1 } = {}) {
  const produit = page.calques.some(c => c.role === 'produit' && c.visible !== false && c.enfants.length)
  const fini = [0, 0, page.largeur, page.hauteur]
  let zone = fini
  if (produit) { const b = boitePage(page, outils.boiteTexte, ['produit', 'impression', 'decoupe', 'blanc']); if (!estVide(b)) zone = b }
  const zl = zone[2] - zone[0], zh = zone[3] - zone[1]
  let L, H, e
  const F = { A4: [297, 210], A3: [420, 297] }[format]
  const place = u => ({ g: 10 * u, d: 66 * u, h: 10 * u, b: 20 * u, c: cotes ? 13 * u : 2 * u })
  let u
  if (F) {
    [L, H] = F.map(mm); u = H / 210
    const p = place(u), f = Math.min((L - p.g - p.d - p.c) / zl, (H - p.h - p.b - p.c) / zh)
    const q = ECHELLES.find(([a, b]) => a / b <= f * 1.001) || [1, Math.ceil(1 / f)]
    e = { v: q[0] / q[1], nom: q[0] + '/' + q[1] }
  } else {
    // taille réelle : la feuille s'agrandit autour de l'objet
    u = Math.max(mm(1), zh / 150, zl / 230)
    const p = place(u)
    L = zl + p.g + p.d + p.c; H = Math.max(210 * u, zh + p.h + p.b + p.c); e = { v: 1, nom: '1/1' }
  }
  const p = place(u), n = []
  const aireL = L - p.g - p.d - p.c, aireH = H - p.h - p.b - p.c
  const ox = p.g + p.c + (aireL - zl * e.v) / 2 - zone[0] * e.v, oy = p.h + (aireH - zh * e.v) / 2 - zone[1] * e.v
  const m = [e.v, 0, 0, e.v, ox, oy]
  // l'ouvrage
  const contenu = page.calques.filter(c => c.visible !== false && c.role !== 'blanc').map(c => groupe(c.enfants.map(x => transformer(cloner(x), m)), { nom: c.nom }))
  const X = ox, Y = oy, W = page.largeur * e.v, Z = page.hauteur * e.v
  const ouvrage = groupe(contenu, { nom: 'Ouvrage' })
  if (!produit) {
    ouvrage.clip = { subs: rectangle(X, Y, W, Z), pairImpair: false }
    n.push(ouvrage, chemin(rectangle(X, Y, W, Z), { nom: 'Format fini', contour: GRIS, ep: 0.35 }))
    if (cotes) n.push(cote([X, Y], [X, Y + Z], { decal: 5 * u, corps: 3.2 * u, libelle: nb(enMm(page.hauteur)) + ' mm', dessus: true }), cote([X, Y + Z], [X + W, Y + Z], { decal: 5 * u, corps: 3.2 * u, libelle: nb(enMm(page.largeur)) + ' mm' }))
  } else n.push(ouvrage)
  // colonne d'informations
  const cx = L - p.d + 4 * u, cl = p.d - 10 * u, bandeau = societe.couleur || { t: 'rvb', v: [1, 0.733, 0.494] }
  const [r, g, b] = enRvb(bandeau), clair = r * 0.3 + g * 0.59 + b * 0.11 > 0.62, enc = clair ? T(0, 0, 0, 0.9) : BLANC
  const ecrit = (t, x, y, corps, o = {}) => { const q = texte(t, x, y, { nom: t.slice(0, 30), police: TEXTE, corps, interligne: 1.18, ...o }); n.push(q); return q }
  const couper = (t, police, corps, max) => t.split('\n').flatMap(l => { const r = []; let c = ''; for (const w of l.split(' ')) { const s = c ? c + ' ' + w : w; if (c && outils.largeur(s, police, corps) > max) { r.push(c); c = w } else c = s } r.push(c); return r })
  let y = 20 * u
  ecrit('BAT N° ', cx, y, 11 * u)
  ecrit(String(bat.numero || 1), cx + outils.largeur('BAT N° ', TEXTE, 11 * u), y, 11 * u, { fond: T(0.2, 1, 1, 0.15) })
  if (nbPages > 1) ecrit(page.nom, cx + cl, y, 4 * u, { aligne: 'droite', fond: GRIS })
  y += 6 * u
  const marq = produit ? boitePage(page, outils.boiteTexte, ['impression']) : VIDE
  const lignes = [
    bat.client, bat.reference && 'Référence : ' + bat.reference, 'Date : ' + (bat.date || dateFr()), bat.produit,
    'Dimensions : ' + (bat.dimension || `${nb(enMm(page.largeur))} × ${nb(enMm(page.hauteur))} mm`),
    !estVide(marq) && `Marquage : ${nb(enMm(marq[2] - marq[0]))} × ${nb(enMm(marq[3] - marq[1]))} mm`,
    bat.technique && 'Technique : ' + bat.technique, bat.quantite && 'Quantité : ' + bat.quantite,
    'Taille du BAT : ' + e.nom + (e.v > 1 ? ' (agrandi)' : ''), bat.livraison && 'Livraison : ' + bat.livraison, bat.remarques
  ].filter(Boolean)
  const co = encres(page), basSignature = H - (6 + 4 * (societe.adresse || '').split('\n').length) * u - 4 * u
  const hSign = 27 * u, hCoul = co.length ? (6 + 5 * Math.ceil(Math.min(co.length, 8) / (co.length > 4 ? 2 : 1))) * u : 0
  const dispo = basSignature - hSign - hCoul - 3 * u - y
  let corps = 3.7 * u, bl
  for (;;) {
    bl = lignes.map((t, i) => couper(t, TEXTE_GRAS, corps * (i || !bat.client ? 1 : 1.15), cl - 4 * u))
    const tot = bl.reduce((a, l) => a + l.length * corps * 1.18 + corps * 1.35, 0)
    if (tot <= dispo || corps < 1.9 * u) break
    corps *= 0.94
  }
  bl.forEach((l, i) => {
    const h = l.length * corps * 1.18 + corps * 0.75
    n.push(chemin(rectangle(cx, y, cl, h), { nom: 'Bandeau', fond: bandeau }))
    ecrit(l.join('\n'), cx + 2 * u, y + corps * 1.18, corps * (i || !bat.client ? 1 : 1.15), { police: TEXTE_GRAS, fond: enc })
    y += h + corps * 0.6
  })
  if (co.length) {
    y = basSignature - hSign - hCoul
    ecrit('Couleurs', cx, y + 2 * u, 3 * u, { police: TEXTE_GRAS })
    co.slice(0, 8).forEach((c, i) => {
      const deux = co.length > 4, x = cx + (deux && i % 2 ? cl / 2 : 0), yy = y + 4 * u + (deux ? i >> 1 : i) * 5 * u
      if (c.couleur) n.push(chemin(rectangle(x, yy, 5 * u, 3.6 * u), { nom: 'Encre', fond: c.couleur, contour: GRIS, ep: 0.2 }))
      else ['C', 'M', 'J', 'N'].forEach((_, k) => n.push(chemin(rectangle(x + k * 1.25 * u, yy, 1.25 * u, 3.6 * u), { fond: T(...[0, 1, 2, 3].map(z => +(z === k))) })))
      ecrit(c.nom, x + 6.2 * u, yy + 2.8 * u, (deux ? 2 : 2.7) * u)
    })
  }
  y = basSignature - hSign
  n.push(chemin(rectangle(cx, y, cl, hSign - 2 * u), { nom: 'Signature', fond: BLANC, contour: GRIS, ep: 0.5 }))
  ecrit('Bon pour accord, date et signature :', cx + 1.5 * u, y + 3.4 * u, 2.5 * u, { fond: GRIS })
  if (societe.nom || societe.adresse) ecrit([societe.nom, societe.adresse].filter(Boolean).join('\n'), cx + cl / 2, basSignature + 3 * u, 3 * u, { aligne: 'centre' })
  const av = couper(societe.avertissement || '', TEXTE, 3.4 * u, L - p.d - 20 * u)
  if (av[0]) ecrit(av.join('\n'), p.g, H - (av.length * 4 + 3) * u, 3.4 * u, { fond: T(0, 1, 0.85, 0) })
  const pg = nouvellePage('BAT ' + page.nom, L, H)
  pg.calques = [{ ...nouveauCalque('BAT'), enfants: n }]
  return { page: pg, echelle: e.nom }
}
export const AVERTISSEMENT = 'ATTENTION : La signature de ce « Bon à tirer » engage votre responsabilité sur le produit qui sera fabriqué : textes, disposition et répartition des couleurs.'

// ---------- contrôle avant impression ----------
export function controler (doc, { boiteTexte, manquants = [] }) {
  const r = [], dire = (niveau, titre, detail, ids = [], page) => r.push({ niveau, titre, detail, ids, page })
  doc.pages.forEach((page, ip) => {
    const ou = doc.pages.length > 1 ? ` (${page.nom})` : '', fp = doc.fondPerdu || 0
    const L = page.largeur, H = page.hauteur, imp = page.calques.filter(c => c.visible !== false && c.role === 'impression')
    const bas = [], moyen = [], rvb = [], fins = [], petits = [], bord = [], dehors = [], pres = [], charge = []
    let vide = true, photos = []
    const colore = supportColore(page), reperes = { pli: [], non: [], zone: null, face: null }, surPli = [], surNon = [], horsZone = [], horsSac = []
    for (const c of page.calques) if (c.role === 'produit' && c.visible !== false) visiter(c.enfants, n => { if (n.type !== 'chemin') return; const b = boiteSubs(n.subs); if (/^Pli/.test(n.nom)) reperes.pli.push(b); else if (n.nom === 'Zone non imprimable') reperes.non.push(b); else if (n.nom === 'Zone de marquage') reperes.zone = b; else if (n.nom === 'Face du sac') reperes.face = b })
    const J = 0.5, croise = (a, b) => a[0] < b[2] - J && a[2] > b[0] + J && a[1] < b[3] - J && a[3] > b[1] + J, sort = (a, b) => a[0] < b[0] - J || a[1] < b[1] - J || a[2] > b[2] + J || a[3] > b[3] + J
    const traverse = (a, l) => l[2] - l[0] < 1 ? a[0] < l[0] - J && a[2] > l[0] + J && a[1] < l[3] && a[3] > l[1] : a[1] < l[1] - J && a[3] > l[1] + J && a[0] < l[2] && a[2] > l[0]
    const dec = page.calques.some(c => c.role === 'decoupe' && c.visible !== false && c.enfants.length)
    const produit = page.calques.some(c => c.role === 'produit' && c.visible !== false && c.enfants.length)
    for (const c of imp) {
      visiter(c.enfants, n => {
        if (n.visible === false) return
        if (n.type !== 'groupe') {
          // chaque morceau du tracé à part : une lettre à côté du pli ne compte pas
          const bs = (n.type === 'chemin' ? n.subs.map(q => boiteSubs([q])) : [boite(n, boiteTexte, true)]).filter(b => !estVide(b))
          if (bs.some(b => reperes.pli.some(l => traverse(b, l)))) surPli.push(n.id)
          if (bs.some(b => reperes.non.some(l => croise(b, l)))) surNon.push(n.id)
          if (reperes.face && bs.some(b => sort(b, reperes.face))) horsSac.push(n.id)
          else if (reperes.zone && bs.some(b => sort(b, reperes.zone))) horsZone.push(n.id)
          if (n.type === 'image' || n.fond?.t === 'deg') photos.push(n.id)
        }
        if (n.type === 'image') {
          vide = false
          const ppp = 72 / Math.max(Math.hypot(n.m[0], n.m[1]), Math.hypot(n.m[2], n.m[3]))
          if (ppp < 150) bas.push([n.id, ppp]); else if (ppp < 250) moyen.push([n.id, ppp])
        } else if (n.type !== 'groupe') {
          vide = false
          for (const k of ['fond', 'contour']) {
            const q = n[k]
            if (!q || (k === 'contour' && !(n.ep > 0))) continue
            const l = q.t === 'deg' ? q.etapes.map(e => e.c) : [q]
            if (l.some(z => z.t === 'rvb')) rvb.push(n.id)
            if (l.some(z => enCmjn(z).reduce((a, v) => a + v, 0) > 3.2)) charge.push(n.id)
          }
          if (n.contour && n.ep > 0 && n.ep * (n.type === 'texte' ? facteur(n.m) : 1) < 0.25) fins.push(n.id)
          const corps = n.type === 'texte' ? n.corps * facteur(n.m) : n.origine?.corps
          if (corps && corps < 5) petits.push(n.id)
        }
      })
      // objets de premier niveau par rapport au format
      if (!produit) for (const n of c.enfants) {
        if (n.visible === false) continue
        const b = boite(n, boiteTexte, true)
        if (estVide(b)) continue
        if (b[2] < 0 || b[3] < 0 || b[0] > L || b[1] > H) { dehors.push(n.id); continue }
        const e = 0.3
        const touche = [b[0] <= e && b[0] > -fp + e, b[1] <= e && b[1] > -fp + e, b[2] >= L - e && b[2] < L + fp - e, b[3] >= H - e && b[3] < H + fp - e]
        if (fp > 0 && touche.some(Boolean)) bord.push(n.id)
        const s = mm(3)
        if ((n.type === 'texte' || n.origine) && (b[0] < s || b[1] < s || b[2] > L - s || b[3] > H - s) && L > mm(30)) pres.push(n.id)
      }
    }
    if (vide) dire('attention', 'Rien à imprimer' + ou, 'Aucun objet dans un calque « Impression ».', [], ip)
    const mini = l => Math.round(Math.min(...l.map(q => q[1])))
    if (bas.length) dire('erreur', `Image trop peu détaillée${ou}`, `${mini(bas)} ppp à cette taille : l'impression sera floue. Réduisez l'image, demandez un fichier plus grand, ou vectorisez-la si c'est un logo.`, bas.map(q => q[0]), ip)
    if (moyen.length) dire('attention', `Image un peu juste${ou}`, `${mini(moyen)} ppp. L'idéal est 300 ppp pour du papier ; 150 à 200 suffisent souvent en textile.`, moyen.map(q => q[0]), ip)
    if (!produit) {
      if (!fp && !dec && imp.some(c => c.enfants.some(n => { const b = boite(n, boiteTexte, true); return n.visible !== false && !estVide(b) && (b[0] <= 0.3 || b[1] <= 0.3 || b[2] >= L - 0.3 || b[3] >= H - 0.3) }))) dire('erreur', 'Pas de fond perdu' + ou, 'Un objet touche le bord. Ajoutez en général 3 mm de fond perdu et prolongez le fond, sinon un liseré blanc peut apparaître à la coupe.', [], ip)
      if (bord.length) dire('erreur', 'Le fond ne va pas jusqu\'au fond perdu' + ou, `Cet objet s'arrête au bord du format. Prolongez-le de ${nb(enMm(fp))} mm.`, bord, ip)
      if (pres.length) dire('attention', 'Texte près du bord' + ou, 'Moins de 3 mm du bord : il risque d\'être coupé.', pres, ip)
      if (dehors.length) dire('attention', 'Objet hors du format' + ou, 'Il ne sera pas imprimé.', dehors, ip)
    }
    if (surNon.length) dire('erreur', 'Sur une zone non imprimable' + ou, 'Le visuel touche la surépaisseur des poignées. Déplacez-le ou réduisez-le.', surNon, ip)
    if (horsSac.length) dire('erreur', 'Le visuel dépasse du sac' + ou, 'La partie qui dépasse ne sera pas imprimée.', horsSac, ip)
    if (horsZone.length) dire('attention', 'Hors de la zone de marquage' + ou, `Le visuel dépasse la zone de ${nb(enMm(reperes.zone[2] - reperes.zone[0]))} × ${nb(enMm(reperes.zone[3] - reperes.zone[1]))} mm.`, horsZone, ip)
    if (surPli.length) dire('attention', 'Le visuel passe sur un pli' + ou, 'L\'impression peut être déformée ou cachée à cet endroit. Réduisez ou déplacez le visuel, ou voyez avec votre fabricant.', surPli, ip)
    if (colore && photos.length && !page.calques.some(c => c.role === 'blanc' && c.visible !== false && c.enfants.length)) dire('attention', 'Image sur un support coloré' + ou, 'Le blanc d\'une image ou d\'un dégradé n\'est pas imprimé : la couleur du support apparaîtra. Vectorisez le logo, ou créez un blanc de soutien (menu Objet).', photos, ip)
    if (rvb.length) dire('attention', `${rvb.length} objet${rvb.length > 1 ? 's' : ''} en RVB${ou}`, 'Les couleurs seront converties en CMJN à l\'export. Convertissez-les maintenant pour voir et ajuster le résultat.', rvb, ip)
    if (fins.length) dire('attention', 'Traits très fins' + ou, 'Moins de 0,25 pt : ils peuvent disparaître à l\'impression.', fins, ip)
    if (petits.length) dire('attention', 'Texte très petit' + ou, 'Moins de 5 pt : difficile à lire, surtout en réserve ou en textile.', petits, ip)
    if (charge.length) dire('attention', 'Trop d\'encre' + ou, 'Plus de 320 % d\'encre cumulée : risque de séchage difficile. Allégez cette couleur.', charge, ip)
    const blancs = []
    if (colore) for (const c of imp) visiter(c.enfants, n => { if (n.visible !== false && (estBlanc(n.fond) || (n.ep > 0 && estBlanc(n.contour)))) blancs.push(n.id) })
    if (blancs.length) dire('info', 'Encre blanche' + ou, 'Le blanc compte comme une couleur à imprimer. Pour laisser voir le support, supprimez les formes blanches.', blancs, ip)
    const enc = encres(page), tons = enc.filter(q => q.couleur?.t === 'ton')
    if (enc.length) dire('info', 'Couleurs' + ou, enc.map(q => q.nom).join(', ') + (tons.length ? `. ${tons.length} ton${tons.length > 1 ? 's' : ''} direct${tons.length > 1 ? 's' : ''}.` : ''), [], ip)
  })
  if (manquants.length) dire('erreur', 'Police absente', manquants.join(', ') + ' : le texte s\'affiche avec une autre police. Installez-la ou choisissez-en une autre.')
  const w = { erreur: 0, attention: 1, info: 2 }
  r.sort((a, b) => w[a.niveau] - w[b.niveau])
  if (!r.some(q => q.niveau !== 'info')) r.unshift({ niveau: 'ok', titre: 'Aucun problème trouvé', detail: 'Résolution, fonds perdus, couleurs, traits et textes sont corrects.', ids: [] })
  return r
}
export { DECOUPE }

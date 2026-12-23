// La surface de travail : affichage, zoom, outils.
import { S, h, signaler, abonner, page, noeuds, seul, boiteSel, calqueCourant, selectionner, avant, abandonner, marquer, dire } from './etat.mjs'
import { mm, enMm, ap, inv, mul, echelleAutour, rotationAutour, translation, estVide, union, rectangle, ellipse, etoile, polygone, facteur } from '../commun/geo.mjs'
import { trouver, transformer, boite, boites, chemin, texte } from '../commun/modele.mjs'
import { dessiner, trace2d } from './rendu.mjs'
import { boiteTexte, listerPolices } from './polices.mjs'
import { images, ajouter, copie, toile, ctx2, coup, retirerCouleur, hexa } from './images.mjs'
import { cote } from '../commun/bat.mjs'
import { NOIR } from '../commun/couleur.mjs'

let zone, bas, dessus, cb, cd, L = 0, H = 0, dpr = 1
const essai = document.createElement('canvas').getContext('2d')
let geste = null, espace = false, guides = [], souris = [0, 0], survol = null
export let plume = null // { subs en cours }
export const edition = { texte: null, source: null, lasso: null }
const versDoc = (x, y) => [(x - S.vue.x) / S.vue.z, (y - S.vue.y) / S.vue.z]
const versEcran = (x, y) => [x * S.vue.z + S.vue.x, y * S.vue.z + S.vue.y]

export const OUTILS = [
  ['selection', 'Sélection', 'V', 'Cliquez un objet pour le déplacer, l\'agrandir ou le tourner. Double-clic : entrer dans un groupe ou modifier un texte.'],
  ['points', 'Points', 'A', 'Déplacez les points et les poignées d\'un tracé. Double-clic sur un point : coin ou courbe. Double-clic sur le tracé : ajouter un point.'],
  ['plume', 'Plume', 'P', 'Cliquez pour poser des points, glissez pour courber. Recliquez le premier point pour fermer, Entrée pour finir.'],
  ['texte', 'Texte', 'T', 'Cliquez à l\'endroit où écrire.'],
  ['rectangle', 'Rectangle', 'R', 'Glissez pour dessiner. Maj : carré.'],
  ['ellipse', 'Ellipse', 'O', 'Glissez pour dessiner. Maj : cercle.'],
  ['etoile', 'Étoile, polygone', 'E', 'Glissez depuis le centre. Le nombre de branches se règle en haut.'],
  ['ligne', 'Ligne', 'L', 'Glissez pour tracer. Maj : 45°.'],
  ['cote', 'Cote', 'K', 'Glissez entre deux points pour indiquer une longueur en millimètres.'],
  null,
  ['recadrer', 'Recadrer l\'image', 'C', 'Tracez un cadre sur l\'image : seul l\'intérieur est gardé.'],
  ['baguette', 'Baguette', 'W', 'Cliquez une couleur de l\'image pour la rendre transparente.'],
  ['lasso', 'Lasso', 'Q', 'Entourez une partie de l\'image, puis choisissez en haut de la garder ou de l\'effacer.'],
  ['gomme', 'Gomme', 'G', 'Efface l\'image sous le curseur.'],
  ['pinceau', 'Pinceau', 'B', 'Peint sur l\'image avec la couleur de fond choisie.'],
  ['tampon', 'Tampon', 'S', 'Alt + clic pour choisir la zone à recopier, puis peignez sur le défaut.'],
  null,
  ['main', 'Déplacer la vue', 'H', 'Glissez pour déplacer la page. Raccourci : barre d\'espace.'],
  ['loupe', 'Zoom', 'Z', 'Cliquez pour agrandir, Alt + clic pour réduire.']
]
const PIXELS = ['recadrer', 'baguette', 'lasso', 'gomme', 'pinceau', 'tampon']
export function choisirOutil (o) {
  if (plume) finirPlume()
  S.outil = o; edition.lasso = null; S.points = []
  signaler('outil')
}
export function monter (el) {
  zone = el; bas = h('canvas', { id: 'bas' }); dessus = h('canvas', { id: 'dessus' })
  zone.append(bas, dessus); cb = bas.getContext('2d'); cd = dessus.getContext('2d')
  new ResizeObserver(() => { const r = zone.getBoundingClientRect(), premier = !L; const nl = r.width, nh = r.height; if (L && S.doc) { S.vue.x += (nl - L) / 2; S.vue.y += (nh - H) / 2 } L = nl; H = nh; dpr = window.devicePixelRatio || 1; for (const c of [bas, dessus]) { c.width = L * dpr; c.height = H * dpr } if (premier && S.doc) cadrer(); peindreTout(); peindreDessus() }).observe(zone)
  dessus.addEventListener('pointerdown', enfoncer); dessus.addEventListener('pointermove', bouger); dessus.addEventListener('pointerup', lacher); dessus.addEventListener('pointercancel', lacher)
  dessus.addEventListener('dblclick', double); dessus.addEventListener('pointerleave', () => { survol = null; peindreDessus() })
  zone.addEventListener('wheel', e => {
    e.preventDefault()
    if (e.ctrlKey || e.metaKey) zoomer(Math.exp(-e.deltaY * (e.ctrlKey && Math.abs(e.deltaY) < 50 ? 0.01 : 0.003)), e.offsetX, e.offsetY)
    else { S.vue.x -= e.deltaX; S.vue.y -= e.deltaY; signaler('vue') }
  }, { passive: false })
  abonner(m => { if (m.has('nouveau')) cadrer(); if (['doc', 'vue', 'nouveau', 'page', 'polices'].some(k => m.has(k))) peindreTout(); peindreDessus(); curseur() })
}
export function zoomer (f, x = L / 2, y = H / 2) { const z = Math.max(0.02, Math.min(160, S.vue.z * f)); f = z / S.vue.z; S.vue.x = x - (x - S.vue.x) * f; S.vue.y = y - (y - S.vue.y) * f; S.vue.z = z; signaler('vue') }
export const zoomReel = () => zoomer(96 / 72 / S.vue.z)
export function cadrer (b) {
  if (!L) return
  const p = page()
  if (!b) { b = [-S.doc.fondPerdu, -S.doc.fondPerdu, p.largeur + S.doc.fondPerdu, p.hauteur + S.doc.fondPerdu]; const c = boites(p.calques.filter(q => q.role === 'produit' && q.visible !== false).flatMap(q => q.enfants), boiteTexte); if (!estVide(c)) b = union(b, c) }
  const z = Math.min((L - 70) / (b[2] - b[0]), (H - 70) / (b[3] - b[1]))
  S.vue = { z, x: (L - (b[2] + b[0]) * z) / 2, y: (H - (b[3] + b[1]) * z) / 2 }
  signaler('vue')
}
function peindreTout () {
  if (!S.doc || !L) return
  const p = page(), x = cb, { z } = S.vue, fp = S.doc.fondPerdu
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, bas.width, bas.height)
  x.setTransform(dpr * z, 0, 0, dpr * z, S.vue.x * dpr, S.vue.y * dpr)
  x.save(); x.shadowColor = '#0003'; x.shadowBlur = 14 * dpr; x.shadowOffsetY = 3 * dpr; x.fillStyle = '#fff'; x.fillRect(-fp, -fp, p.largeur + 2 * fp, p.hauteur + 2 * fp); x.restore()
  x.save()
  if (S.apercu) { x.beginPath(); x.rect(0, 0, p.largeur, p.hauteur); x.clip() }
  for (const k of p.calques) if (k.visible !== false && !(S.apercu && k.role !== 'impression' && k.role !== 'produit')) k.enfants.forEach(n => dessiner(x, n))
  x.restore()
  if (!S.apercu) {
    x.lineWidth = 1 / z; x.strokeStyle = '#20242b'; x.strokeRect(0, 0, p.largeur, p.hauteur)
    if (fp) { x.strokeStyle = '#e5484d'; x.strokeRect(-fp, -fp, p.largeur + 2 * fp, p.hauteur + 2 * fp) }
  }
}
const BLEU = '#1f6feb'
function trait (subs, m, c = BLEU, e = 1.5) { cd.save(); cd.setTransform(dpr * S.vue.z, 0, 0, dpr * S.vue.z, S.vue.x * dpr, S.vue.y * dpr); if (m) cd.transform(...m); const p = trace2d(subs); cd.restore(); cd.save(); const t = new Path2D(); t.addPath(p, new DOMMatrix([dpr * S.vue.z, 0, 0, dpr * S.vue.z, S.vue.x * dpr, S.vue.y * dpr])); cd.setTransform(1, 0, 0, 1, 0, 0); cd.strokeStyle = c; cd.lineWidth = e * dpr; cd.stroke(t); cd.restore() }
const poignees = b => { const [a, c] = versEcran(b[0], b[1]), [d, e] = versEcran(b[2], b[3]), mx = (a + d) / 2, my = (c + e) / 2; return { no: [a, c], n: [mx, c], ne: [d, c], e: [d, my], se: [d, e], s: [mx, e], so: [a, e], o: [a, my], rot: [mx, c - 26] } }
export function peindreDessus () {
  if (!S.doc || !L) return
  const x = cd
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, dessus.width, dessus.height); x.setTransform(dpr, 0, 0, dpr, 0, 0)
  const carre = (p, plein, r = 3.5) => { x.fillStyle = plein ? BLEU : '#fff'; x.strokeStyle = BLEU; x.lineWidth = 1.3; x.beginPath(); x.rect(p[0] - r, p[1] - r, 2 * r, 2 * r); x.fill(); x.stroke() }
  const rond = (p, c = '#fff', r = 3.5) => { x.fillStyle = c; x.strokeStyle = BLEU; x.lineWidth = 1.3; x.beginPath(); x.arc(p[0], p[1], r, 0, 7); x.fill(); x.stroke() }
  const sel = noeuds()
  if (survol && S.outil === 'selection' && !geste && !S.sel.includes(survol)) { const t = trouver(page(), survol); if (t?.noeud.type === 'chemin') trait(t.noeud.subs, null, '#1f6feb99'); else if (t) { const b = boite(t.noeud, boiteTexte); if (!estVide(b)) { const q = poignees(b); x.strokeStyle = '#1f6feb99'; x.lineWidth = 1.5; x.strokeRect(q.no[0], q.no[1], q.se[0] - q.no[0], q.se[1] - q.no[1]) } } }
  if (S.outil === 'points') {
    for (const n of sel) if (n.type === 'chemin') {
      trait(n.subs, null, BLEU, 1)
      n.subs.forEach((s, i) => s.p.forEach((p, j) => {
        const choisi = S.points.some(q => q.id === n.id && q.s === i && q.i === j)
        const pres = choisi || S.points.some(q => q.id === n.id && q.s === i && Math.abs(q.i - j) === 1)
        const P = versEcran(p[0], p[1])
        if (P[0] < -50 || P[1] < -50 || P[0] > L + 50 || P[1] > H + 50) return
        if (pres) for (const k of [2, 4]) if (p[k] !== p[0] || p[k + 1] !== p[1]) { const q = versEcran(p[k], p[k + 1]); x.strokeStyle = BLEU; x.lineWidth = 1; x.beginPath(); x.moveTo(...P); x.lineTo(...q); x.stroke(); rond(q, '#cfe2ff', 3) }
        carre(P, choisi, 3)
      }))
    }
  } else if (sel.length && !['plume', ...PIXELS.filter(o => o !== 'recadrer')].includes(S.outil)) {
    for (const n of sel) if (n.type === 'chemin' && sel.length < 30) trait(n.subs, null, BLEU, 1)
    const b = boiteSel()
    if (!estVide(b) && !geste?.cache) {
      const q = poignees(b)
      x.strokeStyle = BLEU; x.lineWidth = 1; x.strokeRect(q.no[0], q.no[1], q.se[0] - q.no[0], q.se[1] - q.no[1])
      if (S.outil === 'selection') { x.beginPath(); x.moveTo(...q.n); x.lineTo(...q.rot); x.stroke(); rond(q.rot); const petit = q.se[0] - q.no[0] < 24 || q.se[1] - q.no[1] < 24; for (const k of petit ? ['no', 'ne', 'se', 'so'] : ['no', 'n', 'ne', 'e', 'se', 's', 'so', 'o']) carre(q[k]) }
      if (geste) { const t = `${enMm(b[2] - b[0]).toFixed(1).replace('.', ',')} × ${enMm(b[3] - b[1]).toFixed(1).replace('.', ',')} mm`; x.font = '12px system-ui'; const l = x.measureText(t).width + 12; x.fillStyle = '#20242bdd'; x.fillRect((q.no[0] + q.se[0] - l) / 2, q.se[1] + 10, l, 20); x.fillStyle = '#fff'; x.fillText(t, (q.no[0] + q.se[0] - l) / 2 + 6, q.se[1] + 24) }
    }
  }
  x.strokeStyle = '#e0218a'; x.lineWidth = 1
  for (const [a, v] of guides) { x.beginPath(); if (a) { const q = versEcran(0, v)[1]; x.moveTo(0, q); x.lineTo(L, q) } else { const q = versEcran(v, 0)[0]; x.moveTo(q, 0); x.lineTo(q, H) } x.stroke() }
  if (geste?.cadre) { const [a, b, c, d] = geste.cadre, p = versEcran(a, b), q = versEcran(c, d); x.setLineDash([5, 4]); x.strokeStyle = BLEU; x.strokeRect(p[0], p[1], q[0] - p[0], q[1] - p[1]); x.fillStyle = '#1f6feb18'; x.fillRect(p[0], p[1], q[0] - p[0], q[1] - p[1]); x.setLineDash([]) }
  if (plume) {
    const s = plume, der = s.p[s.p.length - 1]
    trait([{ f: false, p: [...s.p, ...(geste ? [] : [[...souris, ...souris, ...souris]])] }], null, BLEU, 1.3)
    s.p.forEach((p, i) => carre(versEcran(p[0], p[1]), i === 0))
    if (der[4] !== der[0] || der[5] !== der[1]) { for (const k of [2, 4]) { const q = versEcran(der[k], der[k + 1]); x.beginPath(); x.strokeStyle = BLEU; x.moveTo(...versEcran(der[0], der[1])); x.lineTo(...q); x.stroke(); rond(q, '#cfe2ff', 3) } }
  }
  if (geste?.apercu) { x.save(); x.setTransform(dpr * S.vue.z, 0, 0, dpr * S.vue.z, S.vue.x * dpr, S.vue.y * dpr); dessiner(x, geste.apercu); x.restore() }
  const las = geste?.lasso || edition.lasso?.pts
  if (las?.length > 1) { x.setLineDash([5, 4]); x.strokeStyle = '#000'; x.lineWidth = 1.5; x.beginPath(); las.forEach((p, i) => { const q = versEcran(...p); i ? x.lineTo(...q) : x.moveTo(...q) }); x.closePath(); x.stroke(); x.fillStyle = '#1f6feb22'; x.fill(); x.setLineDash([]) }
  if (['gomme', 'pinceau', 'tampon'].includes(S.outil) && survol !== null) {
    const n = cible(souris), f = n ? facteur(n.m) : 1, p = versEcran(...souris), r = S.brosse.taille / 2 * f * S.vue.z
    x.lineWidth = 1; x.strokeStyle = '#fff'; x.beginPath(); x.arc(p[0], p[1], r + 1, 0, 7); x.stroke(); x.strokeStyle = '#000'; x.beginPath(); x.arc(p[0], p[1], r, 0, 7); x.stroke()
    if (S.outil === 'tampon' && edition.source) { const q = versEcran(...(edition.decal ? [souris[0] + edition.decal[0], souris[1] + edition.decal[1]] : edition.source)); x.strokeStyle = '#e0218a'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(q[0] - 7, q[1]); x.lineTo(q[0] + 7, q[1]); x.moveTo(q[0], q[1] - 7); x.lineTo(q[0], q[1] + 7); x.stroke() }
  }
}
const CURSEURS = { selection: 'default', points: 'default', plume: 'crosshair', texte: 'text', main: 'grab', loupe: 'zoom-in', gomme: 'none', pinceau: 'none', tampon: 'none' }
function curseur (c) { if (dessus) dessus.style.cursor = espace || geste?.main ? 'grab' : c || CURSEURS[S.outil] || 'crosshair' }
export const barreEspace = v => { espace = v; curseur() }

// ---------- trouver l'objet sous le curseur ----------
function touche (n, x, y) {
  if (n.visible === false || n.verrou) return null
  const t = 4 / S.vue.z
  if (n.type === 'groupe') {
    if (n.clip && !essai.isPointInPath(trace2d(n.clip.subs), x, y, n.clip.pairImpair ? 'evenodd' : 'nonzero')) return null
    for (let i = n.enfants.length - 1; i >= 0; i--) { const r = touche(n.enfants[i], x, y); if (r) return [n, ...r] }
    return null
  }
  if (n.type === 'texte') { const b = boiteTexte(n); return x > b[0] - t && y > b[1] - t && x < b[2] + t && y < b[3] + t ? [n] : null }
  if (n.type === 'image') {
    const [a, b] = ap(inv(n.m), x, y)
    if (a < 0 || b < 0 || a >= n.l || b >= n.h) return null
    const im = images.get(n.asset)
    return !im || ctx2(im.c).getImageData(Math.floor(a), Math.floor(b), 1, 1).data[3] > 8 ? [n] : null
  }
  const p = trace2d(n.subs)
  if (n.fond && essai.isPointInPath(p, x, y, n.pairImpair ? 'evenodd' : 'nonzero')) return [n]
  essai.lineWidth = Math.max(n.contour ? n.ep : 0, 2 * t)
  return essai.isPointInStroke(p, x, y) ? [n] : null
}
export function sous (x, y) {
  const p = page()
  for (let i = p.calques.length - 1; i >= 0; i--) {
    const c = p.calques[i]
    if (c.visible === false || c.verrou) continue
    for (let j = c.enfants.length - 1; j >= 0; j--) { const r = touche(c.enfants[j], x, y); if (r) return r }
  }
  return null
}
// L'image visée par un outil de retouche : la sélection, sinon celle sous le curseur
function cible (p) {
  const n = seul()
  if (n?.type === 'image') return n
  const c = page().calques
  for (let i = c.length - 1; i >= 0; i--) { if (c[i].visible === false || c[i].verrou) continue; const r = []; const v = q => { for (const e of q) { if (e.visible === false) continue; if (e.type === 'image') { const [a, b] = ap(inv(e.m), ...p); if (a >= 0 && b >= 0 && a < e.l && b < e.h) r.push(e) } else if (e.enfants) v(e.enfants) } }; v(c[i].enfants); if (r.length) return r.pop() }
  return null
}
function aimant (b, exclus) {
  guides = []
  const t = 6 / S.vue.z, p = page(), X = [0, p.largeur / 2, p.largeur], Y = [0, p.hauteur / 2, p.hauteur]
  let nb = 0
  for (const c of p.calques) if (c.visible !== false) for (const n of c.enfants) { if (exclus.has(n.id) || n.visible === false || ++nb > 80) continue; const q = boite(n, boiteTexte); if (!estVide(q)) { X.push(q[0], (q[0] + q[2]) / 2, q[2]); Y.push(q[1], (q[1] + q[3]) / 2, q[3]) } }
  const cherche = (l, vs, a) => { let m = t, r = 0, g = null; for (const v of vs) for (const w of l) if (Math.abs(w - v) < m) { m = Math.abs(w - v); r = w - v; g = w } if (g !== null) guides.push([a, g]); return r }
  return [cherche(X, [b[0], (b[0] + b[2]) / 2, b[2]], 0), cherche(Y, [b[1], (b[1] + b[3]) / 2, b[3]], 1)]
}
function remplacer (id, n) { const t = trouver(page(), id); if (t) t.parent.enfants[t.index] = n }
export function normaliserTexte (n) { if (n.type === 'groupe') n.enfants.forEach(normaliserTexte); if (n.type !== 'texte') return; const f = facteur(n.m); if (!f || Math.abs(f - 1) < 1e-6) return; n.corps *= f; n.ep *= f; n.m = [n.m[0] / f, n.m[1] / f, n.m[2] / f, n.m[3] / f, n.m[4], n.m[5]] }
export function inserer (n, garderSel) { const c = calqueCourant(); if (!c) { dire('Tous les calques sont verrouillés ou masqués.', 'erreur'); return null } c.enfants.push(...[].concat(n)); if (!garderSel) selectionner([].concat(n).map(q => q.id)); marquer(); return n }
const style = () => ({ fond: S.style.fond, contour: S.style.contour, ep: S.style.ep })

// ---------- souris ----------
function enfoncer (e) {
  if (!S.doc) return
  document.activeElement?.blur?.()
  listerPolices()
  dessus.setPointerCapture(e.pointerId)
  const s = [e.offsetX, e.offsetY], p = versDoc(...s)
  souris = p
  if (espace || S.outil === 'main' || e.button === 1) { geste = { main: true, s, v: { ...S.vue } }; curseur(); return }
  if (e.button !== 0) return
  const o = S.outil
  if (o === 'loupe') return zoomer(e.altKey ? 1 / 1.6 : 1.6, ...s)
  if (o === 'selection') return debutSelection(e, s, p)
  if (o === 'points') return debutPoints(e, s, p)
  if (o === 'plume') return debutPlume(e, p)
  if (o === 'texte') {
    const t = sous(...p)?.at(-1)
    if (t?.type === 'texte') { selectionner([t.id]); editerTexte(t); return }
    avant(); const n = texte('Texte', p[0], p[1], { police: S.style.police, corps: S.style.corps, fond: S.style.fond || NOIR })
    if (inserer(n)) { choisirOutil('selection'); editerTexte(n) } else abandonner()
    return
  }
  if (['rectangle', 'ellipse', 'etoile', 'ligne', 'cote'].includes(o)) { geste = { forme: o, p }; return }
  if (o === 'recadrer') { const n = cible(p); if (!n) return dire('Placez-vous sur une image pour la recadrer.'); selectionner([n.id]); geste = { recadrer: n.id, p, cadre: [...p, ...p] }; return }
  const n = cible(p)
  if (!n) return dire('Cet outil agit sur une image. Pour un tracé, utilisez l\'outil Points.')
  if (o === 'tampon' && e.altKey) { edition.source = p; edition.decal = null; peindreDessus(); return dire('Zone à recopier choisie. Peignez maintenant sur le défaut.') }
  if (o === 'tampon' && !edition.source) return dire('D\'abord Alt + clic sur la zone à recopier.')
  if (S.sel.length !== 1 || S.sel[0] !== n.id) selectionner([n.id])
  const q = ap(inv(n.m), ...p)
  if (o === 'lasso') { edition.lasso = null; geste = { lasso: [p], id: n.id }; return }
  if (o === 'baguette') {
    const X = Math.floor(q[0]), Y = Math.floor(q[1])
    if (X < 0 || Y < 0 || X >= n.l || Y >= n.h) return
    avant(); const c = copie(n.asset), r = retirerCouleur(c, [[X, Y]], S.baguette.tolerance, S.baguette.contigu)
    if (!r) { abandonner(); return dire('Rien à enlever ici.') }
    n.asset = ajouter(c, {}); marquer(); return
  }
  avant()
  const src = images.get(n.asset), c = copie(n.asset)
  if (o === 'tampon' && !edition.decal) edition.decal = [edition.source[0] - p[0], edition.source[1] - p[1]]
  n.asset = ajouter(c, { photo: src.photo && o !== 'gomme' })
  const I = inv(n.m), dq = edition.decal ? [I[0] * edition.decal[0] + I[2] * edition.decal[1], I[1] * edition.decal[0] + I[3] * edition.decal[1]] : [0, 0]
  geste = { peinture: o, n, x: ctx2(c), q, source: o === 'tampon' ? { c: src.c, dx: dq[0], dy: dq[1] } : null, couleur: hexa(S.style.fond || NOIR) }
  coup(geste.x, q, q, S.brosse, geste.couleur, o === 'gomme', geste.source)
  marquer()
}
function debutSelection (e, s, p) {
  const b = boiteSel()
  if (S.sel.length && !estVide(b)) {
    const q = poignees(b), pr = (a, r = 8) => Math.hypot(a[0] - s[0], a[1] - s[1]) < r
    if (pr(q.rot, 10)) { geste = { tourner: true, c: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], p, orig: noeuds().map(n => structuredClone(n)) }; return }
    const petit = q.se[0] - q.no[0] < 24 || q.se[1] - q.no[1] < 24
    for (const k of ['no', 'ne', 'se', 'so', ...(petit ? [] : ['n', 'e', 's', 'o'])]) if (pr(q[k])) { geste = { taille: k, b, p, orig: noeuds().map(n => structuredClone(n)) }; return }
  }
  const t = sous(...p)
  if (!t) { if (S.sel.length && !e.shiftKey && !estVide(b) && p[0] > b[0] && p[1] > b[1] && p[0] < b[2] && p[1] < b[3]) { geste = { bouger: true, p, b, orig: noeuds().map(n => structuredClone(n)), clic: [] }; return } if (!e.shiftKey) selectionner([]); geste = { cadre: [...p, ...p], garde: e.shiftKey ? [...S.sel] : [] }; return }
  const dejaDedans = t.find(n => S.sel.includes(n.id)), n = dejaDedans || (e.metaKey || e.ctrlKey ? t.at(-1) : t[0])
  if (e.shiftKey) { S.sel.includes(n.id) ? selectionner(S.sel.filter(i => i !== n.id)) : selectionner([n.id], true); return }
  if (!S.sel.includes(n.id)) selectionner([n.id])
  geste = { bouger: true, p, b: boiteSel(), orig: noeuds().map(q => structuredClone(q)), alt: e.altKey }
}
function debutPoints (e, s, p) {
  const t = 7
  for (const n of noeuds()) if (n.type === 'chemin') {
    // poignées d'abord
    for (const q of S.points) if (q.id === n.id) { const a = n.subs[q.s]?.p[q.i]; if (!a) continue; for (const k of [2, 4]) { if (a[k] === a[0] && a[k + 1] === a[1]) continue; const E = versEcran(a[k], a[k + 1]); if (Math.hypot(E[0] - s[0], E[1] - s[1]) < t) { avant(); geste = { poignee: k, n, q, libre: e.altKey || !aligne(a) }; return } } }
    for (let i = 0; i < n.subs.length; i++) for (let j = 0; j < n.subs[i].p.length; j++) {
      const a = n.subs[i].p[j], E = versEcran(a[0], a[1])
      if (Math.hypot(E[0] - s[0], E[1] - s[1]) > t) continue
      const deja = S.points.some(q => q.id === n.id && q.s === i && q.i === j)
      if (e.shiftKey) S.points = deja ? S.points.filter(q => !(q.id === n.id && q.s === i && q.i === j)) : [...S.points, { id: n.id, s: i, i: j }]
      else if (!deja) S.points = [{ id: n.id, s: i, i: j }]
      signaler('sel')
      geste = { points: true, p, orig: new Map(noeuds().filter(q => q.type === 'chemin').map(q => [q.id, structuredClone(q.subs)])) }
      return
    }
  }
  const r = sous(...p)
  if (r) { const n = r.at(-1); if (!S.sel.includes(n.id)) selectionner([n.id], e.shiftKey); if (n.type !== 'chemin') dire(n.type === 'texte' ? 'Pour modifier les points d\'un texte, transformez-le d\'abord en tracés (menu Objet).' : 'Cet objet n\'a pas de points.'); return }
  if (!e.shiftKey) S.points = []
  geste = { cadre: [...p, ...p], points2: true, vide: true }
  signaler('sel')
}
const aligne = a => { const x = a[2] - a[0], y = a[3] - a[1], u = a[4] - a[0], v = a[5] - a[1], l = Math.hypot(x, y) * Math.hypot(u, v); return l > 0 && Math.abs(x * v - y * u) / l < 0.02 && x * u + y * v < 0 }
function debutPlume (e, p) {
  if (!plume) plume = { f: false, p: [] }
  const a = plume.p[0]
  if (plume.p.length > 1 && Math.hypot(...versEcran(a[0], a[1]).map((v, i) => v - versEcran(...p)[i])) < 9) { plume.f = true; geste = { plume: a, fermer: true, p }; return }
  const der = plume.p.at(-1)
  if (e.shiftKey && der) { const g = Math.round(Math.atan2(p[1] - der[1], p[0] - der[0]) / (Math.PI / 4)) * Math.PI / 4, l = Math.hypot(p[0] - der[0], p[1] - der[1]); p = [der[0] + l * Math.cos(g), der[1] + l * Math.sin(g)] }
  const n = [...p, ...p, ...p]
  plume.p.push(n); geste = { plume: n, p }; peindreDessus()
}
export function finirPlume () {
  const s = plume; plume = null; geste = null
  if (s && s.p.length > 1) { avant(); const st = style(); if (!s.f) { st.fond = null; st.contour = st.contour || S.style.fond || NOIR } inserer(chemin([s], { nom: 'Tracé', ...st })) }
  peindreDessus()
}
function formeDe (g, p, e) {
  let [a, b] = g.p, [c, d] = p
  if (g.forme === 'ligne' || g.forme === 'cote') {
    if (e.shiftKey || g.forme === 'cote') { const an = Math.atan2(d - b, c - a), q = Math.round(an / (Math.PI / 4)) * Math.PI / 4; if (e.shiftKey || Math.abs(an - q) < 0.06) { const l = Math.hypot(c - a, d - b) * Math.cos(an - q); c = a + l * Math.cos(q); d = b + l * Math.sin(q) } }
    if (g.forme === 'cote') return cote([a, b], [c, d], { corps: Math.max(6, Math.min(40, Math.max(page().largeur, page().hauteur) / 60)) })
    return chemin([polygone([[a, b], [c, d]], false)], { nom: 'Ligne', contour: S.style.contour || S.style.fond || NOIR, ep: S.style.ep || 1 })
  }
  if (g.forme === 'etoile') { const r = Math.hypot(c - a, d - b); return chemin(etoile(a, b, r, S.forme.cotes, 0.45, S.forme.etoile), { nom: S.forme.etoile ? 'Étoile' : 'Polygone', ...style() }) }
  let l = c - a, k = d - b
  if (e.shiftKey) { const m = Math.max(Math.abs(l), Math.abs(k)); l = Math.sign(l || 1) * m; k = Math.sign(k || 1) * m }
  let x = Math.min(a, a + l), y = Math.min(b, b + k); l = Math.abs(l); k = Math.abs(k)
  if (e.altKey) { x = a - l; y = b - k; l *= 2; k *= 2 }
  return g.forme === 'rectangle' ? chemin(rectangle(x, y, l, k, mm(S.forme.rayon)), { nom: 'Rectangle', ...style() }) : chemin(ellipse(x + l / 2, y + k / 2, l / 2, k / 2), { nom: 'Ellipse', ...style() })
}
function bouger (e) {
  if (!S.doc) return
  const s = [e.offsetX, e.offsetY], p = versDoc(...s)
  souris = p
  document.getElementById('position').textContent = `${enMm(p[0]).toFixed(1).replace('.', ',')} ; ${enMm(p[1]).toFixed(1).replace('.', ',')} mm`
  const g = geste
  if (!g) {
    if (S.outil === 'selection') {
      const b = boiteSel(); let c = null
      if (S.sel.length && !estVide(b)) { const q = poignees(b); for (const [k, v] of Object.entries(q)) if (Math.hypot(v[0] - s[0], v[1] - s[1]) < 8) c = { no: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', so: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', o: 'ew-resize', rot: 'alias' }[k] }
      curseur(c)
      const t = c ? null : sous(...p), v = t ? t[0].id : null
      if (v !== survol) { survol = v; peindreDessus() }
    } else { survol = 0; if (plume || ['gomme', 'pinceau', 'tampon'].includes(S.outil)) peindreDessus() }
    return
  }
  if (g.main) { S.vue.x = g.v.x + s[0] - g.s[0]; S.vue.y = g.v.y + s[1] - g.s[1]; return signaler('vue') }
  const dx = p[0] - (g.p?.[0] ?? 0), dy = p[1] - (g.p?.[1] ?? 0), loin = g.parti || Math.hypot(dx, dy) * S.vue.z > 3
  if ((g.bouger || g.taille || g.tourner || g.points) && !loin) return
  const appliquer = M => { g.orig.forEach(o => remplacer(o.id, transformer(structuredClone(o), M))); marquer() }
  if (g.bouger) {
    if (!g.parti) { g.parti = true; avant(); if (g.alt) { for (const n of noeuds()) { const t = trouver(page(), n.id), c = structuredClone(n); c.id = 'c' + c.id + Date.now().toString(36); t.parent.enfants.splice(t.index, 0, c) } } }
    let x = dx, y = dy
    if (e.shiftKey) Math.abs(x) > Math.abs(y) ? y = 0 : x = 0
    const a = e.metaKey || e.ctrlKey ? (guides = [], [0, 0]) : aimant([g.b[0] + x, g.b[1] + y, g.b[2] + x, g.b[3] + y], new Set(S.sel))
    appliquer(translation(x + a[0], y + a[1]))
  } else if (g.tourner) {
    if (!g.parti) { g.parti = true; avant() }
    let a = Math.atan2(p[1] - g.c[1], p[0] - g.c[0]) - Math.atan2(g.p[1] - g.c[1], g.p[0] - g.c[0])
    if (e.shiftKey) a = Math.round(a / (Math.PI / 12)) * Math.PI / 12
    appliquer(rotationAutour(a, ...g.c))
  } else if (g.taille) {
    if (!g.parti) { g.parti = true; avant() }
    const k = g.taille, b = g.b, l = b[2] - b[0] || 1e-6, H2 = b[3] - b[1] || 1e-6
    let sx = /e/.test(k) ? (l + dx) / l : /o/.test(k) ? (l - dx) / l : 1, sy = /s/.test(k) && k !== 'o' ? (H2 + dy) / H2 : /n/.test(k) ? (H2 - dy) / H2 : 1
    if (k === 'so') { sx = (l - dx) / l; sy = (H2 + dy) / H2 } else if (k === 'no') { sx = (l - dx) / l; sy = (H2 - dy) / H2 }
    if (k.length === 2 && !e.shiftKey) { const f = Math.abs(sx - 1) > Math.abs(sy - 1) ? sx : sy; sx = sy = f }
    const mn = 1e-3; sx = Math.sign(sx || 1) * Math.max(mn, Math.abs(sx)); sy = Math.sign(sy || 1) * Math.max(mn, Math.abs(sy))
    const cx = e.altKey ? (b[0] + b[2]) / 2 : /o/.test(k) ? b[2] : k === 'n' || k === 's' ? (b[0] + b[2]) / 2 : b[0], cy = e.altKey ? (b[1] + b[3]) / 2 : /^n/.test(k) ? b[3] : k === 'e' || k === 'o' ? (b[1] + b[3]) / 2 : b[1]
    appliquer(echelleAutour(sx, sy, cx, cy))
  } else if (g.points) {
    if (!g.parti) { g.parti = true; avant() }
    for (const [id, subs] of g.orig) {
      const n = trouver(page(), id)?.noeud, ns = structuredClone(subs)
      for (const q of S.points) if (q.id === id) { const a = ns[q.s].p[q.i]; for (let z = 0; z < 6; z += 2) { a[z] += dx; a[z + 1] += dy } }
      n.subs = ns
    }
    marquer()
  } else if (g.poignee) {
    const subs = structuredClone(g.n.subs), a = subs[g.q.s].p[g.q.i], k = g.poignee, o = k === 2 ? 4 : 2
    a[k] = p[0]; a[k + 1] = p[1]
    if (!g.libre) { const l = Math.hypot(a[o] - a[0], a[o + 1] - a[1]), d = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1; a[o] = a[0] - (p[0] - a[0]) / d * l; a[o + 1] = a[1] - (p[1] - a[1]) / d * l }
    g.n.subs = subs; marquer()
  } else if (g.plume) {
    if (Math.hypot(dx, dy) * S.vue.z > 3) { const a = g.plume; a[4] = p[0]; a[5] = p[1]; if (!e.altKey) { a[2] = 2 * a[0] - p[0]; a[3] = 2 * a[1] - p[1] } if (g.fermer) { a[2] = 2 * a[0] - p[0]; a[3] = 2 * a[1] - p[1] } }
  } else if (g.forme) g.apercu = Math.hypot(dx, dy) * S.vue.z > 3 ? formeDe(g, p, e) : null
  else if (g.cadre) { g.cadre[2] = p[0]; g.cadre[3] = p[1] } else if (g.lasso) { const d = g.lasso.at(-1); if (Math.hypot(d[0] - p[0], d[1] - p[1]) * S.vue.z > 2) g.lasso.push(p) } else if (g.peinture) {
    for (const ev of e.getCoalescedEvents?.() || [e]) { const q = ap(inv(g.n.m), ...versDoc(ev.offsetX, ev.offsetY)); coup(g.x, g.q, q, S.brosse, g.couleur, g.peinture === 'gomme', g.source); g.q = q }
    marquer()
  }
  peindreDessus()
}
function lacher (e) {
  const g = geste
  if (!g) return
  geste = null; guides = []
  const n = c => [Math.min(c[0], c[2]), Math.min(c[1], c[3]), Math.max(c[0], c[2]), Math.max(c[1], c[3])]
  if (g.forme) { if (g.apercu) { avant(); if (inserer(g.apercu)) choisirOutil('selection'); else abandonner() } } else if (g.recadrer) {
    const b = n(g.cadre), q = trouver(page(), g.recadrer)?.noeud
    if (q && (b[2] - b[0]) * S.vue.z > 5) recadrer(q, b)
  } else if (g.cadre) {
    const b = n(g.cadre)
    if (g.points2) {
      const r = []
      for (const q of noeuds()) if (q.type === 'chemin') q.subs.forEach((s, i) => s.p.forEach((a, j) => { if (a[0] >= b[0] && a[0] <= b[2] && a[1] >= b[1] && a[1] <= b[3]) r.push({ id: q.id, s: i, i: j }) }))
      if (!r.length && Math.hypot(b[2] - b[0], b[3] - b[1]) * S.vue.z < 4) selectionner([]); else S.points = r
    } else if (Math.hypot(b[2] - b[0], b[3] - b[1]) * S.vue.z > 3) {
      const r = []
      for (const c of page().calques) if (c.visible !== false && !c.verrou) for (const q of c.enfants) { if (q.visible === false || q.verrou) continue; const k = boite(q, boiteTexte); if (!estVide(k) && k[0] < b[2] && k[2] > b[0] && k[1] < b[3] && k[3] > b[1]) r.push(q.id) }
      selectionner([...g.garde, ...r])
    }
  } else if (g.lasso) { if (g.lasso.length > 5) edition.lasso = { pts: g.lasso, id: g.id } } else if (g.plume && g.fermer) finirPlume()
  else if ((g.taille || g.tourner) && g.parti) { noeuds().forEach(normaliserTexte); marquer() } else if (g.peinture) { const im = images.get(g.n.asset); if (im) im.octets = undefined; marquer() }
  curseur(); signaler('sel'); signaler('outil')
}
export function recadrer (n, b) {
  const i = inv(n.m), c = [ap(i, b[0], b[1]), ap(i, b[2], b[1]), ap(i, b[2], b[3]), ap(i, b[0], b[3])]
  const x0 = Math.max(0, Math.round(Math.min(...c.map(q => q[0])))), y0 = Math.max(0, Math.round(Math.min(...c.map(q => q[1])))), x1 = Math.min(n.l, Math.round(Math.max(...c.map(q => q[0])))), y1 = Math.min(n.h, Math.round(Math.max(...c.map(q => q[1]))))
  if (x1 - x0 < 1 || y1 - y0 < 1) return dire('Le cadre est en dehors de l\'image.')
  avant()
  const s = images.get(n.asset), d = toile(x1 - x0, y1 - y0); ctx2(d).drawImage(s.c, -x0, -y0)
  n.asset = ajouter(d, { photo: s.photo }); n.l = d.width; n.h = d.height; n.m = mul(translation(x0, y0), n.m)
  marquer(); choisirOutil('selection')
}
export function appliquerLasso (garder) {
  const l = edition.lasso, n = l && trouver(page(), l.id)?.noeud
  if (!n) return
  avant()
  const c = copie(n.asset), x = ctx2(c), i = inv(n.m)
  x.globalCompositeOperation = garder ? 'destination-in' : 'destination-out'
  x.beginPath(); l.pts.forEach((p, k) => { const q = ap(i, ...p); k ? x.lineTo(...q) : x.moveTo(...q) }); x.closePath(); x.fill(); x.globalCompositeOperation = 'source-over'
  n.asset = ajouter(c, {}); edition.lasso = null; marquer(); signaler('outil')
}
function double (e) {
  if (!S.doc) return
  const p = versDoc(e.offsetX, e.offsetY), s = [e.offsetX, e.offsetY]
  if (S.outil === 'plume') return
  if (S.outil === 'points') {
    for (const n of noeuds()) if (n.type === 'chemin') {
      for (let i = 0; i < n.subs.length; i++) for (let j = 0; j < n.subs[i].p.length; j++) { const E = versEcran(...n.subs[i].p[j]); if (Math.hypot(E[0] - s[0], E[1] - s[1]) < 8) return coinOuCourbe(n, i, j) }
      const r = plusProche(n.subs, p)
      if (r && r.d * S.vue.z < 8) { avant(); const subs = structuredClone(n.subs); couper(subs[r.s], r.i, r.t); n.subs = subs; S.points = [{ id: n.id, s: r.s, i: r.i + 1 }]; marquer(); signaler('sel'); return }
    }
    return
  }
  if (S.outil !== 'selection') return
  const t = sous(...p)
  if (!t) return
  const f = t.at(-1)
  if (t.length > 1) { const i = t.findIndex(n => S.sel.includes(n.id)); selectionner([(t[i + 1] || f).id]) } else if (f.type === 'texte') editerTexte(f)
  else if (f.type === 'chemin') { choisirOutil('points'); signaler('sel') }
  if (t.length > 1 && f.type === 'texte' && S.sel[0] === f.id) editerTexte(f)
}
function coinOuCourbe (n, i, j) {
  avant()
  const subs = structuredClone(n.subs), P = subs[i].p, a = P[j], k = P.length
  if (a[2] !== a[0] || a[3] !== a[1] || a[4] !== a[0] || a[5] !== a[1]) { a[2] = a[4] = a[0]; a[3] = a[5] = a[1] } else {
    const v = P[(j - 1 + k) % k], w = P[(j + 1) % k], d = Math.hypot(w[0] - v[0], w[1] - v[1]) || 1, u = [(w[0] - v[0]) / d, (w[1] - v[1]) / d], l1 = Math.hypot(a[0] - v[0], a[1] - v[1]) / 3, l2 = Math.hypot(w[0] - a[0], w[1] - a[1]) / 3
    a[2] = a[0] - u[0] * l1; a[3] = a[1] - u[1] * l1; a[4] = a[0] + u[0] * l2; a[5] = a[1] + u[1] * l2
  }
  n.subs = subs; marquer()
}
function plusProche (subs, p) {
  let m = null
  subs.forEach((s, si) => { const k = s.p.length; for (let i = 0; i < (s.f ? k : k - 1); i++) { const a = s.p[i], b = s.p[(i + 1) % k]; for (let q = 1; q < 40; q++) { const t = q / 40, u = 1 - t, x = u * u * u * a[0] + 3 * u * u * t * a[4] + 3 * u * t * t * b[2] + t * t * t * b[0], y = u * u * u * a[1] + 3 * u * u * t * a[5] + 3 * u * t * t * b[3] + t * t * t * b[1], d = Math.hypot(x - p[0], y - p[1]); if (!m || d < m.d) m = { d, s: si, i, t } } } })
  return m
}
export function couper (s, i, t) {
  const a = s.p[i], b = s.p[(i + 1) % s.p.length], l = (p, q) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
  const droite = a[4] === a[0] && a[5] === a[1] && b[2] === b[0] && b[3] === b[1]
  const p01 = l([a[0], a[1]], [a[4], a[5]]), p12 = l([a[4], a[5]], [b[2], b[3]]), p23 = l([b[2], b[3]], [b[0], b[1]]), q0 = l(p01, p12), q1 = l(p12, p23), m = l(q0, q1)
  if (droite) { const x = l([a[0], a[1]], [b[0], b[1]]); s.p.splice(i + 1, 0, [...x, ...x, ...x]); return }
  a[4] = p01[0]; a[5] = p01[1]; b[2] = p23[0]; b[3] = p23[1]; s.p.splice(i + 1, 0, [...m, ...q0, ...q1])
}
export function supprimerPoints () {
  if (!S.points.length) return false
  avant()
  for (const id of new Set(S.points.map(q => q.id))) {
    const t = trouver(page(), id), n = t.noeud, subs = structuredClone(n.subs)
    for (const q of S.points.filter(z => z.id === id).sort((a, b) => b.i - a.i)) subs[q.s].p.splice(q.i, 1)
    n.subs = subs.filter(s => s.p.length > 1)
    if (!n.subs.length) t.parent.enfants.splice(t.index, 1)
  }
  S.points = []; marquer(); signaler('sel')
  return true
}
export function deplacerSel (dx, dy) {
  if (S.outil === 'points' && S.points.length) { avant('fl'); for (const q of S.points) { const n = trouver(page(), q.id).noeud; const s = structuredClone(n.subs), a = s[q.s].p[q.i]; for (let z = 0; z < 6; z += 2) { a[z] += dx; a[z + 1] += dy } n.subs = s } marquer(); return }
  if (!S.sel.length) return
  avant('fl'); noeuds().forEach(n => transformer(n, translation(dx, dy))); marquer()
}
export function transformerSel (M, groupe) { if (!S.sel.length) return; avant(groupe); noeuds().forEach(n => { transformer(n, M); normaliserTexte(n) }); marquer() }
export function editerTexte (n) { edition.texte = n.id; signaler('sel'); setTimeout(() => { const z = document.getElementById('champTexte'); if (z) { z.focus(); z.select() } }, 60) }
export const echap = () => { if (plume) { finirPlume(); return } if (geste) { const g = geste; geste = null; guides = []; if (g.parti || g.poignee || g.peinture) abandonner(); peindreDessus(); return } if (edition.lasso) { edition.lasso = null; signaler('outil'); return } if (S.outil !== 'selection') return choisirOutil('selection'); selectionner([]) }

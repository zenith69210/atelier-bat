// Le document et ses objets.
import { transformerSubs, mul, boiteSubs, boiteMatrice, union, inter, gonfler, VIDE, estVide, facteur, mm, ap } from './geo.mjs'
import { NOIR } from './couleur.mjs'

let suite = 0
export const nid = () => 'o' + Date.now().toString(36) + (suite++).toString(36)
export const ROLES = {
  impression: 'Impression',
  decoupe: 'Découpe',
  blanc: 'Blanc de soutien',
  produit: 'Produit et repères (non imprimé)'
}
export const nouveauCalque = (nom = 'Calque 1', role = 'impression') => ({ id: nid(), nom, role, visible: true, verrou: false, enfants: [] })
export const nouvellePage = (nom, l, h) => ({ id: nid(), nom, largeur: l, hauteur: h, calques: [nouveauCalque()] })
export const nouveauDoc = ({ nom = 'Sans titre', largeur = mm(210), hauteur = mm(297), fondPerdu = 0, page = 'Recto' } = {}) => ({
  v: 1, nom, fondPerdu, page: 0, pages: [nouvellePage(page, largeur, hauteur)], nuances: [], bat: {}
})
export const chemin = (subs, props = {}) => ({ id: nid(), type: 'chemin', nom: 'Tracé', opacite: 1, fusion: 'normal', subs, fond: null, contour: null, ep: 1, bout: 0, joint: 0, limite: 10, tirets: [], pairImpair: false, ...props })
export const groupe = (enfants, props = {}) => ({ id: nid(), type: 'groupe', nom: 'Groupe', opacite: 1, fusion: 'normal', enfants, ...props })
export const image = (asset, l, h, m, props = {}) => ({ id: nid(), type: 'image', nom: 'Image', opacite: 1, fusion: 'normal', asset, l, h, m, ...props })
export const texte = (contenu, x, y, props = {}) => ({ id: nid(), type: 'texte', nom: 'Texte', opacite: 1, fusion: 'normal', texte: contenu, police: '', corps: 12, interligne: 1.2, aligne: 'gauche', approche: 0, arc: 0, m: [1, 0, 0, 1, x, y], fond: NOIR, contour: null, ep: 0.5, ...props })

export function visiter (noeuds, fn, parents = []) {
  for (const n of noeuds) {
    fn(n, parents)
    if (n.enfants) visiter(n.enfants, fn, [...parents, n])
  }
}
export const visiterPage = (page, fn) => { for (const c of page.calques) visiter(c.enfants, (n, p) => fn(n, c, p)) }
export function trouver (page, id) {
  for (const c of page.calques) {
    const r = dans(c, id)
    if (r) return { ...r, calque: c }
  }
  return null
}
function dans (parent, id) {
  for (let i = 0; i < parent.enfants.length; i++) {
    const n = parent.enfants[i]
    if (n.id === id) return { noeud: n, parent, index: i }
    if (n.enfants) { const r = dans(n, id); if (r) return r }
  }
  return null
}
const degTr = (c, m) => c && c.t === 'deg' ? { ...c, a: ap(m, ...c.a), b: ap(m, ...c.b) } : c
// Applique une transformation. Les contours suivent l'échelle.
export function transformer (n, m) {
  const f = facteur(m)
  if (n.type === 'groupe') {
    n.enfants.forEach(e => transformer(e, m))
    if (n.clip) n.clip = { ...n.clip, subs: transformerSubs(n.clip.subs, m) }
    if (n.cote) { n.cote.a = ap(m, ...n.cote.a); n.cote.b = ap(m, ...n.cote.b) }
  } else if (n.type === 'chemin') {
    n.subs = transformerSubs(n.subs, m)
    n.ep *= f
    n.tirets = n.tirets.map(t => t * f)
    n.fond = degTr(n.fond, m); n.contour = degTr(n.contour, m)
  } else {
    n.m = mul(n.m, m)
    if (n.type === 'texte' && n.contour) { n.fond = degTr(n.fond, m) }
  }
  return n
}
// boiteTexte(n) est fourni par l'appelant : il dépend des polices.
export function boite (n, boiteTexte = null, avecContour = false) {
  if (n.type === 'chemin') {
    const b = boiteSubs(n.subs)
    return avecContour && n.contour && !estVide(b) ? gonfler(b, n.ep / 2) : b
  }
  if (n.type === 'image') return boiteMatrice(n.m, n.l, n.h)
  if (n.type === 'texte') return boiteTexte ? boiteTexte(n) : VIDE
  let b = boites(n.enfants, boiteTexte, avecContour)
  if (n.clip && !estVide(b)) b = inter(b, boiteSubs(n.clip.subs))
  return estVide(b) ? VIDE : b
}
export const boites = (ns, bt, ac) => ns.reduce((b, n) => { if (n.visible === false) return b; const c = boite(n, bt, ac); return estVide(c) ? b : union(b, c) }, VIDE)
export function cloner (n) {
  const c = structuredClone(n)
  visiter([c], x => { x.id = nid() })
  return c
}
// Remplace chaque texte par ses tracés : traceTexte(n) renvoie des subs en coordonnées de page.
export function vectoriserTextes (noeuds, traceTexte) {
  return noeuds.map(n => {
    if (n.type === 'texte') return chemin(traceTexte(n), { id: n.id, nom: 'Texte : ' + n.texte.slice(0, 40), opacite: n.opacite, fusion: n.fusion, visible: n.visible, fond: n.fond, contour: n.contour, ep: n.ep * facteur(n.m), joint: 1, origine: { texte: n.texte, police: n.police, corps: n.corps * facteur(n.m), m: n.m } })
    if (n.enfants) return { ...n, enfants: vectoriserTextes(n.enfants, traceTexte) }
    return n
  })
}
// Remplace une couleur par une autre dans un nœud
export function remplacerCouleur (n, test, par) {
  for (const k of ['fond', 'contour']) {
    if (!n[k]) continue
    if (n[k].t === 'deg') n[k] = { ...n[k], etapes: n[k].etapes.map(e => test(e.c) ? { ...e, c: par } : e) }
    else if (test(n[k])) n[k] = par
  }
}
export function couleursDe (noeuds) {
  const r = []
  visiter(noeuds, n => {
    if (n.visible === false || n.type === 'groupe' || n.type === 'image') return
    for (const k of ['fond', 'contour']) {
      if (!n[k] || (k === 'contour' && !(n.ep > 0))) continue
      if (n[k].t === 'deg') n[k].etapes.forEach(e => r.push(e.c)); else r.push(n[k])
    }
  })
  return r
}

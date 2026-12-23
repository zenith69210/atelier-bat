// Polices installées + deux polices fournies, et mise en tracés des textes.
import * as fontkit from 'fontkit'
import { composer, largeurTexte, boiteMonde } from '../commun/texte.mjs'
import { transformerSubs, VIDE } from '../commun/geo.mjs'
import { signaler } from './etat.mjs'

// nom → { famille, style, ps, charger, police }
export const liste = new Map()
let defaut = null, gras = null
const chargees = new Map(), demandees = new Set()
export async function preparer () {
  const [a, b] = await Promise.all(['SourceSans3-Regular.ttf', 'SourceSans3-Bold.ttf'].map(n => window.api.ressource(n)))
  defaut = fontkit.create(new Uint8Array(a)); gras = fontkit.create(new Uint8Array(b))
  chargees.set('Atelier Sans', defaut); chargees.set('Atelier Sans Gras', gras)
  liste.set('Atelier Sans', { famille: 'Atelier Sans', style: 'Normal', ps: 'SourceSans3-Regular' })
  liste.set('Atelier Sans Gras', { famille: 'Atelier Sans', style: 'Gras', ps: 'SourceSans3-Bold' })
}
let essai = null
// Le navigateur interne exige parfois un clic de l'utilisateur avant de donner la liste.
export function listerPolices () {
  if (essai) return essai
  essai = (async () => {
    try {
      const l = await window.queryLocalFonts()
      if (!l.length) { essai = null; return }
      for (const f of l) if (!f.family.startsWith('.')) liste.set(f.fullName, { famille: f.family, style: f.style, ps: f.postscriptName, donnees: f })
      manque.clear(); demandees.clear(); cache = new WeakMap(); signaler('polices'); signaler('doc')
    } catch { essai = null }
  })()
  return essai
}
export const manque = new Set()
async function charger (nom) {
  const f = liste.get(nom)
  if (!f?.donnees) { if (liste.size > 2) manque.add(nom); return }
  try {
    const o = new Uint8Array(await (await f.donnees.blob()).arrayBuffer())
    let p = fontkit.create(o) // sans le nom : fontkit ne l'accepte que pour les collections
    if (p.fonts) p = p?.fonts?.find(q => q.postscriptName === f.ps) || p?.fonts?.[0]
    if (p.variationAxes && Object.keys(p.variationAxes).length && p.postscriptName !== f.ps) { const v = Object.entries(p.namedVariations || {}).find(([k]) => k.toLowerCase() === f.style.toLowerCase()); if (v) p = p.getVariation(v[1]) }
    p.layout('A') // vérifie qu'elle est utilisable
    chargees.set(nom, p)
  } catch (e) { console.warn('police', nom, e); manque.add(nom) }
  cache = new WeakMap(); signaler('polices'); signaler('doc')
}
export function police (nom) {
  const p = chargees.get(nom)
  if (p) return p
  if (nom && !demandees.has(nom)) { demandees.add(nom); charger(nom) }
  return /gras|bold|black|heavy/i.test(nom || '') ? gras : defaut
}
export async function attendre (noms) {
  await listerPolices()
  for (const n of noms) if (!chargees.has(n)) { demandees.add(n); await charger(n) }
}
// Retrouve une police installée à partir du nom noté dans un PDF
export function deviner (nom) {
  const net = s => s.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(regular|roman|normal|mt|ps)$/g, '')
  const c = net(nom)
  for (const [k, f] of liste) if (net(f.ps) === c || net(k) === c) return k
  const base = net(nom.split('-')[0]), g = /bold|gras|black|heavy/i.test(nom)
  for (const [k, f] of liste) if (net(f.famille) === base && /bold|gras/i.test(f.style) === g) return k
  return null
}
let cache = new WeakMap()
export function mise (n) {
  const cle = [n.texte, n.police, n.corps, n.interligne, n.aligne, n.approche, n.arc].join('\u0001')
  const c = cache.get(n)
  if (c && c.cle === cle) return c
  let r
  try { r = composer(n, police(n.police)) } catch { r = composer(n, defaut) }
  r.cle = cle
  cache.set(n, r)
  return r
}
export const boiteTexte = n => { const b = mise(n).boite; return b[2] >= b[0] ? boiteMonde(b, n.m) : VIDE }
export const traceTexte = n => transformerSubs(mise(n).subs, n.m)
export const outilsBat = { boiteTexte, largeur: (t, p, c) => largeurTexte(police(p), t, c) }

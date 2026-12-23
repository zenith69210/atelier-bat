// État de l'application, historique et petits outils partagés.
import { nouveauDoc, trouver, visiterPage, boites } from '../commun/modele.mjs'
import { NOIR } from '../commun/couleur.mjs'
import { boiteTexte } from './polices.mjs'

export const S = {
  doc: null, fichier: null, modifie: false, sel: [], points: [], outil: 'selection', calque: null,
  vue: { z: 1, x: 0, y: 0 }, apercu: false,
  style: { fond: { t: 'cmjn', v: [1, 0.6, 0, 0] }, contour: null, ep: 1, police: 'Atelier Sans', corps: 24 },
  brosse: { taille: 12, durete: 0.8, opacite: 1 }, baguette: { tolerance: 24, contigu: true }, forme: { cotes: 5, etoile: true, rayon: 0 },
  reglages: { societe: {}, fondPerdu: 3 }
}
const abonnes = new Set()
export const abonner = fn => abonnes.add(fn)
let demande = 0
const motifs = new Set()
export function signaler (motif = 'tout') {
  motifs.add(motif)
  if (demande) return
  demande = requestAnimationFrame(() => { demande = 0; const m = new Set(motifs); motifs.clear(); abonnes.forEach(f => f(m)) })
}
export const page = () => S.doc.pages[S.doc.page]
export const noeuds = () => S.sel.map(id => trouver(page(), id)?.noeud).filter(Boolean)
export const seul = () => { const n = noeuds(); return n.length === 1 ? n[0] : null }
export const boiteSel = (ac = false) => boites(noeuds(), boiteTexte, ac)
export function calqueCourant () {
  const p = page()
  let c = p.calques.find(q => q.id === S.calque)
  if (!c || c.verrou || c.visible === false) c = [...p.calques].reverse().find(q => !q.verrou && q.visible !== false && q.role === 'impression') || [...p.calques].reverse().find(q => !q.verrou && q.visible !== false)
  if (c) S.calque = c.id
  return c
}
export const selectionner = (ids, garder) => { S.sel = garder ? [...new Set([...S.sel, ...ids])] : ids; S.points = []; if (S.sel.length) { const t = trouver(page(), S.sel[0]); if (t) S.calque = t.calque.id } signaler('sel') }

let passe = [], futur = [], cle = null, quand = 0
const photo = () => ({ doc: structuredClone(S.doc), sel: [...S.sel] })
// À appeler AVANT de modifier. `groupe` réunit une suite de petits réglages en une seule étape.
export function avant (groupe = null) {
  const t = Date.now()
  if (groupe && groupe === cle && t - quand < 1200) { quand = t; futur = []; marquer(); return }
  cle = groupe; quand = t
  passe.push(photo()); if (passe.length > 80) passe.shift()
  futur = []
  marquer()
}
export function marquer () { S.modifie = true; S.version = (S.version || 0) + 1; signaler('doc') }
const remettre = e => { S.doc = e.doc; S.sel = e.sel.filter(id => trouver(page(), id)); S.points = []; cle = null; marquer(); signaler('sel') }
export const annuler = () => { if (!passe.length) return; futur.push(photo()); remettre(passe.pop()) }
export const retablir = () => { if (!futur.length) return; passe.push(photo()); remettre(futur.pop()) }
export const abandonner = () => { if (passe.length) remettre(passe.pop()) }
export const peut = () => ({ annuler: passe.length > 0, retablir: futur.length > 0 })
export function poserDoc (doc, fichier = null) { S.doc = doc; S.fichier = fichier; S.modifie = false; S.sel = []; S.points = []; S.calque = null; passe = []; futur = []; cle = null; signaler('nouveau') }
// Images encore utiles : document et historique
export function imagesUtiles () {
  const r = new Set()
  for (const d of [S.doc, ...passe.map(p => p.doc), ...futur.map(p => p.doc)]) if (d) for (const p of d.pages) visiterPage(p, n => n.asset && r.add(n.asset))
  return r
}
export { nouveauDoc, NOIR }

export function h (nom, props = {}, ...enfants) {
  const e = document.createElement(nom)
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v)
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v)
    else if (['value', 'checked', 'disabled', 'textContent', 'selected', 'className'].includes(k)) e[k] = v
    else e.setAttribute(k, v === true ? '' : v)
  }
  e.append(...enfants.flat(9).filter(x => x !== null && x !== undefined && x !== false))
  return e
}
let bulleT
export function dire (t, genre = '') {
  let b = document.getElementById('bulle')
  b.textContent = t; b.className = 'visible ' + genre
  clearTimeout(bulleT); bulleT = setTimeout(() => { b.className = '' }, genre === 'erreur' ? 8000 : 3800)
}
export async function moteur (op, args) {
  const r = await window.api.moteur(op, args)
  if (!r.ok) throw new Error(r.erreur)
  return r.valeur
}
// Le voile n'apparaît que si le travail dure, et jamais par-dessus une question posée à l'utilisateur.
let question = 0
export async function sansVoile (fn) { const v = document.getElementById('attente'); question++; v.hidden = true; try { return await fn() } finally { question-- } }
export async function patience (texte, fn) {
  const v = document.getElementById('attente')
  v.querySelector('span').textContent = texte
  const t = setInterval(() => { if (!question) v.hidden = false }, 250)
  try { return await fn() } catch (e) { console.error(e); dire(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), 'erreur'); return undefined } finally { clearInterval(t); v.hidden = true }
}

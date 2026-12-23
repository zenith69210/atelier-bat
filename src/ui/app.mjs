// Assemblage : commandes, raccourcis, accueil.
import { S, h, abonner, signaler, page, noeuds, seul, boiteSel, avant, marquer, annuler, retablir, peut, selectionner, moteur, dire, calqueCourant } from './etat.mjs'
import * as T from './toile.mjs'
import { preparer as preparerPolices, listerPolices, boiteTexte, traceTexte, deviner, attendre, outilsBat } from './polices.mjs'
import { peindrePanneau, peindreOptions, allerOnglet, icone } from './panneaux.mjs'
import * as polices from './polices.mjs'
import * as F from './fichiers.mjs'
import * as D from './dialogues.mjs'
import { poserTables, enCmjn } from '../commun/couleur.mjs'
import { groupe, chemin, texte, trouver, visiter, cloner, transformer, vectoriserTextes, boite, boites, visiterPage, nouvellePage } from '../commun/modele.mjs'
import { translation, estVide, rotationAutour, echelleAutour, facteur } from '../commun/geo.mjs'
import { versPaper, depuisPaper } from './svg-import.mjs'
import { fermerCouleurs } from './couleurs.mjs'
import { images, menage, rendu } from './images.mjs'
import { rendreZone } from './rendu.mjs'

const ICONES = {
  selection: 'M5 3l13 8-6 1.5L9 19z', points: 'M5 3l13 8-6 1.5L9 19zM17 17h4v4h-4z', plume: 'M4 20l4-10 6-6 6 6-6 6zM4 20l7-7M11 13h.01', texte: 'M5 5h14M12 5v14M9 19h6', rectangle: 'M4 6h16v12H4z', ellipse: 'M12 5c5 0 8 3 8 7s-3 7-8 7-8-3-8-7 3-7 8-7', etoile: 'M12 3l2.7 6 6.3.6-4.8 4.2 1.5 6.2L12 16.7 6.300 20l1.500-6.200L3 9.600 9.300 9z', ligne: 'M4 20L20 4', cote: 'M3 7v10M21 7v10M3 12h18M7 9l-4 3 4 3M17 9l4 3-4 3',
  recadrer: 'M7 2v15h15M2 7h15v15', baguette: 'M4 20L14 10M16 3v4M14 5h4M20 9v3M18.500 10.500h3M9 4v2M8 5h2', lasso: 'M12 4c5 0 9 2.500 9 6s-4 6-9 6-9-2.500-9-6 4-6 9-6M7 15c-1 2 0 4 2 5', gomme: 'M4 15L14 5l6 6-8 8H8zM10 9l6 6M8 19h12', pinceau: 'M20 4L10 14M10 14c-3-1-5 1-5 3s-1 3-2 3c5 1 9-1 8-5z', tampon: 'M9 11c0-3-1-3-1-5a4 4 0 0 1 8 0c0 2-1 2-1 5h4v4H5v-4zM5 19h14', main: 'M7 12V6a1.500 1.500 0 0 1 3 0v5V4a1.500 1.500 0 0 1 3 0v7V5a1.500 1.500 0 0 1 3 0v7V8a1.500 1.500 0 0 1 3 0v7c0 4-2 6-6 6-3 0-5-1-7-4l-3-4c0-2 2-2 4-1', loupe: 'M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12M14.500 14.500L20 20'
}
let presse = null
const pages1 = () => { const m = page(); return [0, 0, m.largeur, m.hauteur] }
const retirer = ids => { for (const id of ids) { const t = trouver(page(), id); if (t) t.parent.enfants.splice(t.index, 1) } }
const ordonner = (sens) => {
  const ns = noeuds(); if (!ns.length) return
  avant()
  const par = new Map(); for (const n of ns) { const t = trouver(page(), n.id); if (!par.has(t.parent)) par.set(t.parent, []); par.get(t.parent).push(n) }
  for (const [p, l] of par) { const s = new Set(l), e = p.enfants
    if (sens === 'haut') p.enfants = [...e.filter(n => !s.has(n)), ...e.filter(n => s.has(n))]
    else if (sens === 'bas') p.enfants = [...e.filter(n => s.has(n)), ...e.filter(n => !s.has(n))]
    else if (sens === 1) { for (let i = e.length - 2; i >= 0; i--) if (s.has(e[i]) && !s.has(e[i + 1])) [e[i], e[i + 1]] = [e[i + 1], e[i]] } else for (let i = 1; i < e.length; i++) if (s.has(e[i]) && !s.has(e[i - 1])) [e[i], e[i - 1]] = [e[i - 1], e[i]] }
  marquer()
}
const aligner = (ax, pos) => {
  const ns = noeuds(); if (!ns.length) return
  const c = ns.length > 1 ? boiteSel() : pages1()
  avant()
  for (const n of ns) { const b = boite(n, boiteTexte), d = pos === 0 ? c[ax] - b[ax] : pos === 1 ? c[ax + 2] - b[ax + 2] : (c[ax] + c[ax + 2] - b[ax] - b[ax + 2]) / 2; transformer(n, ax ? translation(0, d) : translation(d, 0)) }
  marquer()
}
const repartir = ax => {
  const l = noeuds().map(n => ({ n, b: boite(n, boiteTexte) })).sort((a, b) => a.b[ax] + a.b[ax + 2] - b.b[ax] - b.b[ax + 2]); if (l.length < 3) return
  avant()
  const esp = (l.at(-1).b[ax] - l[0].b[ax + 2] - l.slice(1, -1).reduce((a, q) => a + q.b[ax + 2] - q.b[ax], 0)) / (l.length - 1); let x = l[0].b[ax + 2] + esp
  for (const q of l.slice(1, -1)) { const d = x - q.b[ax]; transformer(q.n, ax ? translation(0, d) : translation(d, 0)); x += q.b[ax + 2] - q.b[ax] + esp }
  marquer()
}
// Objets choisis, dans l'ordre d'empilement (dessous d'abord)
const empiles = () => { const s = new Set(S.sel), r = []; for (const c of page().calques) visiter(c.enfants, n => { if (s.has(n.id)) r.push(n) }); return r }
const enSubs = n => { if (n.type === 'chemin') return { subs: n.subs, pi: n.pairImpair }; if (n.type === 'texte') return { subs: traceTexte(n), pi: false }; if (n.type === 'groupe') { let p = null; for (const e of n.enfants) { const q = enSubs(e); if (!q) continue; const c = versPaper(q.subs, q.pi); p = p ? p.unite(c, { insert: false }) : c } return p ? { subs: depuisPaper(p), pi: false } : null } return null }
const combiner = op => {
  const l = empiles(), f = l.map(enSubs)
  if (l.length < 2) return dire('Sélectionnez au moins deux formes.')
  if (f.some(q => !q)) return dire('Combiner fonctionne avec des formes et des textes, pas avec des images. Pour une image, utilisez « Masquer avec la forme ».', 'erreur')
  avant()
  let p = versPaper(f[0].subs, f[0].pi)
  if (op === 'subtract') { for (const q of f.slice(1)) p = p.subtract(versPaper(q.subs, q.pi), { insert: false }) } else for (const q of f.slice(1)) p = p[op](versPaper(q.subs, q.pi), { insert: false })
  const subs = depuisPaper(p), st = op === 'subtract' ? l[0] : l.at(-1), feuille = st.type === 'groupe' ? (() => { let r; visiter(st.enfants, x => { r = r || (x.type === 'chemin' ? x : null) }); return r || {} })() : st
  if (!subs.length) { annuler(); return dire('Il ne reste rien : les formes ne se touchent pas.') }
  const t = trouver(page(), l.at(-1).id), n = chemin(subs, { nom: 'Forme combinée', fond: feuille.fond ?? null, contour: feuille.contour ?? null, ep: feuille.ep ?? 1, joint: feuille.joint ?? 0, opacite: st.opacite })
  t.parent.enfants.splice(t.index + 1, 0, n); retirer(l.map(q => q.id)); marquer(); selectionner([n.id])
}
const tournerSel = a => { const b = boiteSel(); if (!estVide(b)) T.transformerSel(rotationAutour(a, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2)) }
const miroir = (x, y) => { const b = boiteSel(); if (!estVide(b)) T.transformerSel(echelleAutour(x, y, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2)) }

const C = {
  nouveau: D.nouveau, ouvrir: () => F.ouvrir(), importer: () => F.importer(), enregistrer: () => F.enregistrer(), enregistrerSous: () => F.enregistrer(true),
  exporter: () => D.dialogueExport(), bat: D.preparerBat, controlerPdf: D.controlerPdf, reglages: D.reglages, aide: D.aide, vectoriser: D.vectoriserImage, fond: D.enleverFond, detourer: D.detourerImage, resolution: D.tailleImage, decoupe: () => D.contourAuto('decoupe'), soutien: () => D.contourAuto('blanc'),
  annuler, retablir,
  copier () { if (!S.sel.length) return; presse = structuredClone(empiles()); window.api.role('copy') },
  couper () { if (!S.sel.length) return; C.copier(); C.supprimer() },
  async coller () {
    if (!S.doc) return
    if (!presse) return dire('Rien à coller. Pour une image, utilisez « Importer » ou glissez le fichier.')
    avant(); const l = presse.map(cloner); l.forEach(n => transformer(n, translation(12, 12))); if (!T.inserer(l)) annuler(); presse = structuredClone(l)
  },
  dupliquer () { if (!S.sel.length) return; avant(); const r = []; for (const n of empiles()) { const t = trouver(page(), n.id), c = cloner(n); transformer(c, translation(12, 12)); t.parent.enfants.splice(t.index + 1, 0, c); r.push(c.id) } selectionner(r); marquer() },
  supprimer () { if (S.outil === 'points' && T.supprimerPoints()) return; if (!S.sel.length) return; avant(); retirer(S.sel); selectionner([]); marquer() },
  toutSelectionner () { selectionner(page().calques.filter(c => c.visible !== false && !c.verrou).flatMap(c => c.enfants.filter(n => n.visible !== false && !n.verrou).map(n => n.id))) },
  deselectionner: () => selectionner([]),
  grouper () { const l = empiles(); if (l.length < 2) return; avant(); const t = trouver(page(), l.at(-1).id), g = groupe(l); t.parent.enfants.splice(t.index + 1, 0, g); const s = new Set(l.map(n => n.id)); for (const c of page().calques) c.enfants = c.enfants.filter(n => !s.has(n.id)); visiterPage(page(), n => { if (n.enfants && n !== g) n.enfants = n.enfants.filter(x => !s.has(x.id)) }); selectionner([g.id]); marquer() },
  degrouper () { const l = noeuds().filter(n => n.type === 'groupe'); if (!l.length) return; avant(); const r = []; for (const g of l) { const t = trouver(page(), g.id); if (g.opacite < 1) g.enfants.forEach(n => { n.opacite *= g.opacite }); t.parent.enfants.splice(t.index, 1, ...g.enfants); r.push(...g.enfants.map(n => n.id)) } selectionner(r); marquer() },
  devant: () => ordonner('haut'), derriere: () => ordonner('bas'), avancer: () => ordonner(1), reculer: () => ordonner(-1),
  alignerG: () => aligner(0, 0), alignerCH: () => aligner(0, 2), alignerD: () => aligner(0, 1), alignerH: () => aligner(1, 0), alignerCV: () => aligner(1, 2), alignerB: () => aligner(1, 1), repartirH: () => repartir(0), repartirV: () => repartir(1),
  reunir: () => combiner('unite'), soustraire: () => combiner('subtract'), intersection: () => combiner('intersect'), exclure: () => combiner('exclude'),
  masquer () { const l = empiles(); if (l.length < 2) return dire('Sélectionnez l\'image et la forme placée au-dessus.'); const f = enSubs(l.at(-1)); if (!f) return dire('L\'objet du dessus doit être une forme ou un texte.', 'erreur'); avant(); const t = trouver(page(), l.at(-1).id), g = groupe(l.slice(0, -1), { nom: 'Masque', clip: { subs: f.subs, pairImpair: f.pi } }); t.parent.enfants.splice(t.index + 1, 0, g); const s = new Set(l.map(n => n.id)); const net = p => { p.enfants = p.enfants.filter(n => !s.has(n.id)); p.enfants.forEach(n => n !== g && n.enfants && net(n)) }; page().calques.forEach(net); selectionner([g.id]); marquer() },
  demasquer () { const n = seul(); if (!n?.clip) return dire('Cet objet n\'a pas de masque.'); avant(); const t = trouver(page(), n.id); t.parent.enfants.splice(t.index, 1, ...n.enfants); selectionner(n.enfants.map(q => q.id)); marquer() },
  vectoriserTexte () { const l = noeuds(); if (!l.length) return; avant(); for (const n of l) { const t = trouver(page(), n.id); [t.parent.enfants[t.index]] = vectoriserTextes([n], traceTexte) } marquer(); signaler('sel') },
  async contourEnForme () {
    const l = noeuds().filter(n => n.origine); if (!l.length) return dire('Ce tracé ne vient pas d\'un texte.')
    await listerPolices()
    const absent = new Set(), pol = l.map(n => { const p = deviner(n.origine.police); if (!p) absent.add(n.origine.police); return p || 'Atelier Sans' })
    await attendre(pol); avant()
    const r = l.map((n, i) => { const t = trouver(page(), n.id), o = n.origine, q = texte(o.texte.trimEnd(), 0, 0, { nom: o.texte.trim().slice(0, 30), police: pol[i], corps: o.corps, m: o.m, fond: n.fond, contour: n.contour, ep: n.ep, opacite: n.opacite }); t.parent.enfants[t.index] = q; return q.id })
    selectionner(r); marquer(); if (absent.size) dire(`Police « ${[...absent].join(', ')} » absente : une autre est utilisée. L'aspect change.`, 'erreur')
  },
  pivoterG: () => tournerSel(-Math.PI / 2), pivoterD: () => tournerSel(Math.PI / 2), miroirH: () => miroir(-1, 1), miroirV: () => miroir(1, -1),
  zoomPlus: () => T.zoomer(1.35), zoomMoins: () => T.zoomer(1 / 1.35), zoomPage: () => T.cadrer(), zoomReel: T.zoomReel,
  apercu () { S.apercu = !S.apercu; signaler('doc'); signaler('outil') }, controle: () => allerOnglet('controle'),
  ajusterPage () { const p = page(), b = boites(p.calques.filter(c => c.visible !== false).flatMap(c => c.enfants), boiteTexte, true); if (estVide(b)) return dire('La page est vide.'); avant(); p.calques.forEach(c => c.enfants.forEach(n => transformer(n, translation(-b[0], -b[1])))); p.largeur = b[2] - b[0]; p.hauteur = b[3] - b[1]; marquer(); T.cadrer(); signaler('sel') },
  toutCmjn () { avant(); const f = c => c?.t === 'rvb' ? { t: 'cmjn', v: enCmjn(c) } : c?.t === 'deg' ? { ...c, etapes: c.etapes.map(e => ({ ...e, c: f(e.c) })) } : c; S.doc.pages.forEach(p => visiterPage(p, n => { if (n.fond) n.fond = f(n.fond); if (n.contour) n.contour = f(n.contour) })); marquer(); signaler('sel'); dire('Toutes les couleurs sont en CMJN.') }
}
const SANS_DOC = new Set(['nouveau', 'ouvrir', 'importer', 'reglages', 'aide', 'controlerPdf'])
S.commande = id => {
  const a = document.activeElement, saisie = a && (/TEXTAREA/.test(a.tagName) || (a.tagName === 'INPUT' && !/range|checkbox|color/.test(a.type)))
  if (saisie && { annuler: 1, retablir: 1, copier: 1, couper: 1, coller: 1, toutSelectionner: 1 }[id]) return window.api.role({ annuler: 'undo', retablir: 'redo', copier: 'copy', couper: 'cut', coller: 'paste', toutSelectionner: 'selectAll' }[id])
  if (document.querySelector('.voile') && id !== 'annuler') return
  if (!C[id] || (!S.doc && !SANS_DOC.has(id))) return
  fermerCouleurs()
  return C[id]()
}
S.chargerProfil = async (octets, nom) => { S.tables = await moteur('profil', octets ? { octets, nom } : {}); poserTables(S.tables); signaler('doc'); signaler('sel') }

function barre () {
  const b = (t, cmd, cls, titre) => h('button', { className: cls || '', onclick: () => S.commande(cmd), 'data-cmd': cmd, title: titre }, t)
  document.getElementById('barre').replaceChildren(b('Nouveau', 'nouveau'), b('Ouvrir', 'ouvrir'), b('Importer', 'importer', '', 'Ajouter un logo ou une image au document'), b('Enregistrer', 'enregistrer'), h('i', { className: 'sep' }), h('button', { id: 'annuler', title: 'Annuler', 'aria-label': 'Annuler', className: 'ic', onclick: () => S.commande('annuler') }, icone('M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3')), h('button', { id: 'retablir', title: 'Rétablir', 'aria-label': 'Rétablir', className: 'ic', onclick: () => S.commande('retablir') }, icone('M16 5l4 4-4 4M20 9H10a5 5 0 0 0 0 10h3')), h('span', { id: 'nomDoc' }), h('i', { className: 'vide' }), b('Contrôle', 'controle'), b('Préparer le BAT', 'bat'), b('Exporter', 'exporter', 'principal'))
  document.getElementById('outils').replaceChildren(...T.OUTILS.map(o => o ? h('button', { title: `${o[1]} (${o[2]})`, 'data-outil': o[0], 'aria-label': o[1], onclick: () => T.choisirOutil(o[0]) }, icone(ICONES[o[0]])) : h('hr')))
  document.getElementById('pied').replaceChildren(h('div', { id: 'pages' }), h('i', { className: 'vide' }), h('span', { id: 'position' }), h('button', { onclick: () => S.commande('zoomMoins'), title: 'Réduire' }, '−'), h('button', { id: 'zoom', onclick: () => S.commande('zoomPage'), title: 'Voir toute la page' }, '100 %'), h('button', { onclick: () => S.commande('zoomPlus'), title: 'Agrandir' }, '+'))
}
function peindrePied () {
  const p = document.getElementById('pages'); if (!S.doc) return p.replaceChildren()
  const aller = i => { S.doc.page = i; S.calque = null; selectionner([]); signaler('page'); T.cadrer() }
  p.replaceChildren(...S.doc.pages.map((q, i) => h('button', { className: i === S.doc.page ? 'actif' : '', onclick: () => aller(i), title: 'Double-clic pour renommer', ondblclick: e => { const c = h('input', { type: 'text', value: q.nom }); c.onblur = () => { avant(); q.nom = c.value || q.nom; marquer(); signaler('page') }; c.onkeydown = k => { if (k.key === 'Enter') c.blur() }; e.target.replaceWith(c); c.focus(); c.select() } }, q.nom)),
    h('button', { title: 'Ajouter une page', onclick: () => { avant(); const c = page(); S.doc.pages.splice(S.doc.page + 1, 0, nouvellePage(S.doc.pages.length === 1 ? 'Verso' : 'Page ' + (S.doc.pages.length + 1), c.largeur, c.hauteur)); marquer(); aller(S.doc.page + 1) } }, '+'), S.doc.pages.length < 2 ? '' : h('button', { title: 'Supprimer cette page', onclick: () => { avant(); S.doc.pages.splice(S.doc.page, 1); marquer(); aller(Math.max(0, S.doc.page - 1)) } }, '−'))
}
abonner(m => {
  document.body.classList.toggle('sansDoc', !S.doc)
  if (S.doc) { const p = peut(); document.getElementById('annuler').disabled = !p.annuler; document.getElementById('retablir').disabled = !p.retablir; document.getElementById('nomDoc').textContent = S.doc.nom + (S.modifie ? ' (modifié)' : ''); document.getElementById('zoom').textContent = Math.round(S.vue.z / (96 / 72) * 100) + ' %'; window.api.titre(S.doc.nom + ' - Atelier BAT', S.modifie, S.fichier) }
  if (['doc', 'sel', 'nouveau', 'page', 'panneau', 'polices'].some(k => m.has(k))) peindrePanneau(m)
  if (['outil', 'sel', 'nouveau'].some(k => m.has(k))) { peindreOptions(); document.querySelectorAll('#outils button').forEach(b => b.classList.toggle('actif', b.dataset.outil === S.outil)) }
  if (['doc', 'page', 'nouveau'].some(k => m.has(k))) peindrePied()
})
document.addEventListener('keydown', e => {
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && !/range|checkbox|color/.test(e.target.type)) { if (e.key === 'Escape') e.target.blur(); return }
  if (document.querySelector('.voile') || !S.doc) return
  if (e.code === 'Space') { e.preventDefault(); T.barreEspace(true); return }
  if (e.metaKey || e.ctrlKey) return
  if (e.key === 'Escape') { fermerCouleurs(); return T.echap() }
  if (e.key === 'Enter') { if (T.plume) return T.finirPlume(); const n = seul(); if (n?.type === 'texte') { e.preventDefault(); T.editerTexte(n) } return }
  if (e.key === 'Delete' || e.key === 'Backspace') return S.commande('supprimer')
  const f = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
  if (f) { e.preventDefault(); const k = 72 / 25.4 * (e.shiftKey ? 1 : 0.1); return T.deplacerSel(f[0] * k, f[1] * k) }
  if (e.altKey) return
  const o = T.OUTILS.find(q => q && q[2] === e.key.toUpperCase())
  if (o) T.choisirOutil(o[0])
  if (e.key === '[' || e.key === ']') { S.brosse.taille = Math.max(1, Math.min(300, S.brosse.taille * (e.key === ']' ? 1.25 : 0.8))); signaler('outil') }
})
document.addEventListener('keyup', e => { if (e.code === 'Space') T.barreEspace(false) })
document.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault() })
document.addEventListener('drop', async e => {
  if (!e.dataTransfer.files.length) return
  e.preventDefault()
  const l = []; for (const f of e.dataTransfer.files) { const c = await window.api.autoriser(f); if (c) l.push(c); else dire(`« ${f.name} » : ce format n'est pas accepté.`, 'erreur') }
  if (l.length) S.doc ? F.importer(l) : F.ouvrir(l[0])
})
window.api.sur('commande', id => S.commande(id))
window.api.sur('annonce', t => dire(t))
window.api.sur('fichier', f => F.ouvrir(f))
window.api.sur('fermeture', async () => { if (await F.verifierAvantPerte()) { await window.api.garderRecuperation(null); window.api.fermer() } })

async function demarrer () {
  barre(); T.monter(document.getElementById('toile'))
  document.getElementById('accueil').replaceChildren(h('h1', {}, 'Atelier BAT'), h('p', {}, 'Retouche, dessin vectoriel et bons à tirer.'), h('div', { className: 'choix' },
    h('button', { onclick: () => S.commande('ouvrir') }, h('b', {}, 'Ouvrir un fichier'), h('small', {}, 'PDF, AI, EPS, SVG, PSD, PNG, JPEG, TIFF')), h('button', { onclick: () => S.commande('nouveau'), id: 'accueilNouveau' }, h('b', {}, 'Nouveau document'), h('small', {}, 'Étiquette, carte, flyer, sac, t-shirt')), h('button', { onclick: () => S.commande('controlerPdf') }, h('b', {}, 'Contrôler un PDF'), h('small', {}, 'Encres, résolution, fonds perdus')), h('button', { onclick: () => S.commande('aide') }, h('b', {}, 'Premiers pas'), h('small', {}, 'Le parcours en sept étapes'))), h('p', { className: 'note' }, 'Vous pouvez aussi glisser un fichier ici.'))
  const [r] = await Promise.all([window.api.reglages(), preparerPolices()])
  Object.assign(S.reglages, r)
  try { if (r.profil) await S.chargerProfil(Uint8Array.from(atob(r.profil.b64), c => c.charCodeAt(0)), r.profil.nom); else await S.chargerProfil() } catch { await S.chargerProfil() }
  document.body.classList.remove('charge')
  listerPolices()
  const s = await window.api.recuperation()
  if (s && !S.doc) { const q = await window.api.question({ message: 'Reprendre le travail non enregistré ?', detail: 'Atelier BAT s\'est fermé sans enregistrer votre dernier document.', boutons: ['Reprendre', 'Plus tard', 'Abandonner'] }); if (q === 0) await F.recuperer(s).catch(e => dire(e.message, 'erreur')); if (q === 2) window.api.garderRecuperation(null) }
  setInterval(() => { F.secours(); menage() }, 45000)
}
window.atelier = { polices, S, C, T, F, D, images, rendu, page, noeuds, rendreZone, boiteTexte, outilsBat, facteur, calqueCourant }
demarrer()

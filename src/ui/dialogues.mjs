// Fenêtres : nouveau document, vectorisation, fond, résolution, export, BAT, réglages, aide.
import { S, h, page, moteur, patience, dire, avant, marquer, signaler, seul, noeuds, boiteSel, poserDoc, nouveauDoc, selectionner } from './etat.mjs'
import { mm, enMm, rectangle, ellipse, transformerSubs, facteur, gonfler, mul } from '../commun/geo.mjs'
import { chemin, groupe, nouveauCalque, trouver, boite, visiter } from '../commun/modele.mjs'
import { rvbVersCmjn, DECOUPE, SOUTIEN, lireAse, nomCouleur, hexRvb, enHex } from '../commun/couleur.mjs'
import { images, ajouter, copie, ctx2, toile, coup, retirerCouleur, fondDuBord, rendu } from './images.mjs'
import { rendreZone } from './rendu.mjs'
import { gabaritSac, gabaritTshirt, planche, AVERTISSEMENT, controler } from '../commun/bat.mjs'
import { SACS, patron, nomTaille, techniquesDe, rectoSeul, ficheBat } from '../commun/sacs.mjs'
import { outilsBat, boiteTexte, manque } from './polices.mjs'
import { exporter, fabriquerPdf, verifier, policesDe, verifierAvantPerte } from './fichiers.mjs'
import { pastille } from './couleurs.mjs'

const nb = (v, d = 1) => (+v).toLocaleString('fr-FR', { maximumFractionDigits: d })
export function fenetre (titre, contenu, boutons = [], { large = false, ferme } = {}) {
  return new Promise(resolve => {
    const fin = v => { d.remove(); document.removeEventListener('keydown', touche, true); ferme?.(); resolve(v) }
    const d = h('div', { className: 'voile' }, h('div', { className: 'fenetre' + (large ? ' large' : ''), role: 'dialog', 'aria-label': titre }, h('header', {}, h('h2', {}, titre), h('button', { className: 'fermer', title: 'Fermer', onclick: () => fin(null) }, '×')), h('div', { className: 'contenu' }, contenu), boutons.length ? h('footer', {}, boutons.map(b => h('button', { className: b.principal ? 'principal' : '', id: b.id, disabled: b.inactif, onclick: async () => { const v = await b.fn?.(); if (v !== false) fin(v ?? b.valeur ?? true) } }, b.texte))) : ''))
    const touche = e => { if (e.key === 'Escape') { e.stopPropagation(); fin(null) } if (e.key === 'Enter' && !/TEXTAREA|BUTTON|SELECT/.test(e.target.tagName)) { e.preventDefault(); d.querySelector('footer .principal')?.click() } }
    document.addEventListener('keydown', touche, true)
    document.body.append(d)
    d.querySelector('.contenu input, footer .principal')?.focus()
  })
}
const champ = (l, e, aide) => h('label', { className: 'champ' }, l, e, aide && h('small', {}, aide))
const nombre = (v, o = {}) => h('input', { type: 'number', value: v, step: 'any', min: 0, ...o })
const coche = (l, v, fn, id) => h('label', { className: 'coche' }, h('input', { type: 'checkbox', checked: v, id, onchange: e => fn?.(e.target.checked) }), l)

// Miniature d'un patron, dessinée par le même moteur que la page
function miniature (m, t, c, taille, cotes = false) {
  const g = patron(m, t, c, { cotes }), b = boite(g, boiteTexte, true), z = gonfler(b, 6), k = taille / Math.max(z[2] - z[0], z[3] - z[1])
  visiter([g], n => { if (n.contour) n.ep = Math.max(n.ep, 0.7 / k) }) // traits visibles même en petit
  const v = rendreZone({ calques: [{ ...nouveauCalque('Sac', 'produit'), enfants: [g] }] }, z, k * 3, { papier: null })
  v.style.width = v.width / 3 + 'px'; return v
}
export async function nouveau () {
  const F = [['Carte de visite', 85, 55, 3], ['A6', 105, 148, 3], ['Flyer A5', 148, 210, 3], ['A4', 210, 297, 3], ['Affiche A3', 297, 420, 3], ['Étiquette ronde', 50, 50, 2, 'rond'], ['Étiquette rectangle', 80, 50, 2, 'coins'], ['Logo (libre)', 100, 100, 0], ['Sac papier', 320, 360, 0, 'sac'], ['T-shirt', 520, 720, 0, 'tshirt']]
  let choix = F[3]
  const nom = h('input', { type: 'text', value: 'Sans titre' }), L = nombre(210), H = nombre(297), fp = nombre(3), pages = h('select', {}, h('option', { value: 1 }, 'Recto seul'), h('option', { value: 2 }, 'Recto et verso'))
  const P = nombre(220), po = h('select', {}, ['plates', 'torsadées', 'aucune'].map(v => h('option', { value: v }, v))), sac = h('div', { className: 'ligne', hidden: true }, champ('Profondeur (soufflet), mm', P), champ('Poignées', po))
  const g = h('div', { className: 'formats' })
  const dessin = () => g.replaceChildren(...F.map(f => { const z = 44 / Math.max(f[1], f[2]); return h('button', { className: f === choix ? 'actif' : '', 'data-format': f[0], onclick: () => { choix = f; L.value = f[1]; H.value = f[2]; fp.value = f[3]; sac.hidden = f[4] !== 'sac'; dessin() } }, h('i', { style: { width: f[1] * z + 'px', height: f[2] * z + 'px', borderRadius: f[4] === 'rond' ? '50%' : f[4] === 'coins' ? '6px' : '1px', background: f[4] === 'sac' ? '#c6a47d' : '#fff' } }), f[0], h('small', {}, `${f[1]} × ${f[2]} mm`)) }))
  dessin()
  // ---- patrons de sacs ----
  let famille = 'formats', m = SACS[0]
  const liste = v => v.map(x => h('option', { value: x }, x))
  const ta = h('select', { id: 'tailleSac', onchange: () => voir() }), co = h('select', { id: 'couleurSac', onchange: () => { techniques(); voir() } }), te = h('select', { id: 'techniqueSac', onchange: () => faces() }), vue = h('div', { className: 'vueSac' })
  const note = h('p', { className: 'note' }), galerie = h('div', { className: 'formats sacs' }), libres = h('div', {}, g, h('div', { className: 'ligne' }, champ('Largeur, mm', L), champ('Hauteur, mm', H), champ('Fond perdu, mm', fp, 'Marge coupée après impression')), sac)
  const taille = () => m.tailles[+ta.value]
  const faces = () => { const u = famille !== 'formats' && rectoSeul(m, te.value); if (u) pages.value = '1'; pages.disabled = u; pages.title = u ? 'Ce marquage se fait au recto seulement' : '' }
  const techniques = () => { const v = te.value, l = techniquesDe(m, co.value); te.replaceChildren(h('option', { value: '' }, 'À préciser'), ...liste(l)); te.value = l.includes(v) ? v : l[0] || ''; faces() }
  const voir = () => { const [x, , y, , z] = taille(), zo = z || m.zone; vue.replaceChildren(miniature(m, taille(), co.value, 230, true)); note.textContent = zo ? `Zone de marquage ${nb(zo[0] / 10)} × ${nb(zo[1] / 10)} cm. Sa place sur le sac est indicative.` : 'Zone imprimable : à demander au fabricant.' }
  const choisir = q => { m = q; ta.replaceChildren(...m.tailles.map((t, i) => h('option', { value: i }, nomTaille(t)))); ta.value = m.depart || 0; co.replaceChildren(...liste(m.couleurs)); techniques(); voir(); galerie.querySelectorAll('button').forEach(b => b.classList.toggle('actif', b.dataset.sac === m.id)) }
  const partie = h('div', { hidden: true }, galerie, h('div', { className: 'choixSac' }, vue, h('div', {}, champ('Taille', ta), champ('Couleur du sac', co), champ('Marquage', te), note)))
  const familles = h('div', { className: 'familles' }, [['formats', 'Formats'], ['papier', 'Sacs papier'], ['reutilisable', 'Sacs réutilisables']].map(([k, t]) => h('button', { 'data-famille': k, className: k === famille ? 'actif' : '', onclick: () => {
    famille = k; familles.querySelectorAll('button').forEach(b => b.classList.toggle('actif', b.dataset.famille === k)); libres.hidden = k !== 'formats'; partie.hidden = k === 'formats'
    if (k === 'formats') return faces()
    const l = SACS.filter(q => q.type === k); galerie.replaceChildren(...l.map(q => h('button', { 'data-sac': q.id, onclick: () => choisir(q) }, miniature(q, q.tailles[q.depart || 0], q.couleurs[0], 64), q.nom))); choisir(l[0])
  } }, t)))
  const r = await fenetre('Nouveau document', [familles, libres, partie, h('div', { className: 'ligne' }, champ('Nom', nom), champ('Pages', pages))], [{ texte: 'Annuler', fn: () => null, valeur: null }, { texte: 'Créer', principal: true, id: 'creer', fn: () => famille !== 'formats' || (+L.value > 0 && +H.value > 0 && +L.value <= 5000 && +H.value <= 5000) || (dire('Indiquez une largeur et une hauteur entre 1 et 5000 mm.', 'erreur'), false) }], { large: true })
  if (r !== true || !await verifierAvantPerte()) return
  const modele = famille !== 'formats' && m
  if (modele) { choix = ['', 0, 0, 0, 'modele']; [L.value, , H.value] = taille(); fp.value = 0; if (nom.value.trim() === 'Sans titre') nom.value = m.nom }
  const l = +L.value, k = +H.value, d = nouveauDoc({ nom: nom.value.trim() || 'Sans titre', largeur: mm(l), hauteur: mm(k), fondPerdu: mm(+fp.value || 0) }), p = d.pages[0]
  p.calques[0].nom = 'Impression'
  if (choix[4] === 'rond') p.calques.push({ ...nouveauCalque('Découpe', 'decoupe'), enfants: [chemin(ellipse(mm(l) / 2, mm(k) / 2, mm(l) / 2, mm(k) / 2), { nom: 'Contour de découpe', contour: DECOUPE, ep: 0.7 })] })
  if (choix[4] === 'coins') p.calques.push({ ...nouveauCalque('Découpe', 'decoupe'), enfants: [chemin(rectangle(0, 0, mm(l), mm(k), mm(3)), { nom: 'Contour de découpe', contour: DECOUPE, ep: 0.7 })] })
  if (choix[4] === 'sac') { p.calques.unshift({ ...nouveauCalque('Sac', 'produit'), verrou: true, enfants: [gabaritSac({ L: l, P: +P.value || 0, H: k, poignees: po.value })] }); p.nom = 'Face'; d.bat.dimension = `L${nb(l / 10)}×P${nb((+P.value || 0) / 10)}×H${nb(k / 10)} cm`; d.bat.produit = 'Sac papier kraft' + (po.value === 'aucune' ? '' : '\npoignées ' + po.value) }
  if (choix[4] === 'tshirt') { p.calques.unshift({ ...nouveauCalque('T-shirt', 'produit'), verrou: true, enfants: [gabaritTshirt({ L: l })] }); p.nom = 'Face'; d.bat.produit = 'T-shirt' }
  if (modele) { p.calques.unshift({ ...nouveauCalque('Sac', 'produit'), verrou: true, enfants: [patron(m, taille(), co.value)] }); p.nom = 'Face'; Object.assign(d.bat, ficheBat(m, taille(), co.value, te.value)) }
  if (choix[4]) S.calque = null
  if (pages.value === '2') { const v = structuredClone(p); v.id += 'v'; v.nom = ['tshirt', 'sac', 'modele'].includes(choix[4]) ? 'Dos' : 'Verso'; v.calques.forEach(c => { c.id += 'v'; const f = n => { n.id += 'v'; n.enfants?.forEach(f) }; c.enfants.forEach(f) }); d.pages.push(v) }
  poserDoc(d); S.calque = p.calques.find(c => c.role === 'impression').id
}
export async function demanderPage (q) {
  const choisies = new Set([0])
  const g = h('div', { className: 'vignettes' })
  const maj = () => g.replaceChildren(...q.pages.map((p, i) => h('button', { className: choisies.has(i) ? 'actif' : '', onclick: () => { choisies.has(i) ? choisies.delete(i) : choisies.add(i); maj() } }, p.vignette ? h('img', { src: URL.createObjectURL(new Blob([p.vignette])) }) : h('i', {}), `Page ${i + 1}`)))
  maj()
  const r = await fenetre(`Ce fichier a ${q.total} pages`, [h('p', {}, 'Choisissez la ou les pages à ouvrir.'), g], [{ texte: 'Tout choisir', fn: () => { q.pages.forEach((_, i) => choisies.add(i)); maj(); return false } }, { texte: 'Ouvrir', principal: true, fn: () => choisies.size > 0 }], { large: true })
  return r ? [...choisies].sort((a, b) => a - b) : null
}

// Un noir ou un gris à peine teinté par la compression JPEG redevient neutre : il s'imprimera en noir seul
const neutre = c => { const m = (c[0] + c[1] + c[2]) / 3; return Math.max(...c) - Math.min(...c) < 0.05 ? [m, m, m] : c }
// ---------- vectorisation ----------
export async function vectoriserImage () {
  const n = seul()
  if (n?.type !== 'image') return dire('Sélectionnez d\'abord une image.')
  const src = rendu(n), max = 1000, f = Math.min(1, max / Math.max(src.width, src.height))
  const o = { couleurs: 0, detail: 12, lissage: 0.4, coins: 0.5, bruit: true, retirerFond: true, empile: true, noirBlanc: false, seuil: 0.5 }
  const donnees = ctx2(src).getImageData(0, 0, src.width, src.height), info = h('p', { className: 'note', id: 'infoTrace' }, 'Calcul…')
  const cv = toile(src.width * f, src.height * f); cv.id = 'apercuTrace'
  let res = null, tour = 0, attente = 0, montrer = 'resultat', enlevees = new Set(), occupe = false
  const dessin = () => {
    const x = cv.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cv.width, cv.height)
    if (montrer === 'original' || !res) { x.drawImage(src, 0, 0, cv.width, cv.height); return }
    x.setTransform(cv.width / res.largeur, 0, 0, cv.height / res.hauteur, 0, 0)
    res.formes.forEach((q, i) => { if (enlevees.has(i)) return; const c = enHex({ t: 'rvb', v: q.rvb }); const p = new Path2D(); for (const s of q.subs) { const P = s.p; p.moveTo(P[0][0], P[0][1]); for (let k = 1; k <= P.length; k++) { const a = P[k - 1], b = P[k % P.length]; p.bezierCurveTo(a[4], a[5], b[2], b[3], b[0], b[1]) } p.closePath() } if (montrer === 'contours') { x.strokeStyle = '#1f6feb'; x.lineWidth = res.largeur / cv.width; x.stroke(p) } else { x.fillStyle = c; x.fill(p) } })
  }
  const palette = h('div', { className: 'nuancier' })
  const calculer = async () => {
    if (occupe) { attente = 1; return }
    occupe = true; const t = ++tour
    info.textContent = 'Calcul…'
    try {
      const r = await moteur('vectoriser', { rgba: donnees.data, l: src.width, h: src.height, options: { ...o } })
      if (t === tour) { res = r; enlevees = new Set(); const p = r.formes.reduce((a, q) => a + q.subs.reduce((b, s) => b + s.p.length, 0), 0); info.textContent = r.formes.length ? `${r.formes.length} couleur${r.formes.length > 1 ? 's' : ''}, ${nb(p, 0)} points.` : 'Rien à vectoriser avec ces réglages.'; pal(); dessin() }
    } catch (e) { info.textContent = e.message }
    occupe = false
    if (attente) { attente = 0; calculer() }
  }
  const pal = () => palette.replaceChildren(...(res?.formes || []).map((q, i) => pastille({ t: 'rvb', v: q.rvb }, () => { enlevees.has(i) ? enlevees.delete(i) : enlevees.add(i); pal(); dessin() }, enlevees.has(i) ? 'Remettre cette couleur' : 'Enlever cette couleur', enlevees.has(i) ? 'barree' : '')))
  let delai; const change = () => { clearTimeout(delai); delai = setTimeout(calculer, 180) }
  const gliss = (l, k, a, b, p, aide, inverse) => champ(l, h('input', { type: 'range', min: a, max: b, step: p, value: inverse ? a + b - o[k] : o[k], oninput: e => { o[k] = inverse ? a + b - e.target.value : +e.target.value; change() } }), aide)
  const seuil = h('div', { hidden: true }, gliss('Plus ou moins de noir', 'seuil', 0.1, 0.9, 0.02))
  const nbC = h('select', { id: 'nbCouleurs', onchange: e => { o.noirBlanc = e.target.value === 'nb'; o.couleurs = +e.target.value || 0; seuil.hidden = !o.noirBlanc; change() } }, h('option', { value: 0 }, 'Automatique'), h('option', { value: 'nb' }, '1 couleur (noir)'), [2, 3, 4, 5, 6, 8, 10, 12, 16, 24, 32].map(v => h('option', { value: v }, `${v} couleurs, fond compris`)))
  calculer(); dessin()
  const petite = Math.max(src.width, src.height) < 300
  const r = await fenetre('Vectoriser', h('div', { className: 'deux' }, h('div', { className: 'apercu damier' }, cv), h('div', { className: 'cote' },
    h('div', { className: 'onglets petits' }, [['resultat', 'Résultat'], ['contours', 'Tracés'], ['original', 'Original']].map(([k, t]) => h('button', { className: k === montrer ? 'actif' : '', onclick: e => { montrer = k; e.target.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('actif', b === e.target)); dessin() } }, t))),
    champ('Couleurs', nbC), seuil, coche('Enlever le fond', o.retirerFond, v => { o.retirerFond = v; change() }),
    h('p', { className: 'sousTitre' }, 'Couleurs trouvées (cliquez pour en enlever)'), palette, info,
    gliss('Détails', 'detail', 1, 80, 1, 'À droite : garde les petits détails. À gauche : nettoie les poussières.', true), gliss('Douceur des courbes', 'lissage', 0, 1, 0.05), gliss('Angles vifs', 'coins', 0, 1, 0.05),
    coche('Réduire le grain (JPEG)', o.bruit, v => { o.bruit = v; change() }), coche('Couleurs sans superposition', !o.empile, v => { o.empile = !v; change() }), h('small', {}, 'À cocher pour la découpe de vinyle ou la sérigraphie.'),
    petite && h('p', { className: 'alerte' }, 'Image très petite : demandez si possible un fichier plus grand, le tracé sera plus fidèle.'))),
  [{ texte: 'Annuler', valeur: null, fn: () => null }, { texte: 'Vectoriser', principal: true, id: 'validerTrace', fn: async () => { while (occupe || attente) await new Promise(q => setTimeout(q, 60)); return res?.formes.length ? 'ok' : (dire('Aucun tracé avec ces réglages.', 'erreur'), false) } }], { large: true })
  if (r !== 'ok') return
  avant()
  const k = [n.l / res.largeur, 0, 0, n.h / res.hauteur, 0, 0], M = mul(k, n.m)
  const fs = res.formes.filter((_, i) => !enlevees.has(i)).map(q => { const c = { t: 'cmjn', v: rvbVersCmjn(neutre(q.rvb)) }; return chemin(transformerSubs(q.subs, M), { nom: nomCouleur(c), fond: c }) })
  const g = groupe(fs, { nom: 'Vectorisé : ' + n.nom }), t = trouver(page(), n.id)
  t.parent.enfants.splice(t.index + 1, 0, g); n.visible = false
  marquer(); selectionner([g.id]); dire('Image vectorisée. L\'originale est masquée dans les calques.')
}
export async function enleverFond () {
  const n = seul()
  if (n?.type !== 'image') return dire('Sélectionnez d\'abord une image.')
  let tol = 18, tout = false
  const orig = n.asset, g = h('input', { type: 'range', min: 2, max: 90, value: tol }), cv = toile(1, 1), info = h('p', { className: 'note' })
  let nouveau = null, t
  const calc = () => { const c = copie(orig), r = retirerCouleur(c, fondDuBord(c), tol, !tout); nouveau = c; const f = Math.min(1, 620 / Math.max(c.width, c.height)); cv.width = c.width * f; cv.height = c.height * f; cv.getContext('2d').drawImage(c, 0, 0, cv.width, cv.height); info.textContent = `${Math.round(r * 100)} % de l'image devient transparent.` }
  g.oninput = () => { tol = +g.value; clearTimeout(t); t = setTimeout(calc, 90) }
  calc()
  const r = await fenetre('Enlever le fond', h('div', { className: 'deux' }, h('div', { className: 'apercu damier' }, cv), h('div', { className: 'cote' }, champ('Tolérance', g, 'Augmentez si des restes de fond sont visibles, réduisez si le sujet est attaqué.'), coche('Enlever aussi cette couleur à l\'intérieur', false, v => { tout = v; calc() }), info, h('p', { className: 'note' }, 'Convient aux fonds unis. Pour une photo, utilisez plutôt « Détourer automatiquement ».'))), [{ texte: 'Annuler', valeur: null, fn: () => null }, { texte: 'Enlever le fond', principal: true, id: 'validerFond' }], { large: true })
  if (!r) return
  avant(); n.asset = ajouter(nouveau); marquer()
}
// Le sujet est trouvé par un modèle embarqué, sans Internet. Le pinceau sert à remettre ou effacer ce qu'il a mal jugé.
export async function detourerImage () {
  const n = seul()
  if (n?.type !== 'image') return dire('Sélectionnez d\'abord une image.')
  const src = images.get(n.asset).c, l = src.width, ht = src.height
  const v = await patience('Détourage…', async () => { const r = await window.api.detourer({ rgba: new Uint8Array(ctx2(src).getImageData(0, 0, l, ht).data.buffer), l, h: ht }); if (!r.ok) throw new Error(r.erreur); return r.valeur })
  if (!v) return
  const c = toile(l, ht), x = ctx2(c), propre = new ImageData(new Uint8ClampedArray(v.rgba.buffer, v.rgba.byteOffset, v.rgba.byteLength), l, ht), pile = []
  x.putImageData(propre, 0, 0); c.id = 'toileDetourage'
  const br = { taille: Math.max(6, Math.round(Math.max(l, ht) / 30)), durete: 0.8 }, base = Math.min(1, 600 / l, 520 / ht); let gomme = false, q = null
  const zone = h('div', { className: 'apercu damier libre' }, c), rond = h('div', { className: 'rond' }); zone.append(rond)
  const curseur = (min, max, val, fn, o = {}) => h('input', { type: 'range', min, max, value: val, oninput: e => fn(+e.target.value), ...o })
  let zoom = 1
  const taille = z => { const k = z / zoom, mx = zone.scrollLeft + zone.clientWidth / 2, my = zone.scrollTop + zone.clientHeight / 2; zoom = z; c.style.width = l * base * z + 'px'; c.style.height = ht * base * z + 'px'; zone.scrollLeft = mx * k - zone.clientWidth / 2; zone.scrollTop = my * k - zone.clientHeight / 2 }
  const pos = e => { const b = c.getBoundingClientRect(); return [(e.clientX - b.left) / b.width * l, (e.clientY - b.top) / b.height * ht] }
  const montrer = e => { const b = zone.getBoundingClientRect(), t = br.taille * base * zoom; Object.assign(rond.style, { display: 'block', width: t + 'px', height: t + 'px', left: e.clientX - b.left + zone.scrollLeft - t / 2 + 'px', top: e.clientY - b.top + zone.scrollTop - t / 2 + 'px' }) }
  const peindre = (a, b) => coup(x, a, b, br, null, gomme, gomme ? null : { c: src, dx: 0, dy: 0 })
  c.onpointerdown = e => { if (e.button) return; e.preventDefault(); c.setPointerCapture(e.pointerId); const s = toile(l, ht); s.getContext('2d').drawImage(c, 0, 0); pile.push(s); if (pile.length > (l * ht > 12e6 ? 3 : 10)) pile.shift(); retour.disabled = false; q = pos(e); peindre(q, q) }
  zone.onpointermove = e => { montrer(e); if (q) for (const ev of e.getCoalescedEvents?.() || [e]) { const p = pos(ev); peindre(q, p); q = p } }
  zone.onpointerleave = () => { rond.style.display = 'none' }
  c.onpointerup = c.onpointercancel = () => { q = null }
  const remettre = s => { x.clearRect(0, 0, l, ht); x.drawImage(s, 0, 0) }
  const retour = h('button', { id: 'annulerCoup', disabled: true, onclick: () => { const s = pile.pop(); if (s) remettre(s); retour.disabled = !pile.length } }, 'Annuler le dernier coup')
  const modes = [['Remettre', false, 'modeRemettre'], ['Effacer', true, 'modeEffacer']].map(([t, g, id]) => h('button', { id, className: g === gomme ? 'principal' : '', onclick: e => { gomme = g; modes.forEach(m => { m.className = m === e.currentTarget ? 'principal' : '' }) } }, t))
  const fonds = h('select', { onchange: e => { zone.classList.toggle('damier', !e.target.value); zone.style.background = e.target.value } }, [['Damier', ''], ['Blanc', '#fff'], ['Noir', '#111'], ['Rouge', '#d22']].map(([t, val]) => h('option', { value: val }, t)))
  taille(1)
  const r = await fenetre('Détourer automatiquement', h('div', { className: 'deux' }, zone, h('div', { className: 'cote' }, h('p', {}, 'Vérifiez le contour. S\'il manque un morceau ou s\'il reste du fond, passez le pinceau dessus.'), h('div', { className: 'grille2' }, modes), champ('Taille du pinceau', curseur(2, Math.max(60, Math.round(Math.max(l, ht) / 5)), br.taille, t => { br.taille = t })), champ('Zoom', curseur(10, 80, 10, z => taille(z / 10), { step: 1, id: 'zoomDetourage' })), champ('Voir sur un fond', fonds, 'Seulement pour vérifier : le fond reste transparent.'), retour, h('p', { className: 'note' }, 'Tout se passe sur cet ordinateur : la photo n\'est envoyée nulle part.'))), [{ texte: 'Annuler', valeur: null, fn: () => null }, { texte: 'Garder ce détourage', principal: true, id: 'validerDetourage' }], { large: true })
  if (!r) return
  avant(); n.asset = ajouter(c); c.removeAttribute('style'); marquer(); dire('Image détourée. Le fond est transparent.')
}
export async function tailleImage () {
  const n = seul()
  if (n?.type !== 'image') return dire('Sélectionnez d\'abord une image.')
  const f = facteur(n.m), act = 72 / f, p = nombre(Math.round(act)), l = h('p', { className: 'note' })
  const maj = () => { const k = (+p.value || 1) / act; l.textContent = `Pixels : ${n.l} × ${n.h} → ${Math.round(n.l * k)} × ${Math.round(n.h * k)}. ${k > 1.05 ? 'Agrandir n\'ajoute pas de vrais détails : l\'image sera plus lourde, pas plus nette.' : ''}` }
  p.oninput = maj; maj()
  const r = await fenetre('Taille et résolution', [h('p', {}, `Taille imprimée : ${nb(enMm(n.l * f))} × ${nb(enMm(n.h * f))} mm à ${Math.round(act)} ppp.`), champ('Nouvelle résolution, ppp', p, 'La taille imprimée ne change pas. 300 ppp suffit pour le papier.'), l], [{ texte: 'Annuler', valeur: null, fn: () => null }, { texte: 'Appliquer', principal: true }])
  const k = (+p.value || 0) / act
  if (!r || !(k > 0) || Math.abs(k - 1) < 0.005) return
  const L = Math.round(n.l * k), H = Math.round(n.h * k)
  if (L * H > 100e6 || L < 1 || H < 1) return dire('Résolution impossible : image trop grande ou trop petite.', 'erreur')
  avant()
  let c = images.get(n.asset).c
  while (c.width > L * 2) { const d = toile(c.width / 2, c.height / 2); const x = d.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, d.width, d.height); c = d }
  const d = toile(L, H), x = ctx2(d); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, L, H)
  n.m = mul([n.l / L, 0, 0, n.h / H, 0, 0], n.m); n.asset = ajouter(d, { photo: images.get(n.asset).photo }); n.l = L; n.h = H
  marquer()
}
// ---------- contour de découpe et blanc de soutien ----------
export async function contourAuto (genre) {
  const ns = noeuds().length ? noeuds() : page().calques.filter(c => c.role === 'impression' && c.visible !== false).flatMap(c => c.enfants)
  if (!ns.length) return dire('Rien à entourer : sélectionnez un objet.')
  const dec = genre === 'decoupe', d = nombre(dec ? 2 : 0.2, { step: 0.1 })
  let trous = !dec
  const r = await fenetre(dec ? 'Contour de découpe' : 'Blanc de soutien', [h('p', {}, dec ? 'Trace une ligne de découpe autour des objets.' : 'Crée la forme à imprimer en blanc sous les objets, pour les supports transparents ou foncés.'), champ(dec ? 'Distance autour, mm' : 'Retrait vers l\'intérieur, mm', d, dec ? 'Souvent 2 à 3 mm pour un autocollant.' : 'Évite qu\'un liseré blanc dépasse. Souvent 0,1 à 0,3 mm.'), coche('Garder les trous intérieurs', trous, v => { trous = v })], [{ texte: 'Annuler', valeur: null, fn: () => null }, { texte: 'Créer', principal: true, id: 'validerContour' }])
  if (!r) return
  await patience('Calcul du contour…', async () => {
    await policesDe([page()])
    const dist = mm(+d.value || 0), z = gonfler(noeudsBoite(ns), dist + mm(1)), k = Math.min(12, 2600 / Math.max(z[2] - z[0], z[3] - z[1]))
    const c = rendreZone(page(), z, k, { noeuds: ns }), px = ctx2(c).getImageData(0, 0, c.width, c.height).data, m = new Uint8Array(c.width * c.height)
    for (let i = 0; i < m.length; i++) m[i] = px[i * 4 + 3]
    const subs = await moteur('decaler', { masque: m, l: c.width, h: c.height, d: (dec ? 1 : -1) * dist * k, options: { sansTrous: !trous, tol: dec ? 0.9 : 0.5 } })
    if (!subs.length) throw new Error('Aucun contour : la distance est trop grande pour cet objet.')
    avant()
    const role = dec ? 'decoupe' : 'blanc', p = page()
    let q = p.calques.find(x => x.role === role)
    if (!q) { q = nouveauCalque(dec ? 'Découpe' : 'Blanc de soutien', role); if (dec) p.calques.push(q); else p.calques.splice(Math.max(0, p.calques.findIndex(x => x.role === 'impression')), 0, q) }
    const kx = (z[2] - z[0]) / c.width, ky = (z[3] - z[1]) / c.height
    const n = chemin(transformerSubs(subs, [kx, 0, 0, ky, z[0], z[1]]), dec ? { nom: 'Contour de découpe', contour: DECOUPE, ep: 0.7, joint: 1 } : { nom: 'Blanc de soutien', fond: SOUTIEN })
    q.enfants.push(n); q.visible = true; marquer(); selectionner([n.id])
    dire(dec ? 'Découpe créée dans l\'encre « CutContour ».' : 'Blanc de soutien créé dans l\'encre « Blanc », placé sous l\'impression.')
  })
}
const noeudsBoite = ns => { const s = S.sel; S.sel = ns.map(n => n.id); const b = boiteSel(true); S.sel = s; return b }

// ---------- export ----------
export async function dialogueExport (depart) {
  if (!S.doc) return
  const F = [['pdf', 'PDF d\'impression', 'Pour l\'imprimeur'], ['svg', 'SVG', 'Vectoriel, pour l\'atelier et le web'], ['ai', 'Illustrator', 'PDF qu\'Illustrator ouvre'], ['eps', 'EPS', 'Vectoriel, anciens logiciels'], ['png', 'PNG', 'Image, fond transparent possible'], ['jpg', 'JPEG', 'Image légère']]
  const o = { format: depart || 'pdf', zone: 'page', marques: S.doc.fondPerdu > 0, cmjn: true, ppp: 300, transparent: true, qualite: 92, toutes: true, technique: true, produit: false }
  const corps = h('div')
  const maj = () => {
    const pix = o.format === 'png' || o.format === 'jpg', pdf = o.format === 'pdf' || o.format === 'ai', p = page(), a = p.calques.some(c => ['decoupe', 'blanc'].includes(c.role) && c.enfants.length), b = p.calques.some(c => c.role === 'produit' && c.enfants.length)
    const er = controler(S.doc, { boiteTexte, manquants: [...manque] }).filter(q => q.niveau === 'erreur')
    corps.replaceChildren(h('div', { className: 'formats' }, F.map(([k, t, s]) => h('button', { className: k === o.format ? 'actif' : '', 'data-format': k, onclick: () => { o.format = k; maj() } }, h('b', {}, t), h('small', {}, s)))),
      h('div', { className: 'options' },
        !pdf && champ('Partie à exporter', h('select', { onchange: e => { o.zone = e.target.value } }, S.sel.length ? h('option', { value: 'selection', selected: o.zone === 'selection' }, 'La sélection') : '', h('option', { value: 'page', selected: o.zone === 'page' }, 'La page au format fini'), S.doc.fondPerdu ? h('option', { value: 'fonds', selected: o.zone === 'fonds' }, 'La page avec les fonds perdus') : '')),
        pix && champ('Résolution, ppp', nombre(o.ppp, { id: 'ppp', oninput: e => { o.ppp = Math.max(10, Math.min(1200, +e.target.value || 300)) } }), '300 pour l\'impression, 150 pour l\'écran.'),
        o.format === 'png' && coche('Fond transparent', o.transparent, v => { o.transparent = v }), o.format === 'jpg' && champ('Qualité', h('input', { type: 'range', min: 40, max: 100, value: o.qualite, oninput: e => { o.qualite = +e.target.value } })),
        o.format === 'pdf' && coche('Traits de coupe', o.marques, v => { o.marques = v }), o.format === 'pdf' && S.doc.pages.length > 1 && coche('Toutes les pages', o.toutes, v => { o.toutes = v }),
        pdf && coche('Tout convertir en CMJN (les Pantone restent des Pantone)', o.cmjn, v => { o.cmjn = v }),
        a && coche('Inclure la découpe et le blanc de soutien', o.technique, v => { o.technique = v }), b && coche('Inclure le dessin du produit (sac, t-shirt…)', o.produit, v => { o.produit = v }),
        h('p', { className: 'note' }, o.format === 'svg' || o.format === 'eps' ? 'Les textes sont transformés en tracés : aucun problème de police.' + (o.format === 'svg' ? ' Le SVG est en couleurs d\'écran ; pour le CMJN ou le Pantone, choisissez PDF ou EPS.' : '') : pdf ? 'Textes en tracés, profil ' + (S.tables?.nom || 'FOGRA39') + '.' : ''),
        er.length > 0 && h('p', { className: 'alerte' }, `Le contrôle signale : ${er.map(q => q.titre.toLowerCase()).join(', ')}.`)))
  }
  maj()
  if (await fenetre('Exporter', corps, [{ texte: 'Annuler', valeur: null, fn: () => null }, { texte: 'Exporter…', principal: true, id: 'validerExport' }])) await exporter({ ...o, roles: ['impression', ...(o.technique ? ['decoupe', 'blanc'] : []), ...(o.produit ? ['produit'] : [])] })
}
export function rapport (f, type, { avis, infos: i }) {
  const l = []
  const ok = (t, bon = true) => l.push(h('li', { className: bon ? 'ok' : 'attention' }, t))
  if (i.genre === 'pdf') {
    const p = i.pages[0]
    ok(`${i.pages.length} page${i.pages.length > 1 ? 's' : ''}, format fini ${nb(p.fini[0])} × ${nb(p.fini[1])} mm` + (p.fondPerdu ? `, fond perdu ${nb(p.fondPerdu)} mm` : ', sans fond perdu'))
    ok('Encres : ' + (i.encres.join(', ') || 'aucune')); ok(i.rvb ? `${i.rvb} élément(s) encore en RVB` : 'Aucune couleur RVB', !i.rvb)
    ok(i.polices.length ? 'Polices : ' + i.polices.join(', ') : 'Textes en tracés : aucune police nécessaire')
    if (i.images.length) { const m = Math.min(...i.images.map(q => q.ppp)); ok(`${i.images.length} image${i.images.length > 1 ? 's' : ''}, au moins ${m} ppp`, m >= 200) } else ok('Tout est vectoriel')
  } else if (i.genre === 'svg') { ok(`${nb(i.largeur)} × ${nb(i.hauteur)} mm, ${i.vecteurs} tracé${i.vecteurs > 1 ? 's' : ''}`); if (i.images) ok(`${i.images} image en pixels à l'intérieur`, false) } else if (i.genre === 'eps') ok(`${nb(i.largeur)} × ${nb(i.hauteur)} mm`); else ok(`${i.l} × ${i.h} pixels, ${i.ppp} ppp`)
  avis.forEach(a => ok(a, false))
  const ap = i.pages?.[0]?.apercu
  fenetre(`${type} enregistré`, [h('p', {}, 'Le fichier a été relu après l\'enregistrement :'), h('ul', { className: 'rapport', id: 'rapport' }, l), ap && h('div', { className: 'apercu clair' }, h('img', { src: URL.createObjectURL(new Blob([ap], { type: 'image/png' })) }))], [{ texte: 'Montrer le fichier', fn: () => { window.api.montrer(f) } }, { texte: 'Terminé', principal: true, id: 'finRapport' }])
}
export async function controlerPdf () {
  const [f] = await window.api.ouvrir({ titre: 'Contrôler un PDF', ext: ['pdf', 'ai'] })
  if (!f) return
  const i = await patience('Lecture…', async () => verifier('pdf', new Uint8Array((await window.api.lire(f)).octets)))
  if (i) { rapport(f, 'PDF', { avis: [], infos: i }); document.querySelector('.voile:last-of-type h2').textContent = 'Contrôle de ' + f.split(/[\\/]/).pop(); document.querySelector('.voile:last-of-type .contenu p').textContent = 'Voici ce que contient ce fichier :' }
}
// ---------- BAT ----------
const champsBat = [['client', 'Client'], ['reference', 'Référence'], ['date', 'Date'], ['produit', 'Produit', true], ['dimension', 'Dimensions'], ['technique', 'Technique de marquage'], ['quantite', 'Quantité'], ['livraison', 'Livraison'], ['remarques', 'Remarques', true]]
export function formulaireBat (maj) {
  const b = S.doc.bat
  const e = (k, l, long) => champ(l, h(long ? 'textarea' : 'input', { type: long ? undefined : 'text', rows: long ? 2 : undefined, value: b[k] || '', 'data-bat': k, placeholder: k === 'date' ? new Date().toLocaleDateString('fr-FR') : k === 'dimension' ? 'Automatique' : '', oninput: x => { avant('bat' + k); S.doc.bat[k] = x.target.value; maj?.() } }))
  return [h('div', { className: 'ligne' }, champ('BAT N°', h('input', { type: 'number', min: 1, value: b.numero || 1, 'data-bat': 'numero', oninput: x => { avant('batn'); S.doc.bat.numero = +x.target.value || 1; maj?.() } })), h('button', { onclick: x => { avant(); S.doc.bat.numero = (+S.doc.bat.numero || 1) + 1; S.doc.bat.date = new Date().toLocaleDateString('fr-FR'); marquer(); x.target.closest('.contenu, .panneau').querySelector('[data-bat=numero]').value = S.doc.bat.numero; maj?.() }, title: 'Le client a demandé une correction' }, 'Nouvelle version')), champsBat.map(a => e(...a))]
}
export async function preparerBat () {
  if (!S.doc) return
  const rg = S.reglages.bat || {}, o = { format: rg.format || 'A4', cotes: rg.cotes !== false }
  await policesDe(S.doc.pages)
  const vue = h('div', { className: 'apercu clair', id: 'apercuBat' }), info = h('p', { className: 'note' })
  let t
  const feuilles = () => S.doc.pages.map(p => planche(S.doc, p, S.doc.bat, { avertissement: AVERTISSEMENT, ...S.reglages.societe, couleur: S.reglages.societe.bandeau ? { t: 'rvb', v: hexRvb(S.reglages.societe.bandeau) } : null }, outilsBat, { ...o, nbPages: S.doc.pages.length }))
  const maj = () => { clearTimeout(t); t = setTimeout(() => { const f = feuilles(); vue.replaceChildren(...f.map(q => rendreZone(q.page, [0, 0, q.page.largeur, q.page.hauteur], Math.min(2.2, 1500 / q.page.largeur), { papier: '#fff' }))); info.textContent = `Feuille de ${nb(enMm(f[0].page.largeur), 0)} × ${nb(enMm(f[0].page.hauteur), 0)} mm, échelle ${f[0].echelle}.` }, 60) }
  maj()
  const s = S.reglages.societe, erreurs = controler(S.doc, { boiteTexte, manquants: [...manque] }).filter(q => q.niveau === 'erreur')
  const r = await fenetre('Préparer le BAT', h('div', { className: 'deux' }, vue, h('div', { className: 'cote' },
    champ('Feuille', h('select', { id: 'formatBat', onchange: e => { o.format = e.target.value; maj() } }, [['A4', 'A4 paysage'], ['A3', 'A3 paysage'], ['1/1', 'Taille réelle (1/1)']].map(([k, l]) => h('option', { value: k, selected: o.format === k }, l)))), coche('Afficher les cotes du format', o.cotes, v => { o.cotes = v; maj() }), info,
    erreurs.length > 0 && h('p', { className: 'alerte' }, 'À corriger avant d\'envoyer : ' + erreurs.map(q => q.titre.toLowerCase()).join(', ') + '.'),
    formulaireBat(maj), !s.nom && h('p', { className: 'alerte' }, 'Vos coordonnées manquent : ', h('a', { href: '#', onclick: async e => { e.preventDefault(); await reglages(); maj() } }, 'les ajouter')))),
  [{ texte: 'Fermer', valeur: null, fn: () => null }, { texte: 'Exporter le BAT en PDF…', principal: true, id: 'exporterBat' }], { large: true })
  S.reglages.bat = o; window.api.garderReglages({ bat: o }); signaler('sel')
  if (!r) return
  const f = await window.api.choisirSortie({ nom: `BAT n°${S.doc.bat.numero || 1} - ${S.doc.bat.client || S.doc.nom}.pdf`, ext: 'pdf', type: 'PDF' })
  if (!f) return
  const x = await patience('Création du BAT…', async () => {
    await window.api.ecrire(f, await fabriquerPdf(feuilles().map(q => ({ ...q.page, fondPerdu: 0 })), { calques: false, titre: `BAT n°${S.doc.bat.numero || 1} ${S.doc.bat.client || ''}` }))
    return verifier('pdf', new Uint8Array((await window.api.lire(f)).octets))
  })
  if (x) rapport(f, 'BAT', { avis: [], infos: x })
}
export async function reglages () {
  const s = { ...S.reglages.societe }
  const ch = (k, l, long) => champ(l, h(long ? 'textarea' : 'input', { rows: long, type: long ? undefined : 'text', value: s[k] ?? (k === 'avertissement' ? AVERTISSEMENT : ''), 'data-societe': k, oninput: e => { s[k] = e.target.value } }))
  let maj = S.reglages.maj !== false
  const ic = h('span', { className: 'note' }, S.tables?.nom || '')
  const r = await fenetre('Réglages', [h('p', { className: 'sousTitre' }, 'Votre entreprise, en bas des BAT'), ch('nom', 'Nom'), ch('adresse', 'Adresse et téléphone', 4), champ('Couleur des bandeaux', h('input', { type: 'color', value: s.bandeau || '#ffbb7e', oninput: e => { s.bandeau = e.target.value } })), ch('avertissement', 'Avertissement', 3), h('p', { className: 'note' }, 'Ces informations restent sur cet ordinateur.'),
    h('p', { className: 'sousTitre' }, 'Couleurs'), h('div', { className: 'ligne' }, h('button', { onclick: async () => { const [f] = await window.api.ouvrir({ titre: 'Profil CMJN (.icc)', ext: ['icc', 'icm'] }); if (!f) return; await patience('Lecture du profil…', async () => { const q = await window.api.lire(f), o = new Uint8Array(q.octets); await S.chargerProfil(o, q.nom.replace(/\.ic[cm]$/i, '')); await window.api.garderReglages({ profil: { nom: q.nom.replace(/\.ic[cm]$/i, ''), b64: btoa(Array.from(o, c => String.fromCharCode(c)).join('')) } }); ic.textContent = S.tables.nom }) } }, 'Choisir un profil CMJN…'), h('button', { onclick: async () => { await S.chargerProfil(); await window.api.garderReglages({ profil: null }); ic.textContent = S.tables.nom } }, 'FOGRA39')), ic,
    h('p', { className: 'note' }, 'FOGRA39 convient au papier couché en Europe. Votre imprimeur peut fournir le sien.'),
    S.doc && h('button', { onclick: async () => { const [f] = await window.api.ouvrir({ titre: 'Nuances Adobe (.ase)', ext: ['ase'] }); if (!f) return; await patience('Lecture…', async () => { const l = lireAse(new Uint8Array((await window.api.lire(f)).octets)); avant(); S.doc.nuances.push(...l); marquer(); dire(`${l.length} nuances ajoutées au document.`) }) } }, 'Importer des nuances .ase dans ce document…'),
    h('p', { className: 'sousTitre' }, 'Mises à jour'), coche('Chercher les mises à jour une fois par jour', maj, v => { maj = v }, 'majAuto'), h('p', { className: 'note' }, 'C\'est la seule connexion à Internet de l\'application. Rien de vos documents n\'est envoyé.')], [{ texte: 'Annuler', valeur: null, fn: () => null }, { texte: 'Enregistrer', principal: true, id: 'validerReglages' }])
  if (r) { S.reglages.societe = s; S.reglages.maj = maj; await window.api.garderReglages({ societe: s, maj }) }
}
export function aide () {
  const k = window.api.mac ? 'Cmd' : 'Ctrl'
  return fenetre('Premiers pas', [h('ol', { className: 'aide' }, ['Ouvrez un logo, une photo ou un PDF : bouton « Ouvrir », ou glissez le fichier dans la fenêtre.', 'Logo en image ? Sélectionnez-le, puis « Vectoriser ».', 'Photo d\'un objet ? Sélectionnez-la, puis « Détourer automatiquement ».', 'Changez une couleur partout : cliquez dans le vide, puis sur la couleur dans « Couleurs utilisées ».', 'Pour un BAT : créez un document au bon format (étiquette, sac, t-shirt…), importez le logo, placez-le.', 'Onglet « BAT » : remplissez client, quantité, livraison, puis « Préparer le BAT ».', 'Onglet « Contrôle » : corrigez ce qui est signalé avant d\'envoyer à l\'imprimeur.', '« Exporter » : PDF pour l\'imprimeur, SVG ou EPS pour l\'atelier.'].map(t => h('li', {}, t))),
    h('p', { className: 'sousTitre' }, 'Raccourcis'), h('table', { className: 'raccourcis' }, [['Espace + glisser', 'Déplacer la vue'], [k + ' + molette', 'Zoom'], [k + ' + 0', 'Voir toute la page'], ['Alt + glisser', 'Dupliquer un objet'], ['Maj pendant un déplacement', 'Rester droit'], ['Maj sur une poignée d\'angle', 'Déformer'], [k + ' + Z', 'Annuler'], [k + ' + G', 'Grouper'], ['Flèches', 'Déplacer de 0,1 mm (Maj : 1 mm)'], ['V A P T R O E L K', 'Outils de dessin'], ['C W Q G B S', 'Outils de retouche']].map(([a, b]) => h('tr', {}, h('th', {}, a), h('td', {}, b))))], [{ texte: 'Compris', principal: true }])
}


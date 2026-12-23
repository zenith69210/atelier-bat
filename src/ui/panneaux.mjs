// Panneaux de droite et barre d'options de l'outil.
import { S, h, page, noeuds, seul, boiteSel, avant, marquer, signaler, selectionner, dire } from './etat.mjs'
import { mm, enMm, estVide, facteur, echelleAutour, rotationAutour, translation } from '../commun/geo.mjs'
import { ROLES, nouveauCalque, couleursDe, visiter, remplacerCouleur, trouver, boite } from '../commun/modele.mjs'
import { cle, nomCouleur } from '../commun/couleur.mjs'
import { choisirCouleur, pastille } from './couleurs.mjs'
import { liste, listerPolices, manque, boiteTexte } from './polices.mjs'
import { NEUTRE, regle, images } from './images.mjs'
import { controler } from '../commun/bat.mjs'
import { formulaireBat } from './dialogues.mjs'
import { OUTILS, edition, transformerSel, appliquerLasso, cadrer } from './toile.mjs'

const virg = v => String(Math.round(v * 100) / 100).replace('.', ',')
let onglet = 'objet'
export const allerOnglet = o => { onglet = o; signaler('panneau') }
const lireNb = t => { const v = parseFloat(String(t).replace(',', '.')); return Number.isFinite(v) ? v : null }
// Champ numérique : valide à la sortie ou par Entrée, flèches haut et bas pour ajuster
export function num (v, fn, { unite = '', pas = 1, min = -1e6, max = 1e6, titre, id } = {}) {
  const e = h('input', { type: 'text', className: 'num', value: virg(v) + (unite ? ' ' + unite : ''), title: titre, id, inputmode: 'decimal' })
  let dern = v
  const val = () => { const x = lireNb(e.value); if (x === null) { e.value = virg(dern) + (unite ? ' ' + unite : ''); return } const y = Math.max(min, Math.min(max, x)); if (Math.abs(y - dern) > 0.0049) { dern = y; fn(y) } e.value = virg(dern) + (unite ? ' ' + unite : '') }
  e.addEventListener('change', val)
  e.addEventListener('focus', () => e.select())
  e.addEventListener('keydown', k => { if (k.key === 'Enter') { val(); e.select() } else if (k.key === 'ArrowUp' || k.key === 'ArrowDown') { k.preventDefault(); const x = Math.max(min, Math.min(max, (lireNb(e.value) ?? dern) + (k.key === 'ArrowUp' ? 1 : -1) * pas * (k.shiftKey ? 10 : 1))); dern = x; e.value = virg(x) + (unite ? ' ' + unite : ''); fn(x) } })
  return e
}
const champ = (l, ...e) => h('label', { className: 'champ' }, l, ...e)
const bloc = (t, ...e) => h('section', {}, t && h('h3', {}, t), ...e)
const bouton = (t, cmd, titre, cls) => h('button', { onclick: () => S.commande(cmd), title: titre, className: cls || '', 'data-cmd': cmd }, t)
const I = { gauche: 'M3 2v20M7 6h12v4H7zM7 14h7v4H7z', centreH: 'M12 2v20M6 6h12v4H6zM8 14h8v4H8z', droite: 'M21 2v20M5 6h12v4H5zM10 14h7v4h-7z', haut: 'M2 3h20M6 7v12h4V7zM14 7v7h4V7z', centreV: 'M2 12h20M6 6v12h4V6zM14 8v8h4V8z', bas: 'M2 21h20M6 5v12h4V5zM14 10v7h4v-7z', distH: 'M3 3v18M21 3v18M9 7h6v10H9z', distV: 'M3 3h18M3 21h18M7 9v6h10V9z', reunir: 'M3 3h12v6h6v12H9v-6H3z', soustraire: 'M3 3h12v6H9v6H3zM9 9h12v12H9z', inter: 'M3 3h12v12H3zM9 9h12v12H9zM9 9h6v6H9z', exclure: 'M3 3h12v6h6v12H9v-6H3zM9 9h6v6H9z' }
export const icone = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.innerHTML = `<path d="${d}"/>`; return s }
const ic = (k, cmd, t) => h('button', { className: 'ic', title: t, onclick: () => S.commande(cmd), 'data-cmd': cmd }, icone(I[k]))

function couleursObjet (ns) {
  const feuilles = []; visiter(ns, n => { if (n.type === 'chemin' || n.type === 'texte') feuilles.push(n) })
  if (!feuilles.length) return null
  const un = k => { const s = new Set(feuilles.map(n => cle(n[k]))); return s.size === 1 ? feuilles[0][k] : undefined }
  const f = un('fond'), c = un('contour')
  const pose = k => v => { avant('coul' + k); feuilles.forEach(n => { if (v?.t === 'deg' && feuilles.length > 1) { const b = boite(n, boiteTexte), rad = v.genre === 'rad'; n[k] = { ...v, a: rad ? [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] : [b[0], (b[1] + b[3]) / 2], b: [b[2], (b[1] + b[3]) / 2] } } else n[k] = v; if (k === 'contour' && v && !(n.ep > 0)) n.ep = 1 }); if (v?.t !== 'deg') S.style[k] = v; marquer() }
  const ligne = (t, k, v) => h('div', { className: 'ligne peinture' }, pastille(v === undefined ? null : v, e => choisirCouleur(e.currentTarget, v || null, pose(k), { boite: seul()?.type === 'texte' ? null : boiteSel(), degrade: seul()?.type !== 'texte' }), undefined, 'grande'), h('span', {}, t, h('small', {}, v === undefined ? 'Plusieurs' : nomCouleur(v))), k === 'contour' && v !== null ? num(feuilles[0].ep, x => { avant('ep'); feuilles.forEach(n => { n.ep = x }); S.style.ep = x; marquer() }, { unite: 'pt', pas: 0.25, min: 0, titre: 'Épaisseur' }) : '')
  const t = feuilles[0]
  return bloc('Couleurs', ligne('Fond', 'fond', f), ligne('Contour', 'contour', c), h('button', { className: 'lien', onclick: () => { avant(); feuilles.forEach(n => { [n.fond, n.contour] = [n.contour, n.fond] }); marquer() } }, 'Échanger fond et contour'),
    c && h('div', { className: 'ligne' }, h('select', { title: 'Extrémités', onchange: e => { avant(); feuilles.forEach(n => { n.bout = +e.target.value }); marquer() } }, ['Bouts droits', 'Bouts ronds', 'Bouts carrés'].map((l, i) => h('option', { value: i, selected: t.bout === i }, l))), h('select', { title: 'Angles', onchange: e => { avant(); feuilles.forEach(n => { n.joint = +e.target.value }); marquer() } }, ['Angles vifs', 'Angles ronds', 'Angles coupés'].map((l, i) => h('option', { value: i, selected: t.joint === i }, l))), h('select', { title: 'Pointillés', onchange: e => { avant(); const v = +e.target.value; feuilles.forEach(n => { n.tirets = [[], [n.ep * 4, n.ep * 2], [0.01, n.ep * 2]][v]; if (v === 2) n.bout = 1 }); marquer() } }, ['Continu', 'Tirets', 'Points'].map((l, i) => h('option', { value: i, selected: (t.tirets?.length ? (t.tirets[0] < 0.1 ? 2 : 1) : 0) === i }, l)))))
}
function geometrie (ns) {
  const b = boiteSel()
  if (estVide(b)) return null
  const l = b[2] - b[0], k = b[3] - b[1], n = seul()
  let lie = S.lie !== false
  const ech = (x, y) => transformerSel(echelleAutour(x, y, b[0], b[1]), 'taille')
  const ang = n && n.m ? Math.atan2(n.m[1], n.m[0]) * 180 / Math.PI : 0
  return bloc('Position et taille', h('div', { className: 'grille2' }, champ('X', num(enMm(b[0]), v => transformerSel(translation(mm(v) - b[0], 0), 'pos'), { unite: 'mm', pas: 0.5 })), champ('Y', num(enMm(b[1]), v => transformerSel(translation(0, mm(v) - b[1]), 'pos'), { unite: 'mm', pas: 0.5 })),
    champ('Largeur', num(enMm(l), v => { const f = mm(v) / (l || 1); ech(f, lie ? f : 1) }, { unite: 'mm', min: 0.01, id: 'largeurSel' })), champ('Hauteur', num(enMm(k), v => { const f = mm(v) / (k || 1); ech(lie ? f : 1, f) }, { unite: 'mm', min: 0.01, id: 'hauteurSel' }))),
  h('div', { className: 'ligne' }, h('label', { className: 'coche' }, h('input', { type: 'checkbox', checked: lie, onchange: e => { lie = S.lie = e.target.checked } }), 'Garder les proportions'), champ('Rotation', num(ang, v => transformerSel(rotationAutour((v - ang) * Math.PI / 180, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2)), { unite: '°', pas: 5 }))),
  h('div', { className: 'ligne icones' }, ic('gauche', 'alignerG', 'Aligner à gauche'), ic('centreH', 'alignerCH', 'Centrer en largeur'), ic('droite', 'alignerD', 'Aligner à droite'), ic('haut', 'alignerH', 'Aligner en haut'), ic('centreV', 'alignerCV', 'Centrer en hauteur'), ic('bas', 'alignerB', 'Aligner en bas'), ns.length > 2 && ic('distH', 'repartirH', 'Répartir en largeur'), ns.length > 2 && ic('distV', 'repartirV', 'Répartir en hauteur')),
  h('small', {}, ns.length > 1 ? 'Alignement entre les objets choisis.' : 'Alignement sur la page.'))
}
const FUS = { normal: 'Normal', multiply: 'Produit', screen: 'Superposition', overlay: 'Incrustation', darken: 'Obscurcir', lighten: 'Éclaircir', 'color-dodge': 'Densité couleur −', 'color-burn': 'Densité couleur +', 'hard-light': 'Lumière crue', 'soft-light': 'Lumière tamisée', difference: 'Différence', exclusion: 'Exclusion', hue: 'Teinte', saturation: 'Saturation', color: 'Couleur', luminosity: 'Luminosité' }
function apparence (ns) {
  return bloc('Transparence', h('div', { className: 'ligne' }, h('input', { type: 'range', min: 0, max: 100, value: ns[0].opacite * 100, oninput: e => { avant('op'); ns.forEach(n => { const q = trouver(page(), n.id)?.noeud; if (q) q.opacite = e.target.value / 100 }); e.target.nextSibling.textContent = e.target.value + ' %'; marquer() } }), h('output', {}, Math.round(ns[0].opacite * 100) + ' %'), h('select', { title: 'Mode de fusion', onchange: e => { avant(); ns.forEach(n => { n.fusion = e.target.value }); marquer() } }, Object.entries(FUS).map(([k, l]) => h('option', { value: k, selected: ns[0].fusion === k }, l)))))
}
function panneauTexte (n) {
  const fam = new Map(); for (const [k, f] of liste) { if (!fam.has(f.famille)) fam.set(f.famille, []); fam.get(f.famille).push([k, f.style]) }
  const act = liste.get(n.police), cour = act?.famille || n.police
  const maj = (k, v, g) => { avant(g); const q = trouver(page(), n.id).noeud; q[k] = v; marquer() }
  const styles = fam.get(cour) || []
  return bloc('Texte', h('textarea', { id: 'champTexte', rows: 3, value: n.texte, oninput: e => { avant('texte' + n.id); const q = trouver(page(), n.id).noeud; q.texte = e.target.value; q.nom = e.target.value.slice(0, 30) || 'Texte'; marquer() } }),
    champ('Police', h('input', { type: 'text', list: 'familles', value: cour, id: 'famille', onfocus: async e => { e.target.select(); await listerPolices(); document.getElementById('familles').replaceChildren(...[...new Set([...liste.values()].map(f => f.famille))].sort((a, b) => a.localeCompare(b)).map(f => h('option', { value: f }))) }, onchange: e => { const v = e.target.value.trim(), t = [...liste].filter(([, f]) => f.famille.toLowerCase() === v.toLowerCase()); if (!t.length) { dire('Police introuvable sur cet ordinateur.', 'erreur'); e.target.value = cour; return } const r = t.find(([, f]) => /^(regular|normal|roman|book)$/i.test(f.style)) || t[0]; maj('police', r[0]); S.style.police = r[0]; signaler('sel') } }), h('datalist', { id: 'familles' })),
    manque.has(n.police) && h('p', { className: 'alerte' }, `« ${n.police} » n'est pas installée ici.`),
    h('div', { className: 'ligne' }, styles.length > 1 && h('select', { title: 'Style', onchange: e => { maj('police', e.target.value); S.style.police = e.target.value } }, styles.map(([k, s]) => h('option', { value: k, selected: k === n.police }, s))), num(n.corps * facteur(n.m), v => { const f = facteur(n.m); maj('corps', v / f, 'corps'); S.style.corps = v }, { unite: 'pt', min: 1, titre: 'Taille', id: 'corps' }),
      h('select', { title: 'Alignement', onchange: e => maj('aligne', e.target.value) }, [['gauche', 'Gauche'], ['centre', 'Centré'], ['droite', 'Droite']].map(([k, l]) => h('option', { value: k, selected: n.aligne === k }, l)))),
    h('div', { className: 'grille3' }, champ('Interligne', num(n.interligne * 100, v => maj('interligne', v / 100, 'il'), { unite: '%', pas: 5, min: 10 })), champ('Espacement', num(n.approche, v => maj('approche', v, 'ap'), { pas: 5 })), champ('Arc', num(n.arc || 0, v => maj('arc', v, 'arc'), { unite: '°', pas: 10, min: -350, max: 350, titre: 'Courbe le texte en arc de cercle. Négatif : vers le bas.', id: 'arc' }))),
    bouton('Transformer en tracés', 'vectoriserTexte', 'Indispensable avant d\'envoyer le document de travail à quelqu\'un qui n\'a pas la police'))
}
function panneauImage (n) {
  const r = { ...NEUTRE, ...n.reglages }, ppp = Math.round(72 / Math.max(Math.hypot(n.m[0], n.m[1]), Math.hypot(n.m[2], n.m[3])))
  let t
  const pose = (k, v) => { r[k] = v; clearTimeout(t); t = setTimeout(() => { avant('reg' + n.id); const q = trouver(page(), n.id)?.noeud; if (!q) return; q.reglages = regle(r) ? { ...r } : undefined; marquer() }, images.get(n.asset)?.l > 2000 ? 90 : 20) }
  const g = (l, k, a = -100, b = 100) => h('label', { className: 'gliss' }, h('b', {}, l), h('input', { type: 'range', min: a, max: b, value: r[k], 'data-reglage': k, oninput: e => { e.target.nextSibling.textContent = e.target.value; pose(k, +e.target.value) }, ondblclick: e => { e.target.value = 0; e.target.nextSibling.textContent = 0; pose(k, 0) } }), h('output', {}, r[k]))
  const co = (l, k) => h('label', { className: 'coche' }, h('input', { type: 'checkbox', checked: r[k], onchange: e => pose(k, e.target.checked) }), l)
  return [bloc('Image', h('p', { className: ppp < 150 ? 'alerte' : 'note' }, `${n.l} × ${n.h} pixels, ${ppp} ppp à cette taille` + (ppp < 150 ? ' : trop peu pour imprimer.' : ppp < 250 ? ' : un peu juste.' : '.')),
    bouton('Vectoriser…', 'vectoriser', 'Transforme l\'image en tracés', 'principal large'), bouton('Détourer automatiquement…', 'detourer', 'Garde le sujet de la photo et rend le reste transparent', 'large'), h('div', { className: 'grille2' }, bouton('Fond uni…', 'fond', 'Enlève un fond d\'une seule couleur'), bouton('Résolution…', 'resolution'), bouton('Pivoter ↺', 'pivoterG'), bouton('Pivoter ↻', 'pivoterD'))),
  bloc('Retouche', g('Luminosité', 'lumiere'), g('Contraste', 'contraste'), g('Tons sombres', 'noir', 0), g('Tons clairs', 'blanc', 0), g('Saturation', 'saturation'), g('Teinte', 'teinte', -180, 180), g('Chaleur', 'chaleur'), g('Netteté', 'nettete', 0), h('div', { className: 'ligne' }, co('Noir et blanc', 'gris'), co('Négatif', 'inverse')), regle(n.reglages) && h('button', { className: 'lien', onclick: () => { avant(); n.reglages = undefined; marquer(); signaler('sel') } }, 'Revenir à l\'original'))]
}
function panneauVide () {
  const p = page(), m = new Map()
  for (const c of p.calques) if (c.role !== 'produit') for (const q of couleursDe(c.enfants)) { const k = cle(q); m.set(k, { c: q, n: (m.get(k)?.n || 0) + 1 }) }
  const l = [...m.values()].sort((a, b) => b.n - a.n)
  return [bloc('Document', champ('Nom', h('input', { type: 'text', value: S.doc.nom, onchange: e => { avant(); S.doc.nom = e.target.value || 'Sans titre'; marquer() } })), h('div', { className: 'grille3' }, champ('Largeur', num(enMm(p.largeur), v => { avant(); p.largeur = mm(v); marquer() }, { unite: 'mm', min: 1, max: 5000 })), champ('Hauteur', num(enMm(p.hauteur), v => { avant(); p.hauteur = mm(v); marquer() }, { unite: 'mm', min: 1, max: 5000 })), champ('Fond perdu', num(enMm(S.doc.fondPerdu), v => { avant(); S.doc.fondPerdu = mm(v); marquer() }, { unite: 'mm', pas: 0.5, min: 0, max: 100, id: 'fondPerdu' }))), bouton('Ajuster la page au dessin', 'ajusterPage')),
    bloc('Couleurs utilisées', l.length ? h('p', { className: 'note' }, 'Cliquez pour remplacer une couleur partout.') : h('p', { className: 'note' }, 'Aucune couleur pour l\'instant.'), l.slice(0, 40).map(({ c, n }) => h('div', { className: 'ligne encre', 'data-encre': nomCouleur(c) }, pastille(c, e => { let act = cle(c); choisirCouleur(e.currentTarget, c, q => { avant('remp' + cle(c)); for (const k of page().calques) if (k.role !== 'produit') visiter(k.enfants, z => remplacerCouleur(z, w => cle(w) === act, q)); act = cle(q); marquer() }, { degrade: false, aucune: false }) }), h('span', {}, nomCouleur(c), h('small', {}, n + ' objet' + (n > 1 ? 's' : ''))), h('button', { className: 'lien', onclick: () => { const ids = []; for (const k of p.calques) if (!k.verrou && k.visible !== false) visiter(k.enfants, z => { if (z.visible !== false && (cle(z.fond) === cle(c) || (z.contour && cle(z.contour) === cle(c)))) ids.push(z.id) }); selectionner(ids) } }, 'choisir'))), l.some(q => q.c.t === 'rvb') && bouton('Tout convertir en CMJN', 'toutCmjn'))]
}
function vueObjet () {
  const ns = noeuds(), n = seul()
  if (!ns.length) return panneauVide()
  return [h('p', { className: 'titreObjet' }, n ? h('input', { type: 'text', value: n.nom, title: 'Nom de l\'objet', onchange: e => { avant(); n.nom = e.target.value; marquer() } }) : `${ns.length} objets`),
    n?.type === 'texte' && panneauTexte(n), n?.type === 'image' && panneauImage(n),
    n?.origine && bloc('Texte importé', h('p', { className: 'note' }, `« ${n.origine.texte.trim().slice(0, 60)} », police ${n.origine.police}.`), bouton('Rendre modifiable', 'contourEnForme', 'Remplace les tracés par un vrai texte')),
    couleursObjet(ns), geometrie(ns), apparence(ns),
    ns.length > 1 && bloc('Combiner', h('div', { className: 'ligne icones' }, ic('reunir', 'reunir', 'Réunir en une seule forme'), ic('soustraire', 'soustraire', 'Découper avec la forme du dessus'), ic('inter', 'intersection', 'Garder la partie commune'), ic('exclure', 'exclure', 'Évider la partie commune')), h('div', { className: 'grille2' }, bouton('Grouper', 'grouper'), bouton('Masquer avec la forme', 'masquer', 'La forme du dessus sert de cadre'))),
    n?.type === 'groupe' && h('div', { className: 'grille2' }, bouton('Dégrouper', 'degrouper'), n.clip && bouton('Enlever le masque', 'demasquer')),
    bloc('Fabrication', h('div', { className: 'grille2' }, bouton('Contour de découpe…', 'decoupe'), bouton('Blanc de soutien…', 'soutien')))]
}
const ouverts = new Set()
function vueCalques () {
  const p = page()
  const oeil = (n, cal) => h('button', { className: 'oeil' + (n.visible === false ? ' non' : ''), title: n.visible === false ? 'Afficher' : 'Masquer', onclick: e => { e.stopPropagation(); avant(); n.visible = n.visible === false; marquer() } }, icone(n.visible === false ? 'M3 3l18 18M4 12s3-6 8-6 8 6 8 6-3 6-8 6-8-6-8-6' : 'M4 12s3-6 8-6 8 6 8 6-3 6-8 6-8-6-8-6M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5'))
  const verrou = n => h('button', { className: 'oeil' + (n.verrou ? '' : ' non'), title: n.verrou ? 'Déverrouiller' : 'Verrouiller', onclick: e => { e.stopPropagation(); avant(); n.verrou = !n.verrou; if (n.verrou) selectionner(S.sel.filter(i => i !== n.id && trouver(page(), i)?.calque.id !== n.id)); marquer() } }, icone(n.verrou ? 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3' : 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 7.5-2'))
  const rang = (n, prof) => {
    const o = ouverts.has(n.id)
    const el = h('div', { className: 'rang' + (S.sel.includes(n.id) ? ' choisi' : ''), style: { paddingLeft: 8 + prof * 14 + 'px' }, draggable: true, 'data-id': n.id, onclick: e => selectionner(S.sel.includes(n.id) && (e.shiftKey || e.metaKey || e.ctrlKey) ? S.sel.filter(i => i !== n.id) : [n.id], e.shiftKey || e.metaKey || e.ctrlKey),
      ondragstart: e => { e.dataTransfer.setData('text/x-objet', n.id); e.stopPropagation() }, ondragover: e => { e.preventDefault(); el.classList.add('cible') }, ondragleave: () => el.classList.remove('cible'), ondrop: e => { e.preventDefault(); e.stopPropagation(); deplacer(e.dataTransfer.getData('text/x-objet'), n.id) } },
    h('button', { className: 'fleche', onclick: e => { e.stopPropagation(); o ? ouverts.delete(n.id) : ouverts.add(n.id); signaler('panneau') } }, n.enfants ? (o ? '▾' : '▸') : ''), h('i', { className: 'genre' }, { groupe: '▣', image: '▨', texte: 'T', chemin: '◇' }[n.type]), h('span', {}, n.nom), oeil(n), verrou(n))
    return [el, o && n.enfants ? [...n.enfants].reverse().slice(0, 300).map(k => rang(k, prof + 1)) : []]
  }
  const deplacer = (id, vers) => { const a = trouver(p, id); if (!a || id === vers) return; const cal = p.calques.find(c => c.id === vers); let dedans = false; visiter([a.noeud], x => { if (x.id === vers) dedans = true }); if (dedans) return; avant(); a.parent.enfants.splice(a.index, 1); if (cal) cal.enfants.push(a.noeud); else { const b = trouver(p, vers); b.parent.enfants.splice(b.index + 1, 0, a.noeud) } marquer(); signaler('sel') }
  return [h('div', { className: 'ligne' }, h('button', { onclick: () => { avant(); const c = nouveauCalque('Calque ' + (p.calques.length + 1)); p.calques.push(c); S.calque = c.id; marquer() } }, '+ Calque'), h('button', { onclick: () => { if (p.calques.length < 2) return dire('Il faut garder au moins un calque.'); avant(); p.calques = p.calques.filter(c => c.id !== S.calque); S.calque = p.calques.at(-1).id; selectionner([]); marquer() } }, 'Supprimer le calque')),
    [...p.calques].reverse().map(c => { const o = !ouverts.has('-' + c.id); const el = h('div', { className: 'calque' + (c.id === S.calque ? ' courant' : ''), 'data-calque': c.nom, onclick: () => { S.calque = c.id; signaler('panneau') }, ondragover: e => { e.preventDefault(); el.classList.add('cible') }, ondragleave: () => el.classList.remove('cible'), ondrop: e => { e.preventDefault(); deplacer(e.dataTransfer.getData('text/x-objet'), c.id) } }, h('button', { className: 'fleche', onclick: e => { e.stopPropagation(); o ? ouverts.add('-' + c.id) : ouverts.delete('-' + c.id); signaler('panneau') } }, o ? '▾' : '▸'), h('input', { type: 'text', value: c.nom, onchange: e => { avant(); c.nom = e.target.value || 'Calque'; marquer() } }), h('button', { className: 'oeil', title: 'Monter', onclick: e => { e.stopPropagation(); const i = p.calques.indexOf(c); if (i < p.calques.length - 1) { avant(); p.calques.splice(i, 1); p.calques.splice(i + 1, 0, c); marquer() } } }, '↑'), h('button', { className: 'oeil', title: 'Descendre', onclick: e => { e.stopPropagation(); const i = p.calques.indexOf(c); if (i > 0) { avant(); p.calques.splice(i, 1); p.calques.splice(i - 1, 0, c); marquer() } } }, '↓'), oeil(c), verrou(c)); return [el, c.id === S.calque && h('label', { className: 'role' }, 'Sert à', h('select', { onchange: e => { avant(); c.role = e.target.value; marquer() } }, Object.entries(ROLES).map(([k, l]) => h('option', { value: k, selected: c.role === k }, l)))), o ? [...c.enfants].reverse().slice(0, 400).map(n => rang(n, 1)) : []] })]
}
function vueControle () {
  const l = controler(S.doc, { boiteTexte, manquants: [...manque] })
  return [h('p', { className: 'note' }, 'Vérification avant d\'envoyer à l\'imprimeur, mise à jour en direct.'), l.map(q => h('div', { className: 'constat ' + q.niveau }, h('b', {}, q.titre), h('p', {}, q.detail), q.ids.length > 0 && h('button', { className: 'lien', onclick: () => { if (q.page !== undefined && q.page !== S.doc.page) { S.doc.page = q.page; signaler('page') } selectionner([...new Set(q.ids)]); const b = boiteSel(); if (!estVide(b)) cadrer([b[0] - 40, b[1] - 40, b[2] + 40, b[3] + 40]) } }, 'Montrer')))]
}
const VUES = { objet: ['Propriétés', vueObjet], calques: ['Calques', vueCalques], bat: ['BAT', () => [h('p', { className: 'note' }, 'Ces informations apparaissent sur la feuille à faire signer.'), formulaireBat(), h('button', { className: 'principal large', onclick: () => S.commande('bat'), 'data-cmd': 'bat' }, 'Préparer le BAT…')]], controle: ['Contrôle', vueControle] }
let dernierSel = ''
export function peindrePanneau (motifs) {
  const z = document.getElementById('panneau')
  if (!S.doc) { z.replaceChildren(); return }
  // pendant la frappe ou un glissement, on ne reconstruit pas le champ utilisé
  const a = document.activeElement, dedans = z.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName), cl = onglet + S.sel.join() + S.doc.page
  if (dedans && cl === dernierSel && !motifs.has('sel') && !motifs.has('nouveau')) return
  if (S.enGeste && motifs.size === 1 && motifs.has('doc')) return
  dernierSel = cl
  const haut = z.querySelector('.panneau')?.scrollTop || 0
  z.replaceChildren(h('nav', { className: 'onglets' }, Object.entries(VUES).map(([k, [t]]) => h('button', { className: k === onglet ? 'actif' : '', 'data-onglet': k, onclick: () => allerOnglet(k) }, t))), h('div', { className: 'panneau' }, VUES[onglet][1]()))
  z.querySelector('.panneau').scrollTop = haut
}
export function peindreOptions () {
  const z = document.getElementById('options'), o = OUTILS.find(q => q && q[0] === S.outil), r = []
  if (!S.doc) { z.replaceChildren(); return }
  const g = (l, ob, k, a, b, p = 1, f = 1) => h('label', { className: 'gliss court' }, l, h('input', { type: 'range', min: a, max: b, step: p, value: ob[k] * f, oninput: e => { ob[k] = e.target.value / f; e.target.nextSibling.textContent = e.target.value } }), h('output', {}, Math.round(ob[k] * f)))
  if (['gomme', 'pinceau', 'tampon'].includes(S.outil)) r.push(g('Taille', S.brosse, 'taille', 1, 300), g('Dureté', S.brosse, 'durete', 0, 100, 5, 100))
  if (S.outil === 'baguette') r.push(g('Tolérance', S.baguette, 'tolerance', 1, 100), h('label', { className: 'coche' }, h('input', { type: 'checkbox', checked: S.baguette.contigu, onchange: e => { S.baguette.contigu = e.target.checked } }), 'Zone reliée seulement'))
  if (S.outil === 'etoile') r.push(g('Branches', S.forme, 'cotes', 3, 24), h('label', { className: 'coche' }, h('input', { type: 'checkbox', checked: S.forme.etoile, onchange: e => { S.forme.etoile = e.target.checked } }), 'Étoile'))
  if (S.outil === 'rectangle') r.push(champ('Coins arrondis', num(S.forme.rayon, v => { S.forme.rayon = v }, { unite: 'mm', pas: 0.5, min: 0 })))
  if (S.outil === 'lasso' && edition.lasso) r.push(h('button', { className: 'principal', onclick: () => appliquerLasso(true), id: 'lassoGarder' }, 'Garder la zone'), h('button', { onclick: () => appliquerLasso(false), id: 'lassoEffacer' }, 'Effacer la zone'))
  if (['rectangle', 'ellipse', 'etoile', 'plume', 'ligne', 'pinceau', 'texte'].includes(S.outil)) { r.push(h('span', { className: 'ligne' }, 'Couleur', pastille(S.style.fond, e => choisirCouleur(e.currentTarget, S.style.fond, c => { S.style.fond = c; signaler('outil') }, { degrade: false, aucune: S.outil !== 'pinceau' })))); if (!['pinceau', 'texte'].includes(S.outil)) r.push(h('span', { className: 'ligne' }, 'Contour', pastille(S.style.contour, e => choisirCouleur(e.currentTarget, S.style.contour, c => { S.style.contour = c; signaler('outil') }, { degrade: false })))) }
  z.replaceChildren(h('b', {}, o[1]), h('span', { className: 'astuce' }, o[3]), ...r)
}

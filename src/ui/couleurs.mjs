// Fenêtre de choix d'une couleur : CMJN, ton direct, RVB, dégradé.
import { S, h, page } from './etat.mjs'
import { enHex, enRvb, enCmjn, hexRvb, nomCouleur, rvbVersCmjn, cle, NOIR, BLANC } from '../commun/couleur.mjs'
import { couleursDe } from '../commun/modele.mjs'

export function fondPastille (c) {
  if (!c) return 'linear-gradient(to top right, #fff 46%, #e5484d 47%, #e5484d 53%, #fff 54%)'
  if (c.t === 'deg') return `linear-gradient(90deg, ${[...c.etapes].sort((a, b) => a.o - b.o).map(e => `${enHex(e.c)} ${e.o * 100}%`).join(', ')})`
  return enHex(c)
}
export const pastille = (c, clic, titre, cls = '') => h('button', { className: 'pastille ' + cls + (c?.t === 'ton' ? ' ton' : ''), title: titre ?? nomCouleur(c), style: { background: fondPastille(c) }, onclick: clic })
const C = (...v) => ({ t: 'cmjn', v })
const BASE = [NOIR, C(0, 0, 0, 0.5), C(0, 0, 0, 0.2), BLANC, C(1, 0, 0, 0), C(0, 1, 0, 0), C(0, 0, 1, 0), C(0, 1, 1, 0), C(1, 0, 1, 0), C(1, 1, 0, 0), C(0, 0.5, 1, 0), C(0, 0.3, 1, 0), C(1, 0.6, 0, 0.1), C(0.6, 0, 1, 0), C(0.3, 0.9, 0, 0), C(0.22, 0.33, 0.52, 0.06)]
export function couleursDoc () {
  const m = new Map()
  for (const c of [...(S.doc?.nuances || []), ...(S.doc ? couleursDe(page().calques.flatMap(q => q.enfants)) : [])]) if (!m.has(cle(c))) m.set(cle(c), c)
  return [...m.values()].slice(0, 60)
}
let ouvert = null
export const fermerCouleurs = () => { ouvert?.remove(); ouvert = null }
document.addEventListener('pointerdown', e => { if (ouvert && !ouvert.contains(e.target) && !e.target.closest?.('.pastille')) fermerCouleurs() }, true)

// change(couleur) est appelé à chaque réglage. options : { degrade, aucune, boite } ; boite : rectangle de l'objet, pour placer un dégradé
export function choisirCouleur (ancre, initiale, change, { degrade = true, aucune = true, boite = null } = {}) {
  fermerCouleurs()
  let c = initiale, etape = 0
  const p = ouvert = h('div', { id: 'couleurs', className: 'volet' })
  const actif = () => c?.t === 'deg' ? c.etapes[etape].c : c
  let mode = !c ? 'cmjn' : c.t === 'deg' ? 'deg' : c.t, sousMode = c?.t === 'deg' ? c.etapes[0].c.t : mode
  const poser = n => { if (c?.t === 'deg') { c = { ...c, etapes: c.etapes.map((e, i) => i === etape ? { ...e, c: n } : e) } } else c = n; change(c); maj() }
  const gliss = (lib, v, coul, fn, max = 100) => { const r = h('input', { type: 'range', min: 0, max, value: v, style: { accentColor: coul } }), n = h('input', { type: 'number', min: 0, max, value: v }); const f = z => { const q = Math.max(0, Math.min(max, +z || 0)); r.value = q; if (document.activeElement !== n) n.value = q; fn(q) }; r.oninput = () => { n.value = r.value; f(r.value) }; n.oninput = () => f(n.value); return h('label', { className: 'gliss' }, h('b', {}, lib), r, n) }
  let tete, corps
  const maj = () => { tete.firstChild.style.background = fondPastille(c); tete.lastChild.textContent = nomCouleur(c) }
  const convertir = t => { const a = actif(); if (t === 'cmjn') return { t, v: a ? [...enCmjn(a)] : [0, 0, 0, 1] }; if (t === 'rvb') return { t, v: a ? enRvb(a).map(x => Math.round(x * 255) / 255) : [0, 0, 0] }; return a?.t === 'ton' ? a : { t: 'ton', nom: 'PANTONE ', teinte: 1, alt: a ? [...enCmjn(a)] : [0, 1, 0.8, 0], rvb: a ? enRvb(a) : enRvb({ t: 'cmjn', v: [0, 1, 0.8, 0] }) } }
  const reglage = () => {
    const a = actif() || NOIR
    if (sousMode === 'cmjn') { const v = [...enCmjn(a)]; return ['Cyan', 'Magenta', 'Jaune', 'Noir'].map((l, i) => gliss(l, Math.round(v[i] * 100), ['#00a0e3', '#e5007e', '#e6c700', '#333'][i], q => { v[i] = q / 100; poser({ t: 'cmjn', v: [...v] }) })) }
    if (sousMode === 'rvb') { const e = h('input', { type: 'color', value: enHex(a) }), t = h('input', { type: 'text', value: enHex(a).toUpperCase(), maxlength: 7 }); e.oninput = () => { t.value = e.value.toUpperCase(); poser({ t: 'rvb', v: hexRvb(e.value) }) }; t.oninput = () => { if (/^#?[0-9a-f]{6}$/i.test(t.value)) { e.value = '#' + t.value.replace('#', ''); poser({ t: 'rvb', v: hexRvb(t.value) }) } }; return [h('div', { className: 'ligne' }, e, t), h('p', { className: 'note' }, 'Couleur d\'écran : elle sera convertie en CMJN à l\'impression.')] }
    let t = convertir('ton')
    const nom = h('input', { type: 'text', value: t.nom, placeholder: 'PANTONE 185 C', id: 'nomTon' })
    nom.oninput = () => { t = { ...t, nom: nom.value }; poser(t) }
    const v = [...t.alt], ap = h('input', { type: 'color', value: enHex({ ...t, teinte: 1 }), title: 'Aspect à l\'écran' })
    ap.oninput = () => { const r = hexRvb(ap.value); t = { ...t, rvb: r, alt: rvbVersCmjn(r) }; poser(t); rendre() }
    return [h('label', { className: 'champ' }, 'Nom de l\'encre', nom), h('div', { className: 'ligne' }, 'Aspect', ap), ...['C', 'M', 'J', 'N'].map((l, i) => gliss(l, Math.round(v[i] * 100), ['#00a0e3', '#e5007e', '#e6c700', '#333'][i], q => { v[i] = q / 100; t = { ...t, alt: [...v], rvb: enRvb({ t: 'cmjn', v }) }; ap.value = enHex({ ...t, teinte: 1 }); poser(t) })), gliss('Teinte %', Math.round((t.teinte ?? 1) * 100), '#1f6feb', q => { t = { ...t, teinte: q / 100 }; poser(t) }), h('p', { className: 'note' }, 'L\'imprimeur utilise le nom exact. L\'aspect sert seulement à l\'écran : recopiez les valeurs de votre nuancier Pantone, ou importez un fichier .ase dans les réglages.')]
  }
  const ou = ancre.getBoundingClientRect()
  const placer = () => { const t = p.getBoundingClientRect(); p.style.left = Math.max(8, Math.min(innerWidth - t.width - 8, ou.left - t.width - 10 > 60 ? ou.left - t.width - 10 : ou.left)) + 'px'; p.style.top = Math.max(8, Math.min(innerHeight - t.height - 12, ou.top - 40)) + 'px' }
  const rendre = () => {
    const onglet = (k, t) => h('button', { className: mode === k ? 'actif' : '', onclick: () => {
      if (k === 'deg') { const a = actif() || NOIR; if (c?.t !== 'deg') { const b = boite || [0, 0, 100, 100]; c = { t: 'deg', genre: 'lin', a: [b[0], (b[1] + b[3]) / 2], b: [b[2], (b[1] + b[3]) / 2], etapes: [{ o: 0, c: a }, { o: 1, c: BLANC }] } } mode = 'deg'; etape = 0; sousMode = c.etapes[0].c.t; change(c) } else { if (c?.t === 'deg') { const a = c.etapes[etape].c; c = a } mode = sousMode = k; c = convertir(k); change(c) } rendre()
    } }, t)
    const deg = mode === 'deg' && c?.t === 'deg' ? [
      h('div', { className: 'ligne' }, h('select', { onchange: e => { c = { ...c, genre: e.target.value }; if (boite) { const b = boite; if (c.genre === 'rad') { c.a = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; c.b = [b[2], (b[1] + b[3]) / 2] } else { c.a = [b[0], (b[1] + b[3]) / 2]; c.b = [b[2], (b[1] + b[3]) / 2] } } change(c); maj() } }, h('option', { value: 'lin', selected: c.genre === 'lin' }, 'En ligne'), h('option', { value: 'rad', selected: c.genre === 'rad' }, 'En cercle')),
        c.genre === 'lin' && boite && h('select', { onchange: e => { const b = boite, a = +e.target.value * Math.PI / 180, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, r = (Math.abs(Math.cos(a)) * (b[2] - b[0]) + Math.abs(Math.sin(a)) * (b[3] - b[1])) / 2; c = { ...c, a: [cx - Math.cos(a) * r, cy - Math.sin(a) * r], b: [cx + Math.cos(a) * r, cy + Math.sin(a) * r] }; change(c) } }, [['', 'Direction'], [0, '→'], [45, '↘'], [90, '↓'], [135, '↙'], [180, '←'], [270, '↑']].map(([v, t]) => h('option', { value: v }, t)))),
      h('div', { className: 'ligne' }, c.etapes.map((e, i) => pastille(e.c, () => { etape = i; sousMode = e.c.t; rendre() }, 'Étape ' + (i + 1), i === etape ? 'choisie' : '')), c.etapes.length < 6 && h('button', { onclick: () => { const e = c.etapes, m = { o: (e[0].o + e[1].o) / 2, c: e[0].c }; c = { ...c, etapes: [e[0], m, ...e.slice(1)] }; etape = 1; change(c); rendre() }, title: 'Ajouter une étape' }, '+'), c.etapes.length > 2 && h('button', { onclick: () => { c = { ...c, etapes: c.etapes.filter((_, i) => i !== etape) }; etape = 0; change(c); rendre() }, title: 'Enlever l\'étape' }, '−')),
      gliss('Position', Math.round(c.etapes[etape].o * 100), '#1f6feb', q => { c = { ...c, etapes: c.etapes.map((e, i) => i === etape ? { ...e, o: q / 100 } : e) }; change(c); maj() }),
      h('div', { className: 'onglets petits' }, [['cmjn', 'CMJN'], ['ton', 'Ton direct'], ['rvb', 'RVB']].map(([k, t]) => h('button', { className: sousMode === k ? 'actif' : '', onclick: () => { sousMode = k; poser(convertir(k)); rendre() } }, t)))
    ] : []
    tete = h('div', { className: 'teteCouleur' }, h('span', { style: { background: fondPastille(c) } }), h('strong', {}, nomCouleur(c)))
    corps = h('div', {}, deg, reglage())
    const pose = q => () => { if (c?.t === 'deg' && q && q.t !== 'deg') { sousMode = q.t; poser(q) } else { c = q; mode = sousMode = q ? q.t : 'cmjn'; if (q?.t === 'deg') sousMode = q.etapes[0].c.t; etape = 0; change(c) } rendre() }
    p.replaceChildren(tete, h('div', { className: 'onglets' }, onglet('cmjn', 'CMJN'), onglet('ton', 'Pantone'), onglet('rvb', 'RVB'), degrade && onglet('deg', 'Dégradé')), corps,
      h('div', { className: 'nuancier' }, aucune && pastille(null, pose(null), 'Aucune couleur'), BASE.map(q => pastille(q, pose(q)))),
      couleursDoc().length ? h('div', {}, h('p', { className: 'sousTitre' }, 'Dans ce document'), h('div', { className: 'nuancier' }, couleursDoc().map(q => pastille(q, pose(q))))) : '')
    placer()
  }
  document.body.append(p)
  rendre()
}

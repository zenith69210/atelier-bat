// Ouvrir, enregistrer, importer, exporter.
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate'
import { readPsd, initializeCanvas } from 'ag-psd'
import { S, page, moteur, patience, sansVoile, dire, avant, marquer, poserDoc, signaler, selectionner, calqueCourant, noeuds, boiteSel } from './etat.mjs'
import { nouveauDoc, nouveauCalque, image, groupe, visiterPage, visiter, vectoriserTextes, transformer, boites } from '../commun/modele.mjs'
import { enMm, translation, estVide, mul } from '../commun/geo.mjs'
import { blancEnEncre, supportColore, encres } from '../commun/bat.mjs'
import { images, depuisOctets, ajouter, toile, ctx2, enPng, rendu, menage } from './images.mjs'
import { traceTexte, attendre, boiteTexte } from './polices.mjs'
import { lireSvg } from './svg-import.mjs'
import { rendreZone } from './rendu.mjs'
import { ecrireSvg } from '../commun/svg.mjs'
import { demanderPage, rapport } from './dialogues.mjs'
initializeCanvas((l, k) => toile(l, k))

export const ext = f => (f.split('.').pop() || '').toLowerCase()
const nomSeul = f => f.split(/[\\/]/).pop().replace(/\.[^.]+$/, '')
// Résolution inscrite dans le fichier (PNG, JPEG)
export function pppFichier (o) {
  const d = new DataView(o.buffer, o.byteOffset, o.byteLength)
  if (o[0] === 0x89) { for (let i = 8; i + 12 < o.length;) { const l = d.getUint32(i), t = strFromU8(o.subarray(i + 4, i + 8)); if (t === 'pHYs' && o[i + 16] === 1) return Math.round(d.getUint32(i + 8) * 0.0254); if (t === 'IDAT') break; i += 12 + l } return 0 }
  if (o[0] === 0xff && o[1] === 0xd8) {
    let i = 2, r = 0
    while (i + 4 < o.length && o[i] === 0xff) {
      const m = o[i + 1], l = d.getUint16(i + 2)
      if (m === 0xe0 && strFromU8(o.subarray(i + 4, i + 8)) === 'JFIF' && o[i + 11]) { const v = d.getUint16(i + 12); r = o[i + 11] === 2 ? Math.round(v * 2.54) : v; if (r > 2 && r !== 72) return r }
      if (m === 0xe1 && strFromU8(o.subarray(i + 4, i + 8)) === 'Exif') { try { const b = i + 10, le = o[b] === 0x49, n = d.getUint16(b + d.getUint32(b + 4, le), le), ifd = b + d.getUint32(b + 4, le) + 2; for (let k = 0; k < n; k++) { const e = ifd + k * 12; if (d.getUint16(e, le) === 0x11a) { const p = b + d.getUint32(e + 8, le); return Math.round(d.getUint32(p, le) / (d.getUint32(p + 4, le) || 1)) } } } catch {} }
      if (m === 0xda) break
      i += 2 + l
    }
    return r
  }
  return 0
}
const jpegCmjn = o => { for (let i = 2; i + 9 < o.length && o[i] === 0xff;) { const m = o[i + 1]; if (m >= 0xc0 && m <= 0xc3) return o[i + 9] === 4; if (m === 0xda) return false; i += 2 + (o[i + 2] << 8 | o[i + 3]) } return false }
async function lirePsd (o) {
  let p
  try { p = readPsd(o, { skipThumbnail: true }) } catch (e) {
    // CMJN ou variante non lue : image aplatie
    const r = await moteur('ouvrirImage', { octets: o }).catch(() => { throw new Error('Ce PSD n\'a pas pu être lu. Enregistrez-le depuis Photoshop en RVB 8 bits, ou en PNG.') })
    dire('Ce PSD (souvent en CMJN) est ouvert aplati : ses calques ne sont pas lisibles ici.')
    return imageSeule(await depuisOctets(r.png, { type: 'image/png' }), r.ppp || 300)
  }
  const ppp = p.imageResources?.resolutionInfo?.horizontalResolution || 300, k = 72 / ppp, d = nouveauDoc({ largeur: p.width * k, hauteur: p.height * k, page: 'Page 1' })
  const FM = ['multiply', 'screen', 'overlay', 'darken', 'lighten', 'color dodge', 'color burn', 'hard light', 'soft light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity']
  const lire = l => l.flatMap(c => {
    const pr = { nom: c.name || 'Calque', opacite: c.opacity ?? 1, visible: !c.hidden, fusion: FM.includes(c.blendMode) ? c.blendMode.replace(' ', '-') : 'normal' }
    if (c.children) { const e = lire(c.children); return e.length ? [groupe(e, pr)] : [] }
    if (!c.canvas || !c.canvas.width) return []
    const cv = c.canvas
    if (c.mask?.canvas && !c.mask.disabled) { const m = toile(cv.width, cv.height), x = ctx2(m), g = ctx2(c.mask.canvas).getImageData(0, 0, c.mask.canvas.width, c.mask.canvas.height), im = ctx2(cv).getImageData(0, 0, cv.width, cv.height), df = c.mask.defaultColor ?? 0; for (let y = 0; y < cv.height; y++) for (let X = 0; X < cv.width; X++) { const a = X + c.left - c.mask.left, b = y + c.top - c.mask.top, v = a >= 0 && b >= 0 && a < g.width && b < g.height ? g.data[(b * g.width + a) * 4] : df; im.data[(y * cv.width + X) * 4 + 3] *= v / 255 } x.putImageData(im, 0, 0); return [image(ajouter(m), m.width, m.height, [k, 0, 0, k, c.left * k, c.top * k], pr)] }
    return [image(ajouter(cv), cv.width, cv.height, [k, 0, 0, k, c.left * k, c.top * k], pr)]
  })
  let e = p.children ? lire(p.children) : []
  if (!e.length && p.canvas) e = [image(ajouter(p.canvas), p.width, p.height, [k, 0, 0, k, 0, 0], { nom: 'Image' })]
  d.pages[0].calques[0].nom = 'Photoshop'; d.pages[0].calques[0].enfants = e
  return { doc: d }
}
function imageSeule (id, ppp, nom = 'Image') {
  const i = images.get(id), k = 72 / (ppp > 10 ? ppp : Math.max(i.l, i.h) > 1500 ? 300 : 150), d = nouveauDoc({ largeur: i.l * k, hauteur: i.h * k, page: 'Page 1' })
  d.pages[0].calques[0].nom = 'Image'; d.pages[0].calques[0].enfants = [image(id, i.l, i.h, [k, 0, 0, k, 0, 0], { nom })]
  return { doc: d, image: true }
}
export async function lireFichier (f) {
  const e = ext(f)
  let { nom, octets } = await window.api.lire(f)
  octets = new Uint8Array(octets)
  let r
  if (e === 'atelierbat') r = { doc: await deballer(octets), natif: true }
  else if (e === 'svg') r = { doc: await lireSvg(new TextDecoder().decode(octets)) }
  else if (e === 'psd') r = await lirePsd(octets)
  else if (['pdf', 'ai', 'eps', 'ps'].includes(e)) {
    const avis = []
    if (!strFromU8(octets.subarray(0, 1100), true).includes('%PDF')) { const v = await moteur('postscriptEnPdf', { octets }); octets = v.pdf; avis.push(...v.avis) }
    const q = await moteur('resumePdf', { octets })
    let n = [0]
    if (q.total > 1) { n = await sansVoile(() => demanderPage(q)); if (!n) return null }
    r = { doc: null, avis }
    for (const k of n) {
      const x = await moteur('importerPage', { octets, page: k }), noms = {}
      for (const [id, a] of Object.entries(x.assets)) noms[id] = await depuisOctets(a.png, { type: 'image/png' })
      visiterPage(x.doc.pages[0], z => { if (z.asset) z.asset = noms[z.asset] })
      r.avis.push(...x.avis)
      if (r.doc) r.doc.pages.push(x.doc.pages[0]); else r.doc = x.doc
    }
  } else {
    let type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp' }[e], ppp = pppFichier(octets)
    if (/^hei/.test(e)) { octets = new Uint8Array(await window.api.convertirHeic(f)); type = 'image/jpeg' }
    if (/^tif/.test(e) || (type === 'image/jpeg' && jpegCmjn(octets))) { const q = await moteur('ouvrirImage', { octets }); octets = q.png; type = 'image/png'; ppp = q.ppp || ppp }
    r = imageSeule(await depuisOctets(octets, { type, photo: type === 'image/jpeg' }), ppp, nomSeul(nom))
  }
  r.nom = nomSeul(nom)
  return r
}
export async function verifierAvantPerte () {
  if (!S.doc || !S.modifie) return true
  const r = await window.api.question({ message: 'Enregistrer les modifications de « ' + S.doc.nom + ' » ?', detail: 'Sans enregistrement, elles seront perdues.', boutons: ['Enregistrer', 'Annuler', 'Ne pas enregistrer'], type: 'warning' })
  return r === 2 || (r === 0 && await enregistrer())
}
export async function ouvrir (f) {
  if (!await verifierAvantPerte()) return
  if (!f) [f] = await window.api.ouvrir({ titre: 'Ouvrir' })
  if (!f) return
  const r = await patience('Ouverture…', () => lireFichier(f))
  if (!r) return
  r.doc.nom = r.nom
  poserDoc(r.doc, r.natif ? f : null)
  menage()
  if (r.avis?.length) dire([...new Set(r.avis)].join(' '))
}
export async function importer (fs, ou) {
  if (!S.doc) return ouvrir(fs?.[0])
  fs = fs || await window.api.ouvrir({ titre: 'Importer dans le document', plusieurs: true })
  for (const f of fs) {
    if (ext(f) === 'atelierbat') { await ouvrir(f); continue }
    const r = await patience('Importation…', () => lireFichier(f))
    if (!r) continue
    const ns = r.doc.pages[0].calques.filter(c => c.visible !== false).flatMap(c => c.enfants)
    if (!ns.length) { dire('Ce fichier ne contient aucun objet.'); continue }
    const n = ns.length === 1 ? ns[0] : groupe(ns, { nom: r.nom }), b = boites([n], boiteTexte), p = page()
    n.nom = r.image ? r.nom : n.nom
    const l = b[2] - b[0], k = b[3] - b[1], z = Math.min(1, p.largeur * 0.9 / l, p.hauteur * 0.9 / k), c = ou || [p.largeur / 2, p.hauteur / 2]
    if (!calqueCourant()) { dire('Tous les calques sont verrouillés.', 'erreur'); return }
    avant()
    transformer(n, mul(mul(translation(-(b[0] + b[2]) / 2, -(b[1] + b[3]) / 2), [z, 0, 0, z, 0, 0]), translation(...c)))
    calqueCourant().enfants.push(n); selectionner([n.id]); marquer()
    if (r.avis?.length) dire([...new Set(r.avis)].join(' '))
  }
}
// ---- format Atelier BAT : une archive avec le document et ses images ----
async function emballer () {
  const u = new Set(), f = {}
  S.doc.pages.forEach(p => visiterPage(p, n => n.asset && u.add(n.asset)))
  const infos = {}
  for (const id of u) { const i = images.get(id); if (!i) continue; const o = i.octets || { type: 'image/png', octets: await enPng(i.c) }; i.octets = o; infos[id] = { type: o.type, photo: i.photo }; f['images/' + id] = [new Uint8Array(o.octets), { level: 0 }] }
  f['document.json'] = strToU8(JSON.stringify({ format: 'atelier-bat', images: infos, doc: S.doc }))
  return zipSync(f, { level: 6 })
}
async function deballer (o) {
  let z
  try { z = unzipSync(o) } catch { throw new Error('Ce fichier Atelier BAT est abîmé.') }
  const j = JSON.parse(strFromU8(z['document.json'] || strToU8('{}')))
  if (j.format !== 'atelier-bat' || !j.doc?.pages?.length) throw new Error('Ce fichier n\'est pas un document Atelier BAT.')
  if (j.doc.v > 1) throw new Error('Ce document vient d\'une version plus récente d\'Atelier BAT.')
  for (const [id, i] of Object.entries(j.images)) await depuisOctets(z['images/' + id], { ...i, id })
  return j.doc
}
export async function enregistrer (sous) {
  if (!S.doc) return false
  let f = S.fichier
  if (!f || sous) f = await window.api.choisirSortie({ nom: S.doc.nom + '.atelierbat', ext: 'atelierbat', type: 'Document Atelier BAT' })
  if (!f) return false
  const v = S.version
  const r = await patience('Enregistrement…', async () => { S.doc.nom = nomSeul(f); await window.api.ecrire(f, await emballer()); return true })
  if (!r) return false
  S.fichier = f; if (S.version === v) S.modifie = false
  window.api.garderRecuperation(null); signaler('sel'); dire('Document enregistré.')
  return true
}
let vRecup = 0
export async function secours () { if (S.doc && S.modifie && S.version !== vRecup) { vRecup = S.version; try { await window.api.garderRecuperation(await emballer()) } catch (e) { console.warn(e) } } }
export async function recuperer (o) { const d = await deballer(new Uint8Array(o)); poserDoc(d); S.modifie = true; signaler('doc') }

// ---- exports ----
export async function policesDe (pages) { const s = new Set(); pages.forEach(p => visiterPage(p, n => n.type === 'texte' && s.add(n.police))); await attendre([...s]) }
async function pageFinale (p, filtre) { return { ...p, calques: p.calques.filter(c => c.visible !== false && filtre(c)).map(c => ({ ...c, enfants: vectoriserTextes(c.enfants, traceTexte) })) } }
function rassemblerImages (pages) {
  const r = {}
  for (const p of pages) for (const c of p.calques) visiter(c.enfants, n => {
    if (n.type !== 'image' || n.visible === false) return
    const cv = rendu(n), id = n.asset + '|' + (n.reglages ? JSON.stringify(n.reglages) : '')
    if (!cv) throw new Error('Une image du document est introuvable.')
    if (!r[id]) { const d = ctx2(cv).getImageData(0, 0, cv.width, cv.height); r[id] = { l: cv.width, h: cv.height, rgba: d.data, photo: images.get(n.asset).photo, c: cv } }
    n.assetSortie = id
  })
  return r
}
const pourSortie = ps => ps.map(p => ({ ...p, calques: p.calques.map(c => ({ ...c, enfants: (function v (ns) { return ns.map(n => n.type === 'image' ? { ...n, asset: n.assetSortie || n.asset } : n.enfants ? { ...n, enfants: v(n.enfants) } : n) })(c.enfants) })) }))
const sansCanvas = im => Object.fromEntries(Object.entries(im).map(([k, { c, ...v }]) => [k, v]))

export async function fabriquerPdf (pages, { marques = false, cmjn = true, calques = true, titre }) {
  await policesDe(pages)
  const f = await Promise.all(pages.map(p => pageFinale(p, () => true))), im = rassemblerImages(f)
  return moteur('ecrirePdf', { pages: pourSortie(f).map(p => ({ ...p, marques, fondPerdu: p.fondPerdu ?? S.doc.fondPerdu })), images: sansCanvas(im), titre: titre || S.doc.nom, cmjn, calques })
}
// o : { format, zone:'page'|'fonds'|'selection', roles:[…], marques, cmjn, ppp, transparent, qualite, toutes }
export async function exporter (o) {
  const T = { pdf: ['pdf', 'PDF d\'impression'], ai: ['ai', 'Illustrator (PDF compatible)'], svg: ['svg', 'SVG'], eps: ['eps', 'EPS'], png: ['png', 'PNG'], jpg: ['jpg', 'JPEG'] }[o.format]
  const suffixe = S.doc.pages.length > 1 && !(o.format === 'pdf' && o.toutes) ? ' - ' + page().nom : ''
  const f = await window.api.choisirSortie({ nom: S.doc.nom + suffixe + '.' + T[0], ext: T[0], type: T[1] })
  if (!f) return
  const r = await patience('Exportation…', async () => {
    const { octets, avis } = await produire(o)
    await window.api.ecrire(f, octets)
    // on relit le fichier écrit, pas la mémoire
    const relu = new Uint8Array((await window.api.lire(f)).octets), infos = await verifier(o.format, relu)
    return { avis, infos, octets: relu }
  })
  if (r) rapport(f, T[1], r)
  return r
}
export async function produire (o) {
  const roles = o.roles || ['impression', 'decoupe', 'blanc'], fp = S.doc.fondPerdu
  const filtre = c => roles.includes(c.role)
  if (o.format === 'pdf' || o.format === 'ai') {
    const ps = (o.format === 'pdf' && o.toutes ? S.doc.pages : [page()]).map(p => roles.includes('produit') ? p : blancEnEncre(p)).map(p => ({ ...p, calques: p.calques.filter(filtre) }))
    return { octets: await fabriquerPdf(ps, { marques: o.marques, cmjn: o.cmjn !== false }), avis: [] }
  }
  await policesDe([page()])
  let zone = [0, 0, page().largeur, page().hauteur], encre = o.format === 'eps' && !roles.includes('produit') && supportColore(page()), p = await pageFinale(encre ? blancEnEncre(page()) : page(), filtre)
  if (o.zone === 'fonds') zone = [-fp, -fp, zone[2] + fp, zone[3] + fp]
  if (o.zone === 'selection' && S.sel.length) { zone = boiteSel(true); p = { ...p, calques: [{ ...nouveauCalque('Sélection'), enfants: vectoriserTextes(noeuds(), traceTexte) }] }; if (encre) p = { ...p, calques: blancEnEncre({ calques: [...page().calques.filter(c => c.role === 'produit'), ...p.calques] }).calques.filter(c => c.role !== 'produit') } }
  if (estVide(zone)) throw new Error('Rien à exporter.')
  if (o.format === 'png' || o.format === 'jpg') {
    const k = o.ppp / 72, l = (zone[2] - zone[0]) * k, hh = (zone[3] - zone[1]) * k
    if (l * hh > 180e6 || Math.max(l, hh) > 16000) throw new Error('Image trop grande à cette résolution. Baissez les ppp.')
    const c = rendreZone(p, zone, k, { papier: o.format === 'jpg' || !o.transparent ? '#fff' : null })
    const b = new Uint8Array(await (await new Promise(q => c.toBlob(q, o.format === 'png' ? 'image/png' : 'image/jpeg', (o.qualite || 92) / 100))).arrayBuffer())
    return { octets: marquerPpp(b, o.ppp), avis: o.format === 'jpg' && !roles.includes('produit') && supportColore(page()) && encres(page()).some(q => q.nom === 'Encre blanche') ? ['Le blanc du visuel ne se voit pas sur le fond blanc du JPEG. Pour un sac coloré, exportez plutôt en PDF ou en PNG.'] : [] }
  }
  const im = rassemblerImages([p]), [q] = pourSortie([p])
  if (o.format === 'eps') { const r = await moteur('ecrireEps', { page: { ...q, fondPerdu: fp }, images: sansCanvas(im), titre: S.doc.nom, zone }); return { octets: r.octets, avis: r.avis } }
  const urls = {}
  for (const [k, v] of Object.entries(im)) urls[k] = { url: v.photo ? v.c.toDataURL('image/jpeg', 0.94) : v.c.toDataURL('image/png') }
  return { octets: new TextEncoder().encode(ecrireSvg({ zone, calques: q.calques, images: urls, titre: S.doc.nom })), avis: Object.keys(im).length ? ['Ce SVG contient une image en pixels : elle ne deviendra pas vectorielle. Utilisez « Vectoriser » si l\'atelier veut du tout vectoriel.'] : [] }
}
// Inscrit la résolution dans le PNG ou le JPEG
export function marquerPpp (b, ppp) {
  if (b[0] === 0x89) {
    const d = new Uint8Array(21), v = new DataView(d.buffer), m = Math.round(ppp / 0.0254)
    v.setUint32(0, 9); d.set(strToU8('pHYs'), 4); v.setUint32(8, m); v.setUint32(12, m); d[16] = 1
    let c = 0xffffffff
    for (let i = 4; i < 17; i++) { c ^= d[i]; for (let k = 0; k < 8; k++) c = c & 1 ? c >>> 1 ^ 0xedb88320 : c >>> 1 }
    v.setUint32(17, (c ^ 0xffffffff) >>> 0)
    const r = new Uint8Array(b.length + 21); r.set(b.subarray(0, 33)); r.set(d, 33); r.set(b.subarray(33), 54); return r
  }
  if (b[2] === 0xff && b[3] === 0xe0) { b[13] = 1; b[14] = ppp >> 8; b[15] = ppp & 255; b[16] = ppp >> 8; b[17] = ppp & 255 }
  return b
}
export async function verifier (format, o) {
  if (format === 'pdf' || format === 'ai') return { genre: 'pdf', ...(await moteur('inspecter', { octets: o })) }
  if (format === 'svg') { const d = await lireSvg(new TextDecoder().decode(o)); let v = 0, i = 0; visiterPage(d.pages[0], n => { if (n.type === 'chemin') v++; if (n.type === 'image') i++ }); return { genre: 'svg', largeur: enMm(d.pages[0].largeur), hauteur: enMm(d.pages[0].hauteur), vecteurs: v, images: i } }
  if (format === 'eps') { const t = new TextDecoder('latin1').decode(o.subarray(0, 3000)), m = /HiResBoundingBox: 0 0 ([\d.]+) ([\d.]+)/.exec(t); return { genre: 'eps', largeur: enMm(+m[1]), hauteur: enMm(+m[2]) } }
  const b = await createImageBitmap(new Blob([o])); return { genre: 'image', l: b.width, h: b.height, ppp: pppFichier(o) }
}

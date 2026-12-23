// Ouvre une page de PDF (ou un AI compatible PDF) et en fait des objets modifiables.
import * as mupdf from 'mupdf'
import { constructeur, transformerSubs, facteur, mul, boiteSubs, estVide, inter, ID, translation } from '../commun/geo.mjs'
import { chemin, groupe, image, nouveauDoc, nouveauCalque, boite, boites, transformer } from '../commun/modele.mjs'
import { unPixel, RVB } from './tables.mjs'

const M = mupdf.Matrix
const FUSIONS = { Normal: 'normal', Multiply: 'multiply', Screen: 'screen', Overlay: 'overlay', Darken: 'darken', Lighten: 'lighten', ColorDodge: 'color-dodge', ColorBurn: 'color-burn', HardLight: 'hard-light', SoftLight: 'soft-light', Difference: 'difference', Exclusion: 'exclusion', Hue: 'hue', Saturation: 'saturation', Color: 'color', Luminosity: 'luminosity' }

export function ouvrirPdf (octets, motDePasse) {
  const tete = new TextDecoder('latin1').decode(octets.subarray(0, 1100))
  if (!tete.includes('%PDF')) {
    if (tete.includes('%!PS')) throw new Error('Ce fichier est en PostScript (EPS ou AI ancien) : Atelier BAT ne sait pas encore le lire. Ouvrez-le dans Illustrator et enregistrez-le en PDF ou en AI avec « Créer un fichier PDF compatible ».')
    throw new Error('Ce fichier n\'est pas un PDF lisible. Pour un AI, enregistrez-le depuis Illustrator avec l\'option « Créer un fichier PDF compatible ».')
  }
  const d = mupdf.Document.openDocument(octets, 'application/pdf')
  if (d.needsPassword() && !(motDePasse && d.authenticatePassword(motDePasse))) throw new Error('Ce PDF est protégé par un mot de passe. Enlevez la protection (par exemple avec Atelier PDF), puis rouvrez-le.')
  return d
}
export function resumePdf (octets) {
  const d = ouvrirPdf(octets), pages = []
  for (let i = 0; i < Math.min(d.countPages(), 200); i++) {
    const p = d.loadPage(i), b = p.getBounds(), z = 160 / Math.max(b[2] - b[0], b[3] - b[1])
    pages.push({ largeur: b[2] - b[0], hauteur: b[3] - b[1], vignette: i < 40 ? p.toPixmap(M.scale(z, z), RVB, false).asPNG() : null })
  }
  return { pages, total: d.countPages() }
}

export function lireChemin (d) {
  const c = constructeur(), t = d.match(/[MLCVHZ]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/gi) || []
  let i = 0, o = '', x = 0, y = 0
  while (i < t.length) {
    if (/^[MLCVHZ]$/i.test(t[i])) o = t[i++].toUpperCase()
    const n = () => +t[i++]
    if (o === 'M') { c.M(x = n(), y = n()); o = 'L' } else if (o === 'L') c.L(x = n(), y = n())
    else if (o === 'H') c.L(x = n(), y)
    else if (o === 'V') c.L(x, y = n())
    else if (o === 'C') c.C(n(), n(), n(), n(), x = n(), y = n())
    else if (o === 'Z') c.Z()
    else i++
  }
  return c.subs
}

export function importerPage (octets, index = 0) {
  const doc = ouvrirPdf(octets), page = doc.loadPage(index)
  const borne = page.getBounds(), avis = new Set(), assets = {}
  let na = 0
  const racine = { enfants: [] }, pile = [racine]
  const ici = () => pile[pile.length - 1]
  const poser = n => { ici().enfants.push(n); return n }

  const couleurs = new Map()
  const couleur = (cs, c) => {
    const k = cs.getName() + '|' + [...c].join()
    if (couleurs.has(k)) return couleurs.get(k)
    let r
    const type = cs.getType(), v = [...c]
    if (type === 'Gray') r = { t: 'cmjn', v: [0, 0, 0, 1 - v[0]] }
    else if (type === 'CMYK') r = { t: 'cmjn', v }
    else if (type === 'RGB') r = { t: 'rvb', v }
    else if (type === 'Separation' && v.length === 1) {
      const nom = (/^Separation\([^,]*,(.*)\)$/.exec(cs.getName()) || [null, cs.getName()])[1]
      const pr = { Cyan: 0, Magenta: 1, Yellow: 2, Black: 3 }[nom]
      if (pr !== undefined) { const q = [0, 0, 0, 0]; q[pr] = v[0]; r = { t: 'cmjn', v: q } } else {
        const p = unPixel(cs, [1])
        r = { t: 'ton', nom, teinte: v[0], alt: p.cmjn, rvb: p.rvb }
      }
    } else {
      const p = unPixel(cs, v)
      r = type === 'Lab' ? { t: 'rvb', v: p.rvb } : { t: 'cmjn', v: p.cmjn }
      if (type === 'Separation') avis.add('Un mélange de plusieurs tons directs (DeviceN) a été converti en CMJN.')
    }
    couleurs.set(k, r)
    return r
  }
  const lire = (p, m) => {
    const c = constructeur()
    p.walk({ moveTo: (x, y) => c.M(x, y), lineTo: (x, y) => c.L(x, y), curveTo: (...a) => c.C(...a), closePath: () => c.Z() })
    return transformerSubs(c.subs, m)
  }
  const trait = (s, m) => {
    const f = facteur(m)
    return { ep: Math.max(0.05, s.getLineWidth() * f), bout: Math.min(2, s.getLineCap()), joint: Math.min(2, s.getLineJoin()), limite: s.getMiterLimit() || 10, tirets: (s.getDashes() || []).map(v => v * f) }
  }

  // ---- lettres : contours obtenus par la sortie SVG de MuPDF ----
  const lettres = new Map()
  const contoursLettres = (police, gids) => {
    const cle = g => police.pointer + '_' + g
    const manque = [...new Set(gids)].filter(g => !lettres.has(cle(g)))
    if (manque.length) {
      const t = new mupdf.Text()
      for (const g of manque) t.showGlyph(police, ID, g, 32)
      const b = new mupdf.Buffer(), w = new mupdf.DocumentWriter(b, 'svg', 'text=path'), dv = w.beginPage([0, 0, 100, 100])
      dv.fillText(t, ID, mupdf.ColorSpace.DeviceGray, [0], 1)
      w.endPage(); w.close()
      const s = b.asString()
      for (const g of manque) lettres.set(cle(g), null)
      for (const m of s.matchAll(/<path id="font_\d+_(\d+)" d="([^"]*)"/g)) lettres.set(cle(+m[1]), lireChemin(m[2]))
    }
    return g => lettres.get(cle(g))
  }
  // Renvoie une liste de { subs, origine } : une entrée par ligne et par police. null si une police n'a pas de tracés.
  const lireTexte = (txt, ctm) => {
    const suites = []
    txt.walk({ showGlyph: (f, trm, g, u) => {
      let s = suites[suites.length - 1]
      const der = s && s.g[s.g.length - 1]
      const perp = der ? Math.abs((trm[4] - der.m[4]) * trm[1] - (trm[5] - der.m[5]) * trm[0]) / (Math.hypot(trm[0], trm[1]) || 1) : 0
      const corps = Math.hypot(trm[2], trm[3])
      if (!s || s.nom !== f.getName() || Math.abs(s.corps - corps) > 0.01 || perp > corps * 0.2) suites.push(s = { police: new mupdf.Font(f.pointer), nom: f.getName(), corps, g: [] })
      s.g.push({ m: [...trm], g, u })
    } })
    const r = []
    for (const s of suites) {
      const c = contoursLettres(s.police, s.g.filter(q => q.g >= 0).map(q => q.g))
      const subs = []
      let mot = ''
      for (const q of s.g) {
        if (q.u > 0) mot += String.fromCodePoint(q.u)
        if (q.g < 0) continue
        const t = c(q.g)
        if (t) subs.push(...transformerSubs(t, mul(q.m, ctm)))
        else if (q.u > 32 && q.u !== 160) return null
      }
      const nom = s.nom.replace(/^[A-Z]{6}\+/, ''), m = mul(s.g[0].m, ctm), h = Math.hypot(m[2], m[3]) || 1
      // le repère d'une lettre pointe vers le haut : on le retourne
      if (subs.length) r.push({ subs, origine: { texte: mot.replace(/\u00a0/g, ' '), police: nom, corps: h, m: [m[0] / h, m[1] / h, -m[2] / h, -m[3] / h, m[4], m[5]] } })
    }
    return r
  }

  // ---- objets que le modèle ne sait pas décrire : rendus en image, à leur place ----
  const RES = 300 / 72
  const deposer = (pix, x, y, z) => {
    const id = 'i' + index + '_' + (++na), l = pix.getWidth(), h = pix.getHeight()
    assets[id] = { png: pix.asPNG(), l, h }
    return image(id, l, h, [1 / z, 0, 0, 1 / z, x, y])
  }
  const enImage = (dessiner, zone) => {
    let b = inter(zone, [borne[0] - 60, borne[1] - 60, borne[2] + 60, borne[3] + 60])
    if (estVide(b)) return null
    const z = Math.min(RES, 5000 / Math.max(b[2] - b[0], b[3] - b[1], 1))
    b = [Math.floor(b[0] * z), Math.floor(b[1] * z), Math.ceil(b[2] * z), Math.ceil(b[3] * z)]
    if (b[2] <= b[0] || b[3] <= b[1]) return null
    const p = new mupdf.Pixmap(RVB, b, true)
    p.clear(0)
    const d = new mupdf.DrawDevice(M.scale(z, z), p)
    dessiner(d); d.close()
    return deposer(p, b[0] / z, b[1] / z, z)
  }
  let photo = null
  let zone = null // enregistrement en cours d'une zone masquée
  const debutZone = (nom, args, msg, detoure) => {
    if (!detoure) avis.add(msg)
    const l = new mupdf.DisplayList(borne), d = new mupdf.DisplayListDevice(l)
    zone = { l, d, prof: 0, detoure, msg, n: 0 }
    suivre(nom, args)
  }
  const finZone = () => {
    const z = zone
    zone = null
    z.d.close()
    if (z.detoure && z.image && z.n === 3) { poser(z.image); return }
    if (z.detoure) avis.add(z.msg)
    const n = enImage(d => z.l.run(d, M.identity), borne)
    if (n) { n.nom = 'Zone avec transparence'; poser(rogner(n, assets) || n) }
  }
  const OUVRE = new Set(['clipPath', 'clipStrokePath', 'clipText', 'clipStrokeText', 'clipImageMask', 'beginMask'])
  const suivre = (nom, args) => {
    zone.n++
    if (nom === 'fillImage' && zone.detoure && zone.n === 2 && zone.detoure.m.every((v, i) => Math.abs(v - args[1][i]) < 0.01)) zone.image = detourer(args[0], args[1], args[2], zone.detoure)
    zone.d[nom](...args)
    if (OUVRE.has(nom)) zone.prof++
    else if (nom === 'popClip') { if (--zone.prof === 0) finZone() } else if (nom === 'beginTile') { zone.tuile = (zone.tuile || 0) + 1; if (!zone.prof) zone.parTuile = true } else if (nom === 'endTile') { if (--zone.tuile === 0 && zone.parTuile) finZone() }
  }

  const detourer = (im, m, a, k) => {
    const L = Math.max(im.getWidth(), k.l), H = Math.max(im.getHeight(), k.h), p = new mupdf.Pixmap(RVB, [0, 0, L, H], true)
    p.clear(0)
    const d = new mupdf.DrawDevice(M.identity, p); d.fillImage(im, M.scale(L, H), 1); d.close()
    const px = p.getPixels(), pas = p.getStride()
    for (let y = 0; y < H; y++) for (let x = 0; x < L; x++) {
      const q = y * pas + x * 4, t = k.v[Math.floor(y * k.h / H) * k.l + Math.floor(x * k.l / L)] / 255
      for (let c = 0; c < 4; c++) px[q + c] = Math.round(px[q + c] * t) // MuPDF travaille en couleurs prémultipliées
    }
    const n = deposer(p, 0, 0, 1)
    n.m = mul([1 / L, 0, 0, 1 / H, 0, 0], m); n.opacite = a
    return n
  }

  const faire = {
    fillPath (p, pi, m, cs, c, a) { const s = lire(p, m); if (s.length) poser(chemin(s, { fond: couleur(cs, c), pairImpair: pi, opacite: a })) },
    strokePath (p, st, m, cs, c, a) {
      const s = lire(p, m)
      if (!s.length) return
      // même tracé que l'objet précédent : fond et contour ne font qu'un
      const av = ici().enfants[ici().enfants.length - 1], t = trait(st, m)
      if (av && av.type === 'chemin' && av.fond && !av.contour && av.opacite === a && JSON.stringify(av.subs) === JSON.stringify(s)) { Object.assign(av, t, { contour: couleur(cs, c) }); return }
      poser(chemin(s, { contour: couleur(cs, c), opacite: a, ...t }))
    },
    clipPath (p, pi, m) { const g = poser(groupe([], { nom: 'Masque', clip: { subs: lire(p, m), pairImpair: pi } })); pile.push(g) },
    clipStrokePath (...a) { debutZone('clipStrokePath', a, 'Un masque en forme de contour a été converti en image.') },
    clipText (t, m) {
      const l = lireTexte(t, m)
      if (!l) return debutZone('clipText', [t, m], 'Un masque de texte a été converti en image.')
      const g = poser(groupe([], { nom: 'Masque', clip: { subs: l.flatMap(q => q.subs), pairImpair: false } })); pile.push(g)
    },
    clipStrokeText (...a) { debutZone('clipStrokeText', a, 'Un masque de texte a été converti en image.') },
    clipImageMask (...a) {
      // cas courant : une photo détourée = un masque, la photo, fin du masque
      try {
        const p = a[0].toPixmap(), l = p.getWidth(), h = p.getHeight(), nb = p.getNumberOfComponents(), pas = p.getStride(), px = p.getPixels(), v = new Uint8Array(l * h)
        for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) v[y * l + x] = px[y * pas + x * nb]
        photo = { l, h, v, m: [...a[1]] }
      } catch { photo = null }
      debutZone('clipImageMask', a, 'Une zone masquée par une image a été convertie en image.', photo)
    },
    beginMask (...a) { debutZone('beginMask', a, 'Une zone avec masque de transparence (ombre, fondu) a été convertie en image.') },
    popClip () { if (pile.length > 1) pile.pop() },
    fillText (t, m, cs, c, a) {
      const l = lireTexte(t, m)
      if (!l) { avis.add('Un texte dont la police ne donne pas ses tracés a été converti en image.'); const n = enImage(d => d.fillText(t, m, cs, c, a), borne); if (n) poser(rogner(n, assets) || n); return }
      for (const q of l) poser(chemin(q.subs, { nom: 'Texte : ' + q.origine.texte.trim().slice(0, 40), fond: couleur(cs, c), opacite: a, origine: q.origine }))
    },
    strokeText (t, st, m, cs, c, a) {
      for (const q of lireTexte(t, m) || []) {
        const av = ici().enfants[ici().enfants.length - 1], p = { contour: couleur(cs, c), ...trait(st, m) }
        if (av?.origine && !av.contour && av.subs.length === q.subs.length && av.origine.texte === q.origine.texte && av.origine.m[4] === q.origine.m[4]) Object.assign(av, p)
        else poser(chemin(q.subs, { nom: 'Texte : ' + q.origine.texte.trim().slice(0, 40), opacite: a, origine: q.origine, ...p }))
      }
    },
    ignoreText () {},
    fillShade (s, m, a) {
      avis.add('Les dégradés sont importés en image à 300 ppp.')
      let b = borne
      for (const g of pile) if (g.clip) b = inter(b, boiteSubs(g.clip.subs))
      const n = enImage(d => d.fillShade(s, m, a), b)
      if (n) { n.nom = 'Dégradé'; poser(n) }
    },
    fillImage (im, m, a) {
      const l = im.getWidth(), h = im.getHeight()
      let p
      if (im.getMask()) {
        const k = im.getMask(), L = Math.max(l, k.getWidth()), H = Math.max(h, k.getHeight())
        p = new mupdf.Pixmap(RVB, [0, 0, L, H], true); p.clear(0)
        const d = new mupdf.DrawDevice(M.identity, p); d.fillImage(im, M.scale(L, H), 1); d.close()
      } else p = im.toPixmap().convertToColorSpace(RVB)
      const cs = im.getColorSpace()
      if (cs && (cs.isCMYK() || cs.isDeviceN())) avis.add('Les photos CMJN sont converties en RVB pour la retouche, puis reconverties à l\'export : une légère différence de teinte est possible.')
      const n = deposer(p, 0, 0, 1)
      n.m = mul([1 / n.l, 0, 0, 1 / n.h, 0, 0], m); n.opacite = a
      poser(n)
    },
    fillImageMask (im, m, cs, c, a) {
      const l = im.getWidth(), h = im.getHeight(), p = new mupdf.Pixmap(RVB, [0, 0, l, h], true)
      p.clear(0)
      const d = new mupdf.DrawDevice(M.identity, p); d.fillImageMask(im, M.scale(l, h), cs, c, 1); d.close()
      const n = deposer(p, 0, 0, 1)
      n.m = mul([1 / l, 0, 0, 1 / h, 0, 0], m); n.opacite = a
      poser(n)
    },
    beginGroup (z, cs, iso, ko, f, a) { const g = poser(groupe([], { opacite: a, fusion: FUSIONS[f] || 'normal' })); pile.push(g) },
    endGroup () { if (pile.length > 1) pile.pop() },
    beginTile (...a) { debutZone('beginTile', a, 'Un motif répété a été converti en image.'); return 0 },
    endTile () {},
    beginLayer (nom) { const g = poser(groupe([], { nom: nom || 'Calque', calque: true })); pile.push(g) },
    endLayer () { if (pile.length > 1) pile.pop() }
  }
  const rappel = {}
  for (const k of Object.keys(faire)) rappel[k] = (...a) => zone ? (suivre(k, a), 0) : faire[k](...a)
  page.run(new mupdf.Device(rappel), M.identity)

  // format fini et fond perdu
  const boiteDe = t => { try { return page.getBounds(t) } catch { return null } }
  let trim = boiteDe('TrimBox') || borne, bleed = boiteDe('BleedBox') || trim
  if (estVide(trim) || trim[2] - trim[0] < 1) trim = borne
  const fp = Math.max(0, Math.min(trim[0] - bleed[0], trim[1] - bleed[1], bleed[2] - trim[2], bleed[3] - trim[3]))

  // ---- rangement ----
  const alleger = ns => ns.flatMap(n => {
    if (n.type === 'chemin') return estVide(boiteSubs(n.subs)) ? [] : [n]
    if (n.type !== 'groupe') return [n]
    n.enfants = alleger(n.enfants)
    if (!n.enfants.length) return []
    if (n.clip) {
      const s = n.clip.subs
      const rect = s.length === 1 && s[0].p.length === 4 && s[0].p.every((q, i) => { const r = s[0].p[(i + 1) % 4]; return (Math.abs(q[0] - r[0]) < 0.01 || Math.abs(q[1] - r[1]) < 0.01) && q[0] === q[4] && q[1] === q[5] })
      if (rect) {
        const c = boiteSubs(s), b = boites(n.enfants, null, true), e = 0.05
        // un masque qui couvre tout le fond perdu ne sert qu'à couper ce qui dépasse
        if (c[0] <= bleed[0] + e && c[1] <= bleed[1] + e && c[2] >= bleed[2] - e && c[3] >= bleed[3] - e) delete n.clip
        else if (b[0] >= c[0] - e && b[1] >= c[1] - e && b[2] <= c[2] + e && b[3] <= c[3] + e) delete n.clip
        else if (estVide(inter(b, c))) return []
      }
    }
    if (!n.clip && n.opacite === 1 && n.fusion === 'normal' && !n.calque) return n.enfants
    return [n]
  })
  let enfants = alleger(racine.enfants)
  const vers = translation(-trim[0], -trim[1])
  enfants.forEach(n => transformer(n, vers))
  const calques = []
  let courant = null
  for (const n of enfants) {
    if (n.type === 'groupe' && n.calque && n.opacite === 1 && !n.clip) { calques.push({ ...nouveauCalque(n.nom), enfants: n.enfants }); courant = null } else { if (!courant) calques.push(courant = nouveauCalque('Contenu')); courant.enfants.push(n) }
  }
  const d = nouveauDoc({ largeur: trim[2] - trim[0], hauteur: trim[3] - trim[1], fondPerdu: Math.round(fp * 100) / 100, page: 'Page ' + (index + 1) })
  d.pages[0].calques = calques.length ? calques : [nouveauCalque()]
  return { doc: d, assets, avis: [...avis], total: doc.countPages() }
}
// Réduit une image à sa partie visible
function rogner (n, assets) {
  const p = new mupdf.Image(assets[n.asset].png).toPixmap(), l = p.getWidth(), h = p.getHeight(), nb = p.getNumberOfComponents(), pas = p.getStride(), px = p.getPixels()
  if (!p.getAlpha()) return n
  let x0 = l, y0 = h, x1 = -1, y1 = -1
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) if (px[y * pas + x * nb + nb - 1]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  if (x1 < 0) return null
  const L = x1 - x0 + 1, H = y1 - y0 + 1, q = new mupdf.Pixmap(RVB, [0, 0, L, H], true), s = q.getPixels(), ps = q.getStride()
  for (let y = 0; y < H; y++) s.set(px.subarray((y + y0) * pas + x0 * nb, (y + y0) * pas + (x1 + 1) * nb), y * ps)
  assets[n.asset] = { png: q.asPNG(), l: L, h: H }
  n.l = L; n.h = H; n.m = mul(translation(x0, y0), n.m)
  return n
}
// TIFF, JPEG CMJN et autres images que l'interface ne lit pas seule
export function ouvrirImage (octets) {
  const im = new mupdf.Image(octets), p = im.toPixmap(), rx = im.getXResolution()
  const q = p.getColorSpace()?.isRGB() ? p : p.convertToColorSpace(RVB, true)
  return { png: q.asPNG(), l: im.getWidth(), h: im.getHeight(), ppp: rx || 0 }
}

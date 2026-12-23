// Les ordres de dessin PostScript : tracés, couleurs, images, dégradés, textes. Tout est écrit dans un PDF en mémoire.
import * as mupdf from 'mupdf'
import { Flux, Filtre, PsErreur, NonGere, flate } from './flux.mjs'
import { Nom, Chaine, Tableau, Dico, Op, Interprete, latin, octets, type } from './interprete.mjs'
import { Pdf, N, nomPdf } from './pdf.mjs'
import { STANDARD, contourMupdf, chargerPolice, remplacante, lireCff, lettreType1, unicode, nomsConnus } from './lettres.mjs'
import { mul, inv, ap, facteur } from '../../commun/geo.mjs'

const E = 100 // l'appareil simulé compte 7200 points par pouce : les arrondis des vieux fichiers ne se voient pas
const lit = s => new Nom(s, false)
const tab = l => new Tableau([...l])
const nums = v => { if (!(v instanceof Tableau)) throw new PsErreur('typecheck'); const l = v.liste(); if (!l.every(q => typeof q === 'number')) throw new PsErreur('typecheck'); return l }
const borner = v => Math.min(1, Math.max(0, v))
const dl = (m, x, y) => [m[0] * x + m[2] * y, m[1] * x + m[3] * y]
const GRIS = { t: 'Gray', n: 1, ref: '/DeviceGray' }, RVB = { t: 'RGB', n: 3, ref: '/DeviceRGB' }, CMJN = { t: 'CMYK', n: 4, ref: '/DeviceCMYK' }, MOTIF = { t: 'Pattern', n: 0 }
const depart = () => ({ ctm: [E, 0, 0, E, 0, 0], path: [], cur: null, deb: null, clip: [], cs: GRIS, col: [0], motif: null, ep: 1, bout: 0, joint: 0, limite: 10, tirets: [], dec: 0, police: null, plat: 1, over: false, lisse: 0.02, ajuste: false, tr: null, trame: null })

export class Dessin extends Interprete {
  constructor (o) {
    super(o)
    this.pdf = new Pdf(); this.sortie = []; this.clipsPoses = []; this.G = depart(); this.pileG = []; this.muet = 0; this.boite = [Infinity, Infinity, -Infinity, -Infinity]; this.taille = 0; this.dessins = 0
    this.zonePage = [0, 0, 612, 792]; this.largeur = null
    graphisme(this)
  }

  // ---- tracés ----
  get g () { return this.G }
  sauver (marque = null) { if (this.pileG.length > 5000) throw new PsErreur('limitcheck'); this.pileG.push({ marque, g: this.G }); this.G = { ...this.G, path: this.G.path.slice(), clip: this.G.clip } }
  restaurer () { const h = this.pileG[this.pileG.length - 1]; if (!h) return; if (h.marque) { this.G = { ...h.g, path: h.g.path.slice() }; return } this.G = this.pileG.pop().g }
  aller (x, y) { const p = this.G.path; if (p.length && p[p.length - 1][0] === 'M') p.pop(); p.push(['M', x, y]); this.G.cur = this.G.deb = [x, y]; this.compter() }
  compter () { if (this.G.path.length > 3e6) throw new NonGere('un de ses tracés est trop grand') }
  ici () { if (!this.G.cur) throw new PsErreur('nocurrentpoint'); return this.G.cur }
  ligne (x, y) { this.ici(); this.G.path.push(['L', x, y]); this.G.cur = [x, y]; this.compter() }
  courbe (...a) { this.ici(); this.G.path.push(['C', ...a]); this.G.cur = [a[4], a[5]]; this.compter() }
  fermer () { const p = this.G.path; if (p.length && p[p.length - 1][0] !== 'Z') { p.push(['Z']); this.G.cur = this.G.deb } }
  arc (cx, cy, r, a, b, sens) {
    if (sens > 0) while (b < a) b += 360; else while (b > a) b -= 360
    const m = this.G.ctm, rad = Math.PI / 180, n = Math.max(1, Math.ceil(Math.abs(b - a) / 90 - 1e-9)), d = (b - a) / n * rad, k = 4 / 3 * Math.tan(d / 4), p = t => [cx + r * Math.cos(t), cy + r * Math.sin(t)]
    if (Math.abs(b - a) > 36000) throw new PsErreur('limitcheck')
    const q0 = ap(m, ...p(a * rad)); if (this.G.cur) this.ligne(...q0); else this.aller(...q0)
    if (a === b) return
    for (let i = 0; i < n; i++) { const t = a * rad + i * d, u = t + d, [x0, y0] = p(t), [x1, y1] = p(u); this.courbe(...ap(m, x0 - k * r * Math.sin(t), y0 + k * r * Math.cos(t)), ...ap(m, x1 + k * r * Math.sin(u), y1 - k * r * Math.cos(u)), ...ap(m, x1, y1)) }
  }
  rect (x, y, l, h, m = this.G.ctm) { return [['M', ...ap(m, x, y)], ['L', ...ap(m, x + l, y)], ['L', ...ap(m, x + l, y + h)], ['L', ...ap(m, x, y + h)], ['Z']] }
  boiteDe (segs) { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const s of segs) for (let i = 1; i < s.length; i += 2) { if (s[i] < b[0]) b[0] = s[i]; if (s[i] > b[2]) b[2] = s[i]; if (s[i + 1] < b[1]) b[1] = s[i + 1]; if (s[i + 1] > b[3]) b[3] = s[i + 1] } return b }
  boiteClip () { const p = this.zonePage.map(v => v * E); return this.G.clip.reduce((b, c) => { const q = c.b; return [Math.max(b[0], q[0]), Math.max(b[1], q[1]), Math.min(b[2], q[2]), Math.min(b[3], q[3])] }, p) }

  // ---- sortie ----
  ecrire (s) { this.taille += s.length; if (this.taille > 3e8) throw new NonGere('son dessin est trop grand'); this.sortie.push(s) }
  segs (l, m = null) { let s = ''; for (let i = 0; i < l.length; i++) { const q = l[i]; if (q[0] === 'M' && (i === l.length - 1)) break; if (q[0] === 'Z') { s += 'h\n'; continue } for (let k = 1; k < q.length; k += 2) { const p = m ? ap(m, q[k], q[k + 1]) : [q[k] / E, q[k + 1] / E]; s += N(p[0]) + ' ' + N(p[1]) + ' ' } s += q[0] === 'M' ? 'm\n' : q[0] === 'L' ? 'l\n' : 'c\n' } return s }
  poserClips () {
    const c = this.G.clip, p = this.clipsPoses
    let k = 0
    while (k < p.length && k < c.length && p[k] === c[k]) k++
    while (p.length > k) { p.pop(); this.ecrire('Q\n') }
    for (; k < c.length; k++) { const s = this.segs(c[k].segs); this.ecrire('q\n' + (s || '0 0 0 0 re\n') + (c[k].pi ? 'W* n\n' : 'W n\n')); p.push(c[k]) }
  }
  noter (b) { this.dessins++; const c = this.boiteClip(), B = this.boite; const q = this.sansFormat ? b : [Math.max(b[0], c[0]), Math.max(b[1], c[1]), Math.min(b[2], c[2]), Math.min(b[3], c[3])]; if (q[2] < q[0] || q[3] < q[1]) return; B[0] = Math.min(B[0], q[0]); B[1] = Math.min(B[1], q[1]); B[2] = Math.max(B[2], q[2]); B[3] = Math.max(B[3], q[3]) }
  finPage () {
    while (this.clipsPoses.length) { this.clipsPoses.pop(); this.ecrire('Q\n') }
    if (this.sortie.length) this.pdf.page(this.sortie, this.sansFormat && this.boite[0] < Infinity ? this.boite.map(v => v / E) : this.zonePage)
    this.sortie = []; this.boite = [Infinity, Infinity, -Infinity, -Infinity]
  }

  // ---- couleurs ----
  espace (o) {
    if (o instanceof Nom) { const s = { DeviceGray: GRIS, DeviceRGB: RVB, DeviceCMYK: CMJN, Pattern: MOTIF }[o.s]; if (s) return s; const r = this.ressources.get('ColorSpace')?.get(o.s); if (r && r !== o) return this.espace(r); throw new PsErreur('undefined', o.s) }
    if (!(o instanceof Tableau) || !o.n) throw new PsErreur('typecheck')
    if (o.cs) return o.cs
    const l = o.liste(), f = this.cle(l[0])
    let r
    if (/^Device(Gray|RGB|CMYK)$/.test(f)) return this.espace(l[0])
    if (f === 'Pattern') r = { t: 'Pattern', n: 0, base: l[1] ? this.espace(l[1]) : null }
    else if (f === 'Separation') r = { t: 'Sep', n: 1, noms: [this.cle(l[1])], alt: this.espace(l[2]), teinte: l[3] }
    else if (f === 'DeviceN') r = { t: 'N', n: l[1].n, noms: l[1].liste().map(q => this.cle(q)), alt: this.espace(l[2]), teinte: l[3] }
    else if (f === 'Indexed') {
      const base = this.espace(l[1]), hi = l[2], v = new Uint8Array((hi + 1) * base.n)
      if (!(hi >= 0 && hi < 4096)) throw new PsErreur('rangecheck')
      if (l[3] instanceof Chaine) v.set(l[3].b.subarray(0, v.length)); else for (let i = 0; i <= hi; i++) this.appeler(l[3], [i], base.n).forEach((q, k) => { v[i * base.n + k] = Math.round(borner(q) * 255) })
      r = { t: 'Ind', n: 1, base, hi, v }
    } else if (/^CIEBased/.test(f)) {
      const d = l[1], a = d.get('RangeABC')?.liste?.()
      if (f === 'CIEBasedABC' && a && a[1] === 100 && a[2] < 0) { const w = nums(d.get('WhitePoint')); r = { t: 'Lab', n: 3, min: [0, a[2], a[4]], max: [100, a[3], a[5]], def: `[/Lab<</WhitePoint[${w.map(N).join(' ')}]/Range[${a.slice(2, 6).map(N).join(' ')}]>>]` } } else {
        this.avis.add('Certaines couleurs de cet EPS sont calibrées : elles ont été lues comme du RVB ou du CMJN ordinaire. Comparez les teintes.')
        r = { ...(f === 'CIEBasedA' ? GRIS : f === 'CIEBasedDEFG' ? CMJN : RVB) }
      }
    } else throw new PsErreur('undefined', f)
    r.source = o; o.cs = r
    return r
  }
  // Référence de l'espace dans le PDF
  refCs (cs) {
    if (cs.ref) return cs.ref
    if (cs.t === 'Lab') return (cs.ref = this.pdf.objet(cs.def))
    if (cs.t === 'Ind') return (cs.ref = this.pdf.objet(`[/Indexed ${this.refCs(cs.base)} ${cs.hi} <${Buffer.from(cs.v).toString('hex')}>]`))
    if (cs.t === 'Sep' || cs.t === 'N') return (cs.ref = this.pdf.objet(`[${cs.t === 'Sep' ? '/Separation ' + nomPdf(cs.noms[0]) : `/DeviceN[${cs.noms.map(nomPdf).join('')}]`} ${this.refCs(cs.alt)} ${this.echantillon(cs)}]`))
    throw new NonGere('ses couleurs sont d\'un type rare')
  }
  versAlt (cs, v) { this.muet++; const n = this.D.length; this.sauver(); try { return this.appeler(cs.teinte, v, cs.alt.n) } finally { this.muet--; this.restaurer(); this.D.length = Math.min(this.D.length, n) } }
  echantillon (cs, n = cs.n, vers = v => v) {
    if (n > 6) throw new NonGere('il mélange trop d\'encres')
    const t = [0, 65, 17, 9, 7, 5, 4][n], a = cs.alt, min = a.min || Array(a.n).fill(0), max = a.max || Array(a.n).fill(1), d = []
    if (n === 1) { const p = [0, 0.25, 0.5, 0.75, 1].map(v => this.versAlt(cs, vers([v]))); if (p.every((q, i) => q.every((v, k) => Math.abs(v - (p[0][k] + (p[4][k] - p[0][k]) * i / 4)) < 1e-4))) return this.pdf.objet(`<</FunctionType 2/Domain[0 1]/N 1/C0[${p[0].map(N).join(' ')}]/C1[${p[4].map(N).join(' ')}]>>`) }
    for (let i = 0; i < t ** n; i++) { const v = []; let q = i; for (let k = 0; k < n; k++) { v.push(q % t / (t - 1)); q = Math.floor(q / t) } this.versAlt(cs, vers(v)).forEach((c, k) => { const u = Math.round(borner((c - min[k]) / (max[k] - min[k])) * 65535); d.push(u >> 8, u & 255) }) }
    return this.pdf.flux(`/FunctionType 0/Domain[${'0 1 '.repeat(n)}]/Range[${min.map((v, k) => N(v) + ' ' + N(max[k])).join(' ')}]/Size[${Array(n).fill(t).join(' ')}]/BitsPerSample 16`, Uint8Array.from(d))
  }
  // Couleur prête à peindre ; null = rien à peindre
  peinture (cs = this.G.cs, v = this.G.col, trait = false) {
    if (cs.t === 'Ind') { const i = Math.min(cs.hi, Math.max(0, Math.round(v[0]))), b = cs.base; return this.peinture(b, [...cs.v.subarray(i * b.n, (i + 1) * b.n)].map((q, k) => b.min ? b.min[k] + q / 255 * (b.max[k] - b.min[k]) : q / 255), trait) }
    if (cs.t === 'N') {
      const utiles = v.map((q, i) => q > 0 && cs.noms[i] !== 'None' ? i : -1).filter(i => i >= 0), QUAD = ['Cyan', 'Magenta', 'Yellow', 'Black']
      if (utiles.every(i => QUAD.includes(cs.noms[i]))) { const q = [0, 0, 0, 0]; utiles.forEach(i => { q[QUAD.indexOf(cs.noms[i])] = v[i] }); return this.peinture(CMJN, q, trait) }
      if (utiles.length === 1) { const k = utiles[0]; cs.seuls ??= {}; const s = cs.seuls[k] ??= { t: 'Sep', n: 1, noms: [cs.noms[k]], alt: cs.alt, ref: this.pdf.objet(`[/Separation ${nomPdf(cs.noms[k])} ${this.refCs(cs.alt)} ${this.echantillon(cs, 1, ([q]) => v.map((_, i) => i === k ? q : 0))}]`) }; return this.peinture(s, [v[k]], trait) }
      return this.peinture(cs.alt, this.versAlt(cs, v), trait)
    }
    if (cs.t === 'Sep' && cs.noms[0] === 'None') return null
    if (cs.t === 'Pattern') throw new NonGere('un motif est appliqué à un contour ou à un masque d\'image')
    const s = v.map(q => cs.t === 'Lab' ? q : borner(q)).map(N).join(' ')
    if (cs.t === 'Gray') return s + (trait ? ' G\n' : ' g\n')
    if (cs.t === 'RGB') return s + (trait ? ' RG\n' : ' rg\n')
    if (cs.t === 'CMYK') return s + (trait ? ' K\n' : ' k\n')
    const r = this.pdf.ressource('ColorSpace', this.refCs(cs))
    return `${r} ${trait ? 'CS' : 'cs'} ${s} ${trait ? 'SCN' : 'scn'}\n`
  }
  versRvb () {
    const f = (cs, v) => {
      if (cs.t === 'Gray') return [v[0], v[0], v[0]]
      if (cs.t === 'RGB') return v
      if (cs.t === 'CMYK') return [0, 1, 2].map(k => 1 - Math.min(1, v[k] + v[3]))
      if (cs.t === 'Sep' || cs.t === 'N') return f(cs.alt, this.versAlt(cs, v))
      if (cs.t === 'Ind') { const b = cs.base, i = v[0]; return f(b, [...cs.v.subarray(i * b.n, (i + 1) * b.n)].map(q => q / 255)) }
      return [0, 0, 0]
    }
    return f(this.G.cs, this.G.col)
  }
  versCmjn () {
    const f = (cs, v) => { if (cs.t === 'CMYK') return v; if (cs.t === 'Gray') return [0, 0, 0, 1 - v[0]]; if (cs.t === 'Sep' || cs.t === 'N') return f(cs.alt, this.versAlt(cs, v)); return null }
    const q = f(this.G.cs, this.G.col)
    if (q) return q
    const c = this.versRvb().map(x => 1 - x), k = Math.min(...c)
    return [...c.map(x => x - k), k]
  }
  poserCouleur (cs, col) { if (this.verrouCouleur) return; this.G.cs = cs; this.G.col = col; this.G.motif = null }

  // ---- peindre ----
  remplir (segs, pi) {
    if (!segs.length || this.muet) return
    if (this.G.cs.t === 'Pattern') return this.remplirMotif(segs, pi)
    const c = this.peinture()
    if (!c) return
    const s = this.segs(segs)
    if (!s) return
    this.poserClips(); this.ecrire(c + s + (pi ? 'f*\n' : 'f\n')); this.noter(this.boiteDe(segs))
  }
  tracer (segs) {
    if (!segs.length || this.muet) return
    const G = this.G, c = this.peinture(undefined, undefined, true), m = G.ctm
    if (!c) return
    const semblable = Math.abs(m[0] * m[2] + m[1] * m[3]) < 1e-6 * (m[0] ** 2 + m[1] ** 2 + 1e-9) && Math.abs(Math.hypot(m[0], m[1]) - Math.hypot(m[2], m[3])) < 1e-4 * Math.hypot(m[0], m[1])
    if (!semblable && Math.abs(m[0] * m[3] - m[1] * m[2]) < 1e-9) return
    const k = semblable ? facteur(m) / E : 1, style = `${N(G.ep * k)} w ${G.bout} J ${G.joint} j ${N(Math.max(1, G.limite))} M [${G.tirets.map(t => N(t * k)).join(' ')}] ${N(G.dec * k)} d\n`
    this.poserClips()
    if (semblable) this.ecrire(c + style + this.segs(segs) + 'S\n')
    else this.ecrire(`q ${m.map(v => N(v / E)).join(' ')} cm\n` + c + style + this.segs(segs, inv(m)) + 'S Q\n')
    const b = this.boiteDe(segs), d = G.ep * facteur(m) / 2; this.noter([b[0] - d, b[1] - d, b[2] + d, b[3] + d])
  }
  couper (segs, pi) { this.G.clip = [...this.G.clip, { segs, pi, b: segs.length ? this.boiteDe(segs) : [0, 0, -1, -1] }]; if (this.G.clip.length > 400) throw new PsErreur('limitcheck') }
  remplirMotif (segs, pi) {
    const p = this.G.motif
    if (!p) return
    const { d, m } = p.impl, sous = this.G.cs.base, col = this.G.col
    this.sauver()
    try {
      this.G.path = []; this.couper(segs, pi)
      if (d.get('PatternType') === 2) { this.G.ctm = m; this.degrade(d.get('Shading')); return }
      const bb = nums(d.get('BBox')), dx = Math.abs(d.get('XStep')), dy = Math.abs(d.get('YStep')), c = this.boiteClip(), im = inv(m)
      if (!(dx > 0 && dy > 0)) throw new PsErreur('rangecheck')
      const q = this.boiteDe([['M', ...ap(im, c[0], c[1])], ['L', ...ap(im, c[2], c[1])], ['L', ...ap(im, c[2], c[3])], ['L', ...ap(im, c[0], c[3])]])
      const x0 = Math.floor((q[0] - bb[2]) / dx), x1 = Math.ceil((q[2] - bb[0]) / dx), y0 = Math.floor((q[1] - bb[3]) / dy), y1 = Math.ceil((q[3] - bb[1]) / dy)
      if (!(c[2] > c[0] && c[3] > c[1])) return
      if ((x1 - x0 + 1) * (y1 - y0 + 1) > 5000) throw new NonGere('un motif y est répété des milliers de fois')
      const plein = d.get('PaintType') === 2, v = this.verrouCouleur
      this.G.motif = null; this.G.cs = plein ? sous || GRIS : GRIS; this.G.col = plein ? col : [0]; if (plein) this.verrouCouleur = true
      try {
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          this.sauver()
          const n = this.pileG.length
          try { Object.assign(this.G, { ctm: mul([1, 0, 0, 1, x * dx, y * dy], m), path: [], cur: null, ep: 1, bout: 0, joint: 0, limite: 10, tirets: [], dec: 0 }); this.couper(this.rect(bb[0], bb[1], bb[2] - bb[0], bb[3] - bb[1]), false); this.mettre(p); this.exec(d.get('PaintProc')) } finally { this.pileG.length = n; this.restaurer() }
        }
      } finally { this.verrouCouleur = v }
    } finally { this.restaurer() }
  }

  // ---- dégradés ----
  enPdf (v, cle) {
    if (typeof v === 'number') return N(v)
    if (typeof v === 'boolean') return String(v)
    if (v instanceof Nom) return nomPdf(v.s)
    if (v instanceof Tableau) return '[' + v.liste().map(q => this.enPdf(q)).join(' ') + ']'
    if (v instanceof Chaine) return '<' + Buffer.from(v.b).toString('hex') + '>'
    throw new NonGere('un dégradé est d\'un type rare')
  }
  fonction (f) {
    if (f instanceof Tableau) return '[' + f.liste().map(q => this.fonction(q)).join(' ') + ']'
    if (!(f instanceof Dico)) throw new PsErreur('typecheck')
    if (f.ref) return f.ref
    let s = ''
    for (const [k, v] of f.m) if (k !== 'DataSource' && typeof k === 'string') s += nomPdf(k) + ' ' + (k === 'Functions' ? this.fonction(v) : this.enPdf(v))
    if (f.get('FunctionType') === 0) { const d = f.get('DataSource'); return (f.ref = this.pdf.flux(s, d instanceof Chaine ? d.b : (d.pret(), d.o.subarray(d.i)))) }
    return (f.ref = this.pdf.objet(`<<${s}>>`))
  }
  refDegrade (d) {
    if (d.ref) return d.ref
    const cs = this.espace(d.get('ColorSpace'))
    if (cs.t === 'Pattern') throw new PsErreur('rangecheck')
    let s = '/ColorSpace ' + this.refCs(cs)
    for (const [k, v] of d.m) if (['ShadingType', 'Coords', 'Domain', 'Extend', 'BBox', 'Matrix', 'BitsPerCoordinate', 'BitsPerComponent', 'BitsPerFlag', 'Decode', 'VerticesPerRow'].includes(k)) s += '/' + k + ' ' + this.enPdf(v)
    if (d.get('Function')) s += '/Function ' + this.fonction(d.get('Function'))
    if (d.get('ShadingType') < 4) return (d.ref = this.pdf.objet(`<<${s}>>`))
    const src = d.get('DataSource')
    if (src instanceof Tableau) throw new NonGere('un dégradé est d\'un type rare')
    return (d.ref = this.pdf.flux(s, src instanceof Chaine ? src.b : (src.pret(), src.o.subarray(src.i))))
  }
  degrade (d) {
    if (!(d instanceof Dico)) throw new PsErreur('typecheck')
    const r = this.refDegrade(d)
    if (this.muet) return
    this.poserClips(); this.ecrire(`q ${this.G.ctm.map(v => N(v / E)).join(' ')} cm ${this.pdf.ressource('Shading', r)} sh Q\n`); this.noter(this.boiteClip())
  }

  // ---- images ----
  // Un JPEG décodé comme le ferait un appareil PostScript : les valeurs brutes, sans interprétation
  decoderJpeg (j) {
    const { l, h, n } = tailleJpeg(j), p = new Pdf(), x = p.flux(`/Type/XObject/Subtype/Image/Width ${l}/Height ${h}/BitsPerComponent 8/ColorSpace${[0, '/DeviceGray', 0, '/DeviceRGB', '/DeviceCMYK'][n]}/Filter/DCTDecode`, j, false)
    this.reserver(l * h * n)
    p.ress.XObject.push(x); p.page([''], [0, 0, 1, 1])
    const doc = mupdf.Document.openDocument(p.octets(), 'application/pdf'), px = doc.loadImage(doc.newIndirect(parseInt(x))).toPixmap(), c = px.getNumberOfComponents(), pas = px.getStride(), s = px.getPixels(), r = new Uint8Array(l * h * n)
    for (let y = 0; y < h; y++) for (let q = 0; q < l; q++) for (let k = 0; k < n; k++) r[(y * l + q) * n + k] = s[y * pas + q * c + k]
    px.destroy(); doc.destroy()
    return r
  }
  donnees (src, total) {
    if (src instanceof Chaine) { if (!src.b.length) return src.b; if (src.b.length >= total) return src.b.subarray(0, total); const r = new Uint8Array(total); for (let i = 0; i < total; i++) r[i] = src.b[i % src.b.length]; return r }
    if (src instanceof Flux) return src.lireN(total)
    const r = new Uint8Array(total); let n = 0
    while (n < total) { this.battre(); this.exec(src); const c = this.de(Chaine).b; if (!c.length) break; r.set(c.subarray(0, total - n), n); n += c.length }
    return r.subarray(0, Math.min(n, total))
  }
  image ({ l, h, bits, m, srcs, decode, cs, masque, cle, lisser, gabarit }) {
    if (!(l > 0 && h > 0)) return
    if (!Number.isInteger(l) || !Number.isInteger(h) || l * h > 3e8) throw new PsErreur('rangecheck')
    if (![1, 2, 4, 8].includes(bits)) throw new NonGere('une image a une profondeur de couleur rare')
    const nb = masque ? 1 : cs.n, attendu = Math.ceil(l * nb * bits / 8) * h
    this.reserver(attendu)
    let d, filtre = ''
    const j = srcs.length === 1 && srcs[0] instanceof Filtre && srcs[0].jpeg && !masque && !gabarit?.entrelace ? srcs[0].jpeg() : null
    if (j) { d = j; filtre = '/Filter/DCTDecode'; const t = tailleJpeg(j); if (t.l !== l || t.h !== h || t.n !== nb) { d = this.decoderJpeg(j); filtre = '' } } else if (srcs.length > 1) {
      // une source par encre, à remettre ensemble, ligne par ligne si ce sont des procédures
      if (srcs.length !== nb || bits !== 8) throw new NonGere('une image est rangée d\'une façon rare')
      d = new Uint8Array(attendu)
      const pr = srcs.map(() => ({ b: new Uint8Array(0), i: 0 }))
      for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) for (let k = 0; k < nb; k++) {
        const p = pr[k]
        if (p.i >= p.b.length) { this.battre(); const s = srcs[k]; p.b = s instanceof Flux ? s.lireN(l).slice() : s instanceof Chaine ? s.b : (this.exec(s), this.de(Chaine).b.slice()); p.i = 0; if (!p.b.length) p.b = new Uint8Array(l) }
        d[(y * l + x) * nb + k] = p.b[p.i++]
      }
    } else if (gabarit?.entrelace) {
      if (bits !== 8) throw new NonGere('une image détourée est rangée d\'une façon rare')
      const brut = this.donnees(srcs[0], l * h * (nb + 1)); d = new Uint8Array(l * h * nb); const g = new Uint8Array(l * h)
      for (let i = 0; i < l * h; i++) { g[i] = brut[i * (nb + 1)]; for (let k = 0; k < nb; k++) d[i * nb + k] = brut[i * (nb + 1) + 1 + k] }
      gabarit = { l, h, bits: 8, d: g, decode: gabarit.decode }
    } else d = this.donnees(srcs[0], attendu)
    if (!filtre && d.length < attendu) { if (!d.length) throw new PsErreur('ioerror', 'image vide'); this.avis.add('Une image de cet EPS est incomplète.'); const r = new Uint8Array(attendu).fill(masque && decode?.[0] !== 1 ? 255 : 0); r.set(d); d = r }
    if (this.muet) return
    const c = masque ? this.peinture() : ''
    if (c === null) return
    let s = `/Type/XObject/Subtype/Image/Width ${l}/Height ${h}/BitsPerComponent ${bits}${masque ? '/ImageMask true' : '/ColorSpace ' + this.refCs(cs)}${decode ? `/Decode[${decode.map(N).join(' ')}]` : ''}${lisser ? '/Interpolate true' : ''}${filtre}`
    if (gabarit) {
      if (gabarit.bits === 1) s += '/Mask ' + this.pdf.flux(`/Type/XObject/Subtype/Image/Width ${gabarit.l}/Height ${gabarit.h}/BitsPerComponent 1/ImageMask true/Decode[${gabarit.decode.join(' ')}]`, gabarit.d)
      else s += '/SMask ' + this.pdf.flux(`/Type/XObject/Subtype/Image/Width ${gabarit.l}/Height ${gabarit.h}/BitsPerComponent 8/ColorSpace/DeviceGray/Decode[${gabarit.decode[0] ? '0 1' : '1 0'}]`, gabarit.d.map(v => v ? 255 : 0))
    }
    if (cle) s += `/Mask[${(cle.length === nb ? cle.flatMap(v => [v, v]) : cle).join(' ')}]`
    if (Math.abs(m[0] * m[3] - m[1] * m[2]) < 1e-12) throw new PsErreur('undefinedresult')
    const M = mul(mul([l, 0, 0, -h, 0, h], inv(m)), this.G.ctm)
    this.poserClips()
    this.ecrire(`q ${c}${M.map(v => N(v / E)).join(' ')} cm ${this.pdf.ressource('XObject', this.pdf.flux(s, d, !filtre))} Do Q\n`)
    this.noter(this.boiteDe(this.rect(0, 0, 1, 1, M)))
  }

  // ---- textes ----
  absente (F) { this.manque = 'Des lettres manquent dans une police de cet EPS : le texte est incomplet. Comparez-le avec l\'original.'; return this.lettre(F, '.notdef') }
  lettre (F, nom) {
    if (F.get('AtelierPolice')) {
      const p = F.get('AtelierPolice')
      if (p.genre === 'cff') { const g = p.noms.get(nom); return g === undefined ? (nom === '.notdef' ? { segs: [], l: [0, 0] } : this.absente(F)) : (p.cache[g] ??= contourMupdf(p.police, g, 1000)) }
      if (p.nom !== undefined) { this.manque = `La police « ${p.nom} » n'est pas dans l'EPS : le texte est affiché avec une autre. Vérifiez-le, ou demandez un fichier vectorisé.` }
      const u = unicode(nom)
      if (!u) return { segs: [], l: [nom === '.notdef' ? 0 : 500, 0] }
      return (p.cache[nom] ??= contourMupdf(p.police, p.police.encodeCharacter(u), 1000))
    }
    const t = F.get('FontType'), cs = F.get('CharStrings')
    if (!(cs instanceof Dico)) throw new NonGere('un texte utilise une police d\'un type rare')
    const c = cs.lettres ??= new Map()
    if (c.has(nom)) return c.get(nom)
    let r
    if (t === 42) {
      const s = F.get('sfnts')
      if (!s.police) { const l = s.liste().map(q => q.b.length % 2 ? q.b.subarray(0, -1) : q.b); s.police = chargerPolice('TT', new Uint8Array(Buffer.concat(l))) }
      let g = cs.get(nom) ?? cs.get('.notdef') ?? 0
      if (typeof g !== 'number') g = 0
      r = contourMupdf(s.police, g, 1)
    } else if (t === 1) {
      const p = F.get('Private'), sub = p?.get('Subrs'), brut = q => { const v = cs.get(q); return v instanceof Chaine ? v.b : null }
      if (!brut(nom)) { if (nom === '.notdef') return { segs: [], l: [0, 0] }; return this.absente(F) }
      r = lettreType1(nom, brut, k => { const v = sub?.lire(k); return v instanceof Chaine ? v.b : null }, p?.get('lenIV') ?? 4)
    } else throw new NonGere('un texte utilise une police d\'un type rare')
    c.set(nom, r)
    return r
  }
  // Pose une suite de lettres. apres(code, rang) → décalage en plus, en unités de l'utilisateur ; remplace l'avance si « seul »
  ecrireTexte (codes, { apres, mode = 'peindre', suite } = {}) {
    const F = this.G.police
    if (!F) throw new PsErreur('invalidfont')
    const t = F.get('FontType'), fm = nums(F.get('FontMatrix')), G = this.G
    if (t === 0) throw new NonGere('un texte utilise une police composite')
    const enc = F.get('Encoding'), segs = []
    let pos = mode === 'largeur' ? [0, 0] : this.ici()
    codes.forEach((c, rang) => {
      const nom = typeof c === 'string' ? c : enc instanceof Tableau && c < enc.n ? this.cle(enc.lire(c)) : '.notdef', base = [G.ctm[0], G.ctm[1], G.ctm[2], G.ctm[3], pos[0], pos[1]], m = mul(fm, base)
      let l
      if (t === 3) {
        this.largeur = [0, 0]; this.sauver()
        const n = this.pileG.length, muet = mode !== 'peindre', v = this.verrouCouleur
        if (muet) this.muet++
        try {
          Object.assign(this.G, { ctm: m, path: [], cur: null, deb: null, ep: 1, bout: 0, joint: 0, limite: 10, tirets: [], dec: 0 })
          this.mettre(F)
          if (F.get('BuildGlyph')) { this.mettre(lit(nom)); this.exec(F.get('BuildGlyph')) } else { this.mettre(typeof c === 'number' ? c : 0); this.exec(F.get('BuildChar')) }
        } finally { this.pileG.length = n; this.restaurer(); this.verrouCouleur = v; if (muet) this.muet-- }
        l = this.largeur
      } else {
        this.manque = null
        const g = this.lettre(F, nom); l = g.l
        if (this.manque && mode !== 'largeur' && !this.muet && !/^(\.notdef|space|nbspace)$/.test(nom)) this.avis.add(this.manque)
        if (mode !== 'largeur') for (const s of g.segs) { const q = [s[0]]; for (let k = 1; k < s.length; k += 2) q.push(...ap(m, s[k], s[k + 1])); segs.push(q) }
      }
      const a = apres?.(c, rang, dl(fm, ...l)), w = a?.seul ? a.v : dl(fm, ...l), d = dl(G.ctm, w[0] + (a && !a.seul ? a.v[0] : 0), w[1] + (a && !a.seul ? a.v[1] : 0))
      pos = [pos[0] + d[0], pos[1] + d[1]]
      if (suite && rang < codes.length - 1) { this.aller(...pos); suite(c, codes[rang + 1]); pos = this.ici() }
    })
    if (mode === 'largeur') { const d = Math.abs(G.ctm[0] * G.ctm[3] - G.ctm[1] * G.ctm[2]) < 1e-12 ? [0, 0] : dl(inv(G.ctm), ...pos); return d }
    if (mode === 'tracer') { const p = this.G.path; if (p.length && p[p.length - 1][0] === 'M') p.pop(); for (const s of segs) p.push(s); this.compter() } else this.remplir(segs, false)
    this.aller(...pos)
  }
}
function tailleJpeg (o) {
  let i = 2
  while (i + 9 < o.length) { if (o[i] !== 0xff) { i++; continue } const m = o[i + 1]; if (m === 0xff) { i++; continue } if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) { const n = o[i + 9]; if (![1, 3, 4].includes(n)) break; return { h: o[i + 5] << 8 | o[i + 6], l: o[i + 7] << 8 | o[i + 8], n } } i += 2 + (m >= 0xd0 && m <= 0xd8 ? 0 : o[i + 2] << 8 | o[i + 3]) }
  throw new PsErreur('ioerror', 'JPEG')
}

function graphisme (I) {
  const def = (noms, f) => { for (const n of noms.split(' ')) I.sys.m.set(n, new Op(n, f)) }
  const jeter = (n, noms) => def(noms, i => { if (i.sp < n) throw new PsErreur('stackunderflow'); i.sp -= n })
  const point = i => { const y = i.num(), x = i.num(); return [x, y] }
  const nums4 = i => { const h = i.num(), l = i.num(), y = i.num(), x = i.num(); return [x, y, l, h] }

  // état
  def('gsave', i => i.sauver()); def('grestore', i => i.restaurer())
  def('grestoreall', i => { while (i.pileG.length && !i.pileG[i.pileG.length - 1].marque) i.restaurer(); i.restaurer() })
  def('save', i => { const s = { type: 'savetype' }; i.sauver(s); i.mettre(s) })
  def('restore', i => { const s = i.oter(), k = i.pileG.findLastIndex(q => q.marque === s); if (k < 0) throw new PsErreur('invalidrestore'); i.G = i.pileG[k].g; i.pileG.length = k })
  const copieG = i => ({ ...i.G, path: i.G.path.slice() })
  def('gstate', i => i.mettre({ type: 'gstatetype', graph: copieG(i) })); def('currentgstate', i => { const s = i.oter(); s.graph = copieG(i); i.mettre(s) }); def('setgstate', i => { const s = i.oter(); if (!s?.graph) throw new PsErreur('typecheck'); i.G = { ...s.graph, path: s.graph.path.slice() } })
  def('initgraphics', i => { const { police } = i.G; i.G = depart(); i.G.police = police })
  // matrices
  const poserM = (i, t, m) => { if (!(t instanceof Tableau) || t.n !== 6) throw new PsErreur('typecheck'); m.forEach((v, k) => { t.a[t.o + k] = v }); i.mettre(t) }
  def('matrix', i => i.mettre(tab([1, 0, 0, 1, 0, 0]))); def('identmatrix', i => poserM(i, i.oter(), [1, 0, 0, 1, 0, 0]))
  def('currentmatrix', i => poserM(i, i.oter(), i.G.ctm)); def('defaultmatrix initialmatrix', i => poserM(i, i.oter(), [E, 0, 0, E, 0, 0])); def('initmatrix', i => { i.G.ctm = [E, 0, 0, E, 0, 0] }); def('setmatrix', i => { i.G.ctm = i.matrice() })
  const modif = (n, faire, args) => def(n, i => { const v = i.oter(); if (v instanceof Tableau) { const p = args(i); return poserM(i, v, faire(...p)) } i.sp++; i.G.ctm = mul(faire(...args(i)), i.G.ctm) })
  modif('translate', (x, y) => [1, 0, 0, 1, x, y], point); modif('scale', (x, y) => [x, 0, 0, y, 0, 0], point)
  modif('rotate', a => { const q = ((a % 360) + 360) % 360, r = a * Math.PI / 180, c = q % 180 === 90 ? 0 : Math.cos(r), s = q % 180 === 0 ? 0 : Math.sin(r); return [c, s, -s || 0, c, 0, 0] }, i => [i.num()])
  def('concat', i => { i.G.ctm = mul(i.matrice(), i.G.ctm) }); def('concatmatrix', i => { const t = i.oter(), b = i.matrice(), a = i.matrice(); poserM(i, t, mul(a, b)) })
  const inverse = m => { if (Math.abs(m[0] * m[3] - m[1] * m[2]) < 1e-14) throw new PsErreur('undefinedresult'); return inv(m) }
  def('invertmatrix', i => { const t = i.oter(); poserM(i, t, inverse(i.matrice())) })
  const conv = (n, f) => def(n, i => { let v = i.oter(), m = i.G.ctm; if (v instanceof Tableau) m = i.matrice(v); else i.sp++; const [x, y] = point(i), r = f(m, x, y); i.mettre(r[0]); i.mettre(r[1]) })
  conv('transform', ap); conv('dtransform', dl); conv('itransform', (m, x, y) => ap(inverse(m), x, y)); conv('idtransform', (m, x, y) => dl(inverse(m), x, y))

  // tracés
  def('newpath', i => { i.G.path = []; i.G.cur = i.G.deb = null })
  def('moveto', i => { const p = point(i); i.aller(...ap(i.G.ctm, ...p)) }); def('lineto', i => { const p = point(i); i.ligne(...ap(i.G.ctm, ...p)) })
  const rel = (i, x, y) => { const c = i.ici(), d = dl(i.G.ctm, x, y); return [c[0] + d[0], c[1] + d[1]] }
  def('rmoveto', i => i.aller(...rel(i, ...point(i)))); def('rlineto', i => i.ligne(...rel(i, ...point(i))))
  def('curveto', i => { const c = point(i), b = point(i), a = point(i), m = i.G.ctm; i.courbe(...ap(m, ...a), ...ap(m, ...b), ...ap(m, ...c)) })
  def('rcurveto', i => { const c = point(i), b = point(i), a = point(i); i.courbe(...rel(i, ...a), ...rel(i, ...b), ...rel(i, ...c)) })
  def('closepath', i => i.fermer())
  def('arc', i => { const b = i.num(), a = i.num(), r = i.num(), [x, y] = point(i); i.arc(x, y, r, a, b, 1) }); def('arcn', i => { const b = i.num(), a = i.num(), r = i.num(), [x, y] = point(i); i.arc(x, y, r, a, b, -1) })
  const arct = i => {
    const r = i.num(), [x2, y2] = point(i), [x1, y1] = point(i), [x0, y0] = ap(inverse(i.G.ctm), ...i.ici()), a = Math.atan2(y0 - y1, x0 - x1), b = Math.atan2(y2 - y1, x2 - x1)
    let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI
    if (Math.abs(Math.sin(d)) < 1e-9 || !r) { i.ligne(...ap(i.G.ctm, x1, y1)); return [x1, y1, x1, y1] }
    const t = r / Math.abs(Math.tan(d / 2)), h = r / Math.abs(Math.sin(d / 2)), c = [x1 + h * Math.cos(a + d / 2), y1 + h * Math.sin(a + d / 2)], p = [x1 + t * Math.cos(a), y1 + t * Math.sin(a)], q = [x1 + t * Math.cos(b), y1 + t * Math.sin(b)]
    i.arc(c[0], c[1], r, Math.atan2(p[1] - c[1], p[0] - c[0]) * 180 / Math.PI, Math.atan2(q[1] - c[1], q[0] - c[0]) * 180 / Math.PI, d > 0 ? -1 : 1)
    return [...p, ...q]
  }
  def('arcto', i => { for (const v of arct(i)) i.mettre(v) }); def('arct', i => { arct(i) })
  def('currentpoint', i => { const p = ap(inverse(i.G.ctm), ...i.ici()); i.mettre(p[0]); i.mettre(p[1]) })
  def('pathbbox', i => { let p = i.G.path; if (!i.G.cur) throw new PsErreur('nocurrentpoint'); const m = inverse(i.G.ctm); if (p.length > 1 && p[p.length - 1][0] === 'M') p = p.slice(0, -1); const b = i.boiteDe(p), q = i.boiteDe([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(v => ['L', ...ap(m, ...v)])); for (const v of q) i.mettre(v) })
  def('pathforall', i => {
    const z = i.proc(), c = i.proc(), l = i.proc(), mo = i.proc(), m = inverse(i.G.ctm)
    i.boucle(() => { for (const s of i.G.path.slice()) { i.battre(); for (let k = 1; k < s.length; k += 2) { const p = ap(m, s[k], s[k + 1]); i.mettre(p[0]); i.mettre(p[1]) } i.exec(s[0] === 'M' ? mo : s[0] === 'L' ? l : s[0] === 'C' ? c : z) } })
  })
  def('flattenpath', i => {
    const r = []; let c = [0, 0], d = [0, 0]
    for (const s of i.G.path) { if (s[0] === 'C') { for (let k = 1; k <= 24; k++) { const u = k / 24, w = 1 - u, f = q => w * w * w * c[q] + 3 * w * w * u * s[1 + q] + 3 * w * u * u * s[3 + q] + u * u * u * s[5 + q]; r.push(['L', f(0), f(1)]) } c = [s[5], s[6]] } else { r.push(s); if (s[0] === 'Z') c = d; else c = [s[1], s[2]]; if (s[0] === 'M') d = c } }
    i.G.path = r; i.compter()
  })
  def('reversepath', i => {
    const r = []; let l = []
    const vider = () => { if (!l.length) return; const f = l[l.length - 1][0] === 'Z', q = f ? l.slice(0, -1) : l, fin = s => s.slice(-2); r.push(['M', ...fin(q[q.length - 1])]); for (let k = q.length - 1; k > 0; k--) { const a = fin(q[k - 1]), s = q[k]; r.push(s[0] === 'C' ? ['C', s[3], s[4], s[1], s[2], ...a] : ['L', ...a]) } if (f) r.push(['Z']); l = [] }
    for (const s of i.G.path) { if (s[0] === 'M') vider(); l.push(s) } vider(); i.G.path = r
  })
  def('strokepath ustrokepath', () => { throw new NonGere('un contour y est transformé en forme par le fichier lui-même') })
  def('clippath', i => { const c = i.G.clip, b = i.boiteClip(); i.G.path = c.length === 1 && c[0].segs.length ? c[0].segs.slice() : b[2] < b[0] ? [] : i.rect(b[0], b[1], b[2] - b[0], b[3] - b[1], [1, 0, 0, 1, 0, 0]); i.G.deb = i.G.cur = i.G.path.length ? i.G.path[0].slice(1) : null })
  def('clip', i => i.couper(i.G.path.slice(), false)); def('eoclip', i => i.couper(i.G.path.slice(), true)); def('initclip', i => { i.G.clip = [] })
  def('clipsave', i => { (i.pileClip ??= []).push(i.G.clip) }); def('cliprestore', i => { const c = i.pileClip?.pop(); if (c) i.G.clip = c })
  const vide = i => { i.G.path = []; i.G.cur = i.G.deb = null }
  def('fill', i => { i.remplir(i.G.path, false); vide(i) }); def('eofill', i => { i.remplir(i.G.path, true); vide(i) }); def('stroke', i => { i.tracer(i.G.path); vide(i) })
  const rects = i => { const v = i.oter(); if (v instanceof Chaine) throw new NonGere('il utilise un codage binaire rare'); if (typeof v === 'number') { i.sp++; return [nums4(i)] } const l = nums(v), r = []; if (l.length % 4) throw new PsErreur('typecheck'); for (let k = 0; k < l.length; k += 4) r.push(l.slice(k, k + 4)); return r }
  def('rectfill', i => { for (const r of rects(i)) i.remplir(i.rect(...r), false) })
  def('rectstroke', i => { const v = i.P[i.sp - 1]; let m = null; if (v instanceof Tableau && v.n === 6 && (typeof i.P[i.sp - 2] === 'number' || i.P[i.sp - 2] instanceof Tableau)) m = i.matrice(); const s = rects(i).flatMap(r => i.rect(...r)); i.sauver(); if (m) i.G.ctm = mul(m, i.G.ctm); i.tracer(s); i.restaurer() })
  def('rectclip', i => { i.couper(rects(i).flatMap(r => i.rect(...r)), false); vide(i) })
  const chemin = i => { const p = i.oter(); if (!(p instanceof Tableau)) throw new PsErreur('typecheck'); if (!p.x && p.lire(0) instanceof Tableau) throw new NonGere('il utilise un codage binaire rare'); i.avecDico(i.sys, () => i.exec(new Tableau(p.a, true, p.o, p.n))) }
  def('ucache', () => {}); jeter(4, 'setbbox'); def('uappend', chemin)
  for (const [n, f] of [['ufill', i => i.remplir(i.G.path, false)], ['ueofill', i => i.remplir(i.G.path, true)], ['ustroke', i => i.tracer(i.G.path)]]) def(n, i => { i.sauver(); vide(i); try { chemin(i); f(i) } finally { i.restaurer() } })
  // traits
  def('setlinewidth', i => { i.G.ep = Math.abs(i.num()) }); def('currentlinewidth', i => i.mettre(i.G.ep))
  for (const [n, k, max] of [['linecap', 'bout', 2], ['linejoin', 'joint', 2]]) { def('set' + n, i => { const v = i.ent(); if (v < 0 || v > max) throw new PsErreur('rangecheck'); i.G[k] = v }); def('current' + n, i => i.mettre(i.G[k])) }
  for (const [n, k] of [['miterlimit', 'limite'], ['flat', 'plat'], ['smoothness', 'lisse']]) { def('set' + n, i => { i.G[k] = i.num() }); def('current' + n, i => i.mettre(i.G[k])) }
  for (const [n, k] of [['overprint', 'over'], ['strokeadjust', 'ajuste']]) { def('set' + n, i => { i.G[k] = i.boo() }); def('current' + n, i => i.mettre(i.G[k])) }
  def('setdash', i => { const d = i.num(), l = nums(i.oter()); if (l.some(v => v < 0) || (l.length && l.every(v => v === 0))) throw new PsErreur('rangecheck'); i.G.tirets = l; i.G.dec = d }); def('currentdash', i => { i.mettre(tab(i.G.tirets)); i.mettre(i.G.dec) })

  // couleurs
  def('setgray', i => i.poserCouleur(GRIS, [borner(i.num())])); def('setrgbcolor', i => { const c = i.num(), b = i.num(), a = i.num(); i.poserCouleur(RVB, [a, b, c].map(borner)) })
  def('setcmykcolor', i => { const d = i.num(), c = i.num(), b = i.num(), a = i.num(); i.poserCouleur(CMJN, [a, b, c, d].map(borner)) })
  def('sethsbcolor', i => { const v = i.num(), s = i.num(), h = i.num() * 6, f = n => { const k = (n + h) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)) }; i.poserCouleur(RVB, [f(5), f(3), f(1)].map(borner)) })
  def('currentgray', i => { const G = i.G; if (G.cs.t === 'Gray') return i.mettre(G.col[0]); if (G.cs.t === 'CMYK') { const [c, m, y, k] = G.col; return i.mettre(1 - Math.min(1, 0.3 * c + 0.59 * m + 0.11 * y + k)) } const [r, g, b] = i.versRvb(); i.mettre(0.3 * r + 0.59 * g + 0.11 * b) })
  def('currentrgbcolor', i => { for (const v of i.versRvb()) i.mettre(v) }); def('currentcmykcolor', i => { for (const v of i.versCmjn()) i.mettre(v) })
  def('currenthsbcolor', i => { const [r, g, b] = i.versRvb(), v = Math.max(r, g, b), d = v - Math.min(r, g, b); i.mettre(d ? ((v === r ? (g - b) / d + 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4) % 6) / 6 : 0); i.mettre(v ? d / v : 0); i.mettre(v) })
  def('setcolorspace', i => { const o = i.oter(), cs = i.espace(o); i.poserCouleur(cs, cs.t === 'CMYK' ? [0, 0, 0, 1] : Array(cs.n).fill(cs.t === 'Sep' || cs.t === 'N' ? 1 : 0)) })
  def('currentcolorspace', i => { const c = i.G.cs; i.mettre(c.source || tab([lit(c.t === 'Pattern' ? 'Pattern' : 'Device' + c.t)])) })
  def('setcolor', i => {
    const cs = i.G.cs
    if (cs.t === 'Pattern') { const p = i.oter(); if (p === null) return; if (!(p instanceof Dico) || !p.impl) throw new PsErreur('typecheck'); const v = []; if (p.impl.d.get('PaintType') === 2 && cs.base) for (let k = 0; k < cs.base.n; k++) v.unshift(i.num()); if (i.verrouCouleur) return; i.G.motif = p; i.G.col = v; return }
    const v = []; for (let k = 0; k < cs.n; k++) v.unshift(i.num()); if (!i.verrouCouleur) i.G.col = v
  })
  def('currentcolor', i => { for (const v of i.G.col) i.mettre(v); if (i.G.motif) i.mettre(i.G.motif) })
  def('makepattern', i => { const m = i.matrice(), d = i.de(Dico), p = new Dico(new Map(d.m)); p.impl = { d, m: mul(m, i.G.ctm) }; p.m.set('Implementation', null); i.mettre(p) })
  def('setpattern', i => { const p = i.oter(); if (!(p instanceof Dico) || !p.impl) throw new PsErreur('typecheck'); const c = i.G.cs.t === 'Pattern' ? i.G.cs.base : i.G.cs, v = []; if (p.impl.d.get('PaintType') === 2) for (let k = 0; k < c.n; k++) v.unshift(i.num()); if (i.verrouCouleur) return; i.G.cs = { t: 'Pattern', n: 0, base: c }; i.G.col = v; i.G.motif = p })
  // convention Adobe des tons directs, utilisée par les anciens Illustrator, FreeHand et QuarkXPress
  def('findcmykcustomcolor', i => { const n = i.oter(), k = i.num(), y = i.num(), m = i.num(), c = i.num(); i.mettre(tab([c, m, y, k, n])) })
  def('setcustomcolor', i => { const t = i.num(), o = i.oter(), l = o.liste(), al = l.slice(0, 4); o.ton ??= { t: 'Sep', n: 1, noms: [i.cle(l[4])], alt: CMJN, teinte: new Op('teinte', q => { const v = q.num(); for (const a of al) q.mettre(a * v) }) }; o.ton.source ??= tab([lit('Separation'), lit(o.ton.noms[0]), lit('DeviceCMYK'), o.ton.teinte]); i.poserCouleur(o.ton, [borner(t)]) })
  // réglages d'impression sans effet ici
  const corps = (n, k, f) => { def('set' + n, i => { const v = Array.from({ length: k }, () => i.oter()).reverse(); if (f) f(i, v); (i.G.tr = { ...i.G.tr })[n] = v }); def('current' + n, i => { const v = i.G.tr?.[n] || Array.from({ length: k }, () => new Tableau([], true)); for (const q of v) i.mettre(q) }) }
  // une courbe de transfert qui inverse ou change les tons modifierait le logo : on prévient
  const courbe = (i, v) => { for (const p of v) { if (p instanceof Tableau && p.n) { const [a, b] = [0, 1].map(q => i.appeler(p, [q], 1)[0]); if (Math.abs(a) > 0.02 || Math.abs(b - 1) > 0.02) i.avis.add('Cet EPS demande un réglage d\'encrage particulier, qui n\'est pas repris. Comparez les couleurs avec l\'original.') } } }
  corps('transfer', 1, courbe); corps('colortransfer', 4, courbe); corps('blackgeneration', 1); corps('undercolorremoval', 1); corps('colorrendering', 1)
  def('currentcolorrendering', i => i.mettre(new Dico(new Map([['ColorRenderingType', 1]]))))
  def('setscreen', i => { i.G.trame = [i.oter(), i.oter(), i.oter()].reverse() }); def('currentscreen', i => { for (const v of i.G.trame || [60, 45, new Tableau([], true)]) i.mettre(v) })
  jeter(12, 'setcolorscreen'); def('currentcolorscreen', i => { for (let k = 0; k < 4; k++) { i.mettre(60); i.mettre(45); i.mettre(new Tableau([], true)) } })
  def('sethalftone', i => { i.G.demi = i.oter() }); def('currenthalftone', i => i.mettre(i.G.demi || new Dico(new Map([['HalftoneType', 1], ['Frequency', 60], ['Angle', 45], ['SpotFunction', new Tableau([], true)]])))); jeter(2, 'sethalftonephase'); def('currenthalftonephase', i => { i.mettre(0); i.mettre(0) })
  def('settrapparams', i => { i.oter() }); def('currenttrapparams', i => i.mettre(new Dico())); jeter(1, 'settrapzone')

  // images et dégradés
  def('shfill', i => i.degrade(i.de(Dico)))
  const deDico = (i, d, cs, masque) => {
    const g = k => d.get(k)
    if (!(d instanceof Dico)) throw new PsErreur('typecheck')
    const s = g('DataSource')
    return { l: g('Width'), h: g('Height'), bits: masque ? 1 : g('BitsPerComponent'), m: i.matrice(g('ImageMatrix')), srcs: g('MultipleDataSources') ? s.liste() : [s], decode: g('Decode') ? nums(g('Decode')) : null, cs, masque, lisser: g('Interpolate') === true }
  }
  const source = i => { const v = i.oter(); if (!(v instanceof Tableau || v instanceof Flux || v instanceof Chaine || v instanceof Op || v instanceof Nom)) throw new PsErreur('typecheck'); return v }
  const cinq = i => { const s = source(i), m = i.matrice(), b = i.oter(), h = i.ent(), l = i.ent(); return { l, h, b, m, srcs: [s] } }
  def('image', i => {
    const v = i.oter()
    if (!(v instanceof Dico)) { i.sp++; const q = cinq(i); return i.image({ ...q, bits: q.b, cs: GRIS }) }
    const cs = i.G.cs, t = v.get('ImageType')
    if (cs.t === 'Pattern') throw new PsErreur('undefined')
    if (t === 3) {
      const a = deDico(i, v.get('DataDict'), cs), md = v.get('MaskDict'), e = v.get('InterleaveType')
      if (e === 1) return i.image({ ...a, gabarit: { entrelace: true, decode: nums(md.get('Decode')) } })
      if (e !== 3) throw new NonGere('une image détourée est rangée d\'une façon rare')
      const l = md.get('Width'), h = md.get('Height'); if (md.get('BitsPerComponent') !== 1) throw new NonGere('une image détourée est rangée d\'une façon rare')
      return i.image({ ...a, gabarit: { l, h, bits: 1, decode: nums(md.get('Decode')), d: i.donnees(md.get('DataSource'), Math.ceil(l / 8) * h).slice() } })
    }
    i.image({ ...deDico(i, v, cs), cle: t === 4 ? (typeof v.get('MaskColor') === 'number' ? [v.get('MaskColor')] : nums(v.get('MaskColor'))) : null })
  })
  def('colorimage', i => { const n = i.ent(), multi = i.boo(), srcs = Array.from({ length: multi ? n : 1 }, () => source(i)).reverse(), m = i.matrice(), bits = i.ent(), h = i.ent(), l = i.ent(), cs = { 1: GRIS, 3: RVB, 4: CMJN }[n]; if (!cs) throw new PsErreur('rangecheck'); i.image({ l, h, bits, m, srcs, cs }) })
  def('imagemask', i => { const v = i.oter(); if (v instanceof Dico) return i.image(deDico(i, v, null, true)); i.sp++; const q = cinq(i); i.image({ ...q, bits: 1, masque: true, decode: q.b === true ? [1, 0] : [0, 1] }) })
  def('execform', i => { const d = i.de(Dico), bb = nums(d.get('BBox')); i.sauver(); const n = i.pileG.length; try { i.G.ctm = mul(i.matrice(d.get('Matrix')), i.G.ctm); i.couper(i.rect(bb[0], bb[1], bb[2] - bb[0], bb[3] - bb[1]), false); vide(i); i.mettre(d); i.exec(d.get('PaintProc')) } finally { i.pileG.length = n; i.restaurer() } })

  // polices
  const base = (nom, genre, extra) => new Dico(new Map([['FontType', 1], ['FontMatrix', tab([0.001, 0, 0, 0.001, 0, 0])], ['FontName', lit(nom)], ['PaintType', 0], ['FontBBox', tab([-200, -250, 1200, 950])], ['Encoding', I.sys.get('StandardEncoding')], ['Private', new Dico()], ['FontInfo', new Dico()], ...extra]))
  const signes = l => new Dico(new Map(l.map((n, k) => [n, k])))
  const trouver = (i, k) => {
    const p = i.polices.get(k)
    if (p) return p
    const F = base(String(k), 1, [['AtelierPolice', { genre: 'autre', nom: String(k), police: remplacante(String(k)), cache: {} }], ['CharStrings', signes(['.notdef', ...nomsConnus])]])
    F.m.set('FID', { type: 'fonttype' })
    return F
  }
  def('findfont', i => i.mettre(trouver(i, i.cle(i.oter()))))
  def('definefont', i => { const d = i.de(Dico), k = i.cle(i.oter()); d.m.set('FID', { type: 'fonttype' }); i.polices.m.set(k, d); i.mettre(d) }); def('undefinefont', i => { i.polices.m.delete(i.cle(i.oter())) })
  def('composefont', () => { throw new NonGere('un texte utilise une police composite') })
  const agrandir = (F, m) => { const d = new Dico(new Map(F.m), F.max); d.m.set('FontMatrix', tab(mul(nums(F.get('FontMatrix')), m))); return d }
  def('scalefont', i => { const s = i.num(); i.mettre(agrandir(i.de(Dico), [s, 0, 0, s, 0, 0])) }); def('makefont', i => { const m = i.matrice(); i.mettre(agrandir(i.de(Dico), m)) })
  def('setfont', i => { const f = i.de(Dico); if (!f.m.has('FontType')) throw new PsErreur('invalidfont'); i.G.police = f }); def('currentfont rootfont', i => i.mettre(i.G.police || trouver(i, 'Courier')))
  def('selectfont', i => { const s = i.oter(), F = trouver(i, i.cle(i.oter())); i.G.police = agrandir(F, typeof s === 'number' ? [s, 0, 0, s, 0, 0] : i.matrice(s)) })
  // polices CFF incorporées
  const cff = new Dico(); cff.m.set('StartData', new Op('StartData', i => {
    const n = i.ent(), v = i.oter(), o = i.E[i.E.length - 1].lireN(n).slice()
    if (v instanceof Chaine) throw new NonGere('un texte utilise une police composite')
    const c = lireCff(o); if (c.cid) throw new NonGere('un texte utilise une police composite')
    const F = base(c.nom, 1, [['AtelierPolice', { genre: 'cff', police: chargerPolice(c.nom, o), noms: new Map(c.noms.map((q, k) => [q, k])), cache: {} }], ['CharStrings', signes(c.noms)], ['Encoding', tab(c.code.map(lit))]])
    F.m.set('FID', { type: 'fonttype' }); i.polices.m.set(c.nom, F)
    const k = i.cle(v); if (k !== c.nom) i.polices.m.set(k, F)
    if (i.D.includes(cff)) i.D.splice(i.D.lastIndexOf(cff), 1)
  }))
  I.ressources.get('ProcSet')?.set('FontSetInit', cff); if (!I.ressources.has('ProcSet')) I.ressources.set('ProcSet', new Map([['FontSetInit', cff]]))

  // tables de codes des polices composites : lues sans être gardées
  const cid = new Dico(), cdef = (n, f) => cid.m.set(n, new Op(n, f))
  for (const n of ['codespacerange', 'cidrange', 'cidchar', 'notdefrange', 'notdefchar', 'bfrange', 'bfchar', 'rearrangedfont', 'usematrix']) { cdef('begin' + n, i => { i.oter(); i.exec(i.sys.get('mark')) }); cdef('end' + n, i => i.exec(i.sys.get('cleartomark'))) }
  cdef('begincmap', () => {}); cdef('endcmap', () => {}); cdef('usecmap', i => { i.oter() }); cdef('usefont', i => { i.oter() }); cdef('StartData', () => { throw new NonGere('un texte utilise une police composite') })
  I.ressources.get('ProcSet').set('CIDInit', cid)

  // textes
  const codes = i => [...i.de(Chaine).b]
  def('show', i => i.ecrireTexte(codes(i))); def('ashow', i => { const c = codes(i), v = point(i); i.ecrireTexte(c, { apres: () => ({ v }) }) })
  def('widthshow', i => { const c = codes(i), k = i.ent(), v = point(i); i.ecrireTexte(c, { apres: q => q === k ? { v } : null }) })
  def('awidthshow', i => { const c = codes(i), a = point(i), k = i.ent(), v = point(i); i.ecrireTexte(c, { apres: q => ({ v: q === k ? [a[0] + v[0], a[1] + v[1]] : a }) }) })
  const avances = (n, f, pas) => def(n, i => { const t = nums(i.oter()), c = codes(i); if (t.length < c.length * pas) throw new PsErreur('rangecheck'); i.ecrireTexte(c, { apres: (q, k) => ({ seul: true, v: f(t, k) }) }) })
  avances('xshow', (t, k) => [t[k], 0], 1); avances('yshow', (t, k) => [0, t[k]], 1); avances('xyshow', (t, k) => [t[2 * k], t[2 * k + 1]], 2)
  def('glyphshow', i => i.ecrireTexte([String(i.cle(i.oter()))])); def('kshow', i => { const c = codes(i), p = i.proc(); i.ecrireTexte(c, { suite: (a, b) => { i.mettre(a); i.mettre(b); i.exec(p) } }) })
  def('cshow', i => { const c = codes(i), p = i.proc(); for (const q of c) { const w = i.ecrireTexte([q], { mode: 'largeur' }); i.mettre(q); i.mettre(w[0]); i.mettre(w[1]); i.exec(p) } })
  def('stringwidth', i => { const w = i.ecrireTexte(codes(i), { mode: 'largeur' }); i.mettre(w[0]); i.mettre(w[1]) }); def('charpath', i => { i.boo(); i.ecrireTexte(codes(i), { mode: 'tracer' }) })
  def('setcharwidth', i => { i.largeur = point(i) }); def('setcachedevice', i => { nums4(i); i.largeur = point(i); i.verrouCouleur = true }); def('setcachedevice2', i => { point(i); point(i); point(i); nums4(i); i.largeur = point(i); i.verrouCouleur = true })
  def('cachestatus', i => { for (let k = 0; k < 7; k++) i.mettre(0) }); def('currentcacheparams', i => { i.mettre(tab([])) })

  // page
  def('showpage', i => { if (i.pages !== 'une' || !i.pdf.pages.length) i.finPage(); const p = i.G.police; i.G = depart(); i.G.police = p }); def('copypage erasepage', () => {})
  def('setpagedevice', i => { const t = i.de(Dico).get('PageSize'); if (i.pages !== 'une' && t instanceof Tableau) i.zonePage = [0, 0, ...nums(t)]; i.sansFormat = i.pages !== 'une' && t ? false : i.sansFormat })
  def('currentpagedevice', i => i.mettre(new Dico(new Map([['PageSize', tab([i.zonePage[2], i.zonePage[3]])], ['HWResolution', tab([72 * E, 72 * E])], ['ProcessColorModel', lit('DeviceCMYK')], ['Separations', false], ['OutputDevice', lit('Atelier')], ['Policies', new Dico()], ['Install', new Tableau([], true)]]))))
  def('nulldevice', i => { i.muet++ }); for (const n of ['letter', 'legal', 'a4', 'a3', 'note']) def(n, () => {})
}

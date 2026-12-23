// Écrit un PDF d'impression : CMJN, tons directs, calques, format fini, fonds perdus, profil de sortie.
import * as mupdf from 'mupdf'
import zlib from 'node:zlib'
import { peindre, N } from './sortie.mjs'
import { enCmjn, enRvb } from '../commun/couleur.mjs'
import { mm } from '../commun/geo.mjs'
import { profil, rvbVersCmjnPx, RVB } from './tables.mjs'

const lat = s => Buffer.from(s, 'latin1')
const nomPdf = s => '/' + [...Buffer.from(s, 'utf8')].map(c => (c > 32 && c < 127 && !'#/()<>[]{}%'.includes(String.fromCharCode(c))) ? String.fromCharCode(c) : '#' + c.toString(16).padStart(2, '0')).join('')
const chaine = s => '<FEFF' + [...s].map(c => { const u = c.codePointAt(0); return u > 0xffff ? [0xd800 + (u - 0x10000 >> 10), 0xdc00 + (u - 0x10000 & 1023)].map(v => v.toString(16).padStart(4, '0')).join('') : u.toString(16).padStart(4, '0') }).join('') + '>'
const BM = { normal: 'Normal', multiply: 'Multiply', screen: 'Screen', overlay: 'Overlay', darken: 'Darken', lighten: 'Lighten', 'color-dodge': 'ColorDodge', 'color-burn': 'ColorBurn', 'hard-light': 'HardLight', 'soft-light': 'SoftLight', difference: 'Difference', exclusion: 'Exclusion', hue: 'Hue', saturation: 'Saturation', color: 'Color', luminosity: 'Luminosity' }

export function separer (img) {
  const { rgba, l, h } = img, n = l * h, rvb = new Uint8Array(n * 3), a = new Uint8Array(n)
  let trans = false
  for (let i = 0; i < n; i++) {
    a[i] = rgba[i * 4 + 3]
    if (a[i] < 255) trans = true
    for (let c = 0; c < 3; c++) rvb[i * 3 + c] = a[i] ? rgba[i * 4 + c] : 255
  }
  return { rvb, alpha: trans ? a : null }
}

export function ecrirePdf ({ pages, images = {}, titre = 'Sans titre', cmjn = true, calques = true, date = new Date() }) {
  const objs = [null]
  const reserver = () => objs.push(null) - 1
  const mettre = (id, v) => { objs[id] = v; return id }
  const obj = v => mettre(reserver(), v)
  const flux = (dict, data, compresser = true) => {
    const d = compresser ? zlib.deflateSync(data, { level: 6 }) : data
    return Buffer.concat([lat(`<<${dict}${compresser ? '/Filter/FlateDecode' : ''}/Length ${d.length}>>\nstream\n`), d, lat('\nendstream')])
  }
  const res = { ColorSpace: {}, ExtGState: {}, XObject: {}, Shading: {}, Properties: {} }
  const idRes = reserver(), idPages = reserver()
  let cpt = 0
  const cles = new Map()
  const unique = (genre, pre, cle, faire) => {
    const k = genre + cle
    if (!cles.has(k)) { const nom = pre + (++cpt); cles.set(k, nom); res[genre][nom] = faire() }
    return cles.get(k)
  }
  const fnTeinte = alt => `<</FunctionType 2/Domain[0 1]/C0[0 0 0 0]/C1[${alt.map(N).join(' ')}]/N 1>>`
  const espaceTon = c => unique('ColorSpace', 'T', c.nom, () => obj(`[/Separation ${nomPdf(c.nom)}/DeviceCMYK ${fnTeinte(c.alt)}]`))
  const poserCouleur = (c, trait) => {
    if (c.t === 'deg') c = c.etapes[0].c
    if (c.t === 'ton') return `/${espaceTon(c)} ${trait ? 'CS' : 'cs'} ${N(c.teinte ?? 1)} ${trait ? 'SCN' : 'scn'}\n`
    if (c.t === 'rvb' && !cmjn) return c.v.map(N).join(' ') + (trait ? ' RG\n' : ' rg\n')
    return enCmjn(c).map(N).join(' ') + (trait ? ' K\n' : ' k\n')
  }
  const xobjImage = (id) => unique('XObject', 'I', id, () => {
    const im = images[id]
    if (!im) throw new Error('Image manquante : ' + id)
    const { rvb, alpha } = separer(im)
    const base = `/Type/XObject/Subtype/Image/Width ${im.l}/Height ${im.h}/BitsPerComponent 8`
    const sm = alpha ? `/SMask ${obj(flux(base + '/ColorSpace/DeviceGray', Buffer.from(alpha)))} 0 R` : ''
    const d = cmjn ? rvbVersCmjnPx(rvb, im.l, im.h) : rvb, cs = cmjn ? '/DeviceCMYK' : '/DeviceRGB'
    if (im.photo) {
      const p = new mupdf.Pixmap(cmjn ? mupdf.ColorSpace.DeviceCMYK : RVB, [0, 0, im.l, im.h], false), pas = p.getStride(), n = cmjn ? 4 : 3, px = p.getPixels()
      for (let y = 0; y < im.h; y++) px.set(d.subarray(y * im.l * n, (y + 1) * im.l * n), y * pas)
      const j = p.asJPEG(95, false)
      p.destroy()
      return obj(flux(`${base}/ColorSpace${cs}/Filter/DCTDecode${sm}`, Buffer.from(j), false))
    }
    return obj(flux(`${base}/ColorSpace${cs}${sm}`, Buffer.from(d)))
  })
  const ombrage = c => {
    const memeTon = c.etapes.every(e => e.c.t === 'ton' && e.c.nom === c.etapes[0].c.nom)
    const rv = !cmjn && !memeTon && c.etapes.every(e => e.c.t === 'rvb')
    const cs = memeTon ? res.ColorSpace[espaceTon(c.etapes[0].c)] + ' 0 R' : rv ? '/DeviceRGB' : '/DeviceCMYK'
    const val = e => memeTon ? [e.c.teinte ?? 1] : rv ? e.c.v : enCmjn(e.c)
    const et = [...c.etapes].sort((a, b) => a.o - b.o)
    if (et[0].o > 0) et.unshift({ ...et[0], o: 0 })
    if (et[et.length - 1].o < 1) et.push({ ...et[et.length - 1], o: 1 })
    const f = []
    for (let i = 1; i < et.length; i++) f.push(`<</FunctionType 2/Domain[0 1]/C0[${val(et[i - 1]).map(N).join(' ')}]/C1[${val(et[i]).map(N).join(' ')}]/N 1>>`)
    const fn = `<</FunctionType 3/Domain[0 1]/Functions[${f.join('')}]/Bounds[${et.slice(1, -1).map(e => N(e.o)).join(' ')}]/Encode[${f.map(() => '0 1').join(' ')}]>>`
    const r = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1])
    const coords = c.genre === 'rad' ? `/ShadingType 3/Coords[${[c.a[0], c.a[1], 0, c.a[0], c.a[1], r].map(N).join(' ')}]` : `/ShadingType 2/Coords[${[...c.a, ...c.b].map(N).join(' ')}]`
    return unique('Shading', 'D', coords + cs + fn, () => obj(`<<${coords}/ColorSpace ${cs}/Function ${fn}/Extend[true true]>>`))
  }
  const emetteur = surimp => {
    const o = []
    const E = {
      o,
      sauver () { o.push('q\n') },
      restaurer () { o.push('Q\n') },
      brut (s) { o.push(s) },
      fond (c) { o.push(poserCouleur(c, false)) },
      contour (c) { o.push(poserCouleur(c, true)) },
      etat (a, f) {
        if (a >= 1 && f === 'normal' && !surimp) return
        o.push(`/${unique('ExtGState', 'E', a + f + surimp, () => obj(`<</Type/ExtGState/ca ${N(a)}/CA ${N(a)}/BM/${BM[f] || 'Normal'}${surimp ? '/OP true/op true/OPM 1' : ''}>>`))} gs\n`)
      },
      degrade (c) { o.push(`/${ombrage(c)} sh\n`) },
      image (n) { const m = n.m; o.push(`${[m[0] * n.l, m[1] * n.l, -m[2] * n.h, -m[3] * n.h, m[2] * n.h + m[4], m[3] * n.h + m[5]].map(N).join(' ')} cm /${xobjImage(n.asset)} Do\n`) },
      groupe (n, dedans, ctx) {
        const F = emetteur(surimp), garde = E.o
        const dernier = { ...E }
        // le contenu est écrit dans un formulaire à part, puis posé avec son opacité
        E.o = F.o; Object.assign(E, F); dedans({ op: 1 })
        Object.assign(E, dernier); E.o = garde
        const nom = 'G' + (++cpt)
        res.XObject[nom] = obj(flux(`/Type/XObject/Subtype/Form/BBox[-20000 -20000 20000 20000]/Group<</S/Transparency/I true/CS/${cmjn ? 'DeviceCMYK' : 'DeviceRGB'}>>/Resources ${idRes} 0 R`, lat(F.o.join(''))))
        E.sauver(); E.etat(n.opacite * ctx.op, n.fusion); E.brut(`/${nom} Do\n`); E.restaurer()
      }
    }
    return E
  }
  const ocgs = []
  const kids = pages.map(p => {
    const fp = p.fondPerdu || 0, marge = p.marques ? fp + mm(7) : fp
    const L = p.largeur + 2 * marge, H = p.hauteur + 2 * marge
    const c = [`q 1 0 0 -1 ${N(marge)} ${N(H - marge)} cm\n`]
    if (p.papier) c.push(poserCouleur(p.papier, false), `${N(-fp)} ${N(-fp)} ${N(p.largeur + 2 * fp)} ${N(p.hauteur + 2 * fp)} re f\n`)
    // rien ne dépasse du fond perdu
    c.push(`q ${N(-fp)} ${N(-fp)} ${N(p.largeur + 2 * fp)} ${N(p.hauteur + 2 * fp)} re W n\n`)
    for (const k of p.calques) {
      if (k.visible === false || !k.enfants.length) continue
      const E = emetteur(k.role === 'decoupe' || k.role === 'blanc')
      peindre(k.enfants, E)
      if (calques) {
        const id = obj(`<</Type/OCG/Name ${chaine(k.nom)}>>`), nom = 'C' + (++cpt)
        ocgs.push(id); res.Properties[nom] = id
        c.push(`/OC /${nom} BDC\n`, ...E.o, 'EMC\n')
      } else c.push(...E.o)
    }
    c.push('Q\n')
    if (p.marques) {
      const t = unique('ColorSpace', 'T', 'All', () => obj(`[/Separation/All/DeviceCMYK ${fnTeinte([1, 1, 1, 1])}]`))
      c.push(`q /${t} CS 1 SCN 0.25 w\n`)
      const a = fp + mm(1.5), b = fp + mm(6)
      for (const x of [0, p.largeur]) c.push(`${N(x)} ${N(-a)} m ${N(x)} ${N(-b)} l S ${N(x)} ${N(p.hauteur + a)} m ${N(x)} ${N(p.hauteur + b)} l S\n`)
      for (const y of [0, p.hauteur]) c.push(`${N(-a)} ${N(y)} m ${N(-b)} ${N(y)} l S ${N(p.largeur + a)} ${N(y)} m ${N(p.largeur + b)} ${N(y)} l S\n`)
      c.push('Q\n')
    }
    c.push('Q\n')
    const bx = d => `[${[marge - d, marge - d, marge + p.largeur + d, marge + p.hauteur + d].map(N).join(' ')}]`
    return obj(`<</Type/Page/Parent ${idPages} 0 R/MediaBox[0 0 ${N(L)} ${N(H)}]/TrimBox${bx(0)}/BleedBox${bx(fp)}/Resources ${idRes} 0 R/Group<</S/Transparency/CS/${cmjn ? 'DeviceCMYK' : 'DeviceRGB'}>>/Contents ${obj(flux('', lat(c.join(''))))} 0 R>>`)
  })
  mettre(idPages, `<</Type/Pages/Count ${kids.length}/Kids[${kids.map(k => k + ' 0 R').join(' ')}]>>`)
  mettre(idRes, '<<' + Object.entries(res).map(([k, v]) => Object.keys(v).length ? `/${k}<<${Object.entries(v).map(([n, i]) => `/${n} ${i} 0 R`).join('')}>>` : '').join('') + '>>')
  let sortie = ''
  if (cmjn && profil().octets) {
    const p = obj(flux('/N 4', Buffer.from(profil().octets)))
    sortie = `/OutputIntents[<</Type/OutputIntent/S/GTS_PDFX/OutputConditionIdentifier(FOGRA39)/OutputCondition ${chaine(profil().nom)}/RegistryName(http://www.color.org)/Info ${chaine(profil().nom)}/DestOutputProfile ${p} 0 R>>]`
  }
  const oc = ocgs.length ? `/OCProperties<</OCGs[${ocgs.map(i => i + ' 0 R').join(' ')}]/D<</Order[${ocgs.map(i => i + ' 0 R').join(' ')}]/ON[${ocgs.map(i => i + ' 0 R').join(' ')}]>>>>` : ''
  const cat = obj(`<</Type/Catalog/Pages ${idPages} 0 R${sortie}${oc}>>`)
  const d = "D:" + date.toISOString().replace(/[-:T]/g, '').slice(0, 14) + 'Z'
  const info = obj(`<</Title ${chaine(titre)}/Producer(Atelier BAT)/Creator(Atelier BAT)/CreationDate(${d})/ModDate(${d})/Trapped/False>>`)
  // assemblage
  const morceaux = [lat('%PDF-1.6\n%\xe2\xe3\xcf\xd3\n')], pos = [0]
  let o = morceaux[0].length
  for (let i = 1; i < objs.length; i++) {
    const c = Buffer.isBuffer(objs[i]) ? objs[i] : lat(objs[i]), b = Buffer.concat([lat(`${i} 0 obj\n`), c, lat('\nendobj\n')])
    pos.push(o); o += b.length; morceaux.push(b)
  }
  morceaux.push(lat(`xref\n0 ${objs.length}\n0000000000 65535 f \n${pos.slice(1).map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${objs.length}/Root ${cat} 0 R/Info ${info} 0 R>>\nstartxref\n${o}\n%%EOF\n`))
  return Buffer.concat(morceaux)
}

// Contours des lettres : polices Type 1 (lues ici), TrueType et CFF (lues par MuPDF).
import * as mupdf from 'mupdf'
import { dechiffrer } from './flux.mjs'
import { lireChemin } from '../importer.mjs'
import { parcourir, ID } from '../../commun/geo.mjs'

const AZ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
const ASCII = ['space', 'exclam', 'quotedbl', 'numbersign', 'dollar', 'percent', 'ampersand', 'quoteright', 'parenleft', 'parenright', 'asterisk', 'plus', 'comma', 'hyphen', 'period', 'slash', 'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'colon', 'semicolon', 'less', 'equal', 'greater', 'question', 'at', ...AZ, 'bracketleft', 'backslash', 'bracketright', 'asciicircum', 'underscore', 'quoteleft', ...AZ.map(c => c.toLowerCase()), 'braceleft', 'bar', 'braceright', 'asciitilde']
const AUTRES = 'exclamdown cent sterling fraction yen florin section currency quotesingle quotedblleft guillemotleft guilsinglleft guilsinglright fi fl endash dagger daggerdbl periodcentered paragraph bullet quotesinglbase quotedblbase quotedblright guillemotright ellipsis perthousand questiondown grave acute circumflex tilde macron breve dotaccent dieresis ring cedilla hungarumlaut ogonek caron emdash AE ordfeminine Lslash Oslash OE ordmasculine ae dotlessi lslash oslash oe germandbls onesuperior logicalnot mu trademark Eth onehalf plusminus Thorn onequarter divide brokenbar degree thorn threequarters twosuperior registered minus eth multiply threesuperior copyright Aacute Acircumflex Adieresis Agrave Aring Atilde Ccedilla Eacute Ecircumflex Edieresis Egrave Iacute Icircumflex Idieresis Igrave Ntilde Oacute Ocircumflex Odieresis Ograve Otilde Scaron Uacute Ucircumflex Udieresis Ugrave Yacute Ydieresis Zcaron aacute acircumflex adieresis agrave aring atilde ccedilla eacute ecircumflex edieresis egrave iacute icircumflex idieresis igrave ntilde oacute ocircumflex odieresis ograve otilde scaron uacute ucircumflex udieresis ugrave yacute ydieresis zcaron'.split(' ')
const LEURS = [...'¡¢£⁄¥ƒ§¤\'“«‹›ﬁﬂ–†‡·¶•‚„”»…‰¿`´ˆ˜¯˘˙¨˚¸˝˛ˇ—ÆªŁØŒºæıłøœß¹¬µ™Ð½±Þ¼÷¦°þ¾²®−ð×³©ÁÂÄÀÅÃÇÉÊËÈÍÎÏÌÑÓÔÖÒÕŠÚÛÜÙÝŸŽáâäàåãçéêëèíîïìñóôöòõšúûüùýÿž']
const NOMS = ['.notdef', ...ASCII, ...AUTRES] // l'ordre est celui des chaînes standard du format CFF
const UNI = new Map([...ASCII.map((n, i) => [n, 32 + i]), ...AUTRES.map((n, i) => [n, LEURS[i].codePointAt(0)]), ['quoteright', 0x2019], ['quoteleft', 0x2018], ['Euro', 0x20ac], ['nbspace', 32]])
export const unicode = n => UNI.get(n) ?? (/^uni[0-9A-F]{4}/.test(n) ? parseInt(n.slice(3, 7), 16) : /^u[0-9A-F]{4,6}$/.test(n) ? parseInt(n.slice(1), 16) : UNI.get(n.split('.')[0]) ?? 0)
export const nomsConnus = [...UNI.keys()]

export const STANDARD = Array(256).fill('.notdef')
ASCII.forEach((n, i) => { STANDARD[32 + i] = n })
for (const [d, n, de] of [[161, 15, 0], [177, 4, 15], [182, 8, 19], [191, 1, 27], [193, 8, 28], [202, 2, 36], [205, 4, 38], [225, 1, 42], [227, 1, 43], [232, 4, 44], [241, 1, 48], [245, 1, 49], [248, 4, 50]]) for (let i = 0; i < n; i++) STANDARD[d + i] = AUTRES[de + i]
export const LATIN1 = STANDARD.slice(0, 127).concat(Array(129).fill('.notdef'))
LATIN1[45] = 'minus'
;['dotlessi', 'grave', 'acute', 'circumflex', 'tilde', 'macron', 'breve', 'dotaccent', 'dieresis', '.notdef', 'ring', 'cedilla', '.notdef', 'hungarumlaut', 'ogonek', 'caron', 'space'].forEach((n, i) => { LATIN1[144 + i] = n })
{ const par = new Map(AUTRES.map((n, i) => [LEURS[i], n])); for (let c = 161; c < 256; c++) LATIN1[c] = c === 173 ? 'hyphen' : par.get(String.fromCharCode(c)) || '.notdef' }

const versSegments = (subs, k) => { const r = []; parcourir(subs, (t, ...a) => r.push([t, ...a.map(v => v * k)])); return r }
// Contour d'une lettre par MuPDF, en unités de la police
export function contourMupdf (police, gid, k) {
  const t = new mupdf.Text(); t.showGlyph(police, ID, gid, 32)
  const b = new mupdf.Buffer(), w = new mupdf.DocumentWriter(b, 'svg', 'text=path'), d = w.beginPage([0, 0, 100, 100])
  d.fillText(t, ID, mupdf.ColorSpace.DeviceGray, [0], 1)
  w.endPage(); w.close()
  const m = /<path id="font_\d+_\d+" d="([^"]*)"/.exec(b.asString())
  return { segs: m ? versSegments(lireChemin(m[1]), k) : [], l: [police.advanceGlyph(gid, 0) * k, 0] }
}
export const chargerPolice = (nom, octets) => octets ? new mupdf.Font(nom, octets) : new mupdf.Font(nom)
export function remplacante (nom) {
  const g = /bold|black|heavy|demi|semib/i.test(nom), i = /ital|obli/i.test(nom)
  const f = /cour|mono|consol/i.test(nom) ? ['Courier', 'Bold', 'Oblique', ''] : /symbol/i.test(nom) ? ['Symbol'] : /dingb/i.test(nom) ? ['ZapfDingbats'] : /times|serif|roman|garam|georg|minion|book|palat/i.test(nom) && !/sans/i.test(nom) ? ['Times', 'Bold', 'Italic', '-Roman'] : ['Helvetica', 'Bold', 'Oblique', '']
  return chargerPolice(f.length < 2 ? f[0] : f[0] + (g || i ? '-' + (g ? f[1] : '') + (i ? f[2] : '') : f[3]))
}

// Noms des lettres d'une police CFF, dans l'ordre de ses contours
export function lireCff (o) {
  const index = p => { const n = o[p] << 8 | o[p + 1]; if (!n) return { e: [], fin: p + 2 }; const t = o[p + 2], lire = i => { let v = 0; for (let k = 0; k < t; k++) v = v * 256 + o[p + 3 + i * t + k]; return v }, b = p + 2 + (n + 1) * t, e = []; for (let i = 0; i < n; i++) e.push(o.subarray(b + lire(i), b + lire(i + 1))); return { e, fin: b + lire(n) } }
  const dico = b => { const r = new Map(); let p = []; for (let i = 0; i < b.length;) { const c = b[i++]; if (c < 22) { r.set(c === 12 ? 1200 + b[i++] : c, p); p = [] } else if (c === 28) { p.push((b[i] << 8 | b[i + 1]) << 16 >> 16); i += 2 } else if (c === 29) { p.push(b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3]); i += 4 } else if (c === 30) { let s = ''; for (let f = false; !f && i < b.length;) { const v = b[i++]; for (const q of [v >> 4, v & 15]) { if (q === 15) { f = true; break } s += '0123456789.EE -'[q]; if (q === 12) s += '-' } } p.push(parseFloat(s)) } else p.push(c < 247 ? c - 139 : c < 251 ? (c - 247) * 256 + b[i++] + 108 : -(c - 251) * 256 - b[i++] - 108) } return r }
  const noms = index(o[2]), tetes = index(noms.fin), chaines = index(tetes.fin), d = dico(tetes.e[0]), nb = index(d.get(17)[0]).e.length
  const txt = b => String.fromCharCode(...b), sid = s => s < 391 ? NOMS[s] || 'sid' + s : txt(chaines.e[s - 391] || [])
  const l = ['.notdef'], cs = d.get(15)?.[0] || 0, sids = [0]
  if (cs > 2) {
    let p = cs; const f = o[p++]
    while (sids.length < nb && p < o.length) { const s = o[p] << 8 | o[p + 1]; p += 2; if (!f) sids.push(s); else { let n = o[p++]; if (f === 2) n = n << 8 | o[p++]; for (let k = 0; k <= n && sids.length < nb; k++) sids.push(s + k) } }
  } else for (let i = 1; i < nb; i++) sids.push(i)
  const cid = d.has(1230)
  for (let i = 1; i < nb; i++) l.push(cid ? sids[i] : sid(sids[i]))
  const code = Array(256).fill('.notdef'), ec = d.get(16)?.[0] || 0
  if (ec > 1) {
    let p = ec, g = 1; const f = o[p++], n = o[p++]
    if ((f & 127) === 0) for (let i = 0; i < n; i++) code[o[p++]] = l[g++] ?? '.notdef'
    else for (let i = 0; i < n; i++) { const a = o[p++], m = o[p++]; for (let k = 0; k <= m; k++) code[a + k] = l[g++] ?? '.notdef' }
    if (f & 128) { const m = o[p++]; for (let i = 0; i < m; i++) { code[o[p]] = sid(o[p + 1] << 8 | o[p + 2]); p += 3 } }
  } else STANDARD.forEach((n, i) => { code[i] = n })
  return { nom: txt(noms.e[0]), noms: l, code, cid }
}

// Programme d'une lettre Type 1 → contours
export function lettreType1 (nom, trouver, sousProg, lenIV) {
  const segs = [], P = [], PS = []
  let x = 0, y = 0, l = [0, 0], flex = null, ouvert = false, pas = 0, fini = false
  const M = (a, b) => { x += a; y += b; if (flex) flex.push([x, y]); else { segs.push(['M', x, y]); ouvert = true } }
  const L = (a, b) => { x += a; y += b; segs.push(['L', x, y]) }
  const C = (a, b, c, d, e, f) => { const x1 = x + a, y1 = y + b, x2 = x1 + c, y2 = y1 + d; x = x2 + e; y = y2 + f; segs.push(['C', x1, y1, x2, y2, x, y]) }
  const lancer = (brut, prof) => {
    if (prof > 12 || !brut) return
    const b = lenIV < 0 ? brut : dechiffrer(brut, 4330, lenIV)
    for (let i = 0; i < b.length && !fini;) {
      if (++pas > 200000) return
      const c = b[i++]
      if (c >= 32) { P.push(c < 247 ? c - 139 : c < 251 ? (c - 247) * 256 + b[i++] + 108 : c < 255 ? -(c - 251) * 256 - b[i++] - 108 : (i += 4, b[i - 4] << 24 | b[i - 3] << 16 | b[i - 2] << 8 | b[i - 1])); continue }
      if (c === 10) { lancer(sousProg(P.pop()), prof + 1); continue }
      if (c === 11) return
      if (c === 12) {
        const e = b[i++]
        if (e === 12) { const q = P.pop(); P.push(P.pop() / q); continue }
        if (e === 16) {
          const n = P.pop(), k = P.pop(), a = P.splice(P.length - k, k)
          if (n === 1) flex = []
          else if (n === 0 && flex) { const f = flex; flex = null; if (f.length >= 7) { segs.push(['C', ...f[1], ...f[2], ...f[3]], ['C', ...f[4], ...f[5], ...f[6]]); [x, y] = f[6] } PS.length = 0; PS.push(y, x) } else if (n === 3) PS.push(3)
          else if (n !== 2) for (const v of a.reverse()) PS.push(v)
          continue
        }
        if (e === 17) { P.push(PS.pop() ?? 0); continue }
        if (e === 7) { l = [P[2], P[3]]; x = P[0]; y = P[1] } else if (e === 6) {
          const [asb, adx, ady, bc, ac] = P, base = lettreType1(STANDARD[bc], trouver, sousProg, lenIV), acc = lettreType1(STANDARD[ac], trouver, sousProg, lenIV)
          const dx = x - asb + adx
          segs.push(...base.segs, ...acc.segs.map(s => [s[0], ...s.slice(1).map((v, k) => v + (k % 2 ? ady : dx))]))
          fini = true
        }
        P.length = 0; continue
      }
      if (c === 13) { x = P[0]; l = [P[1], 0] } else if (c === 21) M(P[0], P[1]); else if (c === 22) M(P[0], 0); else if (c === 4) M(0, P[0])
      else if (c === 5) L(P[0], P[1]); else if (c === 6) L(P[0], 0); else if (c === 7) L(0, P[0])
      else if (c === 8) C(...P.slice(0, 6)); else if (c === 30) C(0, P[0], P[1], P[2], P[3], 0); else if (c === 31) C(P[0], 0, P[1], P[2], 0, P[3])
      else if (c === 9) { if (ouvert) segs.push(['Z']); ouvert = false } else if (c === 14) fini = true
      P.length = 0
    }
  }
  lancer(trouver(nom), 0)
  return { segs, l }
}

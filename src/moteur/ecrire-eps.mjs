// EPS niveau 3 : vecteurs, CMJN, tons directs, images. L'EPS ne connaît pas la transparence : elle est mise à plat sur blanc.
import zlib from 'node:zlib'
import { peindre, N } from './sortie.mjs'
import { enCmjn } from '../commun/couleur.mjs'
import { rvbVersCmjnPx } from './tables.mjs'

function a85 (b) {
  let s = ''
  for (let i = 0; i < b.length; i += 4) {
    const n = Math.min(4, b.length - i)
    let v = 0
    for (let k = 0; k < 4; k++) v = v * 256 + (k < n ? b[i + k] : 0)
    if (v === 0 && n === 4) { s += 'z'; continue }
    const c = []
    for (let k = 0; k < 5; k++) { c.unshift(String.fromCharCode(33 + v % 85)); v = Math.floor(v / 85) }
    s += c.slice(0, n + 1).join('')
  }
  return s.replace(/(.{100})/g, '$1\n') + '~>\n'
}
const ascii = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '?').replace(/[()\\]/g, '\\$&')

export function ecrireEps ({ page, images = {}, titre = 'Sans titre', zone }) {
  const avis = new Set(), tons = new Map(), fp = page.fondPerdu || 0
  const b = zone || [-fp, -fp, page.largeur + fp, page.hauteur + fp], L = b[2] - b[0], H = b[3] - b[1], o = []
  const coul = (c, a, op) => {
    if (c.t === 'deg') c = c.etapes[0].c
    if (a < 1) avis.add('La transparence a été mise à plat sur blanc.')
    if (c.t === 'ton') { tons.set(c.nom, c.alt); const [w, x, y, z] = c.alt.map(N); return `{[/Separation (${ascii(c.nom)}) cvn /DeviceCMYK {dup ${w} mul exch dup ${x} mul exch dup ${y} mul exch ${z} mul}] setcolorspace ${N((c.teinte ?? 1) * a)} setcolor} ${op}\n` }
    return `{${enCmjn(c).map(v => N(v * a)).join(' ')} setcmykcolor} ${op}\n`
  }
  const E = {
    sauver () { o.push('q\n') },
    restaurer () { o.push('Q\n') },
    brut (s) { o.push(s) },
    fond (c, a) { o.push(coul(c, a, 'F!')) },
    contour (c, a) { o.push(coul(c, a, 'T!')) },
    etat (a, f) { if (f !== 'normal') avis.add('Les modes de fusion (Produit, etc.) n\'existent pas en EPS : ils sont ignorés.') },
    degrade (c) {
      const et = [...c.etapes].sort((x, y) => x.o - y.o)
      if (et[0].o > 0) et.unshift({ ...et[0], o: 0 })
      if (et[et.length - 1].o < 1) et.push({ ...et[et.length - 1], o: 1 })
      if (et.some(e => e.c.t === 'ton')) avis.add('Un dégradé en ton direct est converti en CMJN dans l\'EPS.')
      const f = []
      for (let i = 1; i < et.length; i++) f.push(`<</FunctionType 2/Domain[0 1]/C0[${enCmjn(et[i - 1].c).map(N).join(' ')}]/C1[${enCmjn(et[i].c).map(N).join(' ')}]/N 1>>`)
      const r = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1])
      const co = c.genre === 'rad' ? `/ShadingType 3/Coords[${[c.a[0], c.a[1], 0, c.a[0], c.a[1], r].map(N).join(' ')}]` : `/ShadingType 2/Coords[${[...c.a, ...c.b].map(N).join(' ')}]`
      o.push(`<<${co}/ColorSpace/DeviceCMYK/Function<</FunctionType 3/Domain[0 1]/Functions[${f.join('')}]/Bounds[${et.slice(1, -1).map(e => N(e.o)).join(' ')}]/Encode[${f.map(() => '0 1').join(' ')}]>>/Extend[true true]>> shfill\n`)
    },
    image (n) {
      const im = images[n.asset], nb = im.l * im.h, rvb = new Uint8Array(nb * 3)
      let tr = n.opacite < 1
      for (let i = 0; i < nb; i++) { const a = im.rgba[i * 4 + 3] / 255 * n.opacite; if (a < 1) tr = true; for (let k = 0; k < 3; k++) rvb[i * 3 + k] = im.rgba[i * 4 + k] * a + 255 * (1 - a) }
      if (tr) avis.add('Une image à fond transparent est posée sur du blanc : l\'EPS ne garde pas la transparence.')
      const d = zlib.deflateSync(rvbVersCmjnPx(rvb, im.l, im.h)), m = n.m
      o.push(`[${[m[0] * n.l, m[1] * n.l, m[2] * n.h, m[3] * n.h, m[4], m[5]].map(N).join(' ')}] concat /DeviceCMYK setcolorspace\n<</ImageType 1/Width ${im.l}/Height ${im.h}/BitsPerComponent 8/Decode[0 1 0 1 0 1 0 1]/ImageMatrix[${im.l} 0 0 ${im.h} 0 0]/DataSource currentfile /ASCII85Decode filter /FlateDecode filter>> image\n${a85(d)}`)
    },
    groupe (n, dedans, ctx) { this.etat(1, n.fusion); dedans({ op: ctx.op * n.opacite }) }
  }
  for (const k of page.calques) if (k.visible !== false) peindre(k.enfants, E)
  const T = [...tons]
  const tete = `%!PS-Adobe-3.0 EPSF-3.0
%%BoundingBox: 0 0 ${Math.ceil(L)} ${Math.ceil(H)}
%%HiResBoundingBox: 0 0 ${N(L)} ${N(H)}
%%Title: (${ascii(titre)})
%%Creator: (Atelier BAT)
%%LanguageLevel: 3
%%DocumentProcessColors: Cyan Magenta Yellow Black
${T.map(([n], i) => `${i ? '%%+' : '%%DocumentCustomColors:'} (${ascii(n)})\n`).join('')}${T.map(([n, a], i) => `${i ? '%%+' : '%%CMYKCustomColor:'} ${a.map(N).join(' ')} (${ascii(n)})\n`).join('')}%%Pages: 1
%%EndComments
%%BeginProlog
/AtelierBat 40 dict def AtelierBat begin
/F {0 0 0 1 setcmykcolor} def /T {0 0 0 1 setcmykcolor} def
/m /moveto load def /l /lineto load def /c /curveto load def /h /closepath load def /n /newpath load def
/w /setlinewidth load def /J /setlinecap load def /j /setlinejoin load def /M /setmiterlimit load def /d /setdash load def
/W /clip load def /W* /eoclip load def
/q {gsave AtelierBat /F get AtelierBat /T get} def
/Q {AtelierBat exch /T exch put AtelierBat exch /F exch put grestore} def
/F! {AtelierBat exch /F exch put} def /T! {AtelierBat exch /T exch put} def
/f {F fill} def /f* {F eofill} def /S {T stroke} def
end
%%EndProlog
%%Page: 1 1
AtelierBat begin gsave
0 0 ${N(L)} ${N(H)} rectclip
[1 0 0 -1 ${N(-b[0])} ${N(H + b[1])}] concat
`
  return { octets: Buffer.from(tete + o.join('') + 'grestore end\nshowpage\n%%EOF\n', 'latin1'), avis: [...avis] }
}

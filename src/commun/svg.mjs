// Écriture SVG (textes déjà vectorisés). images : { id: { url } }
import { enD, facteur, enMm } from './geo.mjs'
import { enHex, nomCouleur } from './couleur.mjs'
const x = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const n = v => +v.toFixed(3)
export function ecrireSvg ({ zone, calques, images = {}, titre = '', papier = null }) {
  const defs = []
  let k = 0
  const peinture = (c, prop) => {
    if (!c) return ` ${prop}="none"`
    if (c.t === 'deg') {
      const id = 'd' + (++k), et = c.etapes.map(e => `<stop offset="${n(e.o)}" stop-color="${enHex(e.c)}"/>`).join('')
      const r = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1])
      defs.push(c.genre === 'rad' ? `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${n(c.a[0])}" cy="${n(c.a[1])}" r="${n(r)}">${et}</radialGradient>` : `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n(c.a[0])}" y1="${n(c.a[1])}" x2="${n(c.b[0])}" y2="${n(c.b[1])}">${et}</linearGradient>`)
      return ` ${prop}="url(#${id})"`
    }
    return ` ${prop}="${enHex(c)}"${c.t === 'ton' ? ` data-encre="${x(nomCouleur(c))}"` : ''}`
  }
  const commun = q => (q.opacite < 1 ? ` opacity="${n(q.opacite)}"` : '') + (q.fusion && q.fusion !== 'normal' ? ` style="mix-blend-mode:${q.fusion}"` : '')
  const noeud = q => {
    if (q.visible === false) return ''
    if (q.type === 'chemin') return `<path d="${enD(q.subs)}"${peinture(q.fond, 'fill')}${q.pairImpair ? ' fill-rule="evenodd"' : ''}${q.contour && q.ep > 0 ? peinture(q.contour, 'stroke') + ` stroke-width="${n(q.ep)}"${q.bout ? ` stroke-linecap="${['butt', 'round', 'square'][q.bout]}"` : ''}${q.joint ? ` stroke-linejoin="${['miter', 'round', 'bevel'][q.joint]}"` : ''} stroke-miterlimit="${n(q.limite)}"${q.tirets.length ? ` stroke-dasharray="${q.tirets.map(n).join(' ')}"` : ''}` : ''}${commun(q)}/>`
    if (q.type === 'image') return `<image width="${q.l}" height="${q.h}" preserveAspectRatio="none" transform="matrix(${q.m.map(v => +v.toFixed(5)).join(' ')})" xlink:href="${images[q.asset].url}"${commun(q)}/>`
    if (q.type === 'groupe') {
      let cl = ''
      if (q.clip) { const id = 'm' + (++k); defs.push(`<clipPath id="${id}"><path d="${enD(q.clip.subs)}"${q.clip.pairImpair ? ' clip-rule="evenodd"' : ''}/></clipPath>`); cl = ` clip-path="url(#${id})"` }
      return `<g${cl}${commun(q)}>${q.enfants.map(noeud).join('\n')}</g>`
    }
    return ''
  }
  const [a, b, c, d] = zone, corps = calques.filter(q => q.visible !== false && q.enfants.length).map((q, i) => `<g id="calque${i + 1}" data-nom="${x(q.nom)}">\n${q.enfants.map(noeud).join('\n')}\n</g>`).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${n(enMm(c - a))}mm" height="${n(enMm(d - b))}mm" viewBox="${n(a)} ${n(b)} ${n(c - a)} ${n(d - b)}">\n<title>${x(titre)}</title>\n${defs.length ? `<defs>${defs.join('\n')}</defs>\n` : ''}${papier ? `<rect x="${n(a)}" y="${n(b)}" width="${n(c - a)}" height="${n(d - b)}"${peinture(papier, 'fill')}/>\n` : ''}${corps}\n</svg>\n`
}

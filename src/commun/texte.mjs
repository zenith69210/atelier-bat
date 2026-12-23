// Mise en forme d'un texte en tracés, avec fontkit. Le repère local a son origine au début de la première ligne de base.
import { transformerSubs, boiteSubs, VIDE, ap } from './geo.mjs'

const lettres = new WeakMap()
function contourGlyphe (police, g) {
  let c = lettres.get(police)
  if (!c) lettres.set(police, c = new Map())
  if (c.has(g.id)) return c.get(g.id)
  const subs = []
  let s = null, x = 0, y = 0
  const fin = () => {
    if (!s) return
    const a = s.p[0], b = s.p[s.p.length - 1]
    if (s.p.length > 1 && Math.abs(a[0] - b[0]) < 0.01 && Math.abs(a[1] - b[1]) < 0.01) { a[2] = b[2]; a[3] = b[3]; s.p.pop() }
    s = null
  }
  for (const { command, args: v } of g.path.commands) {
    if (command === 'moveTo') { fin(); s = { f: true, p: [[v[0], v[1], v[0], v[1], v[0], v[1]]] }; subs.push(s); x = v[0]; y = v[1] } else if (command === 'lineTo') { s.p.push([v[0], v[1], v[0], v[1], v[0], v[1]]); x = v[0]; y = v[1] } else if (command === 'quadraticCurveTo') {
      const q = s.p[s.p.length - 1]
      q[4] = x + 2 / 3 * (v[0] - x); q[5] = y + 2 / 3 * (v[1] - y)
      s.p.push([v[2], v[3], v[2] + 2 / 3 * (v[0] - v[2]), v[3] + 2 / 3 * (v[1] - v[3]), v[2], v[3]]); x = v[2]; y = v[3]
    } else if (command === 'bezierCurveTo') {
      const q = s.p[s.p.length - 1]
      q[4] = v[0]; q[5] = v[1]; s.p.push([v[4], v[5], v[2], v[3], v[4], v[5]]); x = v[4]; y = v[5]
    } else if (command === 'closePath') fin()
  }
  fin()
  const r = subs.filter(q => q.p.length > 1)
  c.set(g.id, r)
  return r
}
export function largeurTexte (police, t, corps, approche = 0) {
  if (!t) return 0
  const r = police.layout(t)
  return r.positions.reduce((a, p) => a + p.xAdvance, 0) * corps / police.unitsPerEm + approche / 1000 * corps * r.positions.length
}
// n : { texte, corps, interligne, aligne, approche, arc } → { subs, boite } en repère local
export function composer (n, police) {
  const e = n.corps / police.unitsPerEm, subs = [], ap1 = (n.approche || 0) / 1000 * n.corps
  const lignes = n.texte.split('\n'), pas = n.corps * n.interligne
  let bx = VIDE.slice(), manque = 0
  lignes.forEach((l, i) => {
    const r = l ? police.layout(l) : { glyphs: [], positions: [] }
    let tot = r.positions.reduce((a, p) => a + p.xAdvance * e + ap1, 0) - (r.positions.length ? ap1 : 0)
    if (!(tot > 0)) tot = 0
    let x = n.aligne === 'centre' ? -tot / 2 : n.aligne === 'droite' ? -tot : 0
    const y = i * pas
    // texte en arc : la ligne de base devient un cercle, centré sur le milieu du texte
    const arc = (n.arc || 0) * Math.PI / 180, R = arc ? tot / arc : 0, milieu = x + tot / 2
    if (!arc) { bx = [Math.min(bx[0], x), Math.min(bx[1], y - n.corps * 0.8), Math.max(bx[2], x + tot), Math.max(bx[3], y + n.corps * 0.25)] }
    r.glyphs.forEach((g, k) => {
      const p = r.positions[k], c = contourGlyphe(police, g)
      if (g.id === 0) manque++
      const gx = x + p.xOffset * e, gy = y - p.yOffset * e, av = p.xAdvance * e
      if (c.length) {
        let m = [e, 0, 0, -e, gx, gy]
        if (R) {
          const a = (gx + av / 2 - milieu) / R, co = Math.cos(a), si = Math.sin(a), rr = R - (arc > 0 ? 1 : 1) * y
          // centre du cercle sous le texte (arc positif) ou au-dessus (arc négatif)
          const px = milieu + rr * si, py = R - rr * co
          m = [e * co, e * si, e * si, -e * co, px - av / 2 * co, py - av / 2 * si]
        }
        subs.push(...transformerSubs(c, m))
      }
      x += av + ap1
    })
  })
  if (n.arc && subs.length) bx = boiteSubs(subs)
  return { subs, boite: bx, manque }
}
export const boiteMonde = (b, m) => {
  const p = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(q => ap(m, ...q))
  return [Math.min(...p.map(q => q[0])), Math.min(...p.map(q => q[1])), Math.max(...p.map(q => q[0])), Math.max(...p.map(q => q[1]))]
}

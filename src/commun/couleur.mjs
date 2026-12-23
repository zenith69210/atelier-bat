// Couleurs : { t:'cmjn', v:[c,m,j,n] } · { t:'rvb', v:[r,v,b] } · { t:'ton', nom, teinte, alt:[c,m,j,n], rvb:[r,v,b] }
//            { t:'deg', genre:'lin'|'rad', a:[x,y], b:[x,y], etapes:[{o, c}] } · null = aucune
// Valeurs de 0 à 1. Les tables viennent du profil ICC (FOGRA39 par défaut), calculées par le moteur.
let tables = null
export const poserTables = t => { tables = t }
export const lireTables = () => tables
const borne = v => v < 0 ? 0 : v > 1 ? 1 : v

// Interpolation multilinéaire dans une table à n entrées
function interp (table, N, sorties, v) {
  const n = v.length, i0 = [], fr = [], pas = []
  let p = 1
  for (let i = n - 1; i >= 0; i--) { pas[i] = p; p *= N }
  for (let i = 0; i < n; i++) {
    const x = borne(v[i]) * (N - 1), k = Math.min(N - 2, Math.floor(x))
    i0[i] = k; fr[i] = x - k
  }
  const r = new Array(sorties).fill(0)
  for (let c = 0; c < 1 << n; c++) {
    let w = 1, idx = 0
    for (let i = 0; i < n; i++) {
      const b = c >> i & 1
      w *= b ? fr[i] : 1 - fr[i]
      idx += (i0[i] + b) * pas[i]
    }
    if (w) for (let s = 0; s < sorties; s++) r[s] += w * table[idx * sorties + s] / 255
  }
  return r
}
export function cmjnVersRvb (v) {
  if (tables) return interp(tables.cmjnRvb, tables.nCmjn, 3, v)
  const [c, m, j, n] = v
  return [(1 - c) * (1 - n), (1 - m) * (1 - n), (1 - j) * (1 - n)]
}
export function rvbVersCmjn (v) {
  const [r, g, b] = v
  // Un gris parfait s'imprime avec l'encre noire seule : textes et traits restent nets.
  if (Math.max(r, g, b) - Math.min(r, g, b) < 0.012) {
    const but = (r + g + b) / 3
    if (but > 0.995) return [0, 0, 0, 0]
    if (but < 0.15) return [0, 0, 0, 1]
    let a = 0, z = 1
    for (let i = 0; i < 12; i++) { const m = (a + z) / 2, q = cmjnVersRvb([0, 0, 0, m]); (q[0] + q[1] + q[2]) / 3 > but ? a = m : z = m }
    return [0, 0, 0, Math.round(a * 100) / 100]
  }
  let q
  if (tables) q = interp(tables.rvbCmjn, tables.nRvb, 4, v)
  else { const n = 1 - Math.max(r, g, b); q = n === 1 ? [0, 0, 0, 1] : [(1 - r - n) / (1 - n), (1 - g - n) / (1 - n), (1 - b - n) / (1 - n), n] }
  return q.map(x => Math.round(borne(x) * 100) / 100)
}
export function enRvb (c) {
  if (!c) return [1, 1, 1]
  if (c.t === 'rvb') return c.v
  if (c.t === 'cmjn') return cmjnVersRvb(c.v)
  if (c.t === 'ton') { const b = c.rvb || cmjnVersRvb(c.alt), t = c.teinte ?? 1; return b.map(x => 1 - (1 - x) * t) }
  if (c.t === 'deg') return enRvb(c.etapes[0].c)
  return [0, 0, 0]
}
export function enCmjn (c) {
  if (!c) return [0, 0, 0, 0]
  if (c.t === 'cmjn') return c.v
  if (c.t === 'rvb') return rvbVersCmjn(c.v)
  if (c.t === 'ton') return c.alt.map(x => x * (c.teinte ?? 1))
  if (c.t === 'deg') return enCmjn(c.etapes[0].c)
}
const h2 = v => Math.round(borne(v) * 255).toString(16).padStart(2, '0')
export const enHex = c => '#' + enRvb(c).map(h2).join('')
export const hexRvb = h => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map(x => x + x).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255) }
export const cle = c => !c ? 'aucune' : c.t === 'deg' ? 'deg' + JSON.stringify([c.genre, c.etapes]) : c.t === 'ton' ? 'ton ' + c.nom + ' ' + (c.teinte ?? 1) : c.t + ' ' + c.v.map(x => x.toFixed(3)).join(' ')
const pc = v => Math.round(v * 100)
export function nomCouleur (c) {
  if (!c) return 'Aucune'
  if (c.t === 'ton') return c.nom + ((c.teinte ?? 1) < 1 ? ` ${pc(c.teinte)} %` : '')
  if (c.t === 'cmjn') {
    if (c.v.every(x => x === 0)) return 'Blanc'
    if (c.v[0] + c.v[1] + c.v[2] === 0) return c.v[3] === 1 ? 'Noir' : `Noir ${pc(c.v[3])} %`
    return 'C' + pc(c.v[0]) + ' M' + pc(c.v[1]) + ' J' + pc(c.v[2]) + ' N' + pc(c.v[3])
  }
  if (c.t === 'deg') return c.genre === 'rad' ? 'Dégradé circulaire' : 'Dégradé'
  return 'RVB ' + enHex(c).toUpperCase()
}
export const NOIR = { t: 'cmjn', v: [0, 0, 0, 1] }
export const BLANC = { t: 'cmjn', v: [0, 0, 0, 0] }
export const DECOUPE = { t: 'ton', nom: 'CutContour', teinte: 1, alt: [0, 1, 0, 0], rvb: [0.9, 0, 0.49] }
export const SOUTIEN = { t: 'ton', nom: 'Blanc', teinte: 1, alt: [0.25, 0, 0, 0], rvb: [0.74, 0.88, 0.97] }

// Blanc à imprimer sur un support coloré : une encre à part entière. Dans les fichiers d'impression, elle s'affiche en bleu pâle pour rester visible.
export const ENCRE_BLANCHE = { t: 'ton', nom: 'Encre blanche', teinte: 1, alt: [0.25, 0, 0, 0], rvb: [0.74, 0.88, 0.97] }
export const estBlanc = c => !!c && c.t !== 'ton' && c.t !== 'deg' && enCmjn(c).reduce((a, v) => a + v, 0) < 0.04

// Fichier de nuances Adobe (.ase)
export function lireAse (octets) {
  const d = new DataView(octets.buffer, octets.byteOffset, octets.byteLength)
  if (d.getUint32(0) !== 0x41534546) throw new Error('Ce fichier n\'est pas une bibliothèque de nuances .ase.')
  const n = d.getUint32(8), r = []
  let o = 12
  for (let i = 0; i < n && o + 6 <= d.byteLength; i++) {
    const type = d.getUint16(o), lg = d.getUint32(o + 2)
    let p = o + 6
    o = p + lg
    if (type !== 1) continue
    const nl = d.getUint16(p); p += 2
    let nom = ''
    for (let k = 0; k < nl - 1; k++) nom += String.fromCharCode(d.getUint16(p + k * 2))
    p += nl * 2
    const mode = String.fromCharCode(...octets.subarray(p, p + 4)).trim(); p += 4
    const nb = { CMYK: 4, RGB: 3, LAB: 3, Gray: 1 }[mode], v = []
    if (!nb) continue
    for (let k = 0; k < nb; k++) v.push(d.getFloat32(p + k * 4))
    const ton = d.getUint16(p + nb * 4) === 1
    const base = mode === 'CMYK' ? { t: 'cmjn', v } : mode === 'RGB' ? { t: 'rvb', v } : mode === 'Gray' ? { t: 'cmjn', v: [0, 0, 0, 1 - v[0]] } : { t: 'rvb', v: labVersRvb(v[0] * 100, v[1], v[2]) }
    r.push(ton ? { t: 'ton', nom, teinte: 1, alt: enCmjn(base), rvb: enRvb(base) } : base)
  }
  return r
}
export function labVersRvb (L, a, b) {
  const y = (L + 16) / 116, x = y + a / 500, z = y - b / 200
  const f = t => t > 6 / 29 ? t ** 3 : 3 * (6 / 29) ** 2 * (t - 4 / 29)
  const X = 0.9642 * f(x), Y = f(y), Z = 0.8249 * f(z)
  const l = [3.1339 * X - 1.6169 * Y - 0.4906 * Z, -0.9788 * X + 1.9161 * Y + 0.0335 * Z, 0.0719 * X - 0.229 * Y + 1.4052 * Z]
  return l.map(v => { v = borne(v); return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055 })
}

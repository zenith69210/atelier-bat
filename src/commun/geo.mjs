// Géométrie : matrices, tracés de Bézier, rectangles. Unité : le point (1/72 pouce), y vers le bas.
// Un tracé = { subs: [ { f: fermé, p: [ [x, y, entréeX, entréeY, sortieX, sortieY], … ] } ] }
export const MM = 72 / 25.4
export const mm = v => v * MM
export const enMm = v => v / MM

export const ID = [1, 0, 0, 1, 0, 0]
// a puis b
export const mul = (a, b) => [
  a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]]
export const inv = m => {
  const d = m[0] * m[3] - m[1] * m[2] || 1e-12
  return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]
}
export const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
export const translation = (x, y) => [1, 0, 0, 1, x, y]
export const echelleAutour = (sx, sy, cx, cy) => [sx, 0, 0, sy, cx - sx * cx, cy - sy * cy]
export const rotationAutour = (rad, cx, cy) => {
  const c = Math.cos(rad), s = Math.sin(rad)
  return [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy]
}
export const facteur = m => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]))

export const transformerSubs = (subs, m) => subs.map(s => ({
  f: s.f,
  p: s.p.map(q => [...ap(m, q[0], q[1]), ...ap(m, q[2], q[3]), ...ap(m, q[4], q[5])])
}))

export const pt = (x, y) => [x, y, x, y, x, y]
export const polygone = (pts, f = true) => ({ f, p: pts.map(q => pt(q[0], q[1])) })
const K = 0.5522847498
export function rectangle (x, y, l, h, r = 0) {
  r = Math.min(Math.max(0, r), Math.abs(l) / 2, Math.abs(h) / 2)
  if (!r) return [polygone([[x, y], [x + l, y], [x + l, y + h], [x, y + h]])]
  const k = r * (1 - K), X = x + l, Y = y + h
  return [{ f: true, p: [
    [x + r, y, x + k, y, x + r, y], [X - r, y, X - r, y, X - k, y],
    [X, y + r, X, y + k, X, y + r], [X, Y - r, X, Y - r, X, Y - k],
    [X - r, Y, X - k, Y, X - r, Y], [x + r, Y, x + r, Y, x + k, Y],
    [x, Y - r, x, Y - k, x, Y - r], [x, y + r, x, y + r, x, y + k]] }]
}
export function ellipse (cx, cy, rx, ry = rx) {
  const a = rx * K, b = ry * K
  return [{ f: true, p: [
    [cx, cy - ry, cx - a, cy - ry, cx + a, cy - ry], [cx + rx, cy, cx + rx, cy - b, cx + rx, cy + b],
    [cx, cy + ry, cx + a, cy + ry, cx - a, cy + ry], [cx - rx, cy, cx - rx, cy + b, cx - rx, cy - b]] }]
}
export function etoile (cx, cy, r, n = 5, creux = 0.45, etoilee = true) {
  const pts = [], t = etoilee ? n * 2 : n
  for (let i = 0; i < t; i++) {
    const a = -Math.PI / 2 + i * 2 * Math.PI / t, q = etoilee && i % 2 ? r * creux : r
    pts.push([cx + q * Math.cos(a), cy + q * Math.sin(a)])
  }
  return [polygone(pts)]
}

// Parcourt les segments : fn(type 'M'|'L'|'C'|'Z', …coordonnées)
export function parcourir (subs, fn) {
  for (const s of subs) {
    const p = s.p, n = p.length
    if (!n) continue
    fn('M', p[0][0], p[0][1])
    const seg = (a, b) => {
      if (a[4] === a[0] && a[5] === a[1] && b[2] === b[0] && b[3] === b[1]) fn('L', b[0], b[1])
      else fn('C', a[4], a[5], b[2], b[3], b[0], b[1])
    }
    for (let i = 1; i < n; i++) seg(p[i - 1], p[i])
    if (s.f) {
      const a = p[n - 1], b = p[0]
      if (n > 1 && !(a[4] === a[0] && a[5] === a[1] && b[2] === b[0] && b[3] === b[1])) seg(a, b)
      fn('Z')
    }
  }
}
const r3 = v => +v.toFixed(3)
export function enD (subs) {
  let d = ''
  parcourir(subs, (t, ...a) => { d += t + a.map(r3).join(' ') })
  return d
}
// Construit des subs à partir de moveTo/lineTo/curveTo/closePath
export function constructeur () {
  const subs = []
  let s = null
  const fin = () => {
    if (s && s.f && s.p.length > 1) {
      const a = s.p[0], b = s.p[s.p.length - 1]
      if (Math.abs(a[0] - b[0]) < 1e-4 && Math.abs(a[1] - b[1]) < 1e-4) { a[2] = b[2]; a[3] = b[3]; s.p.pop() }
    }
  }
  const depart = () => { if (s && s.f) { const [x, y] = s.p[0]; s = { f: false, p: [pt(x, y)] }; subs.push(s) } }
  return {
    M (x, y) { s = { f: false, p: [pt(x, y)] }; subs.push(s) },
    L (x, y) { depart(); s.p.push(pt(x, y)) },
    C (a, b, c, d, x, y) { depart(); const q = s.p[s.p.length - 1]; q[4] = a; q[5] = b; s.p.push([x, y, c, d, x, y]) },
    Z () { if (s && !s.f) { s.f = true; fin() } },
    get subs () { return subs.filter(q => q.p.length > 1 || q.f) }
  }
}

export const VIDE = [Infinity, Infinity, -Infinity, -Infinity]
export const union = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]
export const inter = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]
export const estVide = b => !(b[2] >= b[0] && b[3] >= b[1])
export const gonfler = (b, d) => [b[0] - d, b[1] - d, b[2] + d, b[3] + d]
export const boitePoints = pts => pts.reduce((b, [x, y]) => union(b, [x, y, x, y]), VIDE)
export const boiteMatrice = (m, l, h) => boitePoints([ap(m, 0, 0), ap(m, l, 0), ap(m, l, h), ap(m, 0, h)])

export function boiteSubs (subs) {
  const b = [Infinity, Infinity, -Infinity, -Infinity]
  const aj = (x, y) => { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y }
  let x0 = 0, y0 = 0
  parcourir(subs, (t, a, c, d, e, x, y) => {
    if (t === 'M' || t === 'L') { aj(a, c); x0 = a; y0 = c } else if (t === 'C') {
      aj(x, y)
      for (const [p0, p1, p2, p3, ax] of [[x0, a, d, x, 0], [y0, c, e, y, 1]]) {
        const A = -p0 + 3 * p1 - 3 * p2 + p3, B = 2 * (p0 - 2 * p1 + p2), C = p1 - p0
        const rs = []
        if (Math.abs(A) < 1e-9) { if (Math.abs(B) > 1e-9) rs.push(-C / B) } else {
          const D = B * B - 4 * A * C
          if (D >= 0) { const q = Math.sqrt(D); rs.push((-B + q) / (2 * A), (-B - q) / (2 * A)) }
        }
        for (const u of rs) {
          if (u <= 0 || u >= 1) continue
          const w = 1 - u, v = w * w * w * p0 + 3 * w * w * u * p1 + 3 * w * u * u * p2 + u * u * u * p3
          if (ax) { if (v < b[1]) b[1] = v; if (v > b[3]) b[3] = v } else { if (v < b[0]) b[0] = v; if (v > b[2]) b[2] = v }
        }
      }
      x0 = x; y0 = y
    }
  })
  return b
}
export function aplatir (sub, pas = 12) {
  const pts = []
  let x0, y0
  parcourir([sub], (t, a, b, c, d, x, y) => {
    if (t === 'M' || t === 'L') { pts.push([a, b]); x0 = a; y0 = b } else if (t === 'C') {
      for (let i = 1; i <= pas; i++) {
        const u = i / pas, w = 1 - u
        pts.push([w * w * w * x0 + 3 * w * w * u * a + 3 * w * u * u * c + u * u * u * x, w * w * w * y0 + 3 * w * w * u * b + 3 * w * u * u * d + u * u * u * y])
      }
      x0 = x; y0 = y
    }
  })
  return pts
}
export function airePoly (p) {
  let a = 0
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]
  return a / 2
}

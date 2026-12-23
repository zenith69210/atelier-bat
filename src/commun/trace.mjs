// Vectorisation : palette, couverture des pixels de bord, contours au sous-pixel, ajustement de courbes.
// Méthode : les pixels « plats » donnent les couleurs ; un pixel de bord est lu comme un mélange de deux
// couleurs voisines, ce qui place le contour plus finement que le pixel et évite les liserés parasites.
import { airePoly, ellipse } from './geo.mjs'

// Contours à la valeur `iso` dans un champ l × h (centres de pixels), bordure à `dehors`.
export function contours (champ, l, h, iso = 0.5, dehors = 0) {
  const L = l + 2, H = h + 2
  const v = (x, y) => x < 1 || y < 1 || x > l || y > h ? dehors : champ[(y - 1) * l + x - 1]
  const suivant = new Map(), pos = new Map()
  // arêtes : horizontale (x,y)-(x+1,y) = 2*(y*L+x) ; verticale (x,y)-(x,y+1) = 2*(y*L+x)+1
  const mh = (x, y) => { const k = 2 * (y * L + x); if (!pos.has(k)) { const a = v(x, y), b = v(x + 1, y); pos.set(k, [x + (iso - a) / (b - a) - 0.5, y - 0.5]) } return k }
  const mv = (x, y) => { const k = 2 * (y * L + x) + 1; if (!pos.has(k)) { const a = v(x, y), b = v(x, y + 1); pos.set(k, [x - 0.5, y + (iso - a) / (b - a) - 0.5]) } return k }
  for (let y = 0; y < H - 1; y++) {
    for (let x = 0; x < L - 1; x++) {
      const a = v(x, y) >= iso, b = v(x + 1, y) >= iso, c = v(x + 1, y + 1) >= iso, d = v(x, y + 1) >= iso
      const code = (a ? 8 : 0) | (b ? 4 : 0) | (c ? 2 : 0) | (d ? 1 : 0)
      if (code === 0 || code === 15) continue
      const H1 = () => mh(x, y), H2 = () => mh(x, y + 1), V1 = () => mv(x, y), V2 = () => mv(x + 1, y)
      const lien = (p, q) => suivant.set(p, q)
      // intérieur à droite du sens de parcours (repère y vers le bas)
      switch (code) {
        case 8: lien(V1(), H1()); break
        case 4: lien(H1(), V2()); break
        case 2: lien(V2(), H2()); break
        case 1: lien(H2(), V1()); break
        case 12: lien(V1(), V2()); break
        case 6: lien(H1(), H2()); break
        case 3: lien(V2(), V1()); break
        case 9: lien(H2(), H1()); break
        case 14: lien(V1(), H2()); break
        case 13: lien(H2(), V2()); break
        case 11: lien(V2(), H1()); break
        case 7: lien(H1(), V1()); break
        default: {
          const plein = (v(x, y) + v(x + 1, y) + v(x + 1, y + 1) + v(x, y + 1)) / 4 >= iso
          if (code === 10) { if (plein) { lien(V1(), H2()); lien(V2(), H1()) } else { lien(V1(), H1()); lien(V2(), H2()) } } else if (plein) { lien(H1(), V1()); lien(H2(), V2()) } else { lien(H1(), V2()); lien(H2(), V1()) }
        }
      }
    }
  }
  const boucles = []
  for (const k0 of [...suivant.keys()]) {
    if (!suivant.has(k0)) continue
    const p = []
    let k = k0
    while (suivant.has(k)) { p.push(pos.get(k)); const s = suivant.get(k); suivant.delete(k); k = s }
    if (p.length > 2) boucles.push(p.reverse())
  }
  return boucles
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]]
const nrm = a => { const d = Math.hypot(a[0], a[1]) || 1; return [a[0] / d, a[1] / d] }
const dot = (a, b) => a[0] * b[0] + a[1] * b[1]

function simplifierProches (p) {
  const r = []
  for (const q of p) if (!r.length || dist(q, r[r.length - 1]) > 0.25) r.push(q)
  while (r.length > 3 && dist(r[0], r[r.length - 1]) <= 0.25) r.pop()
  return r
}
// Droite des moindres carrés : point moyen + direction
function droite (pts) {
  let mx = 0, my = 0
  for (const p of pts) { mx += p[0]; my += p[1] }
  mx /= pts.length; my /= pts.length
  let xx = 0, xy = 0, yy = 0
  for (const p of pts) { const a = p[0] - mx, b = p[1] - my; xx += a * a; xy += a * b; yy += b * b }
  const t = 0.5 * Math.atan2(2 * xy, xx - yy)
  return { o: [mx, my], d: [Math.cos(t), Math.sin(t)] }
}
function croisement (A, B) {
  const det = A.d[0] * B.d[1] - A.d[1] * B.d[0]
  if (Math.abs(det) < 0.15) return null
  const w = sub(B.o, A.o), t = (w[0] * B.d[1] - w[1] * B.d[0]) / det
  return [A.o[0] + t * A.d[0], A.o[1] + t * A.d[1]]
}
function bez (c, t) {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t
  return [a * c[0][0] + b * c[1][0] + d * c[2][0] + e * c[3][0], a * c[0][1] + b * c[1][1] + d * c[2][1] + e * c[3][1]]
}
// Ajustement de Schneider. Renvoie des cubiques [p0,p1,p2,p3] (droites : poignées confondues)
function ajuster (p, i, j, t1, t2, tol, sortie, prof = 0) {
  const a = p[i], b = p[j]
  const corde = dist(a, b)
  if (j - i < 2 || corde < 1e-6 && j - i < 3) { sortie.push([a, a, b, b]); return }
  // droite ?
  if (corde > 0.5) {
    const u = nrm(sub(b, a))
    let em = 0
    for (let k = i + 1; k < j; k++) { const w = sub(p[k], a); em = Math.max(em, Math.abs(w[0] * u[1] - w[1] * u[0])) }
    if (em < tol * 0.6 && (dot(t1, u) > 0.985 || prof === 0) && (dot(t2, u) < -0.985 || prof === 0)) { sortie.push([a, a, b, b]); return }
  }
  let u = [0]
  for (let k = i + 1; k <= j; k++) u.push(u[u.length - 1] + dist(p[k], p[k - 1]))
  const tot = u[u.length - 1]
  u = u.map(x => x / tot)
  let c, pire = 0, ou = (i + j) >> 1
  for (let tour = 0; tour < 5; tour++) {
    let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0
    for (let k = 0; k < u.length; k++) {
      const t = u[k], w = 1 - t, b0 = w * w * w, b1 = 3 * w * w * t, b2 = 3 * w * t * t, b3 = t * t * t
      const A1 = [t1[0] * b1, t1[1] * b1], A2 = [t2[0] * b2, t2[1] * b2]
      c00 += dot(A1, A1); c01 += dot(A1, A2); c11 += dot(A2, A2)
      const q = p[i + k], r = [q[0] - a[0] * (b0 + b1) - b[0] * (b2 + b3), q[1] - a[1] * (b0 + b1) - b[1] * (b2 + b3)]
      x0 += dot(A1, r); x1 += dot(A2, r)
    }
    const det = c00 * c11 - c01 * c01
    let al = Math.abs(det) > 1e-9 ? (x0 * c11 - x1 * c01) / det : 0, be = Math.abs(det) > 1e-9 ? (c00 * x1 - c01 * x0) / det : 0
    if (al < tot * 0.02 || be < tot * 0.02 || al > tot * 1.5 || be > tot * 1.5) al = be = tot / 3
    c = [a, [a[0] + t1[0] * al, a[1] + t1[1] * al], [b[0] + t2[0] * be, b[1] + t2[1] * be], b]
    pire = 0
    for (let k = 1; k < u.length - 1; k++) { const e = dist(bez(c, u[k]), p[i + k]); if (e > pire) { pire = e; ou = i + k } }
    if (pire < tol) { sortie.push(c); return }
    if (pire > tol * 6) break
    for (let k = 1; k < u.length - 1; k++) {
      const t = u[k], w = 1 - t, q = bez(c, t), d = sub(q, p[i + k])
      const d1 = [0, 1].map(z => 3 * (w * w * (c[1][z] - c[0][z]) + 2 * w * t * (c[2][z] - c[1][z]) + t * t * (c[3][z] - c[2][z])))
      const d2 = [0, 1].map(z => 6 * (w * (c[2][z] - 2 * c[1][z] + c[0][z]) + t * (c[3][z] - 2 * c[2][z] + c[1][z])))
      const den = dot(d1, d1) + dot(d, d2)
      if (Math.abs(den) > 1e-9) u[k] = Math.min(1, Math.max(0, t - dot(d, d1) / den))
    }
  }
  if (prof > 24) { sortie.push(c); return }
  ou = Math.min(j - 1, Math.max(i + 1, ou))
  const k = Math.min(3, ou - i, j - ou)
  const tc = nrm(sub(p[ou - k], p[ou + k]))
  ajuster(p, i, ou, t1, tc, tol, sortie, prof + 1)
  ajuster(p, ou, j, [-tc[0], -tc[1]], t2, tol, sortie, prof + 1)
}
const tangente = (p, i, sens, n) => {
  const j = Math.max(0, Math.min(p.length - 1, i + sens * Math.min(n, 3)))
  return nrm(sub(p[j], p[i]))
}

export function ajusterBoucle (brut, { tol = 0.45, angle = 40 } = {}) {
  let p = simplifierProches(brut)
  const n = p.length
  if (n < 4) return { f: true, p: p.map(q => [q[0], q[1], q[0], q[1], q[0], q[1]]) }
  // cercle ou ellipse droite parfaits
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const q of p) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]) }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2
  if (rx > 2.5 && ry > 2.5) {
    let e = 0
    for (const q of p) e = Math.max(e, Math.abs(Math.hypot((q[0] - cx) / rx, (q[1] - cy) / ry) - 1) * Math.min(rx, ry))
    if (e < Math.max(0.3, tol * 0.7)) {
      const s = ellipse(cx, cy, rx, ry)[0]
      return airePoly(p) < 0 ? inverser(s) : s
    }
  }
  // coins : changement de direction entre l'avant et l'après
  const K = n < 24 ? 2 : n < 60 ? 3 : 4
  const at = i => p[((i % n) + n) % n]
  const ang = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const a = nrm(sub(at(i), at(i - K))), b = nrm(sub(at(i + K), at(i)))
    ang[i] = Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) * 180 / Math.PI
  }
  let coins = []
  for (let i = 0; i < n; i++) {
    if (ang[i] < angle) continue
    let max = true
    for (let k = 1; k <= K && max; k++) if (ang[(i + k) % n] > ang[i] || ang[(i - k + n) % n] >= ang[i]) max = false
    if (max) coins.push(i)
  }
  // un arc serré n'est pas un coin : au-delà du voisinage immédiat la direction continue de tourner
  coins = coins.filter(i => {
    if (n < 24 || ang[i] > 65) return true
    const loin = Math.acos(Math.max(-1, Math.min(1, dot(nrm(sub(at(i - K), at(i - 2 * K))), nrm(sub(at(i + 2 * K), at(i + K))))))) * 180 / Math.PI
    return loin < ang[i] * 1.55
  })
  const cub = []
  if (!coins.length) {
    // départ là où la courbe est la plus calme
    let dep = 0
    for (let i = 1; i < n; i++) if (ang[i] < ang[dep]) dep = i
    const q = []
    for (let i = 0; i <= n; i++) q.push(at(dep + i))
    const t = nrm(sub(at(dep + 2), at(dep - 2)))
    ajuster(q, 0, n, t, [-t[0], -t[1]], tol, cub, 1)
  } else {
    // place chaque coin à l'intersection des bords voisins
    const place = coins.map((i, c) => {
      const av = coins[(c - 1 + coins.length) % coins.length], ap = coins[(c + 1) % coins.length]
      const da = coins.length > 1 ? (i - av + n) % n : n, dp = coins.length > 1 ? (ap - i + n) % n : n
      const ka = Math.min(7, Math.floor(da / 2)), kp = Math.min(7, Math.floor(dp / 2))
      if (ka < 3 || kp < 3) return at(i)
      const A = [], B = []
      for (let k = 2; k <= ka; k++) A.push(at(i - k))
      for (let k = 2; k <= kp; k++) B.push(at(i + k))
      const x = croisement(droite(A), droite(B))
      return x && dist(x, at(i)) < 1.8 ? x : at(i)
    })
    for (let c = 0; c < coins.length; c++) {
      const i = coins[c], d = c + 1 < coins.length ? c + 1 : 0
      const lg = coins.length > 1 ? (coins[d] - i + n) % n : n
      const q = [place[c]]
      for (let k = 1; k < lg; k++) { const r = at(i + k); if (lg < 5 || (k > 1 && k < lg - 1)) q.push(r) }
      q.push(place[d])
      ajuster(q, 0, q.length - 1, tangente(q, 0, 1, q.length - 1), tangente(q, q.length - 1, -1, q.length - 1), tol, cub, 0)
    }
  }
  const pts = cub.map((c, i) => { const av = cub[(i - 1 + cub.length) % cub.length]; return [c[0][0], c[0][1], av[2][0], av[2][1], c[1][0], c[1][1]] })
  // supprime les points inutiles au milieu d'une droite
  const plat = q => q[0] === q[2] && q[1] === q[3] && q[0] === q[4] && q[1] === q[5]
  const r = pts.filter((q, i) => {
    if (!plat(q) || pts.length < 4) return true
    const a = pts[(i - 1 + pts.length) % pts.length], b = pts[(i + 1) % pts.length]
    if (a[0] !== a[4] || a[1] !== a[5] || b[0] !== b[2] || b[1] !== b[3]) return true
    const u = nrm(sub(b, a)), w = sub(q, a)
    return Math.abs(w[0] * u[1] - w[1] * u[0]) > tol * 0.5
  })
  return { f: true, p: r }
}
export const inverser = s => ({ f: s.f, p: [...s.p].reverse().map(q => [q[0], q[1], q[4], q[5], q[2], q[3]]) })

// ---------- couleurs ----------
function lab (r, g, b) {
  const l = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
  r = l(r); g = l(g); b = l(b)
  const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2

function reduire (px, l, h, max) {
  const f = Math.max(l, h) / max
  if (f <= 1) return { px, l, h, f: 1 }
  const L = Math.max(1, Math.round(l / f)), H = Math.max(1, Math.round(h / f)), r = new Uint8ClampedArray(L * H * 4)
  for (let y = 0; y < H; y++) {
    const y0 = Math.floor(y * h / H), y1 = Math.max(y0 + 1, Math.floor((y + 1) * h / H))
    for (let x = 0; x < L; x++) {
      const x0 = Math.floor(x * l / L), x1 = Math.max(x0 + 1, Math.floor((x + 1) * l / L))
      let R = 0, G = 0, B = 0, A = 0, n = 0
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const k = (j * l + i) * 4, a = px[k + 3]; R += px[k] * a; G += px[k + 1] * a; B += px[k + 2] * a; A += a; n++ }
      const k = (y * L + x) * 4
      if (A) { r[k] = R / A; r[k + 1] = G / A; r[k + 2] = B / A }
      r[k + 3] = A / n
    }
  }
  return { px: r, l: L, h: H, f: l / L }
}
function mediane (px, l, h) {
  const r = new Uint8ClampedArray(px), t = new Uint8Array(9)
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < l - 1; x++) for (let c = 0; c < 3; c++) {
    let n = 0
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const v = px[((y + j) * l + x + i) * 4 + c]; let k = n++; while (k && t[k - 1] > v) { t[k] = t[k - 1]; k-- } t[k] = v }
    // on lisse le grain, jamais les détails
    const q = (y * l + x) * 4 + c
    if (Math.abs(t[4] - px[q]) < 26) r[q] = t[4]
  }
  return r
}

export function palette (px, l, h, plat, nb) {
  const cases = new Map()
  let total = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) {
    const i = y * l + x, k = i * 4
    if (px[k + 3] < 200) continue
    let w = plat[i] ? 1 : 0
    if (!w && x && y && x < l - 1 && y < h - 1) {
      // centre d'un trait fin : extrême local
      const lum = z => px[z] * 0.3 + px[z + 1] * 0.59 + px[z + 2] * 0.11, m = lum(k)
      const g = lum(k - 4) - m, d = lum(k + 4) - m, a = lum(k - l * 4) - m, b = lum(k + l * 4) - m
      // trait posé à cheval sur deux pixels : on regarde un pixel plus loin
      const g2 = x > 1 ? lum(k - 8) - m : 0, d2x = x < l - 2 ? lum(k + 8) - m : 0, a2 = y > 1 ? lum(k - l * 8) - m : 0, b2 = y < h - 2 ? lum(k + l * 8) - m : 0
      const ext = (p, q, r) => (p > 25 && (q > 25 || (Math.abs(q) < 6 && r > 25))) || (p < -25 && (q < -25 || (Math.abs(q) < 6 && r < -25)))
      if (ext(g, d, d2x) || ext(d, g, g2) || ext(a, b, b2) || ext(b, a, a2)) w = 0.4
    }
    if (!w) continue
    total += w
    const c = (px[k] >> 3) << 10 | (px[k + 1] >> 3) << 5 | px[k + 2] >> 3
    let e = cases.get(c)
    if (!e) cases.set(c, e = [0, 0, 0, 0])
    e[0] += w; e[1] += px[k] * w; e[2] += px[k + 1] * w; e[3] += px[k + 2] * w
  }
  const e = [...cases.values()].map(a => ({ n: a[0], rgb: [a[1] / a[0], a[2] / a[0], a[3] / a[0]] })).sort((a, b) => b.n - a.n)
  e.forEach(a => { a.lab = lab(...a.rgb) })
  if (!e.length) return []
  const auto = !nb, max = auto ? 12 : nb, centres = []
  // les teintes voisines pèsent ensemble
  const tete = e.slice(0, 3000)
  const masse = tete.map(a => { let m = 0; for (const b of tete) if (d2(a.lab, b.lab) < 100) m += b.n; return m })
  while (centres.length < max) {
    let meilleur = -1, score = 0
    for (let i = 0; i < tete.length; i++) {
      let m = Infinity
      for (const c of centres) m = Math.min(m, d2(c.lab, tete[i].lab))
      if (centres.length && m < (auto ? 196 : 36)) continue
      if (auto && masse[i] < total * 0.004) continue
      const s = masse[i] ** 0.8 * (centres.length ? m : 1) * (1 + tete[i].n / total)
      if (s > score) { score = s; meilleur = i }
    }
    if (meilleur < 0) break
    centres.push({ lab: tete[meilleur].lab, rgb: tete[meilleur].rgb })
  }
  for (let t = 0; t < 6; t++) {
    const s = centres.map(() => [0, 0, 0, 0])
    for (const a of e) {
      let m = Infinity, k = 0
      centres.forEach((c, i) => { const d = d2(c.lab, a.lab); if (d < m) { m = d; k = i } })
      const w = auto && m > 400 ? 0 : a.n
      s[k][0] += w; for (let z = 0; z < 3; z++) s[k][z + 1] += a.rgb[z] * w
    }
    centres.forEach((c, i) => { if (s[i][0]) { c.rgb = [1, 2, 3].map(z => s[i][z] / s[i][0]); c.lab = lab(...c.rgb) } })
  }
  // deux teintes devenues presque identiques n'en font qu'une
  const poids = centres.map(() => 0)
  for (const a of e) { let m = Infinity, k = 0; centres.forEach((c, i) => { const d = d2(c.lab, a.lab); if (d < m) { m = d; k = i } }); poids[k] += a.n }
  for (;;) {
    let m = auto ? 150 : 9, x = -1, y = -1
    for (let i = 0; i < centres.length; i++) for (let j = i + 1; j < centres.length; j++) { const d = d2(centres[i].lab, centres[j].lab); if (d < m) { m = d; x = i; y = j } }
    if (x < 0) break
    const s = poids[x] >= poids[y] ? y : x
    poids[s === x ? y : x] += poids[s]
    centres.splice(s, 1); poids.splice(s, 1)
  }
  return centres.map(c => c.rgb.map(v => Math.round(v)))
}

export function vectoriser (px0, l0, h0, o = {}) {
  const { couleurs = 0, detail = 12, lissage = 0.4, coins = 0.5, bruit = true, retirerFond = false, empile = true, noirBlanc = false, seuil = 0.5, max = 2200 } = o
  let { px, l, h, f } = reduire(px0, l0, h0, max)
  if (bruit) px = mediane(px, l, h)
  const N = l * h
  if (noirBlanc) {
    const r = new Uint8ClampedArray(px)
    for (let i = 0; i < N; i++) {
      const k = i * 4, a = px[k + 3] / 255, g = (px[k] * 0.3 + px[k + 1] * 0.59 + px[k + 2] * 0.11) * a + 255 * (1 - a)
      const v = Math.max(0, Math.min(1, (g / 255 - seuil) * 4 + 0.5)) * 255
      r[k] = r[k + 1] = r[k + 2] = v; r[k + 3] = 255
    }
    px = r
  }
  // pixels plats
  const plat = new Uint8Array(N)
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) {
    const i = y * l + x, k = i * 4
    let g = 0
    const cmp = q => { const a = px[k + 3], b = px[q + 3]; g = Math.max(g, Math.abs(a - b)); if (a > 20 && b > 20) for (let c = 0; c < 3; c++) g = Math.max(g, Math.abs(px[k + c] - px[q + c])) }
    if (x) cmp(k - 4); if (x < l - 1) cmp(k + 4); if (y) cmp(k - l * 4); if (y < h - 1) cmp(k + l * 4)
    plat[i] = g < 22 ? 1 : 0
  }
  const pal = noirBlanc ? [[255, 255, 255], [0, 0, 0]] : palette(px, l, h, plat, couleurs)
  if (!pal.length) return { formes: [], largeur: l0, hauteur: h0 }
  // étiquette 0 = transparent, puis la palette
  const vec = [[0, 0, 0, 0], ...pal.map(c => [...c, 255])]
  const pl = [null, ...pal.map(c => lab(...c))]
  const A = new Uint8Array(N), B = new Uint8Array(N), T = new Float32Array(N).fill(1), sur = new Uint8Array(N)
  const cache = new Map()
  const proche = k => {
    if (px[k + 3] < 128) return 0
    const c = px[k] << 16 | px[k + 1] << 8 | px[k + 2]
    let r = cache.get(c)
    if (r === undefined) { const q = lab(px[k], px[k + 1], px[k + 2]); let m = Infinity; for (let i = 1; i < pl.length; i++) { const d = d2(pl[i], q); if (d < m) { m = d; r = i } } cache.set(c, r) }
    return r
  }
  for (let i = 0; i < N; i++) { A[i] = B[i] = proche(i * 4); sur[i] = plat[i] }
  // un pixel plat mais éloigné de toute couleur de la palette (bord flou) reste « mélange »
  const melange = (v, a, b) => {
    const p = vec[a], q = vec[b]
    let nu = 0, de = 0
    for (let z = 0; z < 4; z++) { const w = p[z] - q[z]; nu += (v[z] - q[z]) * w; de += w * w }
    const t = de ? Math.max(0, Math.min(1, nu / de)) : 1
    let e = 0
    for (let z = 0; z < 4; z++) e += (v[z] - q[z] - t * (p[z] - q[z])) ** 2
    return [t, e]
  }
  const vus = new Uint16Array(vec.length)
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) {
    const i = y * l + x
    if (sur[i]) continue
    const k = i * 4, al = px[k + 3] / 255, v = [px[k] * al, px[k + 1] * al, px[k + 2] * al, px[k + 3]]
    vus.fill(0)
    for (let r = 2; r <= 4; r += 2) {
      let n = 0
      for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++) for (let g = Math.max(0, x - r); g <= Math.min(l - 1, x + r); g++) { const q = j * l + g; if (sur[q]) { vus[A[q]]++; n++ } }
      if (n > 3) break
    }
    let me = Infinity, ma = A[i], mb = A[i], mt = 1
    for (let a = 0; a < vec.length; a++) {
      if (!vus[a]) continue
      for (let b = 0; b < vec.length; b++) {
        if (b === a || (vus[b] && b < a)) continue
        const [t, e0] = melange(v, a, b), e = e0 + (vus[b] ? 0 : 1200)
        if (e < me) { me = e; ma = a; mb = b; mt = t }
      }
    }
    if (me < Infinity) { A[i] = ma; B[i] = mb; T[i] = mt }
  }
  // surfaces et fond
  const aire = new Float64Array(vec.length), bord = new Float64Array(vec.length)
  for (let i = 0; i < N; i++) {
    aire[A[i]] += T[i]; aire[B[i]] += 1 - T[i]
    const x = i % l, y = (i - x) / l
    if (!x || !y || x === l - 1 || y === h - 1) bord[T[i] >= 0.5 ? A[i] : B[i]]++
  }
  const etiq = []
  for (let i = 1; i < vec.length; i++) if (aire[i] > 1) etiq.push(i)
  const tb = 2 * (l + h)
  let fond = etiq.reduce((m, i) => bord[i] > (m ? bord[m] : 0) ? i : m, 0)
  if (fond && bord[fond] < tb * 0.5) fond = 0
  etiq.sort((a, b) => (b === fond) - (a === fond) || aire[b] - aire[a])
  const ordre = retirerFond || noirBlanc ? etiq.filter(i => i !== fond) : etiq
  const tol = 0.25 + lissage * 1.1, angle = 70 - coins * 60, formes = []
  const champ = new Float32Array(N)
  ordre.forEach((e, rang) => {
    const dedans = new Uint8Array(vec.length)
    for (let r = rang; r < (empile ? ordre.length : rang + 1); r++) dedans[ordre[r]] = 1
    for (let i = 0; i < N; i++) champ[i] = T[i] * dedans[A[i]] + (1 - T[i]) * dedans[B[i]]
    // une couche empilée ne garde que les zones qui contiennent vraiment sa couleur
    const bs = contours(champ, l, h).filter(p => Math.abs(airePoly(p)) >= Math.max(1.5, detail / (f * f)))
    let subs
    if (empile && rang < ordre.length - 1) {
      const ext = bs.filter(p => airePoly(p) > 0), garde = new Set()
      const num = etiqueter(champ, l, h)
      const vrai = new Float64Array(num.nb + 1)
      for (let i = 0; i < N; i++) { const c = num.c[i]; if (c) vrai[c] += (A[i] === e ? T[i] : 0) + (B[i] === e && B[i] !== A[i] ? 1 - T[i] : 0) }
      const zone = p => { for (const q of p) for (const [dx, dy] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) { const x = Math.floor(q[0]) + dx, y = Math.floor(q[1]) + dy; if (x >= 0 && y >= 0 && x < l && y < h && num.c[y * l + x]) return num.c[y * l + x] } return 0 }
      for (const p of ext) { const z = zone(p); if (vrai[z] >= Math.max(2, detail / (f * f) * 0.5)) garde.add(z) }
      subs = bs.filter(p => garde.has(zone(p)))
    } else subs = bs
    if (!subs.length) return
    formes.push({
      rvb: vec[e].slice(0, 3).map(v => v / 255), fond: e === fond, aire: aire[e] / N,
      subs: subs.map(p => ajusterBoucle(p, { tol, angle })).map(s => ({ f: true, p: s.p.map(q => q.map(v => v * f)) }))
    })
  })
  return { formes, largeur: l0, hauteur: h0 }
}
// composantes connexes (8 voisins) des pixels ≥ 0,5
function etiqueter (champ, l, h) {
  const c = new Int32Array(l * h), pile = []
  let nb = 0
  for (let s = 0; s < c.length; s++) {
    if (c[s] || champ[s] < 0.5) continue
    c[s] = ++nb; pile.push(s)
    while (pile.length) {
      const i = pile.pop(), x = i % l, y = (i - x) / l
      for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) {
        const X = x + dx, Y = y + dy
        if (X < 0 || Y < 0 || X >= l || Y >= h) continue
        const q = Y * l + X
        if (!c[q] && champ[q] >= 0.5) { c[q] = nb; pile.push(q) }
      }
    }
  }
  return { c, nb }
}

// ---------- décalage : contour de découpe, blanc de soutien ----------
function edt (g, l, h) {
  const n = Math.max(l, h), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1), f = new Float64Array(n)
  const passe = (m) => {
    let k = 0
    v[0] = 0; z[0] = -Infinity; z[1] = Infinity
    for (let q = 1; q < m; q++) {
      let s
      do { const r = v[k]; s = (f[q] + q * q - f[r] - r * r) / (2 * q - 2 * r) } while (s <= z[k] && --k > -1)
      k++; v[k] = q; z[k] = s; z[k + 1] = Infinity
    }
    k = 0
    for (let q = 0; q < m; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + f[v[k]] }
  }
  for (let x = 0; x < l; x++) { for (let y = 0; y < h; y++) f[y] = g[y * l + x]; passe(h); for (let y = 0; y < h; y++) g[y * l + x] = d[y] }
  for (let y = 0; y < h; y++) { for (let x = 0; x < l; x++) f[x] = g[y * l + x]; passe(l); for (let x = 0; x < l; x++) g[y * l + x] = d[x] }
  return g
}
// masque : couverture 0–255, d : distance en pixels (négative = retrait)
export function decaler (masque, l, h, d, { sansTrous = false, tol = 0.6 } = {}) {
  const N = l * h, GR = 1e12
  const out = new Float64Array(N), inn = new Float64Array(N)
  for (let i = 0; i < N; i++) {
    const a = masque[i] / 255
    out[i] = a >= 1 ? 0 : a <= 0 ? GR : Math.max(0, 0.5 - a) ** 2
    inn[i] = a <= 0 ? 0 : a >= 1 ? GR : Math.max(0, a - 0.5) ** 2
  }
  edt(out, l, h); edt(inn, l, h)
  const champ = new Float32Array(N)
  for (let i = 0; i < N; i++) champ[i] = Math.sqrt(inn[i]) - Math.sqrt(out[i]) // positif dedans
  let b = contours(champ, l, h, -d, -1e6).filter(p => Math.abs(airePoly(p)) > 6)
  if (sansTrous) b = b.filter(p => airePoly(p) > 0)
  return b.map(p => ajusterBoucle(p, { tol, angle: 50 }))
}

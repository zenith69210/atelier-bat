// Détourage : ce qui entoure le modèle (mise à la taille, finition des bords). Aucun accès aux fichiers ni au réseau.
export const N = 1024
const MOY = [0.485, 0.456, 0.406], EC = [0.229, 0.224, 0.225]
// Moyenne de surface pour réduire, interpolation pour agrandir : poids par colonne ou par ligne
function poids (de, vers, a = 0, b = de) {
  const k = (b - a) / vers, r = Math.max(1, k), t = []
  for (let i = 0; i < vers; i++) {
    const c = a + (i + 0.5) * k - 0.5, l = []; let s = 0
    for (let j = Math.ceil(c - r); j <= Math.floor(c + r); j++) { const p = 1 - Math.abs(j - c) / r; if (p > 0) { l.push([Math.max(0, Math.min(de - 1, j)), p]); s += p } }
    t.push(l.map(([j, p]) => [j, p / s]))
  }
  return t
}
// Zone [x0, y0, x1, y1] de l'image → entrée du modèle. Le transparent est vu sur du blanc.
export function entree (rgba, l, h, [x0, y0, x1, y1] = [0, 0, l, h]) {
  const X = poids(l, N, x0, x1), Y = poids(h, N, y0, y1), lignes = new Map(), out = new Float32Array(3 * N * N)
  const ligne = y => { let r = lignes.get(y); if (r) return r; r = new Float32Array(3 * N); for (let i = 0; i < N; i++) for (const [x, p] of X[i]) { const k = (y * l + x) * 4, a = rgba[k + 3] / 255; for (let z = 0; z < 3; z++) r[i * 3 + z] += p * (rgba[k + z] * a + 255 * (1 - a)) } lignes.set(y, r); return r }
  for (let j = 0; j < N; j++) {
    for (const [y, p] of Y[j]) { const r = ligne(y); for (let i = 0; i < N; i++) for (let z = 0; z < 3; z++) out[z * N * N + j * N + i] += p * r[i * 3 + z] }
    for (const y of lignes.keys()) if (y < Y[j][0][0]) lignes.delete(y)
  }
  for (let z = 0; z < 3; z++) for (let i = z * N * N, e = i + N * N; i < e; i++) out[i] = (out[i] / 255 - MOY[z]) / EC[z]
  return out
}
export const sigmoide = d => Float32Array.from(d, v => 1 / (1 + Math.exp(-v)))
export function cadre (m, seuil = 0.5) { let a = N, b = N, c = -1, d = -1, n = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (m[y * N + x] > seuil) { n++; if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y } return { n, c: [a, b, c + 1, d + 1] } }
// Petit sujet dans une grande photo : zone à regarder de plus près, ou null
export function gros (m, l, h) {
  const { n, c } = cadre(m); if (!n) return null
  const L = c[2] - c[0], H = c[3] - c[1]; if (Math.max(L, H) > 0.7 * N || Math.max(l, h) <= N) return null
  const mx = L * 0.15 + 12, my = H * 0.15 + 12, z = [Math.max(0, c[0] - mx) / N * l, Math.max(0, c[1] - my) / N * h, Math.min(N, c[2] + mx) / N * l, Math.min(N, c[3] + my) / N * h].map(Math.round)
  return z[2] - z[0] > 32 && z[3] - z[1] > 32 ? z : null
}
export const lecteur = (m, [x0, y0, x1, y1]) => (x, y) => {
  let u = (x + 0.5 - x0) / (x1 - x0) * N - 0.5, v = (y + 0.5 - y0) / (y1 - y0) * N - 0.5
  if (u < -0.5 || v < -0.5 || u > N - 0.5 || v > N - 0.5) return 0
  u = Math.max(0, Math.min(N - 1.001, u)); v = Math.max(0, Math.min(N - 1.001, v)); const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * N + i
  return (m[k] * (1 - a) + m[k + 1] * a) * (1 - b) + (m[k + N] * (1 - a) + m[k + N + 1] * a) * b
}
// La vue rapprochée n'est gardée que si elle désigne le même sujet que la vue d'ensemble
export function accord (m, l, h, m2, z) { const f = lecteur(m, [0, 0, l, h]); let i = 0, u = 0; for (let y = 0; y < N; y += 4) for (let x = 0; x < N; x += 4) { const a = f(z[0] + x / N * (z[2] - z[0]), z[1] + y / N * (z[3] - z[1])) > 0.5, b = m2[y * N + x] > 0.5; if (a && b) i++; if (a || b) u++ } return u ? i / u : 0 }
function flou (s, l, h, r) { // moyenne sur un carré, en deux passages
  const t = new Float32Array(l * h), o = new Float32Array(l * h)
  for (let y = 0; y < h; y++) { let a = 0, n = 0; const k = y * l; for (let x = 0; x < Math.min(r, l); x++) { a += s[k + x]; n++ } for (let x = 0; x < l; x++) { if (x + r < l) { a += s[k + x + r]; n++ } if (x - r - 1 >= 0) { a -= s[k + x - r - 1]; n-- } t[k + x] = a / n } }
  for (let x = 0; x < l; x++) { let a = 0, n = 0; for (let y = 0; y < Math.min(r, h); y++) { a += t[y * l + x]; n++ } for (let y = 0; y < h; y++) { if (y + r < h) { a += t[(y + r) * l + x]; n++ } if (y - r - 1 >= 0) { a -= t[(y - r - 1) * l + x]; n-- } o[y * l + x] = a / n } }
  return o
}
// Pose le masque sur l'image en pleine taille : le bord suit les contours réels de la photo, puis la couleur du fond
// est chassée des pixels à moitié transparents. Par bandes, pour ne pas remplir la mémoire. Modifie rgba.
export function poser (rgba, l, h, m, z) {
  const f = lecteur(m, z), ech = Math.max((z[2] - z[0]) / N, (z[3] - z[1]) / N), r = Math.max(1, Math.min(12, Math.round(ech * 2))), fin = ech > 1.2, alpha = new Uint8Array(l * h), B = 512
  for (let y0 = 0; y0 < h; y0 += B) {
    const a = Math.max(0, y0 - 2 * r - 1), b = Math.min(h, y0 + B + 2 * r + 1), H = b - a, p = new Float32Array(l * H)
    let bord = false
    for (let y = 0; y < H; y++) for (let x = 0; x < l; x++) { const v = f(x, y + a); p[y * l + x] = v; if (v > 0.02 && v < 0.98) bord = true }
    let q = p
    if (fin && bord) {
      const g = new Float32Array(l * H), gp = new Float32Array(l * H), gg = new Float32Array(l * H)
      for (let i = 0; i < g.length; i++) { const k = (a * l + i) * 4; g[i] = (0.299 * rgba[k] + 0.587 * rgba[k + 1] + 0.114 * rgba[k + 2]) / 255; gp[i] = g[i] * p[i]; gg[i] = g[i] * g[i] }
      const mg = flou(g, l, H, r), mp = flou(p, l, H, r), A = flou(gp, l, H, r), V = flou(gg, l, H, r), C = new Float32Array(l * H)
      for (let i = 0; i < g.length; i++) { A[i] = (A[i] - mg[i] * mp[i]) / (V[i] - mg[i] * mg[i] + 4e-4); C[i] = mp[i] - A[i] * mg[i] }
      const mA = flou(A, l, H, r), mC = flou(C, l, H, r); q = new Float32Array(l * H)
      for (let i = 0; i < g.length; i++) q[i] = mp[i] < 0.004 ? 0 : mp[i] > 0.996 ? 1 : mA[i] * g[i] + mC[i]
    }
    for (let y = y0; y < Math.min(h, y0 + B); y++) for (let x = 0; x < l; x++) alpha[y * l + x] = Math.max(0, Math.min(1, (q[(y - a) * l + x] - 0.06) / 0.88)) * 255 + 0.5
  }
  const R = Math.min(8, r + 2), pas = R > 4 ? 2 : 1, neuf = []
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) {
    const i = y * l + x, a = alpha[i]; if (a < 3 || a > 250) continue
    let n = 0, c0 = 0, c1 = 0, c2 = 0
    for (let v = Math.max(0, y - R); v <= Math.min(h - 1, y + R); v += pas) for (let u = Math.max(0, x - R); u <= Math.min(l - 1, x + R); u += pas) { const j = v * l + u; if (alpha[j] < 251) continue; const w = 1 / (1 + (u - x) ** 2 + (v - y) ** 2), k = j * 4; n += w; c0 += w * rgba[k]; c1 += w * rgba[k + 1]; c2 += w * rgba[k + 2] }
    if (n) { const t = a / 255, k = i * 4, s = (1 - t) / n; neuf.push(k, rgba[k] * t + c0 * s, rgba[k + 1] * t + c1 * s, rgba[k + 2] * t + c2 * s) }
  }
  for (let i = 0; i < neuf.length; i += 4) { const k = neuf[i]; rgba[k] = neuf[i + 1]; rgba[k + 1] = neuf[i + 2]; rgba[k + 2] = neuf[i + 3] }
  let garde = 0
  for (let i = 0; i < alpha.length; i++) { rgba[i * 4 + 3] = rgba[i * 4 + 3] * alpha[i] / 255; if (alpha[i] > 127) garde++ }
  return garde / alpha.length
}
// inferer(entrée) → sortie brute du modèle
export async function detourer (rgba, l, h, inferer) {
  if (l * h > 60e6) throw new Error('Image trop grande pour le détourage (plus de 60 millions de pixels). Réduisez-la avec « Résolution… ».')
  let z = [0, 0, l, h], m = sigmoide(await inferer(entree(rgba, l, h)))
  if (cadre(m).n < N * N * 0.0005) throw new Error('Aucun sujet net trouvé dans cette image. Essayez le Lasso ou la Baguette.')
  const p = gros(m, l, h)
  if (p) { const m2 = sigmoide(await inferer(entree(rgba, l, h, p))); if (accord(m, l, h, m2, p) > 0.8) { m = m2; z = p } }
  return { rgba, garde: poser(rgba, l, h, m, z), rapproche: z === p }
}

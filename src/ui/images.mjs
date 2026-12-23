// Images : stockage, réglages, retouches.
import { signaler, imagesUtiles } from './etat.mjs'
import { enHex } from '../commun/couleur.mjs'
export const images = new Map() // id → { c: canvas, l, h, photo, octets? }
let suite = 0
export const nouvelId = () => 'i' + Date.now().toString(36) + (suite++).toString(36)
export function toile (l, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(l)); c.height = Math.max(1, Math.round(h)); return c }
export const ctx2 = c => c.getContext('2d', { willReadFrequently: true })
export function ajouter (c, o = {}) { const id = o.id || nouvelId(); images.set(id, { c, l: c.width, h: c.height, photo: !!o.photo, octets: o.octets }); return id }
export async function depuisOctets (octets, { type = '', photo = false, id } = {}) {
  const b = await createImageBitmap(new Blob([octets], { type }), { colorSpaceConversion: 'default' })
  if (b.width * b.height > 120e6) throw new Error('Image trop grande (plus de 120 millions de pixels).')
  const c = toile(b.width, b.height); ctx2(c).drawImage(b, 0, 0); b.close()
  return ajouter(c, { id, photo, octets: /png|jpeg/.test(type) ? { type, octets } : undefined })
}
export const copie = id => { const s = images.get(id), c = toile(s.l, s.h); ctx2(c).drawImage(s.c, 0, 0); return c }
export function menage () { const u = imagesUtiles(); for (const k of images.keys()) if (!u.has(k)) images.delete(k) }
export async function enPng (c) { return new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/png'))).arrayBuffer()) }

export const NEUTRE = { lumiere: 0, contraste: 0, saturation: 0, teinte: 0, chaleur: 0, noir: 0, blanc: 0, nettete: 0, gris: false, inverse: false }
export const regle = r => r && Object.entries(NEUTRE).some(([k, v]) => (r[k] ?? v) !== v)
const rendus = new Map()
// Canvas après réglages. Les réglages restent modifiables : l'image d'origine n'est jamais touchée.
export function rendu (n) {
  const s = images.get(n.asset)
  if (!s) return null
  if (!regle(n.reglages)) return s.c
  const cle = n.asset + JSON.stringify(n.reglages)
  let c = rendus.get(n.id)
  if (c && c.cle === cle) return c.c
  c = { cle, c: appliquer(s.c, n.reglages) }
  rendus.set(n.id, c)
  if (rendus.size > 24) rendus.delete(rendus.keys().next().value)
  return c.c
}
export function appliquer (src, r0) {
  const r = { ...NEUTRE, ...r0 }, l = src.width, h = src.height, c = toile(l, h), x = ctx2(c)
  x.drawImage(src, 0, 0)
  const im = x.getImageData(0, 0, l, h), d = im.data
  const noir = r.noir / 100 * 0.5, blanc = 1 - r.blanc / 100 * 0.5, k = r.contraste >= 0 ? 1 + r.contraste / 50 : 1 + r.contraste / 100, g = 2 ** (-r.lumiere / 60)
  const lut = [0, 1, 2].map(z => { const t = new Uint8ClampedArray(256), ch = r.chaleur / 100 * [0.18, 0.02, -0.18][z]; for (let i = 0; i < 256; i++) { let v = (i / 255 - noir) / Math.max(0.02, blanc - noir); v = Math.max(0, Math.min(1, v)) ** g; v = (v - 0.5) * k + 0.5 + ch * v; t[i] = (r.inverse ? 1 - v : v) * 255 } return t })
  const s = r.gris ? 0 : r.saturation >= 0 ? 1 + r.saturation / 50 : 1 + r.saturation / 100, a = r.teinte * Math.PI / 180, co = Math.cos(a), si = Math.sin(a)
  const M = [0.299 + 0.701 * co + 0.168 * si, 0.587 - 0.587 * co + 0.33 * si, 0.114 - 0.114 * co - 0.497 * si, 0.299 - 0.299 * co - 0.328 * si, 0.587 + 0.413 * co + 0.035 * si, 0.114 - 0.114 * co + 0.292 * si, 0.299 - 0.3 * co + 1.25 * si, 0.587 - 0.588 * co - 1.05 * si, 0.114 + 0.886 * co - 0.203 * si]
  const mat = s !== 1 || r.teinte
  for (let i = 0; i < d.length; i += 4) {
    let R = lut[0][d[i]], G = lut[1][d[i + 1]], B = lut[2][d[i + 2]]
    if (mat) { const y = 0.299 * R + 0.587 * G + 0.114 * B; R = y + (R - y) * s; G = y + (G - y) * s; B = y + (B - y) * s; if (r.teinte) { const p = R, q = G, t = B; R = M[0] * p + M[1] * q + M[2] * t; G = M[3] * p + M[4] * q + M[5] * t; B = M[6] * p + M[7] * q + M[8] * t } }
    d[i] = R; d[i + 1] = G; d[i + 2] = B
  }
  if (r.nettete > 0) {
    const o = new Uint8ClampedArray(d), f = r.nettete / 100 * 1.2
    for (let y = 1; y < h - 1; y++) for (let X = 1; X < l - 1; X++) { const i = (y * l + X) * 4; for (let z = 0; z < 3; z++) { const q = i + z, m = (o[q - 4] + o[q + 4] + o[q - l * 4] + o[q + l * 4]) / 4; d[q] = o[q] + (o[q] - m) * f } }
  }
  x.putImageData(im, 0, 0)
  return c
}
// Enlève une couleur à partir de points de départ. contigu : seulement la zone reliée.
export function retirerCouleur (c, departs, tol, contigu = true, douceur = 1) {
  const l = c.width, h = c.height, x = ctx2(c), im = x.getImageData(0, 0, l, h), d = im.data, N = l * h
  const t0 = tol * 2.2, t1 = t0 + 12 + tol * douceur * 2.5
  const vus = new Uint8Array(N) // 1 : fond, 2 : bord
  const base = departs.map(([X, Y]) => { const i = (Y * l + X) * 4; return [d[i], d[i + 1], d[i + 2], d[i + 3]] }).filter(q => q[3] > 0)
  if (!base.length) return 0
  const ecart = (i, b) => Math.hypot(d[i] - b[0], d[i + 1] - b[1], d[i + 2] - b[2])
  const dist = i => { let m = 1e9; for (const b of base) m = Math.min(m, ecart(i, b)); return m }
  if (contigu) {
    const pile = departs.map(([X, Y]) => Y * l + X)
    while (pile.length) {
      const i = pile.pop()
      if (vus[i]) continue
      if (d[i * 4 + 3] > 0 && dist(i * 4) > t0) { vus[i] = 2; continue }
      vus[i] = 1
      const X = i % l
      if (X) pile.push(i - 1); if (X < l - 1) pile.push(i + 1); if (i >= l) pile.push(i - l); if (i < N - l) pile.push(i + l)
    }
  } else for (let i = 0; i < N; i++) if (dist(i * 4) <= t0) vus[i] = 1
  // bords : transparence progressive et couleur nettoyée du fond, sur deux pixels
  for (let p = 0; p < 2; p++) {
    const aj = []
    for (let i = 0; i < N; i++) { if (vus[i]) continue; const X = i % l; if ((X && vus[i - 1]) || (X < l - 1 && vus[i + 1]) || (i >= l && vus[i - l]) || (i < N - l && vus[i + l])) aj.push(i) }
    aj.forEach(i => { vus[i] = 2 })
  }
  let nb = 0
  for (let i = 0; i < N; i++) {
    if (!vus[i]) continue
    const k = i * 4
    if (vus[i] === 1) { d[k + 3] = 0; nb++; continue }
    let b = base[0], m = 1e9
    for (const q of base) { const e = ecart(k, q); if (e < m) { m = e; b = q } }
    const a = Math.max(0.02, Math.min(1, (m - t0 * 0.5) / (t1 - t0 * 0.5)))
    if (a < 1) { for (let z = 0; z < 3; z++) d[k + z] = (d[k + z] - (1 - a) * b[z]) / a; d[k + 3] *= a }
  }
  x.putImageData(im, 0, 0)
  return nb / N
}
export function bords (l, h) { const r = []; const p = Math.max(1, Math.floor((l + h) / 200)); for (let x = 0; x < l; x += p) r.push([x, 0], [x, h - 1]); for (let y = 0; y < h; y += p) r.push([0, y], [l - 1, y]); return r }
// Couleur la plus fréquente du pourtour
export function fondDuBord (c) {
  const l = c.width, h = c.height, d = ctx2(c).getImageData(0, 0, l, h).data, m = new Map(), pts = bords(l, h)
  for (const [x, y] of pts) { const i = (y * l + x) * 4; if (d[i + 3] < 128) continue; const k = (d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4); if (!m.has(k)) m.set(k, []); m.get(k).push([x, y]) }
  return [...m.values()].sort((a, b) => b.length - a.length)[0] || []
}
export function coup (x, a, b, br, couleur, gomme, source) {
  const pas = Math.max(0.5, br.taille / 8), n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / pas)), r = br.taille / 2
  for (let i = 0; i <= n; i++) {
    const X = a[0] + (b[0] - a[0]) * i / n, Y = a[1] + (b[1] - a[1]) * i / n
    if (source) {
      const t = tampon(br, '#000000'), c = toile(t.width, t.width), y = c.getContext('2d')
      y.drawImage(source.c, X + source.dx - t.width / 2, Y + source.dy - t.width / 2, t.width, t.width, 0, 0, t.width, t.width)
      y.globalCompositeOperation = 'destination-in'; y.drawImage(t, 0, 0)
      x.drawImage(c, X - t.width / 2, Y - t.width / 2)
    } else {
      const t = tampon(br, couleur || '#000000')
      x.globalCompositeOperation = gomme ? 'destination-out' : 'source-over'
      x.drawImage(t, X - t.width / 2, Y - t.width / 2)
      x.globalCompositeOperation = 'source-over'
    }
  }
}
let dernier = null
function tampon (br, couleur) {
  const cle = [br.taille, br.durete, couleur].join()
  if (dernier?.cle === cle) return dernier.c
  const t = Math.ceil(br.taille) + 2, c = toile(t, t), x = c.getContext('2d'), g = x.createRadialGradient(t / 2, t / 2, br.taille / 2 * Math.min(0.96, br.durete), t / 2, t / 2, br.taille / 2 + 0.5)
  g.addColorStop(0, couleur); g.addColorStop(1, couleur + '00')
  x.fillStyle = g; x.fillRect(0, 0, t, t)
  dernier = { cle, c }
  return c
}
export const hexa = c => enHex(c)
export const prevenir = () => signaler('doc')

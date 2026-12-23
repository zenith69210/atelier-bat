// Données d'un fichier PostScript : lecture octet par octet et décodage (ASCII85, LZW, Flate…).
// Tout se passe en mémoire : aucun accès au disque ni au réseau.
import zlib from 'node:zlib'

export const PLAFOND = 256 * 1024 * 1024
export class PsErreur extends Error { constructor (nom, detail) { super(nom + (detail ? ' : ' + detail : '')); this.nom = nom } }
export class NonGere extends Error {}

export class Flux {
  constructor (o) { this.o = o; this.i = 0; this.x = false; this.ferme = false }
  pret () {}
  lire () { this.pret(); return this.i < this.o.length ? this.o[this.i++] : -1 }
  lireN (n) { this.pret(); const r = this.o.subarray(this.i, this.i + n); this.i += r.length; return r }
  vider () { this.pret(); this.i = this.o.length }
  fermer () { this.ferme = true; this.i = this.o.length }
}
// Un filtre ne décode qu'à la première lecture : les données suivent souvent plusieurs mots plus loin.
export class Filtre extends Flux {
  constructor (src, decoder) { super(new Uint8Array(0)); this.src = src; this.decoder = decoder }
  pret () { if (this.decoder) { const d = this.decoder; this.decoder = null; this.src.pret(); this.o = d(this.src) } }
  fermer () { this.decoder = null; super.fermer() }
}
// Partie chiffrée des polices Type 1
export class Eexec extends Flux {
  constructor (src) {
    src.pret()
    const s = src.o
    let i = src.i
    while (i < s.length && (s[i] === 32 || s[i] === 9 || s[i] === 10 || s[i] === 13)) i++
    const hexa = c => c >= 48 && c <= 57 ? c - 48 : c >= 65 && c <= 70 ? c - 55 : c >= 97 && c <= 102 ? c - 87 : -1
    const enHexa = [0, 1, 2, 3].every(k => hexa(s[i + k]) >= 0)
    let b, pos = null
    if (enHexa) {
      b = new Uint8Array((s.length - i) >> 1); pos = new Uint32Array(b.length)
      let n = 0, h = -1
      for (let k = i; k < s.length; k++) { const v = hexa(s[k]); if (v < 0) { if (s[k] > 32) break; continue } if (h < 0) h = v; else { pos[n] = k + 1; b[n++] = h << 4 | v; h = -1 } }
      b = b.subarray(0, n)
    } else b = s.subarray(i)
    super(dechiffrer(b, 55665, 4))
    this.src = src; this.debut = i; this.pos = pos
  }
  fermer () { const n = this.i + 4; this.src.i = this.pos ? this.pos[Math.min(n, this.pos.length) - 1] ?? this.src.i : Math.min(this.debut + n, this.src.o.length); super.fermer() }
}
export function dechiffrer (b, r, saut) {
  const s = new Uint8Array(b.length)
  for (let i = 0; i < b.length; i++) { s[i] = b[i] ^ (r >> 8); r = ((b[i] + r) * 52845 + 22719) & 0xffff }
  return s.subarray(Math.max(0, saut))
}

class Tampon {
  constructor (n = 65536) { this.b = new Uint8Array(n); this.n = 0 }
  place (k) { if (this.n + k > this.b.length) { if (this.n + k > PLAFOND) throw new NonGere('ses images sont trop grandes'); const c = new Uint8Array(Math.max(this.b.length * 2, this.n + k)); c.set(this.b); this.b = c } }
  mettre (v) { this.place(1); this.b[this.n++] = v }
  ajouter (a) { this.place(a.length); this.b.set(a, this.n); this.n += a.length }
  fin () { return this.b.subarray(0, this.n) }
}
const blanc = c => c === 32 || c === 10 || c === 13 || c === 9 || c === 12 || c === 0

export function ascii85 (s) {
  const t = new Tampon(), o = s.o
  let v = 0, n = 0
  if (o[s.i] === 60 && o[s.i + 1] === 126) s.i += 2
  while (s.i < o.length) {
    const c = o[s.i++]
    if (blanc(c)) continue
    if (c === 126) { while (s.i < o.length && blanc(o[s.i])) s.i++; if (o[s.i] === 62) s.i++; break }
    if (c === 122 && n === 0) { t.place(4); t.n += 4; t.b.fill(0, t.n - 4, t.n); continue }
    if (c < 33 || c > 117) throw new PsErreur('ioerror', 'ASCII85')
    v = v * 85 + c - 33
    if (++n === 5) { t.mettre(v / 16777216 & 255); t.mettre(v >>> 16 & 255); t.mettre(v >>> 8 & 255); t.mettre(v & 255); v = 0; n = 0 }
  }
  if (n > 1) { for (let k = n; k < 5; k++) v = v * 85 + 84; const q = [Math.floor(v / 16777216) & 255, v >>> 16 & 255, v >>> 8 & 255]; for (let k = 0; k < n - 1; k++) t.mettre(q[k]) }
  return t.fin()
}
export function asciiHexa (s) {
  const t = new Tampon()
  let h = -1
  while (s.i < s.o.length) {
    const c = s.o[s.i++], v = c >= 48 && c <= 57 ? c - 48 : c >= 65 && c <= 70 ? c - 55 : c >= 97 && c <= 102 ? c - 87 : -1
    if (c === 62) break
    if (v < 0) { if (blanc(c)) continue; throw new PsErreur('ioerror', 'ASCIIHex') }
    if (h < 0) h = v; else { t.mettre(h << 4 | v); h = -1 }
  }
  if (h >= 0) t.mettre(h << 4)
  return t.fin()
}
export function longueurs (s) {
  const t = new Tampon()
  while (s.i < s.o.length) {
    const c = s.o[s.i++]
    if (c === 128) break
    if (c < 128) { t.ajouter(s.o.subarray(s.i, s.i + c + 1)); s.i += c + 1 } else { t.place(257 - c); t.b.fill(s.o[s.i++], t.n, t.n + 257 - c); t.n += 257 - c }
  }
  return t.fin()
}
export const lzw = (avance = 1) => s => {
  const t = new Tampon(), debut = new Uint32Array(4097), long = new Uint16Array(4097)
  let bits = 0, nb = 0, l = 9, suivant = 258
  while (true) {
    while (nb < l) { if (s.i >= s.o.length) return t.fin(); bits = (bits << 8 | s.o[s.i++]) & 0xffffff; nb += 8 }
    const c = bits >> (nb - l) & ((1 << l) - 1)
    nb -= l
    if (c === 257) break
    if (c === 256) { l = 9; suivant = 258; continue }
    const ici = t.n
    if (c < 256) t.mettre(c)
    else if (c < suivant) { t.place(long[c]); for (let k = 0, a = debut[c], n = long[c]; k < n; k++) t.b[t.n++] = t.b[a + k] } else throw new PsErreur('ioerror', 'LZW')
    // l'entrée créée = la suite précédente plus le premier octet de celle-ci : elle est déjà écrite, à cheval sur les deux
    if (suivant < 4096) { debut[suivant] = ici; long[suivant] = t.n - ici + 1; suivant++ }
    if (suivant + avance > 512 && l < 10) l = 10
    if (suivant + avance > 1024 && l < 11) l = 11
    if (suivant + avance > 2048 && l < 12) l = 12
  }
  return t.fin()
}
export function flate (s) {
  try {
    const r = zlib.inflateSync(s.o.subarray(s.i), { info: true, finishFlush: zlib.constants.Z_SYNC_FLUSH, maxOutputLength: PLAFOND })
    s.i += r.engine.bytesWritten
    return new Uint8Array(r.buffer.buffer, r.buffer.byteOffset, r.buffer.length)
  } catch (e) { if (e.code === 'ERR_BUFFER_TOO_LARGE') throw new NonGere('ses images sont trop grandes'); throw new PsErreur('ioerror', 'Flate') }
}
// Un JPEG s'arrête à son marqueur de fin
export function jpegBrut (s) {
  const o = s.o, d = s.i
  let i = d
  while (i < o.length && !(o[i] === 0xff && o[i + 1] === 0xd8)) i++
  const a = i
  i += 2
  while (i < o.length) {
    if (o[i] !== 0xff) { i++; continue }
    const m = o[i + 1]
    if (m === 0xd9) { i += 2; break }
    if (m === 0 || m === 0xff || m === 1 || (m >= 0xd0 && m <= 0xd8)) { i += m === 0xff ? 1 : 2; continue }
    i += 2 + (o[i + 2] << 8 | o[i + 3])
  }
  s.i = Math.min(i, o.length)
  return o.subarray(a, s.i)
}
export const sousFichier = (n, fin) => s => {
  if (!fin.length) { const r = s.o.subarray(s.i, s.i + n); s.i += r.length; return r }
  const d = s.i, vus = Math.max(1, n)
  let i = d, v = 0
  for (; i <= s.o.length - fin.length; i++) {
    let k = 0
    while (k < fin.length && s.o[i + k] === fin[k]) k++
    if (k === fin.length) { v++; if (v === vus) { s.i = i + fin.length; return s.o.subarray(d, n ? s.i : i) } i += fin.length - 1 }
  }
  s.i = s.o.length
  return s.o.subarray(d)
}
export function predicteur (o, { p = 1, cols = 1, coul = 1, bits = 8 }) {
  if (p < 2) return o
  const bpp = Math.max(1, coul * bits >> 3), l = Math.ceil(cols * coul * bits / 8)
  if (p === 2) { if (bits !== 8) throw new NonGere('une image est codée d\'une façon rare'); const r = o.slice(); for (let y = 0; y < r.length; y += l) for (let x = bpp; x < l; x++) r[y + x] += r[y + x - bpp]; return r }
  const h = Math.ceil(o.length / (l + 1)), r = new Uint8Array(h * l)
  for (let y = 0; y < h; y++) {
    const f = o[y * (l + 1)]
    for (let x = 0; x < l; x++) {
      const v = o[y * (l + 1) + 1 + x] || 0, a = x >= bpp ? r[y * l + x - bpp] : 0, b = y ? r[(y - 1) * l + x] : 0, c = y && x >= bpp ? r[(y - 1) * l + x - bpp] : 0
      let q = 0
      if (f === 1) q = a; else if (f === 2) q = b; else if (f === 3) q = a + b >> 1
      else if (f === 4) { const t = a + b - c, pa = Math.abs(t - a), pb = Math.abs(t - b), pc = Math.abs(t - c); q = pa <= pb && pa <= pc ? a : pb <= pc ? b : c }
      r[y * l + x] = v + q
    }
  }
  return r
}

// Conversion des couleurs par profil ICC, avec MuPDF.
import * as mupdf from 'mupdf'
import fs from 'node:fs'

export const RVB = mupdf.ColorSpace.DeviceRGB
let icc = null, octetsIcc = null, nomIcc = 'FOGRA39 (papier couché)'
export const profil = () => ({ cs: icc, octets: octetsIcc, nom: nomIcc })
export function chargerProfil (octets, nom) {
  const cs = new mupdf.ColorSpace(octets, nom || 'CMJN')
  if (!cs.isCMYK()) throw new Error('Ce profil n\'est pas un profil CMJN.')
  icc = cs; octetsIcc = octets; if (nom) nomIcc = nom
}
export function profilParDefaut () {
  chargerProfil(fs.readFileSync(new URL('../ressources/FOGRA39L_coated.icc', import.meta.url)))
}
function convertir (donnees, l, h, de, vers) {
  const p = new mupdf.Pixmap(de, [0, 0, l, h], false)
  const n = p.getNumberOfComponents(), pas = p.getStride(), px = p.getPixels()
  for (let y = 0; y < h; y++) px.set(donnees.subarray(y * l * n, (y + 1) * l * n), y * pas)
  const q = p.convertToColorSpace(vers), m = q.getNumberOfComponents(), pq = q.getStride(), s = q.getPixels()
  const r = new Uint8Array(l * h * m)
  for (let y = 0; y < h; y++) r.set(s.subarray(y * pq, y * pq + l * m), y * l * m)
  p.destroy(); q.destroy()
  return r
}
export const rvbVersCmjnPx = (d, l, h) => convertir(d, l, h, RVB, icc)
export function calculerTables (nRvb = 33, nCmjn = 13) {
  const a = new Uint8Array(nRvb ** 3 * 3)
  let k = 0
  const v = (i, n) => Math.round(i / (n - 1) * 255)
  for (let r = 0; r < nRvb; r++) for (let g = 0; g < nRvb; g++) for (let b = 0; b < nRvb; b++) { a[k++] = v(r, nRvb); a[k++] = v(g, nRvb); a[k++] = v(b, nRvb) }
  const c = new Uint8Array(nCmjn ** 4 * 4)
  k = 0
  for (let w = 0; w < nCmjn; w++) for (let x = 0; x < nCmjn; x++) for (let y = 0; y < nCmjn; y++) for (let z = 0; z < nCmjn; z++) { c[k++] = v(w, nCmjn); c[k++] = v(x, nCmjn); c[k++] = v(y, nCmjn); c[k++] = v(z, nCmjn) }
  return { nRvb, nCmjn, nom: nomIcc, rvbCmjn: convertir(a, nRvb ** 2, nRvb, RVB, icc), cmjnRvb: convertir(c, nCmjn ** 2, nCmjn ** 2, icc, RVB) }
}
// Une couleur dans n'importe quel espace MuPDF vers rvb et cmjn
// exact : l'équivalent est déjà en CMJN, on le garde tel quel au lieu de le reconvertir par le profil
export function unPixel (cs, comps, exact = false) {
  const p = new mupdf.Pixmap(cs, [0, 0, 1, 1], false), d = p.getPixels()
  comps.forEach((c, i) => { d[i] = Math.round((cs.isLab() ? (i ? (c + 128) / 255 : c / 100) : c) * 255) })
  const r = [...p.convertToColorSpace(RVB).getPixels()].slice(0, 3).map(v => v / 255)
  const q = [...p.convertToColorSpace(exact ? mupdf.ColorSpace.DeviceCMYK : icc).getPixels()].slice(0, 4).map(v => Math.round(v / 2.55) / 100)
  return { rvb: r, cmjn: q }
}

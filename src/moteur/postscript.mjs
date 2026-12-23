// Ouvre un EPS, un PostScript ou un vieux AI : le dessin est refait en PDF, puis importé comme tel.
import { Dessin } from './ps/dessin.mjs'
import { NonGere, PsErreur } from './ps/flux.mjs'

const latin = o => new TextDecoder('latin1').decode(o)
// Les EPS de Windows portent un en-tête binaire et un aperçu : on ne garde que le PostScript
export function extrairePs (o) {
  if (o[0] === 0xc5 && o[1] === 0xd0 && o[2] === 0xd3 && o[3] === 0xc6) {
    const d = new DataView(o.buffer, o.byteOffset, o.byteLength), a = d.getUint32(4, true), l = d.getUint32(8, true)
    if (o.length < 30 || a < 30 || !l || a + l > o.length) throw new Error('Cet EPS est abîmé ou incomplet.')
    return o.subarray(a, a + l)
  }
  const i = latin(o.subarray(0, 1100)).indexOf('%!'); return i > 0 ? o.subarray(i) : o
}
export function format (ps) {
  const lire = t => { for (const n of ['HiResBoundingBox', 'BoundingBox']) for (const m of t.matchAll(new RegExp(`^%%${n}:[ \\t]*(-?[\\d.]+)[ \\t]+(-?[\\d.]+)[ \\t]+(-?[\\d.]+)[ \\t]+(-?[\\d.]+)`, 'gm'))) { const b = m.slice(1).map(Number); if (b.every(Number.isFinite) && b[2] > b[0] && b[3] > b[1]) return b } return null }
  const tete = latin(ps.subarray(0, 65536)), k = tete.search(/^%%EndComments/m)
  return lire(k > 0 ? tete.slice(0, k) : tete) || lire(latin(ps.subarray(-65536)))
}
const SUITE = ' Ouvrez-le dans Illustrator et enregistrez-le en PDF, ou demandez au client un PDF ou un SVG.'
export function postscriptEnPdf (octets, options) {
  const ps = extrairePs(octets), tete = latin(ps.subarray(0, 200)), b = format(ps)
  if (!tete.startsWith('%!')) throw new Error('Ce fichier n\'est pas un EPS lisible.' + SUITE)
  const d = new Dessin(options)
  d.pages = /EPSF|Adobe_Illustrator/.test(latin(ps.subarray(0, 2000))) ? 'une' : 'toutes'
  if (b) d.zonePage = b; else { d.sansFormat = true; d.zonePage = [-14400, -14400, 14400, 14400] }
  try { d.lancer(ps) } catch (e) {
    if (e instanceof NonGere) throw new Error('Atelier BAT ne sait pas lire cet EPS : ' + e.message + '.' + SUITE)
    // une erreur après la fin de la page ne change rien au dessin
    if (e instanceof PsErreur || e instanceof RangeError || e instanceof TypeError) { if (d.pages !== 'une' || !d.pdf.pages.length || d.sortie.length) { const x = new Error('Atelier BAT n\'a pas réussi à lire cet EPS en entier. Il préfère ne rien afficher plutôt qu\'un logo faux.' + SUITE); x.cause = e; throw x } } else throw e
  }
  if (!d.pdf.pages.length) d.finPage()
  if (!d.dessins || !d.pdf.pages.length) throw new Error('Cet EPS ne contient aucun dessin lisible.' + SUITE)
  return { pdf: d.pdf.octets(), avis: [...d.avis] }
}

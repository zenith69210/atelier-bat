// Parcours commun aux sorties PDF et EPS.
import { parcourir, ap, facteur } from '../commun/geo.mjs'
const f4 = v => { const s = (Math.abs(v) < 1e-5 ? 0 : v).toFixed(4); return s.includes('.') ? s.replace(/\.?0+$/, '') : s }
export const N = f4
export function ops (subs) {
  const o = []
  parcourir(subs, (t, ...a) => o.push(a.map(f4).join(' ') + ' ' + { M: 'm', L: 'l', C: 'c', Z: 'h' }[t]))
  return o.join('\n') + '\n'
}
// E : émetteur { sauver, restaurer, brut, fond, contour, degrade, etat, image, groupe }
export function peindre (ns, E, ctx = { op: 1 }) {
  for (const n of ns) {
    if (n.visible === false || n.opacite === 0) continue
    if (n.type === 'chemin') {
      if (!n.subs.length) continue
      const c = ops(n.subs)
      E.sauver(); E.etat(n.opacite * ctx.op, n.fusion)
      if (n.fond) {
        if (n.fond.t === 'deg') { E.sauver(); E.brut(c + (n.pairImpair ? 'W* n\n' : 'W n\n')); E.degrade(n.fond); E.restaurer() } else { E.fond(n.fond, n.opacite * ctx.op); E.brut(c + (n.pairImpair ? 'f*\n' : 'f\n')) }
      }
      if (n.contour && n.ep > 0) {
        E.contour(n.contour, n.opacite * ctx.op)
        E.brut(`${f4(n.ep)} w ${n.bout} J ${n.joint} j ${f4(Math.max(1, n.limite))} M [${n.tirets.map(f4).join(' ')}] 0 d\n${c}S\n`)
      }
      E.restaurer()
    } else if (n.type === 'image') {
      E.sauver(); E.etat(n.opacite * ctx.op, n.fusion); E.image(n); E.restaurer()
    } else if (n.type === 'groupe') {
      const dedans = c => { E.sauver(); if (n.clip) E.brut(ops(n.clip.subs) + (n.clip.pairImpair ? 'W* n\n' : 'W n\n')); peindre(n.enfants, E, c); E.restaurer() }
      if (n.opacite < 1 || n.fusion !== 'normal') E.groupe(n, dedans, ctx)
      else dedans(ctx)
    } else if (n.type === 'texte') throw new Error('Texte non vectorisé dans l\'export.')
  }
}

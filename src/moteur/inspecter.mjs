// Relit un PDF fini et dit ce qu'il contient vraiment.
import * as mupdf from 'mupdf'
import { ouvrirPdf } from './importer.mjs'
import { enMm } from '../commun/geo.mjs'
import { RVB } from './tables.mjs'

export function inspecter (octets, { apercu = true } = {}) {
  const d = ouvrirPdf(octets), pages = []
  const encres = new Set(), polices = new Set()
  let rvb = 0, vecteurs = 0, images = [], transparence = false, textes = 0
  for (let i = 0; i < d.countPages(); i++) {
    const p = d.loadPage(i)
    const vu = (cs, c) => {
      const t = cs.getType(), n = cs.getName()
      if (t === 'RGB') rvb++
      else if (t === 'CMYK') ['Cyan', 'Magenta', 'Jaune', 'Noir'].forEach((e, k) => { if (c[k] > 0.004) encres.add(e) })
      else if (t === 'Gray') { if (c[0] < 0.996) encres.add('Noir') } else if (t === 'Separation') { const m = /^Separation\([^,]*,(.*)\)$/.exec(n); const e = m ? m[1] : n; if (e !== 'All' && c[0] > 0) encres.add(e) }
    }
    const img = (im, m) => {
      const l = Math.hypot(m[0], m[1]), h = Math.hypot(m[2], m[3]), cs = im.getColorSpace()
      images.push({ l: im.getWidth(), h: im.getHeight(), ppp: Math.round(Math.min(im.getWidth() / l, im.getHeight() / h) * 72), espace: cs ? cs.getType() : 'Gray' })
      if (cs?.isRGB()) rvb++
      if (cs?.isCMYK()) ['Cyan', 'Magenta', 'Jaune', 'Noir'].forEach(e => encres.add(e))
      if (im.getMask()) transparence = true
    }
    const txt = t => { textes++; t.walk({ beginSpan: f => polices.add(f.getName().replace(/^[A-Z]{6}\+/, '')) }) }
    p.run(new mupdf.Device({
      fillPath: (a, b, m, cs, c, o) => { vecteurs++; vu(cs, c); if (o < 1) transparence = true },
      strokePath: (a, b, m, cs, c, o) => { vecteurs++; vu(cs, c); if (o < 1) transparence = true },
      fillText: (t, m, cs, c) => { txt(t); vu(cs, c) },
      strokeText: (t, s, m, cs, c) => { txt(t); vu(cs, c) },
      fillImage: img,
      beginMask: () => { transparence = true },
      beginGroup: (z, cs, i2, k, f, a) => { if (a < 1 || f !== 'Normal') transparence = true }
    }), mupdf.Matrix.identity)
    const dim = t => { const b = p.getBounds(t); return [enMm(b[2] - b[0]), enMm(b[3] - b[1])].map(v => Math.round(v * 10) / 10) }
    const b = p.getBounds(), z = Math.min(3, 1400 / Math.max(b[2] - b[0], b[3] - b[1]))
    const t = p.getBounds('TrimBox'), s = p.getBounds('BleedBox')
    pages.push({ page: dim('MediaBox'), fini: dim('TrimBox'), fondPerdu: Math.round(enMm(Math.min(t[0] - s[0], t[1] - s[1], s[2] - t[2], s[3] - t[3])) * 10) / 10, apercu: apercu && i < 8 ? p.toPixmap(mupdf.Matrix.scale(z, z), RVB, false).asPNG() : null })
  }
  return { pages, encres: [...encres], rvb, vecteurs, textes, images, polices: [...polices], transparence, producteur: d.getMetaData('info:Producer') || '', titre: d.getMetaData('info:Title') || '' }
}

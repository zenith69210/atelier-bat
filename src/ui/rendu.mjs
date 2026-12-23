// Dessin des objets sur un canvas (écran, vignettes, export en pixels).
import { parcourir } from '../commun/geo.mjs'
import { enHex } from '../commun/couleur.mjs'
import { mise } from './polices.mjs'
import { rendu, toile } from './images.mjs'

const traces = new WeakMap()
export function trace2d (subs) {
  let p = traces.get(subs)
  if (p) return p
  p = new Path2D()
  parcourir(subs, (t, a, b, c, d, e, f) => { t === 'M' ? p.moveTo(a, b) : t === 'L' ? p.lineTo(a, b) : t === 'C' ? p.bezierCurveTo(a, b, c, d, e, f) : p.closePath() })
  traces.set(subs, p)
  return p
}
const peint = (x, c) => {
  if (c.t !== 'deg') return enHex(c)
  const g = c.genre === 'rad' ? x.createRadialGradient(...c.a, 0, ...c.a, Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]) || 0.01) : x.createLinearGradient(...c.a, ...c.b)
  for (const e of c.etapes) g.addColorStop(Math.min(1, Math.max(0, e.o)), enHex(e.c))
  return g
}
const BOUT = ['butt', 'round', 'square'], JOINT = ['miter', 'round', 'bevel']
export function dessiner (x, n) {
  if (n.visible === false) return
  if (n.type === 'groupe') {
    const special = n.opacite < 1 || n.fusion !== 'normal'
    if (!special) { x.save(); if (n.clip) x.clip(trace2d(n.clip.subs), n.clip.pairImpair ? 'evenodd' : 'nonzero'); n.enfants.forEach(e => dessiner(x, e)); x.restore(); return }
    const c = toile(x.canvas.width, x.canvas.height), y = c.getContext('2d')
    y.setTransform(x.getTransform())
    if (n.clip) y.clip(trace2d(n.clip.subs), n.clip.pairImpair ? 'evenodd' : 'nonzero')
    n.enfants.forEach(e => dessiner(y, e))
    x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha *= n.opacite; x.globalCompositeOperation = n.fusion === 'normal' ? 'source-over' : n.fusion; x.drawImage(c, 0, 0); x.restore()
    return
  }
  x.save()
  x.globalAlpha *= n.opacite
  if (n.fusion !== 'normal') x.globalCompositeOperation = n.fusion
  if (n.type === 'image') {
    const c = rendu(n)
    if (c) { x.transform(...n.m); x.imageSmoothingQuality = 'high'; const t = x.getTransform(); x.imageSmoothingEnabled = Math.hypot(t.a, t.b) < 4; x.drawImage(c, 0, 0, n.l, n.h) }
  } else {
    let p
    if (n.type === 'texte') { x.transform(...n.m); p = trace2d(mise(n).subs) } else p = trace2d(n.subs)
    if (n.fond) { x.fillStyle = peint(x, n.fond); x.fill(p, n.pairImpair ? 'evenodd' : 'nonzero') }
    if (n.contour && n.ep > 0) { x.strokeStyle = peint(x, n.contour); x.lineWidth = n.ep; x.lineCap = BOUT[n.bout || 0]; x.lineJoin = JOINT[n.joint ?? 1]; x.miterLimit = n.limite || 10; if (n.tirets?.length) x.setLineDash(n.tirets); x.stroke(p) }
  }
  x.restore()
}
// Rend une zone de page dans un canvas. filtre(calque) choisit les calques.
export function rendreZone (page, zone, echelle, { filtre = () => true, papier = null, noeuds = null } = {}) {
  const l = Math.max(1, Math.round((zone[2] - zone[0]) * echelle)), h = Math.max(1, Math.round((zone[3] - zone[1]) * echelle)), c = toile(l, h), x = c.getContext('2d')
  if (papier) { x.fillStyle = papier; x.fillRect(0, 0, l, h) }
  x.setTransform(l / (zone[2] - zone[0]), 0, 0, h / (zone[3] - zone[1]), 0, 0); x.translate(-zone[0], -zone[1])
  if (noeuds) noeuds.forEach(n => dessiner(x, n))
  else for (const k of page.calques) if (k.visible !== false && filtre(k)) k.enfants.forEach(n => dessiner(x, n))
  return c
}

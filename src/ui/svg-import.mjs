// Lecture d'un SVG : le navigateur calcule styles et positions, on en tire des objets.
import paper from 'paper/dist/paper-core.js'
import { transformerSubs, mul, facteur, ID, rectangle, ellipse, polygone, ap } from '../commun/geo.mjs'
import { chemin, groupe, texte, image, nouveauDoc } from '../commun/modele.mjs'
import { enCmjn } from '../commun/couleur.mjs'
import { depuisOctets, images } from './images.mjs'
paper.setup([10, 10])
export { paper }
export function depuisPaper (item) {
  const l = item.children ? item.children : [item]
  return l.filter(p => p.segments?.length > 1).map(p => ({ f: p.closed, p: p.segments.map(s => [s.point.x, s.point.y, s.point.x + s.handleIn.x, s.point.y + s.handleIn.y, s.point.x + s.handleOut.x, s.point.y + s.handleOut.y]) }))
}
export function versPaper (subs, pairImpair) {
  return new paper.CompoundPath({ insert: false, fillRule: pairImpair ? 'evenodd' : 'nonzero', children: subs.map(s => new paper.Path({ insert: false, closed: s.f, segments: s.p.map(q => new paper.Segment([q[0], q[1]], [q[2] - q[0], q[3] - q[1]], [q[4] - q[0], q[5] - q[1]])) })) })
}
const U = { mm: 72 / 25.4, cm: 72 / 2.54, in: 72, pt: 1, pc: 12, px: 0.75, '': 0.75 }
export async function lireSvg (txt) {
  const x = new DOMParser().parseFromString(txt, 'image/svg+xml')
  if (x.querySelector('parsererror') || x.documentElement.localName !== 'svg') throw new Error('Ce fichier SVG est abîmé ou incomplet.')
  // rien d'actif, rien d'extérieur
  x.querySelectorAll('script,foreignObject,iframe,animate,animateTransform,animateMotion,set').forEach(e => e.remove())
  x.querySelectorAll('*').forEach(e => { for (const a of [...e.attributes]) if (/^on/i.test(a.name) || (/href$/i.test(a.name) && !/^(#|data:image\/)/i.test(a.value.trim()))) e.removeAttribute(a.name) })
  x.querySelectorAll('style').forEach(e => { e.textContent = e.textContent.replace(/@import[^;]*;?/gi, '').replace(/url\(\s*['"]?(?!#)[^)]*\)/gi, 'none') })
  const svg = document.importNode(x.documentElement, true), vb = svg.viewBox?.baseVal
  const dim = a => { const m = /^([\d.]+)\s*(mm|cm|in|pt|pc|px)?$/.exec((svg.getAttribute(a) || '').trim()); return m ? +m[1] * U[m[2] || ''] : 0 }
  const illustrator = /Adobe Illustrator/.test(txt.slice(0, 1500))
  let l = dim('width'), h = dim('height')
  const bv = vb && vb.width ? vb : null
  if (!l || !h) { const f = illustrator ? 1 : 0.75; l = (bv?.width || 400) * f; h = (bv?.height || 400) * f } else if (illustrator && /px$|^\d+(\.\d+)?$/.test(svg.getAttribute('width'))) { l /= 0.75; h /= 0.75 }
  svg.setAttribute('width', l); svg.setAttribute('height', h)
  const hote = document.createElement('div')
  hote.style.cssText = 'position:fixed;left:-99999px;top:0;color:#000'
  hote.attachShadow({ mode: 'open' }).append(svg)
  document.body.append(hote)
  const attente = []
  const couleur = (v, op, el, m) => {
    if (!v || v === 'none') return null
    const q = /^rgba?\(([\d.]+),? ([\d.]+),? ([\d.]+)(?:[,/ ]+([\d.]+))?\)/.exec(v)
    if (q) { if (q[4] !== undefined && +q[4] === 0) return null; const rvb = [q[1], q[2], q[3]].map(z => z / 255), nom = el.getAttribute('data-encre'); return nom ? { t: 'ton', nom: nom.replace(/ \d+ %$/, ''), teinte: 1, alt: null, rvb } : { t: 'rvb', v: rvb } }
    const u = /url\("?#([^")]+)"?\)/.exec(v), g = u && svg.querySelector('#' + CSS.escape(u[1]))
    if (!g || !/Gradient$/.test(g.localName)) return null
    let src = g
    for (let i = 0; i < 5 && !src.querySelector('stop'); i++) { const r = (src.getAttribute('href') || src.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || '').slice(1); const n = r && svg.querySelector('#' + CSS.escape(r)); if (!n) break; src = n }
    const etapes = [...src.querySelectorAll('stop')].map(s => ({ o: s.offset.baseVal, c: couleur(getComputedStyle(s).stopColor, 1, s) || { t: 'rvb', v: [1, 1, 1] } }))
    if (!etapes.length) return null
    let b = null; try { b = el.getBBox() } catch {}
    const boite = g.gradientUnits.baseVal === 2 && b, gt = g.gradientTransform.baseVal.consolidate()?.matrix
    let M = gt ? [gt.a, gt.b, gt.c, gt.d, gt.e, gt.f] : ID
    if (boite) M = mul(M, [b.width, 0, 0, b.height, b.x, b.y])
    M = mul(M, m)
    const n = k => g[k].baseVal, val = q => { try { return boite && q.unitType === 2 ? q.valueInSpecifiedUnits / 100 : q.value } catch { return 0 } }
    if (g.localName === 'linearGradient') return { t: 'deg', genre: 'lin', a: ap(M, val(n('x1')), val(n('y1'))), b: ap(M, val(n('x2')), val(n('y2'))), etapes }
    const c = [val(n('cx')), val(n('cy'))]
    return { t: 'deg', genre: 'rad', a: ap(M, ...c), b: ap(M, c[0] + val(n('r')), c[1]), etapes }
  }
  const matrice = e => { const s = e.getScreenCTM(), r = svg.getBoundingClientRect(); return [s.a, s.b, s.c, s.d, s.e - r.left, s.f - r.top] }
  const contours = e => {
    const v = k => e[k].baseVal.value
    switch (e.localName) {
      case 'rect': return v('width') && v('height') ? rectangle(v('x'), v('y'), v('width'), v('height'), Math.max(v('rx') || 0, v('ry') || 0)) : []
      case 'circle': return ellipse(v('cx'), v('cy'), v('r'))
      case 'ellipse': return ellipse(v('cx'), v('cy'), v('rx'), v('ry'))
      case 'line': return [polygone([[v('x1'), v('y1')], [v('x2'), v('y2')]], false)]
      case 'polyline': case 'polygon': return [polygone([...e.points].map(p => [p.x, p.y]), e.localName === 'polygon')]
      case 'path': { const d = e.getAttribute('d'); return d ? depuisPaper(new paper.CompoundPath({ insert: false, pathData: d })) : [] }
    }
    return null
  }
  const lire = e => {
    if (!(e instanceof SVGGraphicsElement) || ['defs', 'symbol', 'clipPath', 'mask', 'pattern', 'marker'].includes(e.localName)) return []
    const s = getComputedStyle(e)
    if (s.display === 'none') return []
    const m = matrice(e), op = +s.opacity, fusion = s.mixBlendMode, nom = e.getAttribute('data-nom') || e.getAttribute('inkscape:label') || e.id || undefined
    let r = []
    const subs = contours(e)
    const peint = () => { const f = facteur(m); return { fond: couleur(s.fill, 1, e, m), contour: couleur(s.stroke, 1, e, m), ep: parseFloat(s.strokeWidth) * f, bout: ['butt', 'round', 'square'].indexOf(s.strokeLinecap), joint: Math.max(0, ['miter', 'round', 'bevel'].indexOf(s.strokeLinejoin)), limite: +s.strokeMiterlimit || 4, tirets: s.strokeDasharray === 'none' ? [] : s.strokeDasharray.split(/[ ,]+/).map(v => parseFloat(v) * f) } }
    if (subs) {
      if (!subs.length || s.visibility === 'hidden') return []
      const p = peint(), fo = +s.fillOpacity, so = +s.strokeOpacity, pi = s.fillRule === 'evenodd', T = transformerSubs(subs, m)
      if (!p.fond && !p.contour) return []
      if (p.fond && p.contour && (fo < 1 || so < 1)) r = [chemin(T, { ...p, contour: null, opacite: fo, pairImpair: pi }), chemin(T, { ...p, fond: null, opacite: so })]
      else r = [chemin(T, { ...p, opacite: p.fond ? fo : so, pairImpair: pi })]
    } else if (e.localName === 'image') {
      const u = e.getAttribute('href') || e.getAttributeNS('http://www.w3.org/1999/xlink', 'href')
      if (u) {
        const n = image('', 1, 1, m), X = e.x.baseVal.value, Y = e.y.baseVal.value, W = e.width.baseVal.value, H = e.height.baseVal.value, t = /^data:([^;,]+)/.exec(u)[1], pr = e.getAttribute('preserveAspectRatio') || ''
        attente.push((async () => {
          const d = u.slice(u.indexOf(',') + 1), o = /;base64/.test(u.slice(0, 60)) ? Uint8Array.from(atob(d.replace(/\s/g, '')), c => c.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(d))
          n.asset = await depuisOctets(o, { type: t, photo: /jpe?g/.test(t) }); const i = images.get(n.asset); n.l = i.l; n.h = i.h
          let sx = (W || i.l) / i.l, sy = (H || i.h) / i.h, dx = 0, dy = 0
          if (!/none/.test(pr) && W && H) { const f = Math.min(sx, sy); dx = (W - i.l * f) / 2; dy = (H - i.h * f) / 2; sx = sy = f }
          n.m = mul([sx, 0, 0, sy, X + dx, Y + dy], m)
        })())
        r = [n]
      }
    } else if (e.localName === 'text') {
      const parcours = (el) => {
        for (const k of el.childNodes) {
          if (k.nodeType === 1) { parcours(k); continue }
          const t = k.nodeValue.replace(/\s+/g, ' ')
          if (!t.trim()) continue
          const z = getComputedStyle(el); let p = null
          try { const c = el === e ? 0 : 0; p = el.getStartPositionOfChar(c) } catch { continue }
          const pp = peint2(z, el, m)
          r.push(texte(t.trim(), 0, 0, { police: z.fontFamily.split(',')[0].replace(/["']/g, '').trim() + (+z.fontWeight >= 600 ? ' Bold' : ''), corps: parseFloat(z.fontSize), m: mul([1, 0, 0, 1, p.x, p.y], m), ...pp }))
        }
      }
      const peint2 = (z, el, M) => ({ fond: couleur(z.fill, 1, el, M), contour: couleur(z.stroke, 1, el, M), ep: parseFloat(z.strokeWidth) || 0.5 })
      parcours(e)
    } else if (e.localName === 'use') return [] // développé plus bas
    else r = [...e.children].flatMap(lire)
    if (!r.length) return []
    const cp = /url\("?#([^")]+)"?\)/.exec(s.clipPath), ce = cp && svg.querySelector('#' + CSS.escape(cp[1]))
    let clip = null
    if (ce) {
      let M = m
      if (ce.clipPathUnits.baseVal === 2) { const b = e.getBBox(); M = mul([b.width, 0, 0, b.height, b.x, b.y], m) }
      const sb = [...ce.children].flatMap(k => { const q = contours(k); if (!q) return []; const t = k.transform?.baseVal.consolidate()?.matrix; return transformerSubs(q, t ? mul([t.a, t.b, t.c, t.d, t.e, t.f], M) : M) })
      if (sb.length) clip = { subs: sb, pairImpair: getComputedStyle(ce.firstElementChild).clipRule === 'evenodd' }
    }
    const conteneur = !subs && ['g', 'svg', 'a', 'switch'].includes(e.localName)
    if (r.length === 1 && !clip && !conteneur) { r[0].opacite *= op; if (fusion !== 'normal') r[0].fusion = fusion; if (nom) r[0].nom = nom; return r }
    if (clip || op < 1 || fusion !== 'normal' || (conteneur && e !== svg && (r.length > 1 || nom))) return [groupe(r, { opacite: op, fusion, nom: nom || 'Groupe', ...(clip ? { clip } : {}), ...(e.hasAttribute('data-nom') ? { calque: true } : {}) })]
    return r
  }
  try {
    // <use> : on recopie l'élément désigné
    for (let i = 0; i < 6; i++) {
      const us = [...svg.querySelectorAll('use')].filter(u => !u.closest('defs,symbol'))
      if (!us.length || svg.querySelectorAll('*').length > 40000) break
      for (const u of us) {
        const id = (u.getAttribute('href') || u.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || '').slice(1), c = id && svg.querySelector('#' + CSS.escape(id)), g = document.createElementNS('http://www.w3.org/2000/svg', 'g')
        for (const a of u.attributes) if (!/href$|^(x|y|width|height)$/.test(a.name)) g.setAttribute(a.name, a.value)
        g.setAttribute('transform', `${u.getAttribute('transform') || ''} translate(${u.x.baseVal.value} ${u.y.baseVal.value})`)
        if (c && !c.contains(u)) { const k = c.cloneNode(true); k.removeAttribute('id'); if (k.localName === 'symbol') { const q = document.createElementNS('http://www.w3.org/2000/svg', 'g'); q.append(...k.childNodes); g.append(q) } else g.append(k) }
        u.replaceWith(g)
      }
    }
    const ns = [...svg.children].flatMap(lire)
    await Promise.all(attente)
    const fix = c => { if (c?.t === 'ton' && !c.alt) c.alt = enCmjn({ t: 'rvb', v: c.rvb }); if (c?.t === 'deg') c.etapes.forEach(e => fix(e.c)) }
    const v = n => { fix(n.fond); fix(n.contour); n.enfants?.forEach(v) }
    ns.forEach(v)
    const d = nouveauDoc({ largeur: l, hauteur: h, page: 'Page 1' })
    d.pages[0].calques[0].nom = 'Contenu'
    d.pages[0].calques[0].enfants = ns.flatMap(n => n.calque && !n.clip && n.opacite === 1 && ns.length < 8 ? n.enfants : [n])
    return d
  } finally { hote.remove() }
}

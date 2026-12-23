import test from 'node:test'
import assert from 'node:assert/strict'
import zlib from 'node:zlib'
import fs from 'node:fs'
import * as mupdf from 'mupdf'
import { profilParDefaut, calculerTables, RVB } from '../src/moteur/tables.mjs'
import { poserTables } from '../src/commun/couleur.mjs'
import { postscriptEnPdf } from '../src/moteur/postscript.mjs'
import { importerPage, ouvrirPdf } from '../src/moteur/importer.mjs'
import { inspecter } from '../src/moteur/inspecter.mjs'
import { ecrireEps } from '../src/moteur/ecrire-eps.mjs'
import { visiterPage } from '../src/commun/modele.mjs'
import { boiteSubs } from '../src/commun/geo.mjs'
import { docEssai } from './essai.mjs'
profilParDefaut(); poserTables(calculerTables())

const eps = (corps, b = '0 0 100 100') => new Uint8Array(Buffer.concat([Buffer.from(`%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: ${b}\n%%EndComments\n`), Buffer.isBuffer(corps) ? corps : Buffer.from(corps, 'latin1'), Buffer.from('\nshowpage\n')]))
const lire = (c, b) => { const r = postscriptEnPdf(eps(c, b), { duree: 4000 }), d = importerPage(r.pdf, 0), n = []; visiterPage(d.doc.pages[0], x => n.push(x)); return { ...r, d, n, page: d.doc.pages[0], ch: n.filter(x => x.type === 'chemin') } }
const pix = (pdf, x, y) => { const p = ouvrirPdf(pdf).loadPage(0).toPixmap(mupdf.Matrix.identity, RVB, false), k = y * p.getStride() + x * 3; return [...p.getPixels().slice(k, k + 3)] }
const pres = (a, b, t = 12) => assert.ok(a.every((v, i) => Math.abs(v - b[i]) <= t), `${a} au lieu de ${b}`)

test('tracés, couleurs, contour et format', () => {
  const r = lire('0 1 1 0 setcmykcolor 10 10 30 20 rectfill 1 0 0 setrgbcolor 3 setlinewidth [6 2] 0 setdash newpath 50 50 20 0 360 arc closepath gsave 0.5 setgray fill grestore stroke', '0 0 200 100')
  assert.deepEqual([r.page.largeur, r.page.hauteur], [200, 100]); assert.equal(r.ch.length, 2)
  assert.deepEqual(r.ch[0].fond, { t: 'cmjn', v: [0, 1, 1, 0] }); assert.deepEqual(boiteSubs(r.ch[0].subs).map(Math.round), [10, 70, 40, 90])
  assert.equal(r.ch[1].ep, 3); assert.equal(r.ch[1].contour.t, 'rvb'); assert.deepEqual(r.ch[1].tirets, [6, 2]); assert.deepEqual(r.avis, [])
})
test('Pantone : Separation, DeviceN à une encre, ancienne convention Adobe', () => {
  const r = lire(`[/Separation (PANTONE 186 C) /DeviceCMYK {dup 0 mul exch dup 1 mul exch dup .76 mul exch .04 mul}] setcolorspace .5 setcolor 0 0 9 9 rectfill
[/DeviceN [/Cyan /Magenta /Yellow /Black (PANTONE 300 C)] /DeviceCMYK {5 {pop} repeat 1 .44 0 0}] setcolorspace 0 0 0 0 1 setcolor 20 0 9 9 rectfill
1 0 0 0 0 setcolor 40 0 9 9 rectfill 0 .79 .91 0 (TCL RED) findcmykcustomcolor 1 setcustomcolor 60 0 9 9 rectfill`)
  assert.deepEqual(r.ch.map(c => c.fond.nom), ['PANTONE 186 C', 'PANTONE 300 C', undefined, 'TCL RED']); assert.equal(r.ch[0].fond.teinte, 0.5); pres(r.ch[0].fond.alt, [0, 1, 0.76, 0.04], 0.02); assert.deepEqual(r.ch[2].fond, { t: 'cmjn', v: [1, 0, 0, 0] })
})
test('masques, transformations, motif et formulaire', () => {
  const r = lire(`gsave 50 50 30 0 360 arc clip newpath 0 0 1 setrgbcolor 0 0 100 100 rectfill grestore
<</PatternType 1/PaintType 1/TilingType 1/BBox[0 0 10 10]/XStep 10/YStep 10/PaintProc{pop 1 0 0 setrgbcolor 0 0 5 5 rectfill}>> matrix makepattern setpattern 0 0 20 20 rectfill
2 dict begin /FormType 1 def currentdict end pop`)
  assert.ok(r.n.some(x => x.type === 'groupe' && x.clip)); pres(pix(r.pdf, 50, 50), [0, 0, 255], 60); pres(pix(r.pdf, 5, 5), [255, 255, 255]); pres(pix(r.pdf, 2, 97), [255, 0, 0], 60); pres(pix(r.pdf, 8, 92), [255, 255, 255])
})
test('nos propres EPS se rouvrent à l\'identique', () => {
  const { page, images } = docEssai(), e = ecrireEps({ page, images }), r = postscriptEnPdf(new Uint8Array(e.octets)), i = inspecter(r.pdf)
  assert.ok(i.encres.includes('PANTONE 185 C') && i.encres.includes('CutContour')); assert.ok(Math.abs(i.pages[0].fini[0] - 106) < 0.2)
})
test('images : hexadécimal, ASCII85 + Flate, JPEG, masque, colorimage', async () => {
  const z = zlib.deflateSync(Buffer.from([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 0])).toString('hex')
  const p = new mupdf.Pixmap(RVB, [0, 0, 16, 16], false); p.clear(255); const o = p.getPixels(); for (let i = 0; i < o.length; i += 3) { o[i] = 200; o[i + 1] = 30; o[i + 2] = 30 }
  const j = Buffer.from(p.asJPEG(95, false))
  const c = Buffer.concat([Buffer.from(`gsave 20 20 scale 2 2 8 [2 0 0 -2 0 2] {currentfile 2 string readhexstring pop} image\n00ff ff00\ngrestore
gsave 30 0 translate 20 20 scale /DeviceRGB setcolorspace <</ImageType 1/Width 2/Height 2/BitsPerComponent 8/Decode[0 1 0 1 0 1]/ImageMatrix[2 0 0 -2 0 2]/DataSource currentfile /ASCIIHexDecode filter /FlateDecode filter>> image\n${z}>
grestore gsave 60 0 translate 20 20 scale 2 2 8 [2 0 0 -2 0 2] currentfile /ASCIIHexDecode filter false 3 colorimage\nff0000 ff0000 0000ff 0000ff>
grestore gsave 0 60 translate 20 20 scale 0 1 0 setrgbcolor 8 8 true [8 0 0 -8 0 8] {<F0F0F0F0F0F0F0F0>} imagemask grestore
gsave 60 60 translate 20 20 scale /DeviceRGB setcolorspace <</ImageType 1/Width 16/Height 16/BitsPerComponent 8/Decode[0 1 0 1 0 1]/ImageMatrix[16 0 0 -16 0 16]/DataSource currentfile /DCTDecode filter>> image\n`), j, Buffer.from('\ngrestore 0 0 0 setrgbcolor 90 0 10 10 rectfill')])
  const r = postscriptEnPdf(eps(c)); const v = (x, y) => pix(r.pdf, x, y)
  pres(v(5, 85), [0, 0, 0], 40); pres(v(15, 85), [255, 255, 255]); pres(v(35, 85), [255, 0, 0], 60); pres(v(45, 85), [0, 255, 0], 60); pres(v(35, 95), [0, 0, 255], 60)
  pres(v(70, 95), [0, 0, 255], 60); pres(v(5, 30), [0, 255, 0], 60); pres(v(15, 30), [255, 255, 255]); pres(v(70, 30), [200, 30, 30], 20); pres(v(95, 95), [0, 0, 0], 40)
})
test('dégradé avec son masque', () => { const r = lire('0 0 50 50 rectclip <</ShadingType 2/ColorSpace/DeviceRGB/Coords[0 0 100 0]/Extend[true true]/Function<</FunctionType 2/Domain[0 1]/C0[1 0 0]/C1[0 0 1]/N 1>>>> shfill'); assert.equal(r.n.filter(x => x.type === 'image').length, 1); pres(pix(r.pdf, 90, 10), [255, 255, 255]); assert.ok(pix(r.pdf, 3, 90)[0] > 200) })

const chiffrer = (b, r) => Buffer.from(b.map(v => { const c = v ^ (r >> 8); r = ((c + r) * 52845 + 22719) & 0xffff; return c }))
test('polices : Type 1 chiffrée, TrueType, Type 3, absente', () => {
  const n = v => v >= -107 && v <= 107 ? [v + 139] : [255, v >> 24 & 255, v >> 16 & 255, v >> 8 & 255, v & 255]
  // un carré de 500 : hsbw, rmoveto, 3 lignes, fermeture
  const l = chiffrer([0, 0, 0, 0, ...n(0), ...n(600), 13, ...n(50), ...n(0), 21, ...n(500), 6, ...n(500), 7, ...n(-500), 6, 9, 14], 4330)
  const prive = Buffer.concat([Buffer.from('0000dup /Private 5 dict dup begin /RD{string currentfile exch readstring pop}executeonly def /ND{noaccess def}executeonly def /lenIV 4 def end put dup /CharStrings 2 dict dup begin\n/A ' + l.length + ' RD '), l, Buffer.from(' ND end readonly put dup/FontName get exch definefont pop mark currentfile closefile\n')])
  const t1 = Buffer.concat([Buffer.from('12 dict begin /FontType 1 def /FontName /Carre def /FontMatrix[.001 0 0 .001 0 0]def /Encoding StandardEncoding def /FontBBox{0 0 600 600}def currentdict end /RD{string currentfile exch readstring pop}def /ND{def}def currentfile eexec\n'), Buffer.from(chiffrer([...prive], 55665).toString('hex')), Buffer.from('\n' + '0'.repeat(64) + '\ncleartomark /Carre findfont 20 scalefont setfont 0 0 moveto (AA) show')])
  const a = lire(t1); assert.equal(a.ch.length, 1); assert.deepEqual(boiteSubs(a.ch[0].subs).map(Math.round), [1, 90, 23, 100]); assert.deepEqual(a.avis, [])
  const t3 = lire('8 dict dup begin /FontType 3 def /FontMatrix[.01 0 0 .01 0 0]def /FontBBox[0 0 100 100]def /Encoding 256 array def 0 1 255{Encoding exch /.notdef put}for Encoding 65 /k put /BuildChar{pop pop 100 0 0 0 100 100 setcachedevice 0 0 50 50 rectfill}def end /K exch definefont 20 scalefont setfont 1 0 0 setrgbcolor 10 10 moveto (AA) show')
  assert.equal(t3.ch.length, 2); assert.equal(t3.ch[1].fond.t, 'rvb')
  const abs = lire('/Bidon findfont 20 scalefont setfont 10 10 moveto (Bon) show'); assert.equal(abs.ch.length, 1); { const b = boiteSubs(abs.ch[0].subs); assert.ok(b[3] > 89 && b[3] < 91 && b[1] > 70, b.join()) } assert.match(abs.avis.join(), /« Bidon » n'est pas dans l'EPS/)
  const ttf = fs.readdirSync(new URL('../src/ressources/', import.meta.url)).find(f => f.endsWith('.ttf'))
  if (ttf) {
    const o = fs.readFileSync(new URL('../src/ressources/' + ttf, import.meta.url)), g = new mupdf.Font('x', o).encodeCharacter(66), h = []; for (let i = 0; i < o.length; i += 32000) h.push('<' + o.subarray(i, i + 32000).toString('hex') + '>')
    const r = lire(`11 dict begin /FontType 42 def /PaintType 0 def /FontName /T def /FontMatrix[1 0 0 1 0 0]def /FontBBox[0 0 1 1]def /Encoding StandardEncoding def /CharStrings<</.notdef 0/B ${g}>>def /sfnts[${h.join('\n')}]def currentdict end /T exch definefont 50 scalefont setfont 10 10 moveto (B) show`)
    const b = boiteSubs(r.ch[0].subs); assert.ok(b[3] > 89 && b[3] < 91 && b[1] < 62, b.join())
  }
})
test('EPS Windows avec aperçu, format en fin de fichier, vieux AI', () => {
  const ps = Buffer.from('%!PS-Adobe-3.0 EPSF-3.0\r\n%%BoundingBox: (atend)\r\n%%EndComments\r\n0 0 30 20 rectfill showpage\r\n%%Trailer\r\n%%BoundingBox: 0 0 30 20\r\n'), t = Buffer.alloc(30); t.writeUInt32BE(0xc5d0d3c6, 0); t.writeUInt32LE(40, 4); t.writeUInt32LE(ps.length, 8)
  const r = importerPage(postscriptEnPdf(new Uint8Array(Buffer.concat([t, Buffer.alloc(10, 7), ps, Buffer.from('II*\0apercu')]))).pdf, 0); assert.deepEqual([r.doc.pages[0].largeur, r.doc.pages[0].hauteur], [30, 20])
  const sans = postscriptEnPdf(new Uint8Array(Buffer.from('%!PS\n10 20 30 40 rectfill showpage'))); assert.deepEqual(importerPage(sans.pdf, 0).doc.pages[0].largeur, 30)
})
test('un programme PostScript ne sort pas de sa boîte', () => {
  for (const c of ['(/etc/hosts)(r)file', '(%pipe%id)(r)file', '(/tmp/x)(w)file', '(/etc/hosts)run', '(/tmp/x)deletefile', '(a)(b)renamefile', '(*){pop}10 string filenameforall']) {
    const r = lire(`{${c}} stopped {1 0 0 setrgbcolor} {0 1 0 setrgbcolor} ifelse 0 0 9 9 rectfill`); assert.deepEqual(r.ch[0].fond.v, [1, 0, 0], c)
    assert.throws(() => postscriptEnPdf(eps(c + ' 0 0 9 9 rectfill')), /plutôt qu'un logo faux/)
  }
})
test('fichiers piégés : boucles, mémoire, récursion, contenu non géré', () => {
  const t = Date.now()
  assert.throws(() => postscriptEnPdf(eps('{} loop'), { duree: 500 }), /trop de calcul/); assert.throws(() => postscriptEnPdf(eps('{{} loop} stopped pop {} loop'), { duree: 500 }), /trop de calcul/)
  assert.throws(() => postscriptEnPdf(eps('2000000000 string')), /mémoire/); assert.throws(() => postscriptEnPdf(eps('{200000000 string} loop')), /mémoire/); assert.throws(() => postscriptEnPdf(eps('/a{a}def a')), /EPS/); assert.throws(() => postscriptEnPdf(eps('{1} loop')), /EPS/)
  assert.throws(() => postscriptEnPdf(eps('0 0 moveto 9 9 lineto {strokepath} stopped fill')), /ne sait pas lire/); assert.throws(() => postscriptEnPdf(eps('')), /aucun dessin/); assert.throws(() => postscriptEnPdf(new Uint8Array([1, 2, 3])), /pas un EPS/); assert.throws(() => postscriptEnPdf(eps('0 0 9 9 rectfill inconnu')), /plutôt qu'un logo faux/)
  assert.throws(() => postscriptEnPdf(eps(Buffer.concat([Buffer.from('/s 9 string def currentfile /FlateDecode filter s readstring\n'), zlib.deflateSync(Buffer.alloc(3e8))]))), /grandes/)
  assert.ok(Date.now() - t < 20000)
  // une suite d'octets au hasard ne fait jamais tomber le lecteur
  let h = 7; const base = eps('gsave 10 10 translate 0 0 9 9 rectfill grestore /x 5 def x 3 mul 4 moveto 8 8 lineto stroke (abc) length 0 get [1 2] aload')
  for (let k = 0; k < 400; k++) { const o = base.slice(); for (let q = 0; q < 6; q++) { h = h * 16807 % 2147483647; o[70 + h % (o.length - 70)] = h >> 8 & 255 } try { postscriptEnPdf(o, { duree: 300 }) } catch (e) { assert.match(e.message, /EPS/, e.stack) } }
})

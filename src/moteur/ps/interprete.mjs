// Interpréteur PostScript limité au dessin : ni fichiers, ni réseau, ni impression.
// Un EPS est un programme. Celui-ci ne peut que calculer et dessiner, dans des limites de temps et de mémoire.
import { Flux, Filtre, Eexec, PsErreur, NonGere, PLAFOND, ascii85, asciiHexa, longueurs, lzw, flate, jpegBrut, sousFichier, predicteur } from './flux.mjs'
import { STANDARD, LATIN1 } from './lettres.mjs'

export class Nom { constructor (s, x) { this.s = s; this.x = x } }
export class Chaine { constructor (b, x = false) { this.b = b; this.x = x } get s () { return latin(this.b) } }
export class Tableau { constructor (a, x = false, o = 0, n = a.length) { this.a = a; this.x = x; this.o = o; this.n = n } liste () { return this.a.slice(this.o, this.o + this.n) } lire (i) { return this.a[this.o + i] } }
export class Dico { constructor (m = new Map(), max = 0) { this.m = m; this.max = max } get (k) { return this.m.get(k) } }
export class Op { constructor (nom, f) { this.nom = nom; this.f = f } }
export const MARQUE = { marque: true }
class Sortie extends Error {}
class Arret extends Error {}
class Fin extends Error {}
export const latin = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return s }
export const octets = s => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b }
export const vrai = b => typeof b === 'number'
const lit = s => new Nom(s, false)
const BL = new Uint8Array(256), SP = new Uint8Array(256)
for (const c of [0, 9, 10, 12, 13, 32]) BL[c] = 1
for (const c of '()<>[]{}/%') SP[c.charCodeAt(0)] = 1
const ENTIER = /^[+-]?\d+$/, REEL = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/, BASE = /^(\d{1,2})#([0-9a-zA-Z]+)$/
export function nombre (s) {
  if (ENTIER.test(s) || REEL.test(s)) return Number(s)
  const m = BASE.exec(s)
  if (m && +m[1] >= 2 && +m[1] <= 36) { const v = parseInt(m[2], +m[1]); if (!Number.isNaN(v)) return v > 0x7fffffff ? v | 0 : v }
  return null
}
export const FINI = Symbol('fini')

export class Interprete {
  constructor ({ duree = 60000 } = {}) {
    this.P = []; this.sp = 0; this.E = []; this.prof = 0; this.pas = 0; this.memoire = 0
    this.finTemps = Date.now() + duree
    this.sys = new Dico(); this.user = new Dico(); this.global = new Dico(); this.polices = new Dico(); this.erreurs = new Dico(); this.derniere = new Dico(new Map([['newerror', false]])); this.ressources = new Map()
    this.D = [this.sys, this.global, this.user]
    this.paquet = false; this.hasard = 1; this.avis = new Set(); this.vmGlobal = false
    langage(this)
  }

  // ---- pile ----
  mettre (v) { if (this.sp > 200000) throw new PsErreur('stackoverflow'); this.P[this.sp++] = v }
  oter () { if (!this.sp) throw new PsErreur('stackunderflow'); return this.P[--this.sp] }
  num () { const v = this.oter(); if (typeof v !== 'number') throw new PsErreur('typecheck'); return v }
  ent () { const v = this.num(); if (!Number.isInteger(v)) throw new PsErreur('typecheck'); return v }
  boo () { const v = this.oter(); if (typeof v !== 'boolean') throw new PsErreur('typecheck'); return v }
  de (C) { const v = this.oter(); if (!(v instanceof C)) throw new PsErreur('typecheck'); return v }
  proc () { const v = this.oter(); if (!(v instanceof Tableau || v instanceof Op || v instanceof Nom)) throw new PsErreur('typecheck'); return v }
  cle (v) { if (v instanceof Nom) return v.s; if (v instanceof Chaine) return v.s; if (v === null || v === undefined) throw new PsErreur('typecheck'); return typeof v === 'string' ? v : v }
  deCle (k) { return typeof k === 'string' ? lit(k) : k }
  reserver (n) { this.memoire += n; if (n > PLAFOND || this.memoire > 1.5e9) throw new NonGere('il demande trop de mémoire') }
  matrice (v = this.oter()) { if (!(v instanceof Tableau)) throw new PsErreur('typecheck'); const l = v.liste(); if (l.length !== 6 || !l.every(vrai)) throw new PsErreur(l.length === 6 ? 'typecheck' : 'rangecheck'); return l }

  // ---- lecture des mots ----
  jeton (f, prof = 0) {
    f.pret()
    const o = f.o, n = o.length
    let i = f.i
    while (true) {
      while (i < n && BL[o[i]]) i++
      if (i < n && o[i] === 37) { while (i < n && o[i] !== 10 && o[i] !== 13) i++; continue }
      break
    }
    if (i >= n) { f.i = n; return FINI }
    const c = o[i]
    if (c === 40) { // chaîne
      const r = []
      let p = 1; i++
      while (i < n) {
        let v = o[i++]
        if (v === 40) p++
        else if (v === 41) { if (--p === 0) break } else if (v === 13) { if (o[i] === 10) i++; v = 10 } else if (v === 92) {
          v = o[i++]
          if (v === 110) v = 10; else if (v === 114) v = 13; else if (v === 116) v = 9; else if (v === 98) v = 8; else if (v === 102) v = 12
          else if (v === 13) { if (o[i] === 10) i++; continue } else if (v === 10) continue
          else if (v >= 48 && v < 56) { v -= 48; for (let k = 0; k < 2 && o[i] >= 48 && o[i] < 56; k++) v = v * 8 + o[i++] - 48; v &= 255 }
        }
        r.push(v)
      }
      f.i = i
      if (p) throw new PsErreur('syntaxerror')
      return new Chaine(Uint8Array.from(r))
    }
    if (c === 123) {
      if (prof > 200) throw new PsErreur('limitcheck')
      f.i = i + 1
      const r = []
      while (true) { const t = this.jeton(f, prof + 1); if (t === FINI) throw new PsErreur('syntaxerror'); if (t === FERME) return new Tableau(r, true); r.push(t) }
    }
    if (c === 125) { f.i = i + 1; if (!prof) throw new PsErreur('syntaxerror'); return FERME }
    if (c === 91 || c === 93) { f.i = i + 1; return new Nom(c === 91 ? '[' : ']', true) }
    if (c === 60) {
      if (o[i + 1] === 60) { f.i = i + 2; return new Nom('<<', true) }
      f.i = i + 1
      if (o[i + 1] === 126) { f.i = i; return new Chaine(ascii85(f).slice()) }
      return new Chaine(asciiHexa(f).slice())
    }
    if (c === 62) { if (o[i + 1] === 62) { f.i = i + 2; return new Nom('>>', true) } f.i = i + 1; throw new PsErreur('syntaxerror') }
    if (c === 41) { f.i = i + 1; throw new PsErreur('syntaxerror') }
    let genre = 0
    if (c === 47) { genre = 1; i++; if (o[i] === 47) { genre = 2; i++ } }
    else if (c >= 128 && c <= 159) throw new NonGere('il utilise un codage binaire rare')
    const d = i
    while (i < n && !BL[o[i]] && !SP[o[i]]) i++
    const s = latin(o.subarray(d, i))
    if (i < n && BL[o[i]]) { if (o[i] === 13 && o[i + 1] === 10) i++; i++ } // un seul blanc : les données peuvent suivre
    f.i = i
    if (genre === 1) return lit(s)
    if (genre === 2) return this.chercher(s)
    const v = nombre(s)
    return v === null ? new Nom(s, true) : v
  }

  // ---- exécution ----
  chercher (s) { const D = this.D; for (let i = D.length - 1; i >= 0; i--) { const v = D[i].m.get(s); if (v !== undefined) return v } throw new PsErreur('undefined', s) }
  battre () { if ((++this.pas & 16383) === 0 && Date.now() > this.finTemps) throw new NonGere('son dessin demande trop de calcul') }
  op (o) {
    const sp = this.sp
    try { o.f(this) } catch (e) {
      if (e instanceof PsErreur && !e.vu) { e.vu = true; e.op = o.nom; this.sp = sp }
      throw e
    }
  }
  // Exécute une valeur trouvée sous un nom, ou donnée à « exec »
  exec (v) {
    this.battre()
    if (v instanceof Op) return this.op(v)
    if (v instanceof Tableau && v.x) return this.corps(v)
    if (v instanceof Nom && v.x) return this.exec(this.chercher(v.s))
    if (v instanceof Chaine && v.x) return this.fichier(new Flux(v.b))
    if (v instanceof Flux && v.x) return this.fichier(v)
    this.mettre(v)
  }
  corps (t) {
    if (++this.prof > 700) { this.prof--; throw new PsErreur('execstackoverflow') }
    try {
      const { a, o, n } = t
      for (let i = 0; i < n; i++) { const v = a[o + i]; if (v instanceof Nom && v.x) this.exec(this.chercher(v.s)); else if (v instanceof Op) this.exec(v); else this.mettre(v) }
    } finally { this.prof-- }
  }
  fichier (f) {
    if (++this.prof > 700) { this.prof--; throw new PsErreur('execstackoverflow') }
    this.E.push(f)
    try {
      while (!f.ferme) {
        const t = this.jeton(f)
        if (t === FINI) break
        this.battre()
        if (t instanceof Nom && t.x) this.exec(this.chercher(t.s)); else if (t instanceof Op) this.exec(t); else this.mettre(t)
      }
    } finally { this.E.pop(); this.prof-- }
  }
  lancer (o) { const f = new Flux(o); f.x = true; this.base = f; try { this.fichier(f) } catch (e) { if (!(e instanceof Fin || e instanceof Sortie || e instanceof Arret)) throw e; if (e instanceof Arret && e.cause) throw e.cause } }
  boucle (f) { try { f() } catch (e) { if (!(e instanceof Sortie)) throw e } }
  // Appelle une procédure avec des nombres et rend ses n résultats
  appeler (proc, args, n) { for (const a of args) this.mettre(a); this.exec(proc instanceof Tableau && !proc.x ? new Tableau(proc.a, true, proc.o, proc.n) : proc); const r = Array(n); while (n--) r[n] = this.num(); return r }
  avecDico (d, f) { const n = this.D.length; this.D.push(d); try { return f() } finally { this.D.length = Math.min(this.D.length, n) } }
}
const FERME = Symbol('}')

export function type (v) {
  if (typeof v === 'number') return Number.isInteger(v) ? 'integertype' : 'realtype'
  if (typeof v === 'boolean') return 'booleantype'
  if (v === null || v === undefined) return 'nulltype'
  if (v === MARQUE) return 'marktype'
  if (v instanceof Nom) return 'nametype'
  if (v instanceof Chaine) return 'stringtype'
  if (v instanceof Tableau) return 'arraytype'
  if (v instanceof Dico) return 'dicttype'
  if (v instanceof Op) return 'operatortype'
  if (v instanceof Flux) return 'filetype'
  return v.type || 'fonttype'
}
const egal = (a, b) => {
  if (a instanceof Nom || a instanceof Chaine) return (b instanceof Nom || b instanceof Chaine) && a.s === b.s
  if (a instanceof Tableau) return b instanceof Tableau && a.a === b.a && a.o === b.o && a.n === b.n
  return a === b
}
export const enTexte = v => typeof v === 'number' || typeof v === 'boolean' ? String(v) : v instanceof Nom || v instanceof Chaine ? v.s : v instanceof Op ? v.nom : '--nostringval--'

export function ouvrirFiltre (I, nom, src, d) {
  const g = k => d?.get(k)
  const pred = o => predicteur(o, { p: g('Predictor') ?? 1, cols: g('Columns') ?? 1, coul: g('Colors') ?? 1, bits: g('BitsPerComponent') ?? 8 })
  const F = { ASCII85Decode: ascii85, ASCIIHexDecode: asciiHexa, RunLengthDecode: longueurs, FlateDecode: s => pred(flate(s)), LZWDecode: s => pred(lzw(g('EarlyChange') ?? 1)(s)) }[nom]
  if (F) return new Filtre(src, s => { const o = F(s); I.reserver(o.length); return o })
  if (nom === 'DCTDecode') { const f = new Filtre(src, s => I.decoderJpeg(jpegBrut(s))); f.jpeg = () => { if (!f.decoder) return null; f.decoder = null; src.pret(); return jpegBrut(src) }; return f }
  if (nom.endsWith('Encode') || nom === 'NullEncode') throw new PsErreur('undefined', nom)
  throw new NonGere('une image est codée d\'une façon rare (' + nom + ')')
}

function langage (I) {
  const def = (noms, f) => { for (const n of noms.split(' ')) I.sys.m.set(n, new Op(n, f)) }
  const val = (n, v) => I.sys.m.set(n, v)
  const rien = noms => def(noms, () => {})
  const jeter = (n, noms) => def(noms, i => { if (i.sp < n) throw new PsErreur('stackunderflow'); i.sp -= n })
  val('true', true); val('false', false); val('null', null)
  val('systemdict', I.sys); val('userdict', I.user); val('globaldict', I.global); val('shareddict', I.global); val('errordict', I.erreurs); val('$error', I.derniere)
  val('statusdict', new Dico()); val('serverdict', new Dico()); val('FontDirectory', I.polices); val('GlobalFontDirectory', I.polices); val('SharedFontDirectory', I.polices)
  const enc = l => new Tableau(l.map(lit)); val('StandardEncoding', enc(STANDARD)); val('ISOLatin1Encoding', enc(LATIN1))
  for (const e of 'dictfull dictstackoverflow dictstackunderflow execstackoverflow interrupt invalidaccess invalidexit invalidfileaccess invalidfont invalidrestore ioerror limitcheck nocurrentpoint rangecheck stackoverflow stackunderflow syntaxerror timeout typecheck undefined undefinedfilename undefinedresource undefinedresult unmatchedmark unregistered VMerror handleerror'.split(' ')) I.erreurs.m.set(e, new Op(e, i => { if (e !== 'handleerror') throw new Arret() }))

  // pile
  def('pop', i => { i.oter() })
  def('dup', i => { const v = i.oter(); i.sp++; i.mettre(v) })
  def('exch', i => { const b = i.oter(), a = i.oter(); i.mettre(b); i.mettre(a) })
  def('clear', i => { i.sp = 0 }); def('count', i => i.mettre(i.sp)); def('mark [ <<', i => i.mettre(MARQUE))
  const marque = i => { for (let k = i.sp - 1; k >= 0; k--) if (i.P[k] === MARQUE) return k; throw new PsErreur('unmatchedmark') }
  def('cleartomark', i => { i.sp = marque(i) }); def('counttomark', i => i.mettre(i.sp - 1 - marque(i)))
  def('index', i => { const n = i.ent(); if (n < 0) throw new PsErreur('rangecheck'); if (n >= i.sp) throw new PsErreur('stackunderflow'); i.mettre(i.P[i.sp - 1 - n]) })
  def('roll', i => {
    const j = i.ent(), n = i.ent()
    if (n < 0) throw new PsErreur('rangecheck'); if (n > i.sp) throw new PsErreur('stackunderflow'); if (!n) return
    const k = ((j % n) + n) % n, d = i.sp - n, t = i.P.slice(d, i.sp)
    for (let q = 0; q < n; q++) i.P[d + (q + k) % n] = t[q]
  })
  def('copy', i => {
    const v = i.oter()
    if (typeof v === 'number') { if (v < 0 || !Number.isInteger(v)) throw new PsErreur('rangecheck'); if (v > i.sp) throw new PsErreur('stackunderflow'); const d = i.sp - v; for (let q = 0; q < v; q++) i.mettre(i.P[d + q]); return }
    const s = i.oter()
    if (v instanceof Dico && s instanceof Dico) { for (const [k, q] of s.m) v.m.set(k, q); i.mettre(v) } else if (v instanceof Tableau && s instanceof Tableau) { if (s.n > v.n) throw new PsErreur('rangecheck'); s.liste().forEach((q, k) => { v.a[v.o + k] = q }); i.mettre(new Tableau(v.a, v.x, v.o, s.n)) } else if (v instanceof Chaine && s instanceof Chaine) { if (s.b.length > v.b.length) throw new PsErreur('rangecheck'); v.b.set(s.b); i.mettre(new Chaine(v.b.subarray(0, s.b.length), v.x)) } else if (typeof v === 'object' && v?.graph && s?.graph) { v.graph = s.graph; i.mettre(v) } else throw new PsErreur('typecheck')
  })

  // calcul
  const deux = (n, f) => def(n, i => { const b = i.num(), a = i.num(), r = f(a, b); if (!Number.isFinite(r)) throw new PsErreur('undefinedresult'); i.mettre(r) })
  const un = (n, f) => def(n, i => { const r = f(i.num()); if (!Number.isFinite(r)) throw new PsErreur('rangecheck'); i.mettre(r) })
  deux('add', (a, b) => a + b); deux('sub', (a, b) => a - b); deux('mul', (a, b) => a * b); deux('div', (a, b) => a / b)
  deux('idiv', (a, b) => Math.trunc(Math.trunc(a) / Math.trunc(b))); deux('mod', (a, b) => a % b); deux('exp', (a, b) => a ** b)
  deux('atan', (a, b) => { if (!a && !b) return NaN; const r = Math.atan2(a, b) * 180 / Math.PI; return r < 0 ? r + 360 : r })
  deux('max', Math.max); deux('min', Math.min)
  un('neg', a => -a || 0); un('abs', Math.abs); un('ceiling', a => Math.ceil(a) || 0); un('floor', Math.floor); un('round', a => Math.floor(a + 0.5)); un('truncate', a => Math.trunc(a) || 0); un('sqrt', Math.sqrt); un('ln', Math.log); un('log', Math.log10)
  const quart = (f, d) => a => { const q = (((a + d) % 360) + 360) % 360; return q === 0 || q === 180 ? 0 : q === 90 ? 1 : q === 270 ? -1 : f(a * Math.PI / 180) }
  un('sin', quart(Math.sin, 0)); un('cos', quart(Math.cos, 90))
  def('rand', i => { i.hasard = i.hasard * 16807 % 2147483647; i.mettre(i.hasard) }); def('srand', i => { i.hasard = Math.abs(i.ent()) % 2147483646 + 1 }); def('rrand', i => i.mettre(i.hasard))
  const bits = (n, fb, fn) => def(n, i => { const b = i.oter(), a = i.oter(); if (typeof a === 'boolean' && typeof b === 'boolean') i.mettre(fb(a, b)); else if (Number.isInteger(a) && Number.isInteger(b)) i.mettre(fn(a, b)); else throw new PsErreur('typecheck') })
  bits('and', (a, b) => a && b, (a, b) => a & b); bits('or', (a, b) => a || b, (a, b) => a | b); bits('xor', (a, b) => a !== b, (a, b) => a ^ b)
  def('not', i => { const a = i.oter(); if (typeof a === 'boolean') i.mettre(!a); else if (Number.isInteger(a)) i.mettre(~a); else throw new PsErreur('typecheck') })
  def('bitshift', i => { const s = i.ent(), a = i.ent(); i.mettre(Math.abs(s) > 31 ? 0 : s >= 0 ? a << s : a >>> -s) })
  def('eq', i => { const b = i.oter(); i.mettre(egal(i.oter(), b)) }); def('ne', i => { const b = i.oter(); i.mettre(!egal(i.oter(), b)) })
  const ordre = (n, f) => def(n, i => { let b = i.oter(), a = i.oter(); if (a instanceof Chaine && b instanceof Chaine) { a = a.s; b = b.s } else if (!vrai(a) || !vrai(b)) throw new PsErreur('typecheck'); i.mettre(f(a, b)) })
  ordre('gt', (a, b) => a > b); ordre('ge', (a, b) => a >= b); ordre('lt', (a, b) => a < b); ordre('le', (a, b) => a <= b)

  // déroulement
  def('exec', i => i.exec(i.oter()))
  def('if', i => { const p = i.proc(); if (i.boo()) i.exec(p) })
  def('ifelse', i => { const b = i.proc(), a = i.proc(); i.exec(i.boo() ? a : b) })
  def('for', i => { const p = i.proc(), f = i.num(), s = i.num(), d = i.num(); i.boucle(() => { for (let v = d; s >= 0 ? v <= f : v >= f; v += s) { i.battre(); i.mettre(v); i.exec(p) } }) })
  def('repeat', i => { const p = i.proc(), n = i.ent(); if (n < 0) throw new PsErreur('rangecheck'); i.boucle(() => { for (let k = 0; k < n; k++) { i.battre(); i.exec(p) } }) })
  def('loop', i => { const p = i.proc(); i.boucle(() => { while (true) { i.battre(); i.exec(p) } }) })
  def('exit', () => { throw new Sortie() }); def('stop', () => { throw new Arret() }); def('quit', () => { throw new Fin() })
  def('stopped', i => {
    const v = i.oter(), nd = i.prof, ne = i.E.length
    try { i.exec(v) } catch (e) {
      if (!(e instanceof PsErreur || e instanceof Arret)) throw e
      i.prof = nd; i.E.length = ne
      if (e instanceof PsErreur) { i.derniere.m.set('newerror', true); i.derniere.m.set('errorname', lit(e.nom)); i.derniere.m.set('command', lit(e.op || '')) }
      return i.mettre(true)
    }
    i.mettre(false)
  })
  def('forall', i => {
    const p = i.proc(), v = i.oter()
    const tour = f => i.boucle(f)
    if (v instanceof Dico) { const l = [...v.m]; tour(() => { for (const [k, q] of l) { i.battre(); i.mettre(i.deCle(k)); i.mettre(q); i.exec(p) } }) } else if (v instanceof Tableau) tour(() => { for (let k = 0; k < v.n; k++) { i.battre(); i.mettre(v.lire(k)); i.exec(p) } }); else if (v instanceof Chaine) tour(() => { for (let k = 0; k < v.b.length; k++) { i.battre(); i.mettre(v.b[k]); i.exec(p) } }); else throw new PsErreur('typecheck')
  })
  def('countexecstack', i => i.mettre(i.prof)); def('execstack', () => {})

  // types
  def('type', i => i.mettre(new Nom(type(i.oter()), true)))
  const attribut = x => i => { const v = i.oter(); i.mettre(v instanceof Nom ? new Nom(v.s, x) : v instanceof Chaine ? new Chaine(v.b, x) : v instanceof Tableau ? new Tableau(v.a, x, v.o, v.n) : v instanceof Flux ? (v.x = x, v) : v) }
  def('cvx', attribut(true)); def('cvlit', attribut(false)); def('xcheck', i => { const v = i.oter(); i.mettre(v instanceof Op || v?.x === true) })
  rien('readonly executeonly noaccess'); def('rcheck wcheck', i => { i.oter(); i.mettre(true) }); def('gcheck', i => { i.oter(); i.mettre(true) })
  const versNombre = i => { const v = i.oter(); if (vrai(v)) return v; if (v instanceof Chaine) { const n = nombre(v.s.trim()); if (n !== null) return n } throw new PsErreur('typecheck') }
  def('cvi', i => i.mettre(Math.trunc(versNombre(i)) || 0)); def('cvr', i => i.mettre(versNombre(i))); def('cvn', i => { const c = i.de(Chaine); i.mettre(new Nom(c.s, c.x)) })
  const ecrire = (i, c, t) => { const b = octets(t); if (b.length > c.b.length) throw new PsErreur('rangecheck'); c.b.set(b); i.mettre(new Chaine(c.b.subarray(0, b.length))) }
  def('cvs', i => { const c = i.de(Chaine); ecrire(i, c, enTexte(i.oter())) })
  def('cvrs', i => { const c = i.de(Chaine), b = i.ent(), n = i.num(); ecrire(i, c, b === 10 ? String(n) : (Math.trunc(n) >>> 0).toString(b).toUpperCase()) })

  // chaînes, tableaux, dictionnaires
  def('string', i => { const n = i.ent(); if (n < 0) throw new PsErreur('rangecheck'); i.reserver(n); i.mettre(new Chaine(new Uint8Array(n))) })
  def('array', i => { const n = i.ent(); if (n < 0 || n > 5e6) throw new PsErreur('rangecheck'); i.reserver(n * 8); i.mettre(new Tableau(Array(n).fill(null))) })
  def('packedarray', i => { const n = i.ent(); if (n < 0 || n > i.sp) throw new PsErreur('rangecheck'); i.sp -= n; i.mettre(new Tableau(i.P.slice(i.sp, i.sp + n))) })
  def(']', i => { const m = marque(i), l = i.P.slice(m + 1, i.sp); i.reserver(l.length * 8); i.sp = m; i.mettre(new Tableau(l)) })
  def('>>', i => { const m = marque(i), l = i.P.slice(m + 1, i.sp), d = new Map(); if (l.length % 2) throw new PsErreur('rangecheck'); for (let k = 0; k < l.length; k += 2) d.set(i.cle(l[k]), l[k + 1]); i.sp = m; i.mettre(new Dico(d, d.size)) })
  def('dict', i => { const n = i.ent(); if (n < 0) throw new PsErreur('rangecheck'); i.reserver(100); i.mettre(new Dico(new Map(), n)) })
  def('length', i => { const v = i.oter(); if (v instanceof Chaine) i.mettre(v.b.length); else if (v instanceof Tableau) i.mettre(v.n); else if (v instanceof Dico) i.mettre(v.m.size); else if (v instanceof Nom) i.mettre(v.s.length); else throw new PsErreur('typecheck') })
  def('maxlength', i => { const d = i.de(Dico); i.mettre(Math.max(d.max, d.m.size + 1)) })
  def('get', i => {
    const k = i.oter(), v = i.oter()
    if (v instanceof Dico) { const r = v.m.get(i.cle(k)); if (r === undefined) throw new PsErreur('undefined', String(i.cle(k))); return i.mettre(r) }
    if (!Number.isInteger(k)) throw new PsErreur('typecheck')
    if (v instanceof Tableau) { if (k < 0 || k >= v.n) throw new PsErreur('rangecheck'); i.mettre(v.lire(k)) } else if (v instanceof Chaine) { if (k < 0 || k >= v.b.length) throw new PsErreur('rangecheck'); i.mettre(v.b[k]) } else throw new PsErreur('typecheck')
  })
  def('put', i => {
    const q = i.oter(), k = i.oter(), v = i.oter()
    if (v instanceof Dico) { v.m.set(i.cle(k), q); return }
    if (!Number.isInteger(k)) throw new PsErreur('typecheck')
    if (v instanceof Tableau) { if (k < 0 || k >= v.n) throw new PsErreur('rangecheck'); v.a[v.o + k] = q } else if (v instanceof Chaine) { if (k < 0 || k >= v.b.length) throw new PsErreur('rangecheck'); v.b[k] = q } else throw new PsErreur('typecheck')
  })
  def('getinterval', i => { const n = i.ent(), d = i.ent(), v = i.oter(); const l = v instanceof Chaine ? v.b.length : v instanceof Tableau ? v.n : -1; if (l < 0) throw new PsErreur('typecheck'); if (d < 0 || n < 0 || d + n > l) throw new PsErreur('rangecheck'); i.mettre(v instanceof Chaine ? new Chaine(v.b.subarray(d, d + n), v.x) : new Tableau(v.a, v.x, v.o + d, n)) })
  def('putinterval', i => { const s = i.oter(), d = i.ent(), v = i.oter(); if (v instanceof Chaine && s instanceof Chaine) { if (d < 0 || d + s.b.length > v.b.length) throw new PsErreur('rangecheck'); v.b.set(s.b, d) } else if (v instanceof Tableau && s instanceof Tableau) { if (d < 0 || d + s.n > v.n) throw new PsErreur('rangecheck'); s.liste().forEach((q, k) => { v.a[v.o + d + k] = q }) } else throw new PsErreur('typecheck') })
  def('aload', i => { const t = i.de(Tableau); for (const v of t.liste()) i.mettre(v); i.mettre(t) })
  def('astore', i => { const t = i.de(Tableau); if (t.n > i.sp) throw new PsErreur('stackunderflow'); i.sp -= t.n; for (let k = 0; k < t.n; k++) t.a[t.o + k] = i.P[i.sp + k]; i.mettre(t) })
  def('setpacking', i => { i.paquet = i.boo() }); def('currentpacking', i => i.mettre(i.paquet))
  const chercher = (i, debut) => { const m = i.de(Chaine), c = i.de(Chaine), s = c.s, k = debut ? (s.startsWith(m.s) ? 0 : -1) : s.indexOf(m.s), n = m.b.length; if (k < 0) { i.mettre(c); i.mettre(false); return } i.mettre(new Chaine(c.b.subarray(k + n))); i.mettre(new Chaine(c.b.subarray(k, k + n))); if (!debut) i.mettre(new Chaine(c.b.subarray(0, k))); i.mettre(true) }
  def('search', i => chercher(i, false)); def('anchorsearch', i => chercher(i, true))
  def('begin', i => { const d = i.de(Dico); if (i.D.length > 500) throw new PsErreur('dictstackoverflow'); i.D.push(d) })
  def('end', i => { if (i.D.length <= 3) throw new PsErreur('dictstackunderflow'); i.D.pop() })
  def('def', i => { const v = i.oter(), k = i.cle(i.oter()); i.D[i.D.length - 1].m.set(k, v) })
  def('load', i => i.mettre(i.chercher(i.cle(i.oter()))))
  def('store', i => { const v = i.oter(), k = i.cle(i.oter()); for (let q = i.D.length - 1; q >= 0; q--) if (i.D[q].m.has(k)) { i.D[q].m.set(k, v); return } i.D[i.D.length - 1].m.set(k, v) })
  def('known', i => { const k = i.cle(i.oter()); i.mettre(i.de(Dico).m.has(k)) }); def('undef', i => { const k = i.cle(i.oter()); i.de(Dico).m.delete(k) })
  def('where', i => { const k = i.cle(i.oter()); for (let q = i.D.length - 1; q >= 0; q--) if (i.D[q].m.has(k)) { i.mettre(i.D[q]); i.mettre(true); return } i.mettre(false) })
  def('currentdict', i => i.mettre(i.D[i.D.length - 1])); def('countdictstack', i => i.mettre(i.D.length)); def('cleardictstack', i => { i.D.length = 3 })
  def('dictstack', i => { const t = i.de(Tableau); if (t.n < i.D.length) throw new PsErreur('rangecheck'); i.D.forEach((d, k) => { t.a[t.o + k] = d }); i.mettre(new Tableau(t.a, false, t.o, i.D.length)) })
  const lier = (i, t, vus) => { if (vus.has(t.a)) return; vus.add(t.a); for (let k = t.o; k < t.o + t.n; k++) { const v = t.a[k]; if (v instanceof Tableau && v.x) lier(i, v, vus); else if (v instanceof Nom && v.x) { try { const q = i.chercher(v.s); if (q instanceof Op) t.a[k] = q } catch {} } } }
  def('bind', i => { const p = i.oter(); if (p instanceof Tableau) lier(i, p, new Set()); i.mettre(p) })

  // données : seulement celles contenues dans l'EPS
  const refus = () => { throw new PsErreur('invalidfileaccess') }
  def('file', i => { const m = i.de(Chaine).s, n = i.de(Chaine).s; if (n === '%stdin' || n === '%currentfile') return i.mettre(i.base); if (/^%std(out|err)$/.test(n) && m[0] === 'w') return i.mettre(new Flux(new Uint8Array(0))); refus() })
  def('run deletefile renamefile filenameforall', refus)
  def('currentfile', i => i.mettre(i.E[i.E.length - 1] || i.base))
  const source = v => { if (v instanceof Flux) return v; if (v instanceof Chaine) return new Flux(v.b); return null }
  const deProc = (i, p) => { const l = []; let n = 0; while (true) { i.exec(p); const c = i.de(Chaine); if (!c.b.length) break; l.push(c.b.slice()); n += c.b.length; i.reserver(c.b.length) } const o = new Uint8Array(n); n = 0; for (const b of l) { o.set(b, n); n += b.length } return o }
  I.sourceProc = deProc
  def('filter', i => {
    const nom = i.cle(i.oter()); let d = null
    if (nom === 'SubFileDecode') {
      let v = i.oter(), n, f
      if (v instanceof Dico) { d = v; n = d.get('EODCount') ?? 0; f = d.get('EODString') } else { f = v; n = i.ent() }
      let s = i.oter()
      if (s instanceof Dico) s = i.oter()
      s = source(s); if (!s || !(f instanceof Chaine)) throw new PsErreur('typecheck')
      return i.mettre(new Filtre(s, sousFichier(n, f.b.slice())))
    }
    let v = i.oter()
    if (v instanceof Dico) { d = v; v = i.oter() }
    const s = source(v) || (v instanceof Tableau ? new Filtre(new Flux(new Uint8Array(0)), () => deProc(i, v)) : null)
    if (!s) throw new PsErreur('typecheck')
    if (nom === 'ReusableStreamDecode') {
      let f = d?.get('Filter'), p = d?.get('DecodeParms'), q = s
      f = f instanceof Tableau ? f.liste() : f ? [f] : []; p = p instanceof Tableau ? p.liste() : [p]
      f.forEach((x, k) => { q = ouvrirFiltre(i, i.cle(x), q, p[k] instanceof Dico ? p[k] : null) })
      q.pret(); const o = q.o.subarray(q.i).slice(); q.vider(); const r = new Flux(o); r.rejouable = true; return i.mettre(r)
    }
    i.mettre(ouvrirFiltre(i, nom, s, d))
  })
  def('eexec', i => { const v = source(i.oter()); if (!v) throw new PsErreur('typecheck'); const n = i.D.length; i.D.push(i.sys); const f = new Eexec(v); try { i.fichier(f) } finally { if (i.D.length > n && i.D[n] === i.sys) i.D.splice(n, 1) } })
  def('closefile', i => { const f = i.de(Flux); f.fermer() }); def('flushfile', i => i.de(Flux).vider()); def('resetfile', i => { i.oter() })
  def('read', i => { const c = i.de(Flux).lire(); if (c < 0) i.mettre(false); else { i.mettre(c); i.mettre(true) } })
  def('readstring', i => { const c = i.de(Chaine), b = i.de(Flux).lireN(c.b.length); if (b.length === c.b.length) { c.b.set(b); i.mettre(c); i.mettre(true) } else { c.b.set(b); i.mettre(new Chaine(c.b.subarray(0, b.length))); i.mettre(false) } })
  def('readhexstring', i => {
    const c = i.de(Chaine), f = i.de(Flux); let n = 0, h = -1
    while (n < c.b.length) { const o = f.lire(); if (o < 0) break; const v = o >= 48 && o <= 57 ? o - 48 : o >= 65 && o <= 70 ? o - 55 : o >= 97 && o <= 102 ? o - 87 : -1; if (v < 0) continue; if (h < 0) h = v; else { c.b[n++] = h << 4 | v; h = -1 } }
    i.mettre(new Chaine(c.b.subarray(0, n))); i.mettre(n === c.b.length)
  })
  def('readline', i => {
    const c = i.de(Chaine), f = i.de(Flux); let n = 0, fin = false
    while (true) { const o = f.lire(); if (o < 0) break; if (o === 10 || o === 13) { if (o === 13 && f.o[f.i] === 10) f.i++; fin = true; break } if (n >= c.b.length) throw new PsErreur('rangecheck'); c.b[n++] = o }
    i.mettre(new Chaine(c.b.subarray(0, n))); i.mettre(fin)
  })
  def('token', i => {
    const v = i.oter(), f = source(v); if (!f) throw new PsErreur('typecheck')
    const t = i.jeton(f)
    if (t === FINI) return i.mettre(false)
    if (v instanceof Chaine) i.mettre(new Chaine(v.b.subarray(f.i)))
    i.mettre(t); i.mettre(true)
  })
  def('bytesavailable', i => { const f = i.de(Flux); f.pret(); i.mettre(f.ferme ? -1 : f.o.length - f.i) })
  def('status', i => { const v = i.oter(); i.mettre(v instanceof Flux ? !v.ferme : false) })
  def('fileposition', i => { const f = i.de(Flux); f.pret(); i.mettre(f.i) }); def('setfileposition', i => { const p = i.ent(), f = i.de(Flux); f.pret(); if (p < 0 || p > f.o.length) throw new PsErreur('ioerror'); f.i = p })
  jeter(1, 'print = == echo'); def('write', i => { i.sp -= 2 }); def('writestring writehexstring', i => { i.sp -= 2 }); def('printobject', i => { i.sp -= 2 }); def('pstack stack flush', () => {})

  // environnement
  val('languagelevel', 3); val('version', new Chaine(octets('3010'))); val('product', new Chaine(octets('Atelier BAT'))); val('revision', 1); val('serialnumber', 1)
  def('usertime realtime', i => i.mettre(Math.floor(performance.now()))); def('vmstatus', i => { i.mettre(0); i.mettre(i.memoire); i.mettre(PLAFOND) })
  def('setglobal setshared', i => { i.vmGlobal = i.boo() }); def('currentglobal currentshared', i => i.mettre(i.vmGlobal))
  jeter(1, 'vmreclaim setvmthreshold setuserparams setsystemparams setcachelimit setucacheparams setobjectformat exitserver'); jeter(2, 'setdevparams'); def('startjob', i => { i.sp -= 2; i.mettre(false) })
  const vide = n => def(n, i => i.mettre(new Dico(new Map([['MaxPatternCache', 1e6], ['MaxFormCache', 1e6], ['MaxFontCache', 1e6], ['MaxScreenStorage', 1e6], ['MaxDisplayList', 1e6], ['MaxOutlineCache', 1e6], ['MaxUPathCache', 1e6], ['MaxImageBuffer', 1e6], ['MaxFontItem', 12500], ['MinFontCompress', 1250], ['MaxFormItem', 100000], ['MaxPatternItem', 20000], ['MaxLocalVM', PLAFOND], ['VMReclaim', 0], ['VMThreshold', 1e6], ['MaxOpStack', 200000], ['MaxDictStack', 500], ['MaxExecStack', 700]]))))
  vide('currentuserparams'); vide('currentsystemparams'); jeter(1, 'setcacheparams'); def('currentobjectformat', i => i.mettre(0))
  const interne = new Dico(); def('internaldict', i => { if (i.ent() !== 1183615869) throw new PsErreur('invalidaccess'); i.mettre(interne) })
  def('defineuserobject', i => { i.sp -= 2 })

  // ressources
  const R = c => { if (!I.ressources.has(c)) I.ressources.set(c, new Map()); return I.ressources.get(c) }
  for (const [c, l] of Object.entries({ Category: ['Category', 'Font', 'ProcSet', 'Encoding', 'Form', 'Pattern', 'ColorSpace', 'Halftone', 'ColorRendering', 'CIDFont', 'CMap', 'IdiomSet', 'InkParams', 'TrapParams', 'OutputDevice', 'ControlLanguage', 'Localization', 'PDL', 'HWOptions', 'Filter', 'ColorSpaceFamily', 'Emulator', 'IODevice', 'ColorRenderingType', 'FMapType', 'FontType', 'FormType', 'HalftoneType', 'ImageType', 'PatternType', 'ShadingType', 'FunctionType', 'Generic'],
    Filter: ['ASCII85Decode', 'ASCIIHexDecode', 'RunLengthDecode', 'FlateDecode', 'LZWDecode', 'DCTDecode', 'SubFileDecode', 'ReusableStreamDecode'],
    ColorSpaceFamily: ['DeviceGray', 'DeviceRGB', 'DeviceCMYK', 'CIEBasedA', 'CIEBasedABC', 'CIEBasedDEF', 'CIEBasedDEFG', 'Indexed', 'Pattern', 'Separation', 'DeviceN'] })) for (const n of l) R(c).set(n, c === 'Category' ? new Dico(new Map([['Category', lit(n)], ['InstanceType', lit('dicttype')]])) : lit(n))
  for (const [c, l] of Object.entries({ FontType: [1, 2, 3, 42], ShadingType: [1, 2, 3, 4, 5, 6, 7], ImageType: [1, 3, 4], PatternType: [1, 2], FormType: [1], FunctionType: [0, 2, 3], FMapType: [2, 3, 4, 5, 6, 8, 9], HalftoneType: [1, 5] })) for (const n of l) R(c).set(n, n)
  R('Encoding').set('StandardEncoding', I.sys.get('StandardEncoding')); R('Encoding').set('ISOLatin1Encoding', I.sys.get('ISOLatin1Encoding'))
  def('findencoding', i => { const k = i.cle(i.oter()), v = R('Encoding').get(k); if (!v) throw new PsErreur('undefinedresource', k); i.mettre(v) })
  def('defineresource', i => { const c = i.cle(i.oter()), v = i.oter(), k = i.cle(i.oter()); if (c === 'Font') { i.mettre(lit(k)); i.mettre(v); return i.exec(i.sys.get('definefont')) } R(c).set(k, v); i.mettre(v) })
  def('undefineresource', i => { const c = i.cle(i.oter()); R(c).delete(i.cle(i.oter())) })
  def('findresource', i => { const c = i.cle(i.oter()), k = i.cle(i.oter()); if (c === 'Font') { i.mettre(lit(k)); return i.exec(i.sys.get('findfont')) } const v = R(c).get(k); if (v === undefined) throw new PsErreur('undefinedresource', c + ' ' + k); i.mettre(v) })
  def('resourcestatus', i => { const c = i.cle(i.oter()), k = i.cle(i.oter()); if (c === 'Font' ? i.polices.m.has(k) : R(c).has(k)) { i.mettre(0); i.mettre(0); i.mettre(true) } else i.mettre(false) })
  def('resourceforall', i => {
    const c = i.cle(i.oter()), t = i.de(Chaine), p = i.proc(), motif = i.de(Chaine).s, re = new RegExp('^' + motif.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$')
    i.boucle(() => { for (const k of [...(c === 'Font' ? i.polices.m : R(c)).keys()]) { const s = String(k); if (motif.length < 40 && re.test(s)) { const b = octets(s); if (b.length > t.b.length) throw new PsErreur('rangecheck'); t.b.set(b); i.mettre(new Chaine(t.b.subarray(0, b.length))); i.exec(p) } } })
  })
}

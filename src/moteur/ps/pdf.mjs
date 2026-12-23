// Petit PDF en mémoire : ce que l'EPS dessine, prêt pour l'import habituel.
import zlib from 'node:zlib'
export const N = v => { const r = +(+v).toFixed(5); return Number.isFinite(r) ? (Object.is(r, -0) ? '0' : Math.abs(r) < 1e-4 && r !== 0 ? r.toFixed(5) : String(r)) : '0' }
export const nomPdf = s => '/' + [...Buffer.from(s, 'latin1')].map(c => c < 33 || c > 126 || '()<>[]{}/%#'.includes(String.fromCharCode(c)) ? '#' + c.toString(16).padStart(2, '0') : String.fromCharCode(c)).join('')
export class Pdf {
  constructor () { this.objs = [null, null, null]; this.pages = []; this.ress = { ColorSpace: [], Shading: [], XObject: [] } }
  objet (t) { this.objs.push(Buffer.from(t, 'latin1')); return this.objs.length - 1 + ' 0 R' }
  flux (d, o, comprime = true) {
    const z = comprime ? zlib.deflateSync(o, { level: 1 }) : o
    this.objs.push(Buffer.concat([Buffer.from(`<<${d}${comprime ? '/Filter/FlateDecode' : ''}/Length ${z.length}>>stream\n`, 'latin1'), z, Buffer.from('\nendstream')]))
    return this.objs.length - 1 + ' 0 R'
  }
  ressource (genre, ref) { const l = this.ress[genre]; let i = l.indexOf(ref); if (i < 0) i = l.push(ref) - 1; return '/' + genre[0] + i }
  page (contenu, b) { this.pages.push([this.flux('', Buffer.from(contenu.join(''), 'latin1')), b]) }
  octets () {
    const res = this.objet('<<' + Object.entries(this.ress).map(([g, l]) => `/${g}<<${l.map((r, i) => `/${g[0]}${i} ${r}`).join('')}>>`).join('') + '>>')
    const p = this.pages.map(([c, b]) => this.objet(`<</Type/Page/Parent 2 0 R/MediaBox[${b.map(N).join(' ')}]/Contents ${c}/Resources ${res}>>`))
    this.objs[1] = Buffer.from('<</Type/Catalog/Pages 2 0 R>>'); this.objs[2] = Buffer.from(`<</Type/Pages/Count ${p.length}/Kids[${p.join(' ')}]>>`)
    const s = [Buffer.from('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n', 'latin1')], pos = []
    let n = s[0].length
    for (let i = 1; i < this.objs.length; i++) { const b = Buffer.concat([Buffer.from(i + ' 0 obj\n'), this.objs[i], Buffer.from('\nendobj\n')]); pos.push(n); n += b.length; s.push(b) }
    s.push(Buffer.from(`xref\n0 ${pos.length + 1}\n0000000000 65535 f \n${pos.map(v => String(v).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size ${pos.length + 1}/Root 1 0 R>>\nstartxref\n${n}\n%%EOF`))
    return new Uint8Array(Buffer.concat(s))
  }
}

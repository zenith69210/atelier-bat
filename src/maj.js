// Mises à jour : la fiche de version doit être signée par la clé d'Atelier BAT, et chaque fichier correspondre à son empreinte.
const { app, session } = require('electron')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { spawn, execFile } = require('node:child_process')
const CLE = crypto.createPublicKey({ key: Buffer.from('MCowBQYDK2VwAyEA+X6KQXGqMaif5SJ8Rab8AqSiSB8elWn6TaARvs6Oq1k=', 'base64'), format: 'der', type: 'spki' })
const DEPOT = 'https://github.com/zenith69210/atelier-bat/releases'
const ESSAI = process.env.ATELIER_MAJ_URL // pour les essais : la signature reste exigée
const mac = process.platform === 'darwin'
const cible = () => mac ? 'mac-' + (app.runningUnderARM64Translation ? 'arm64' : process.arch) : process.platform === 'win32' ? 'win-x64' : null
const dossier = () => path.join(app.getPath('userData'), 'maj')

const nombres = v => /^\d+\.\d+\.\d+$/.test(v) ? v.split('.').map(Number) : null
function plusRecente (a, b) { const x = nombres(a), y = nombres(b); if (!x || !y) return false; for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false }

// Session à part : la fenêtre, elle, n'a jamais accès à Internet
let reseau
function connexion () {
  if (reseau) return reseau
  reseau = session.fromPartition('maj', { cache: false })
  // connexions chiffrées seulement, y compris après une redirection
  reseau.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !(d.url.startsWith('https://') || (ESSAI && d.url.startsWith(ESSAI + '/'))) }))
  return reseau
}
async function prendre (url, max, versFichier, avance) {
  const arret = new AbortController(); let t
  const veille = () => { clearTimeout(t); t = setTimeout(() => arret.abort(), 30000) }
  veille()
  try {
    const r = await connexion().fetch(url, { signal: arret.signal, credentials: 'omit' })
    if (!r.ok) throw new Error('Le serveur des mises à jour a répondu ' + r.status + '.')
    const h = crypto.createHash('sha256'), morceaux = [], f = versFichier && fs.openSync(versFichier, 'w', 0o600); let n = 0
    try {
      for await (const m of r.body) { veille(); n += m.length; if (n > max) throw new Error('Fichier de mise à jour trop gros : refusé.'); h.update(m); f ? fs.writeSync(f, m) : morceaux.push(Buffer.from(m)); avance?.(n) }
    } finally { if (f) fs.closeSync(f) }
    return { taille: n, sha256: h.digest('hex'), octets: f ? null : Buffer.concat(morceaux) }
  } catch (e) { throw arret.signal.aborted ? new Error('La connexion est trop lente ou coupée.') : e } finally { clearTimeout(t) }
}
// Renvoie la version plus récente, ou null
async function chercher () {
  const base = ESSAI || DEPOT + '/latest/download'
  const [f, s] = await Promise.all([prendre(base + '/maj.json', 1e5), prendre(base + '/maj.json.sig', 1e3)])
  if (!crypto.verify(null, f.octets, CLE, Buffer.from(s.octets.toString('latin1').trim(), 'base64'))) throw new Error('Signature invalide : cette mise à jour ne vient pas d\'Atelier BAT. Elle est refusée.')
  const j = JSON.parse(f.octets), x = j.fichiers?.[cible()]
  if (j.app !== 'atelier-bat' || !x || !/^[\w.-]+$/.test(x.nom) || !/^[0-9a-f]{64}$/.test(x.sha256) || !(x.taille > 0)) throw new Error('Fiche de mise à jour incomplète.')
  return plusRecente(j.version, app.getVersion()) ? { version: j.version, notes: String(j.notes || ''), ...x, url: (ESSAI || `${DEPOT}/download/v${j.version}`) + '/' + x.nom } : null
}
const empreinte = f => new Promise((ok, ko) => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('data', d => h.update(d)).on('end', () => ok(h.digest('hex'))).on('error', ko) })
const paquetMac = () => path.resolve(app.getPath('exe'), '../../..')
// Où l'application est-elle rangée ? Depuis l'image disque, elle ne peut pas se remplacer.
function empechement () {
  if (!app.isPackaged) return 'Cette copie de travail ne se met pas à jour.'
  if (!mac) return null
  const p = paquetMac()
  try { if (!p.endsWith('.app') || /^\/Volumes\/|\/AppTranslocation\//.test(p)) throw 0; fs.accessSync(path.dirname(p), fs.constants.W_OK); fs.accessSync(p, fs.constants.W_OK); return null } catch { return 'Glissez d\'abord Atelier BAT dans le dossier Applications, puis ouvrez-le de là.' }
}
// Télécharge, contrôle, et renvoie la fonction qui installe (à lancer juste avant de quitter)
async function preparer (m, avance) {
  const d = dossier(); fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true, mode: 0o700 })
  const f = path.join(d, m.nom), r = await prendre(m.url, m.taille, f, n => avance?.(n / m.taille))
  if (r.taille !== m.taille || r.sha256 !== m.sha256) { fs.rmSync(d, { recursive: true, force: true }); throw new Error('Le fichier téléchargé est incomplet ou modifié. Rien n\'a été installé.') }
  if (mac) {
    const x = path.join(d, 'neuf'); await new Promise((ok, ko) => execFile('/usr/bin/ditto', ['-xk', f, x], e => e ? ko(new Error('La mise à jour n\'a pas pu être décompressée.')) : ok()))
    fs.rmSync(f)
    const neuf = path.join(x, fs.readdirSync(x).find(n => n.endsWith('.app')) || 'absent')
    if (!fs.existsSync(path.join(neuf, 'Contents/MacOS'))) throw new Error('La mise à jour est incomplète. Rien n\'a été installé.')
    // l'ancienne version est gardée de côté et remise en place si l'échange échoue
    return async () => spawn('/bin/sh', ['-c', 'n=0; while kill -0 "$1" 2>/dev/null; do sleep 0.3; n=$((n+1)); [ $n -gt 200 ] && exit 1; done; if mv "$2" "$4/ancien.app"; then mv "$3" "$2" || { rm -rf "$2"; mv "$4/ancien.app" "$2"; }; fi; open "$2"; [ -d "$2" ] && rm -rf "$4"', 'maj', String(process.pid), paquetMac(), neuf, d], { detached: true, stdio: 'ignore' }).unref()
  }
  return async () => { if (await empreinte(f) !== m.sha256) throw new Error('Fichier modifié.'); spawn(f, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore' }).unref() }
}
module.exports = { chercher, preparer, empechement }

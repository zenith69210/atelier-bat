// node outils/publier.mjs preparer "Nouveautés" : signe la fiche de version des fichiers de dist/
// node outils/publier.mjs envoyer : crée la version sur GitHub (public)
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
const { version } = JSON.parse(fs.readFileSync('package.json')), D = process.env.DIST || 'dist', n = s => `Atelier-BAT-${version}-${s}`
const maj = { 'mac-arm64': n('mac-arm64.zip'), 'mac-x64': n('mac-x64.zip'), 'win-x64': n('windows.exe') }
if (process.argv[2] === 'preparer') {
  const fichiers = Object.fromEntries(Object.entries(maj).map(([k, nom]) => { const o = fs.readFileSync(`${D}/${nom}`); return [k, { nom, taille: o.length, sha256: crypto.createHash('sha256').update(o).digest('hex') }] }))
  const j = Buffer.from(JSON.stringify({ app: 'atelier-bat', version, notes: process.argv[3] || '', fichiers }, null, 1)), cle = fs.readFileSync(process.env.CLE || os.homedir() + '/.atelier-bat/cle-mises-a-jour.pem')
  fs.writeFileSync(`${D}/maj.json`, j); fs.writeFileSync(`${D}/maj.json.sig`, crypto.sign(null, j, cle).toString('base64')); console.log(j.toString())
} else if (process.argv[2] === 'envoyer') {
  const notes = JSON.parse(fs.readFileSync(`${D}/maj.json`)); if (notes.version !== version) throw new Error('Fiche signée pour une autre version')
  execFileSync('gh', ['release', 'create', 'v' + version, '-R', 'zenith69210/atelier-bat', '--title', 'Atelier BAT ' + version, '--notes', notes.notes, ...[...Object.values(maj), n('mac-arm64.dmg'), n('mac-x64.dmg'), 'maj.json', 'maj.json.sig'].map(f => `${D}/${f}`)], { stdio: 'inherit' })
}

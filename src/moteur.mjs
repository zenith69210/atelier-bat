// Processus moteur : tout le calcul lourd, séparé de la fenêtre.
import { profilParDefaut, chargerProfil, calculerTables } from './moteur/tables.mjs'
import { poserTables } from './commun/couleur.mjs'
import { resumePdf, importerPage, ouvrirImage } from './moteur/importer.mjs'
import { postscriptEnPdf } from './moteur/postscript.mjs'
import { ecrirePdf } from './moteur/ecrire-pdf.mjs'
import { ecrireEps } from './moteur/ecrire-eps.mjs'
import { inspecter } from './moteur/inspecter.mjs'
import { vectoriser, decaler } from './commun/trace.mjs'

let tables = null
const preparer = () => { tables = calculerTables(); poserTables(tables); return tables }
const u8 = v => v instanceof Uint8Array ? v : new Uint8Array(v)
const ops = {
  profil ({ octets, nom } = {}) { octets ? chargerProfil(u8(octets), nom) : profilParDefaut(); return preparer() },
  resumePdf: ({ octets }) => resumePdf(u8(octets)),
  importerPage: ({ octets, page }) => importerPage(u8(octets), page),
  postscriptEnPdf: ({ octets }) => postscriptEnPdf(u8(octets)),
  ouvrirImage: ({ octets }) => ouvrirImage(u8(octets)),
  ecrirePdf: a => ecrirePdf(a),
  ecrireEps: a => ecrireEps(a),
  inspecter: ({ octets }) => inspecter(u8(octets)),
  vectoriser: ({ rgba, l, h, options }) => vectoriser(rgba, l, h, options),
  decaler: ({ masque, l, h, d, options }) => decaler(masque, l, h, d, options)
}
process.parentPort.on('message', ({ data: { id, op, args } }) => {
  try {
    if (!tables && op !== 'profil') { profilParDefaut(); preparer() }
    process.parentPort.postMessage({ id, ok: true, valeur: ops[op](args || {}) })
  } catch (e) {
    process.parentPort.postMessage({ id, ok: false, erreur: String(e?.message || e) })
  }
})

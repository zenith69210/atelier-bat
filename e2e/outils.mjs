import { _electron } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
export const dossier = process.env.SORTIE || fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-bat-'))
fs.mkdirSync(dossier, { recursive: true })
export async function lancer ({ exe } = {}) {
  const env = { ...process.env, ATELIER_USERDATA: fs.mkdtempSync(path.join(os.tmpdir(), 'ab-profil-')) }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await _electron.launch(exe ? { executablePath: exe, env } : { args: ['.'], env })
  const p = await app.firstWindow(), erreurs = []
  if (process.env.LENT) p.setDefaultTimeout(60000)
  p.on('pageerror', e => erreurs.push('page : ' + e.message)); p.on('console', m => { if (m.type() === 'error') erreurs.push('console : ' + m.text()) })
  await p.waitForFunction(() => !document.body.classList.contains('charge'))
  // les fenêtres du système sont remplacées par des réponses préparées
  await app.evaluate(({ dialog }) => {
    globalThis.__ouvrir = []; globalThis.__sortie = null; globalThis.__rep = 0
    dialog.showOpenDialog = async () => ({ canceled: !globalThis.__ouvrir.length, filePaths: globalThis.__ouvrir.splice(0) })
    dialog.showSaveDialog = async () => ({ canceled: !globalThis.__sortie, filePath: globalThis.__sortie })
    dialog.showMessageBox = async () => ({ response: globalThis.__rep })
  })
  const choisir = f => app.evaluate((_, v) => { globalThis.__ouvrir = v }, [].concat(f))
  const sortie = f => app.evaluate((_, v) => { globalThis.__sortie = v }, f)
  const repondre = n => app.evaluate((_, v) => { globalThis.__rep = v }, n)
  const cmd = id => p.evaluate(i => { window.atelier.S.commande(i) }, id)
  const calme = () => p.waitForFunction(() => document.getElementById('attente').hidden).then(() => p.waitForTimeout(150))
  const ecran = (x, y) => p.evaluate(([a, b]) => { const v = window.atelier.S.vue, r = document.getElementById('toile').getBoundingClientRect(), k = 72 / 25.4; return [a * k * v.z + v.x + r.left, b * k * v.z + v.y + r.top] }, [x, y])
  const photo = n => p.screenshot({ path: path.join(dossier, n + '.png') })
  const exporter = async (format, f, avant) => {
    await sortie(f); await p.click('#barre [data-cmd=exporter]'); await p.click(`.fenetre [data-format=${format}]`); if (avant) await avant()
    await p.click('#validerExport'); await p.waitForSelector('#rapport'); const t = await p.locator('#rapport li').allInnerTexts(); await photo('rapport-' + format); await p.click('#finRapport'); return t
  }
  return { app, p, erreurs, choisir, sortie, repondre, cmd, calme, ecran, photo, exporter }
}

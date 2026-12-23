// node e2e/enligne.mjs <exécutable de l'ancienne version> : vraie mise à jour, depuis Internet
import { lancer } from './outils.mjs'
const { app } = await lancer({ exe: process.argv[2] }), l = []
await app.evaluate(({ dialog, Menu }) => { globalThis.__b = []; dialog.showMessageBox = async (f, o) => { globalThis.__b.push(o.message + ' | ' + (o.detail || '')); return { response: 0 } }; Menu.getApplicationMenu().getMenuItemById('maj').click() })
const fin = new Promise(r => app.on('close', () => r('fermée pour installer'))), t = setInterval(async () => { try { l.push(...await app.evaluate(() => globalThis.__b.splice(0))) } catch {} }, 150)
console.log(await Promise.race([fin, new Promise(r => setTimeout(() => r('DÉLAI DÉPASSÉ'), 90000))])); clearInterval(t); console.log(l.join('\n')); process.exit(0)

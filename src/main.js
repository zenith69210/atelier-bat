const { app, BrowserWindow, Menu, dialog, ipcMain, session, shell, utilityProcess } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { execFile } = require('node:child_process')
const maj = require('./maj.js')

const mac = process.platform === 'darwin'
if (process.env.ATELIER_USERDATA) app.setPath('userData', process.env.ATELIER_USERDATA)
if (!app.requestSingleInstanceLock()) app.exit(0)
let fen = null, pret = false, sortie = false, moteur = null, suite = 0, profil = null
const attente = new Map(), aOuvrir = [], autorises = new Set()
const EXT = ['atelierbat', 'pdf', 'ai', 'eps', 'ps', 'svg', 'psd', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'tif', 'tiff', ...(mac ? ['heic', 'heif'] : [])]

function lancerMoteur () {
  moteur = utilityProcess.fork(path.join(__dirname, 'moteur.mjs'), [], { serviceName: 'Moteur Atelier BAT' })
  moteur.on('message', m => { const a = attente.get(m.id); attente.delete(m.id); a?.(m) })
  moteur.on('exit', () => { for (const a of attente.values()) a({ ok: false, erreur: 'Le calcul s\'est interrompu (fichier trop lourd ?). Votre document est intact.' }); attente.clear(); if (!sortie) { lancerMoteur(); if (profil) moteur.postMessage({ id: 0, op: 'profil', args: profil }) } })
}
const reglagesF = () => path.join(app.getPath('userData'), 'reglages.json'), recupF = () => path.join(app.getPath('userData'), 'recuperation.atelierbat')
const lireReglages = () => { try { return JSON.parse(fs.readFileSync(reglagesF(), 'utf8')) } catch { return {} } }
const ecrireSur = (f, d) => { const t = f + '.partiel'; fs.writeFileSync(t, d); fs.renameSync(t, f) }

const h = (c, fn) => ipcMain.handle(c, (e, ...a) => { if (e.senderFrame !== fen?.webContents.mainFrame) throw new Error('refusé'); return fn(...a) })
// Un fichier piégé ou démesuré ne doit pas bloquer l'application : au-delà de 3 minutes, le calcul est arrêté et le moteur repart
const DELAI = +process.env.ATELIER_DELAI || 180000
h('moteur', (op, args) => new Promise(r => {
  const id = ++suite, m = moteur, t = setTimeout(() => m.kill(), DELAI)
  attente.set(id, v => { clearTimeout(t); if (op === 'profil' && v.ok) profil = args || {}; r(v) })
  m.postMessage({ id, op, args })
}))
// Le détourage a son propre processus, lancé à la demande et fermé après une minute et demie sans travail : il rend alors sa mémoire
let detoureur = null, repos = null
h('detourer', args => new Promise(r => {
  clearTimeout(repos)
  if (!detoureur) {
    const p = detoureur = utilityProcess.fork(path.join(__dirname, 'detourage.mjs'), [app.isPackaged ? path.join(process.resourcesPath, 'detourage') : path.join(__dirname, '../detourage')], { serviceName: 'Détourage Atelier BAT' })
    p.demandes = new Map()
    p.on('message', m => { const a = p.demandes.get(m.id); p.demandes.delete(m.id); a?.(m) })
    p.on('exit', () => { if (detoureur === p) detoureur = null; for (const a of p.demandes.values()) a({ ok: false, erreur: 'Le détourage s\'est interrompu (pas assez de mémoire ?). Votre document est intact.' }) })
  }
  const id = ++suite, p = detoureur, t = setTimeout(() => p.kill(), DELAI)
  p.demandes.set(id, v => { clearTimeout(t); clearTimeout(repos); repos = setTimeout(() => { if (!p.demandes.size) p.kill() }, 90000); r(v) })
  p.postMessage({ id, args })
}))
h('ouvrir', async ({ titre, ext, plusieurs } = {}) => {
  const r = await dialog.showOpenDialog(fen, { title: titre, properties: ['openFile', ...(plusieurs ? ['multiSelections'] : [])], filters: [{ name: 'Fichiers acceptés', extensions: ext || EXT }] })
  r.filePaths.forEach(f => autorises.add(f))
  return r.canceled ? [] : r.filePaths
})
h('autoriser', f => { if (f && EXT.concat('ase', 'icc', 'icm').includes(path.extname(f).slice(1).toLowerCase())) { autorises.add(f); return f } return null })
h('lire', f => { if (!autorises.has(f)) throw new Error('Fichier non choisi.'); return { nom: path.basename(f), octets: fs.readFileSync(f) } })
h('choisirSortie', async ({ nom, ext, type }) => {
  const g = lireReglages(), r = await dialog.showSaveDialog(fen, { defaultPath: path.join(g.dossier && fs.existsSync(g.dossier) ? g.dossier : app.getPath('documents'), nom.replace(/[\\/:*?"<>|]/g, '-')), filters: [{ name: type, extensions: [ext] }] })
  if (r.canceled) return null
  let f = r.filePath
  if (path.extname(f).toLowerCase() !== '.' + ext) f += '.' + ext
  autorises.add(f)
  ecrireSur(reglagesF(), JSON.stringify({ ...g, dossier: path.dirname(f) }, null, 1))
  return f
})
h('ecrire', (f, d) => { if (!autorises.has(f)) throw new Error('Emplacement non choisi.'); ecrireSur(f, d); return path.basename(f) })
h('montrer', f => { if (autorises.has(f)) shell.showItemInFolder(f) })
h('reglages', () => { const { dossier, majVue, ...r } = lireReglages(); return r })
h('garderReglages', r => { ecrireSur(reglagesF(), JSON.stringify({ ...lireReglages(), ...r }, null, 1)) })
h('recuperation', () => { try { return fs.readFileSync(recupF()) } catch { return null } })
h('garderRecuperation', d => { if (d) ecrireSur(recupF(), d); else fs.rmSync(recupF(), { force: true }) })
h('ressource', n => fs.readFileSync(path.join(__dirname, 'ressources', path.basename(n))))
h('role', r => { if (['copy', 'cut', 'paste', 'undo', 'redo', 'selectAll'].includes(r)) fen.webContents[r]() })
h('titre', (t, modif, f) => { fen.setTitle(t); if (mac) { fen.setDocumentEdited(!!modif); fen.setRepresentedFilename(f || '') } })
h('question', async ({ message, detail, boutons, defaut = 0, annuler = 1, type = 'question' }) => (await dialog.showMessageBox(fen, { type, message, detail, buttons: boutons, defaultId: defaut, cancelId: annuler, noLink: true })).response)
h('fermer', async () => { sortie = true; const f = installer; installer = null; try { await f?.() } catch {} fen.destroy(); app.quit() })
h('version', () => app.getVersion())
// Les photos d'iPhone : le Mac sait les lire
h('convertirHeic', f => new Promise((resolve, reject) => {
  if (!mac || !autorises.has(f)) return reject(new Error('Format HEIC non lu ici : convertissez la photo en JPEG.'))
  const t = path.join(app.getPath('temp'), `atelier-${process.pid}-${Date.now()}.jpg`)
  execFile('/usr/bin/sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '95', f, '--out', t], e => { if (e) return reject(new Error('Cette photo HEIC est illisible.')); const d = fs.readFileSync(t); fs.rmSync(t, { force: true }); resolve(d) })
}))

// ---- mises à jour ----
let installer = null, majEnCours = false
const annoncer = t => fen?.webContents.send('annonce', t)
async function mettreAJour (demande) {
  if (majEnCours) return
  majEnCours = true
  const boite = o => dialog.showMessageBox(fen, { noLink: true, ...o })
  try {
    if (installer) { if ((await boite({ type: 'question', message: 'La mise à jour est prête.', detail: 'Atelier BAT va se fermer puis se rouvrir. Il vous proposera d\'abord d\'enregistrer votre travail.', buttons: ['Installer maintenant', 'À la fermeture'], cancelId: 1 })).response === 0) fen.webContents.send('fermeture'); return }
    const m = await maj.chercher(), non = maj.empechement()
    ecrireSur(reglagesF(), JSON.stringify({ ...lireReglages(), majVue: Date.now() }, null, 1))
    if (!m) { if (demande) await boite({ type: 'info', message: 'Atelier BAT est à jour.', detail: 'Version ' + app.getVersion() }); return }
    if (non) { if (demande || app.isPackaged) await boite({ type: 'info', message: `Atelier BAT ${m.version} est disponible.`, detail: non }); return }
    const q = await boite({ type: 'question', message: `Atelier BAT ${m.version} est disponible.`, detail: `${m.notes}\n\nVous avez la version ${app.getVersion()}. Téléchargement : ${Math.round(m.taille / 1e6)} Mo. Vos réglages et vos documents ne changent pas.`, buttons: ['Mettre à jour', 'Plus tard'], cancelId: 1 })
    if (q.response !== 0) return
    demande = true
    annoncer('Téléchargement de la mise à jour… Vous pouvez continuer à travailler.')
    installer = await maj.preparer(m, x => fen?.setProgressBar(x))
    fen?.setProgressBar(-1); majEnCours = false
    await mettreAJour(true)
  } catch (e) {
    if (demande) await boite({ type: 'warning', message: 'La mise à jour n\'a pas abouti.', detail: `${/net::|fetch/i.test(e.message) ? 'Vérifiez votre connexion à Internet.' : e.message}\n\nVotre version actuelle continue de fonctionner.` })
  } finally { majEnCours = false; if (fen && !fen.isDestroyed()) fen.setProgressBar(-1) }
}
const majDuJour = () => { const r = lireReglages(); if (app.isPackaged && r.maj !== false && Date.now() - (r.majVue || 0) > 20 * 3600e3) mettreAJour(false) }

const cmd = (id, label, accelerator) => ({ label, accelerator, click: () => fen?.webContents.send('commande', id) })
const S = { type: 'separator' }
function menu () {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ label: 'Atelier BAT', submenu: [{ role: 'about', label: 'À propos d\'Atelier BAT' }, { label: 'Rechercher les mises à jour…', id: 'maj', click: () => mettreAJour(true) }, S, cmd('reglages', 'Réglages…', 'Cmd+,'), S, { role: 'hide', label: 'Masquer Atelier BAT' }, { role: 'hideOthers', label: 'Masquer les autres' }, S, { role: 'quit', label: 'Quitter Atelier BAT' }] }] : []),
    { label: 'Fichier', submenu: [cmd('nouveau', 'Nouveau…', 'CmdOrCtrl+N'), cmd('ouvrir', 'Ouvrir…', 'CmdOrCtrl+O'), cmd('importer', 'Importer dans le document…', 'CmdOrCtrl+Shift+I'), S, cmd('enregistrer', 'Enregistrer', 'CmdOrCtrl+S'), cmd('enregistrerSous', 'Enregistrer sous…', 'CmdOrCtrl+Shift+S'), S, cmd('exporter', 'Exporter…', 'CmdOrCtrl+E'), cmd('bat', 'Préparer le BAT…', 'CmdOrCtrl+B'), cmd('controlerPdf', 'Contrôler un PDF…'), ...(mac ? [] : [S, cmd('reglages', 'Réglages…'), { role: 'quit', label: 'Quitter' }])] },
    { label: 'Édition', submenu: [cmd('annuler', 'Annuler', 'CmdOrCtrl+Z'), cmd('retablir', 'Rétablir', 'CmdOrCtrl+Shift+Z'), S, cmd('couper', 'Couper', 'CmdOrCtrl+X'), cmd('copier', 'Copier', 'CmdOrCtrl+C'), cmd('coller', 'Coller', 'CmdOrCtrl+V'), cmd('dupliquer', 'Dupliquer', 'CmdOrCtrl+D'), cmd('supprimer', 'Supprimer'), S, cmd('toutSelectionner', 'Tout sélectionner', 'CmdOrCtrl+A'), cmd('deselectionner', 'Désélectionner', 'CmdOrCtrl+Shift+A')] },
    { label: 'Objet', submenu: [cmd('grouper', 'Grouper', 'CmdOrCtrl+G'), cmd('degrouper', 'Dégrouper', 'CmdOrCtrl+Shift+G'), S, cmd('devant', 'Mettre devant tout', 'CmdOrCtrl+Shift+Up'), cmd('avancer', 'Avancer', 'CmdOrCtrl+Up'), cmd('reculer', 'Reculer', 'CmdOrCtrl+Down'), cmd('derriere', 'Mettre derrière tout', 'CmdOrCtrl+Shift+Down'), S, cmd('masquer', 'Masquer avec la forme du dessus', 'CmdOrCtrl+7'), cmd('demasquer', 'Enlever le masque'), S, cmd('vectoriserTexte', 'Transformer le texte en tracés', 'CmdOrCtrl+Shift+O'), cmd('contourEnForme', 'Texte importé : rendre modifiable'), S, cmd('decoupe', 'Créer un contour de découpe…'), cmd('soutien', 'Créer un blanc de soutien…')] },
    { label: 'Image', submenu: [cmd('vectoriser', 'Vectoriser…', 'CmdOrCtrl+Shift+V'), cmd('detourer', 'Détourer automatiquement…', 'CmdOrCtrl+Shift+D'), cmd('fond', 'Enlever un fond uni…'), cmd('resolution', 'Taille et résolution…'), cmd('pivoterG', 'Pivoter à gauche'), cmd('pivoterD', 'Pivoter à droite'), cmd('miroirH', 'Miroir horizontal'), cmd('miroirV', 'Miroir vertical')] },
    { label: 'Affichage', submenu: [cmd('zoomPlus', 'Agrandir', 'CmdOrCtrl+Plus'), cmd('zoomMoins', 'Réduire', 'CmdOrCtrl+-'), cmd('zoomPage', 'Voir toute la page', 'CmdOrCtrl+0'), cmd('zoomReel', 'Taille 100 %', 'CmdOrCtrl+1'), S, cmd('apercu', 'Aperçu coupé au format'), cmd('controle', 'Contrôle avant impression'), S, { role: 'togglefullscreen', label: 'Plein écran' }, ...(app.isPackaged ? [] : [{ role: 'toggleDevTools', label: 'Outils de développement' }])] },
    { label: 'Aide', submenu: [cmd('aide', 'Premiers pas et raccourcis'), ...(mac ? [] : [S, { label: 'Rechercher les mises à jour…', id: 'maj', click: () => mettreAJour(true) }, { role: 'about', label: 'À propos d\'Atelier BAT' }])] }
  ]))
}
const envoyer = f => { if (!f || !EXT.includes(path.extname(f).slice(1).toLowerCase()) || !fs.existsSync(f)) return; f = path.resolve(f); autorises.add(f); pret ? fen.webContents.send('fichier', f) : aOuvrir.push(f) }
app.on('open-file', (e, f) => { e.preventDefault(); envoyer(f) })
app.on('second-instance', (e, argv) => { argv.slice(1).forEach(envoyer); if (fen) { if (fen.isMinimized()) fen.restore(); fen.focus() } })
app.on('before-quit', e => { if (!sortie && fen) { e.preventDefault(); fen.webContents.send('fermeture') } })
app.on('window-all-closed', () => app.quit())
app.whenReady().then(() => {
  // aucune connexion à Internet, seule la liste des polices installées est autorisée
  session.defaultSession.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|blob|data|devtools|chrome-extension):/.test(d.url) }))
  session.defaultSession.setPermissionRequestHandler((w, p, cb) => cb(p === 'local-fonts'))
  session.defaultSession.setPermissionCheckHandler((w, p) => p === 'local-fonts')
  lancerMoteur()
  menu()
  fen = new BrowserWindow({ width: 1440, height: 920, minWidth: 980, minHeight: 640, show: false, backgroundColor: '#e9ebee', title: 'Atelier BAT', icon: mac ? undefined : path.join(__dirname, 'ressources', 'icone.png'), webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } })
  fen.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  fen.webContents.on('will-navigate', e => e.preventDefault())
  fen.webContents.on('did-finish-load', () => { pret = true; aOuvrir.splice(0).forEach(envoyer) })
  fen.once('ready-to-show', () => { fen.show(); if (!process.env.ATELIER_USERDATA) { setTimeout(majDuJour, 8000); setInterval(majDuJour, 3600e3) } })
  fen.on('close', e => { if (!sortie) { e.preventDefault(); fen.webContents.send('fermeture') } })
  fen.loadFile(path.join(__dirname, 'ui', 'dist', 'index.html'))
  process.argv.slice(app.isPackaged ? 1 : 2).filter(a => !a.startsWith('-')).forEach(envoyer)
})
app.on('will-quit', () => { sortie = true; moteur?.kill() })

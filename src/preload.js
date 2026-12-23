const { contextBridge, ipcRenderer, webUtils } = require('electron')
const appel = canal => (...a) => ipcRenderer.invoke(canal, ...a)
contextBridge.exposeInMainWorld('api', {
  mac: process.platform === 'darwin',
  moteur: appel('moteur'), detourer: appel('detourer'),
  ouvrir: appel('ouvrir'), lire: appel('lire'), choisirSortie: appel('choisirSortie'), ecrire: appel('ecrire'),
  montrer: appel('montrer'), reglages: appel('reglages'), garderReglages: appel('garderReglages'),
  recuperation: appel('recuperation'), garderRecuperation: appel('garderRecuperation'), ressource: appel('ressource'),
  role: appel('role'), titre: appel('titre'), question: appel('question'), fermer: appel('fermer'), version: appel('version'), convertirHeic: appel('convertirHeic'),
  chemin: f => webUtils.getPathForFile(f),
  autoriser: f => ipcRenderer.invoke('autoriser', webUtils.getPathForFile(f)),
  sur: (canal, fn) => { if (['commande', 'fichier', 'fermeture', 'annonce'].includes(canal)) ipcRenderer.on(canal, (e, ...a) => fn(...a)) }
})

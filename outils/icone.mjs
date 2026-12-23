// Dessine l'icône (une feuille avec traits de coupe et une courbe) : node outils/icone.mjs
import { lancer } from '../e2e/outils.mjs'
import fs from 'node:fs'
const { app, p } = await lancer()
const faire = t => p.evaluate(t => {
  const c = document.createElement('canvas'); c.width = c.height = t; const x = c.getContext('2d'); x.scale(t / 1024, t / 1024); x.lineCap = 'round'; x.lineJoin = 'round'
  x.fillStyle = '#2f6be4'; x.beginPath(); x.roundRect(100, 100, 824, 824, 185); x.fill()
  x.fillStyle = '#fff'; x.beginPath(); x.roundRect(322, 282, 380, 460, 14); x.fill()
  x.strokeStyle = '#fff'; x.lineWidth = 20; x.beginPath(); for (const [a, b, u, v] of [[322, 282, -1, -1], [702, 282, 1, -1], [322, 742, -1, 1], [702, 742, 1, 1]]) { x.moveTo(a, b + v * 40); x.lineTo(a, b + v * 95); x.moveTo(a + u * 40, b); x.lineTo(a + u * 95, b) } x.stroke()
  x.strokeStyle = '#16305f'; x.lineWidth = 30; x.beginPath(); x.moveTo(392, 640); x.bezierCurveTo(400, 380, 624, 640, 632, 380); x.stroke()
  x.fillStyle = '#e4572e'; for (const [a, b] of [[392, 640], [632, 380]]) x.fillRect(a - 34, b - 34, 68, 68)
  return c.toDataURL('image/png').split(',')[1]
}, t)
fs.writeFileSync('build/icon.png', Buffer.from(await faire(1024), 'base64')); fs.writeFileSync('src/ressources/icone.png', Buffer.from(await faire(256), 'base64'))
await app.evaluate(({ app }) => app.exit(0)).catch(() => {})

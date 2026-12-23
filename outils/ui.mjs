import { build } from 'esbuild'
import fs from 'node:fs'
fs.rmSync('src/ui/dist', { recursive: true, force: true })
const { metafile } = await build({ metafile: true, entryPoints: ['src/ui/app.mjs'], bundle: true, format: 'iife', platform: 'browser', target: 'chrome140', outfile: 'src/ui/dist/app.js', minify: false, legalComments: 'eof', define: { 'process.env.NODE_ENV': '"production"', global: 'globalThis' }, external: ['acorn', 'jsdom', 'canvas'], logLevel: 'warning' })
for (const f of ['index.html', 'style.css']) fs.copyFileSync('src/ui/' + f, 'src/ui/dist/' + f)
// Textes de licence de tout ce qui est réellement embarqué
const paquets = new Set(['node_modules/mupdf', ...Object.keys(metafile.inputs).map(f => /.*node_modules\/(@[^/]+\/[^/]+|[^/]+)/.exec(f)?.[0]).filter(Boolean)])
let t = 'Atelier BAT utilise les composants suivants.\n'
for (const d of [...paquets].sort()) { const j = JSON.parse(fs.readFileSync(d + '/package.json')), l = fs.readdirSync(d).find(f => /^(licen[cs]e|copying)/i.test(f)); t += `\n${'='.repeat(70)}\n${j.name} ${j.version} - licence ${j.license || 'voir ci-dessous'}\n${j.homepage || ''}\n\n${l ? fs.readFileSync(d + '/' + l, 'utf8') : ''}\n` }
t += `\n${'='.repeat(70)}\nProfil FOGRA39L_coated.icc - projet colorprofiles, licence zlib/libpng\nhttps://ctan.org/tex-archive/support/colorprofiles\n\nPolices Source Sans 3 - SIL Open Font License\n\n${fs.readFileSync('src/ressources/SourceSans3-OFL.txt', 'utf8')}`
fs.writeFileSync('src/ui/dist/LICENCES-TIERCES.txt', t)

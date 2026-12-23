// Après l'assemblage Windows : ferme les portes qu'Electron laisse ouvertes par défaut.
// Sur Mac, ces verrous exigent de resigner l'application : à faire le jour où elle sera signée.
const path = require('node:path')
module.exports = async c => {
  if (c.electronPlatformName !== 'win32' || process.env.ESSAI) return
  const { flipFuses, FuseVersion, FuseV1Options: F } = require('@electron/fuses')
  await flipFuses(path.join(c.appOutDir, c.packager.appInfo.productFilename + '.exe'), { version: FuseVersion.V1, [F.RunAsNode]: false, [F.EnableNodeOptionsEnvironmentVariable]: false, [F.EnableNodeCliInspectArguments]: false, [F.EnableEmbeddedAsarIntegrityValidation]: true, [F.OnlyLoadAppFromAsar]: true })
}

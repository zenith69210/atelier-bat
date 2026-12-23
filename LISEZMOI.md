# Atelier BAT

Retouche d'image, dessin vectoriel et bons à tirer dans une seule application, pour Mac et Windows. Tout se passe sur l'ordinateur : aucun document n'est envoyé.

## Parcours type

1. **Nouveau** : choisir un format (étiquette, carte, t-shirt…), un patron de sac papier ou réutilisable (taille, couleur, marquage), ou taper ses dimensions et le fond perdu.
2. **Importer** : le logo du client (PNG, JPEG, PDF, AI, EPS, SVG, PSD, TIFF).
3. **Vectoriser** (panneau de droite) : régler le nombre de couleurs, comparer, valider. L'image d'origine reste masquée dans les calques.
4. Cliquer une couleur dans « Couleurs utilisées » pour la remplacer partout, par exemple par un Pantone.
5. **Contrôle** : signale ce qui gênerait l'imprimeur.
6. **Préparer le BAT** : remplir client, quantité, etc., puis exporter le PDF à faire signer.
7. **Exporter** : PDF d'impression, SVG, EPS, AI, PNG ou JPEG.

Les coordonnées de l'entreprise et le texte d'avertissement se saisissent une fois dans **Réglages**.

## Mettre à jour

L'application cherche une nouvelle version une fois par jour et propose de l'installer (réglable dans Réglages ; à la demande : menu Atelier BAT sur Mac, Aide sur Windows). Chaque version est signée : un fichier modifié ou venu d'ailleurs est refusé. C'est la seule connexion à Internet de l'application.

## Publier une version

Changer `version` dans `package.json`, puis `npm run build:mac`, `npm run build:win`, `node outils/publier.mjs preparer "Nouveautés"`, `node outils/publier.mjs envoyer`. La clé de signature reste hors du dépôt, dans `~/.atelier-bat/` : sans elle, plus aucune mise à jour n'est possible, il faut en garder une copie en lieu sûr.

## Limites

- Pas d'intelligence artificielle ni d'effets avancés de Photoshop.
- Les EPS et les vieux AI s'ouvrent avec un lecteur maison. Quelques contenus rares (polices composites, contours convertis par le fichier) sont refusés avec un message clair ; les réenregistrer en PDF.
- Le détourage automatique se fait sur l'ordinateur, sans Internet. Il garde le sujet principal ; un objet tenu en main ou transparent demande souvent un coup de pinceau. Prévoir 4 Go de mémoire libre.
- Dans un PDF importé, dégradés, motifs et ombres deviennent des images à 300 ppp.
- Le fichier AI exporté est un PDF qu'Illustrator ouvre, pas un AI natif.
- Pas de nuancier Pantone fourni (il est sous licence) : saisir le nom, ou charger un fichier .ase.
- Les couleurs à l'écran sont indicatives.

## Pour un développeur

`npm install`, puis `npm run modele` (télécharge le modèle de détourage, 115 Mo, et prépare le dossier `detourage/`), puis `npm start`. Contrôles : `npm test`, `npm run e2e`, `npm run securite`, `npm run fonctions` (`PARTIE=1/3` pour répartir). Fabrication : `npm run build:mac`, `npm run build:win`.

Licence AGPL-3.0-or-later, imposée par le moteur PDF MuPDF : qui reçoit l'application doit pouvoir obtenir son code source. Composants tiers : `LICENCES-TIERCES.txt`, livré avec l'application.

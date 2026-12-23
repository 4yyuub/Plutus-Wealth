# Zlige Puzzle · version web

Jeu de puzzle de zellige : on pose les pièces émaillées à leur place, de porte en porte à travers le Maroc
(210 niveaux, de Bab Sbaa à Essaouira jusqu'à Bab Mansour à Meknès).

Cette version web sert à tester le jeu avant l'application mobile.

## Jouer

Ouvrir la page publiée (GitHub Pages) sur un téléphone. Pour l'avoir comme une application :
- iPhone (Safari) : Partager › « Sur l'écran d'accueil » ;
- Android (Chrome) : menu › « Installer l'application » ou « Ajouter à l'écran d'accueil ».

Après la première visite, le jeu s'ouvre tout de suite et marche aussi sans réseau.

## Publier sur GitHub Pages

1. Créer un dépôt (par exemple `zlige-puzzle`) et y mettre tous les fichiers de ce dossier, à la racine.
2. Dans le dépôt : Settings › Pages › Build and deployment › Source : « Deploy from a branch »,
   branche `main`, dossier `/ (root)`, puis Save.
3. Après une minute, le jeu est en ligne à l'adresse `https://<votre-nom>.github.io/zlige-puzzle/`.

Pour une nouvelle version : remplacer `index.html` et `sw.js` (et les icônes si elles changent).
Les joueurs reçoivent la nouvelle version à leur prochaine ouverture.

## Fichiers

- `index.html` : tout le jeu (moteur, niveaux, dessins), en un seul fichier ;
- `sw.js` : service worker (cache et jeu hors ligne) ;
- `manifest.webmanifest` et `icons/` : installation sur l'écran d'accueil ;
- `.nojekyll` : indique à GitHub Pages de servir les fichiers tels quels.

Prototype : tous les niveaux sont ouverts et les vidéos publicitaires sont simulées.

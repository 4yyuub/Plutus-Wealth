# Moon Puzzles

Jeu de puzzles en ligne, en français et en anglais : près de 1100 images, dont 90 très détaillées (niveau Ultra), de 12 à 1000 pièces, des puzzles de fêtes selon la date, et tes propres photos.

C'est un prototype : les publicités sont fausses et ne servent qu'à la démonstration.

## Mettre le site en ligne

1. Dans ce dépôt, ouvrir **Settings**, puis **Pages**.
2. Sous **Source**, choisir **Deploy from a branch**.
3. Choisir la branche **main** et le dossier **/ (root)**, puis **Save**.
4. Attendre quelques minutes. L'adresse du site s'affiche en haut de cette page.

## Fichiers

- `index.html`, `style.css`, `app.js` : l'application
- `engine.js` : la découpe et le jeu
- `catalog.js` : les collections et les crédits des photos
- `fetes.js`, `fetes-data.js` : les dates et les puzzles des fêtes
- `img/p` : photos, `img/t` : vignettes, `img/c` : images des collections

Rien à installer. Pour essayer sur un ordinateur : `python3 -m http.server`, puis ouvrir http://localhost:8000.

## Photos

L'auteur, la licence et la source de chaque photo sont dans l'application, page « Crédits photo ». Les licences varient d'une photo à l'autre.

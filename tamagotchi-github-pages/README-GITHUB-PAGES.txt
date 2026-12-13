PUBLICATION SUR GITHUB PAGES

1. Décompresse ce ZIP.
2. Envoie TOUS les fichiers et dossiers à la racine de ton dépôt GitHub.
   Tu dois voir notamment : index.html, package.json, package-lock.json,
   src/, public/ et .github/.
3. Dans GitHub : Settings > Pages.
4. Dans "Build and deployment", choisis "GitHub Actions".
5. Va dans l'onglet Actions : le workflow "Deploy Tamagotchi to GitHub Pages"
   va construire puis publier le site automatiquement après le push.

IMPORTANT :
- Ne publie pas seulement index.html : l'application utilise React, Three.js
  et le modèle 3D dans public/assets/.
- Le vrai index.html de production sera généré automatiquement par Vite
  dans dist/ pendant le déploiement.
- Tous les médias et le modèle 3D sont conservés dans public/assets/.

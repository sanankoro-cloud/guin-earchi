# BâtiPlan — Conception 2D/3D & Chiffrage Construction BOQ

Application web full-stack d’architecture 2D/3D pour non-architectes avec moteur de chiffrage Devis Quantitatif Estimatif (BOQ) temps réel, conformité RE2020, scanner de croquis par IA et exportations Excel (`.xlsx`), PDF et PNG.

## Prérequis pour exécution en local

- **Node.js** `v20+` (recommandé : `v22.18+` pour `npm start` avec `node server.ts`, ou `npm run dev` sur toute version `v20+`).
- **npm** (inclus avec Node.js).
- *(Optionnel)* Une clé API **Google Gemini** (`GEMINI_API_KEY`) uniquement si vous souhaitez utiliser l’onglet **Scanner IA (Sketch-to-Plan)**. Toutes les autres fonctionnalités (Éditeur 2D magnétique, Vue 3D WebGL, Calcul BOQ, Conformité RE2020, Export Excel/PDF/PNG) fonctionnent 100 % en local sans clé API.

## Installation et lancement en local

1. **Téléchargez ou clonez le projet**, puis ouvrez un terminal dans le dossier du projet.
2. **Installez les dépendances :**
   ```bash
   npm install
   ```
3. **(Optionnel) Configurez votre environnement local :**
   Copiez `.env.example` vers `.env` et renseignez votre clé Gemini si vous utilisez le scanner de plans :
   ```bash
   cp .env.example .env
   ```
   Puis modifiez `.env` :
   ```env
   GEMINI_API_KEY="votre_cle_api_gemini"
   PORT=3000
   ```
4. **Lancez l’application en mode développement :**
   ```bash
   npm run dev
   ```
   Ouvrez ensuite [http://localhost:3000](http://localhost:3000) dans votre navigateur.

## Exécution en mode production (local)

Pour compiler le frontend et lancer le serveur Express autonome :

```bash
npm run build
npm start
```

L’application sera accessible sur [http://localhost:3000](http://localhost:3000).

# Où on mange ?

Suggestions de restaurants et bars tirées de mes listes Google Maps, avec des filtres : déjà testé / à tester, type, cuisine, prix, ouvert maintenant, distance, et un bouton « Surprends-moi ».

## Comment ça marche

1. `scripts/sync.mjs` lit les **listes Google Maps partagées par lien** déclarées dans `lists.json`
   (nom, adresse, coordonnées de chaque lieu). Un lieu ajouté ou retiré dans Maps l'est aussi dans l'app à la synchro suivante.
2. Chaque nouveau lieu est enrichi une fois via l'**API Google Places** (cuisine, prix, note, horaires), puis mis en cache dans `data/places-cache.json` ; les infos sont rafraîchies tous les 60 jours.
3. Le résultat est écrit dans `public/places.json`, lu par l'app web (`public/`).

> La lecture des listes utilise un point d'accès non officiel de Google Maps : il peut cesser de marcher sans préavis.

## Mise en route

1. **Partager les listes** : dans Google Maps → Vous → Enregistrés → ta liste → ⋮ → *Partager la liste* → activer le partage par lien, copier le lien (`https://maps.app.goo.gl/…`).
2. Coller les liens dans `lists.json`, avec `"status": "tried"` (déjà testé) ou `"wishlist"` (à tester). Autant de listes que tu veux.
3. **Clé API Places** : dans la [console Google Cloud](https://console.cloud.google.com/), créer un projet, activer *Places API (New)*, créer une clé API (restreinte à cette API), puis copier `.env.example` en `.env` et y coller la clé.
4. Lancer :

```powershell
npm run sync
```

```powershell
npm start
```

Puis ouvrir http://localhost:5173.

## Sur le téléphone, mis à jour automatiquement

Le workflow `.github/workflows/sync.yml` synchronise chaque matin et publie l'app sur GitHub Pages (HTTPS, donc la géolocalisation marche) :

1. Pousser ce dossier dans un dépôt GitHub.
2. *Settings → Secrets and variables → Actions* : ajouter `GOOGLE_PLACES_API_KEY`.
3. *Settings → Pages* : Source = **GitHub Actions**.
4. *Actions → Synchro et publication → Run workflow* pour une première synchro.

Sur le téléphone, ouvrir l'adresse Pages puis « Ajouter à l'écran d'accueil ».

⚠ Une page GitHub Pages est publique, même si son adresse n'est pas indexée : la liste de tes lieux y est visible par qui connaît le lien.

## Débogage

`node scripts/sync.mjs --debug` sauvegarde les réponses brutes de Google dans `data/debug/`.

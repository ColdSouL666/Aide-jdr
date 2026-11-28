# Aide JdR

Site privé pour gérer des campagnes de jeu de rôle entre amis (fiches de personnage à venir).

- Site statique (HTML/CSS/JS) dans `public/`, déployé automatiquement par Cloudflare Workers depuis `main`.
- Base de données et comptes : Supabase. Les scripts SQL sont dans `supabase/` et se collent dans le SQL Editor.
- Mise en route : [docs/GUIDE_INSTALLATION_V1.md](docs/GUIDE_INSTALLATION_V1.md)
- Modèle de données et suite prévue : [docs/MODELE_DE_DONNEES.md](docs/MODELE_DE_DONNEES.md)

## Organisation du code

| Fichier | Contenu |
|---|---|
| `public/index.html` | Squelette de la page |
| `public/css/style.css` | Styles (thèmes par système de jeu via `body[data-theme]`) |
| `public/js/app.js` | Démarrage, session, navigation (`#/...`) |
| `public/js/pages-auth.js` | Connexion, inscription, mot de passe, mon compte |
| `public/js/pages-campagnes.js` | Mes campagnes, page campagne |
| `public/js/pages-admin.js` | Invitations, comptes, création de campagnes |
| `public/js/pages-fiche.js` | Page fiche de personnage (commune à tous les systèmes) |
| `public/js/inventaire.js` | Inventaire d'une fiche (catalogue + objets libres) |
| `public/js/pages-catalogue.js` | Catalogue d'objets, propositions et validation |
| `public/js/systemes/` | Un module par système de jeu (`cthulhu7.js`) + la liste `index.js` |

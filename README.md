# Aide JdR

Site privé pour gérer des campagnes de jeu de rôle entre amis (fiches de personnage, inventaire, journal, PNJ et règles).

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
| `public/js/campagne-commun.js` | Chargement d'une campagne, rôle, onglets communs |
| `public/js/pages-journal.js` | Journal : comptes rendus du meneur, notes privées / partagées |
| `public/js/pages-pnj.js` | PNJ et lieux (visibilité, notes secrètes du meneur) |
| `public/js/pages-regles.js` | Fiches de règles par système (modifiables par l'admin) |
| `public/js/mise-en-forme.js` | Mise en forme simple et sûre du texte des règles |
| `public/js/systemes/` | Un module par système de jeu (`cthulhu7.js` et son `cthulhu7-profil-pnj.js`, `mothership.js` et son `mothership-profil-pnj.js`) + la liste `index.js`, qui dit tout ce qu'un module peut fournir |
| `public/js/ia.js` | Création de personnage par IA (admin) : demande, aperçu vérifié, enregistrement |
| `supabase/functions/generer-fiche/` | Fonction serveur qui appelle l'IA (Groq gratuit via `GROQ_API_KEY`, sinon Mistral via `MISTRAL_API_KEY`). Les consignes viennent du module du système |
| `public/js/memos.js` | Mémos de règles (panneau) et rappels automatiques sur la fiche |
| `public/js/pages-ecran.js` | Écran du meneur : état de tous les personnages, en direct |
| `public/js/import-pnj.js` | Format texte d'import / export des PNJ et lieux |
| `public/js/des.js` | Lanceur de dés : écriture des jets (`3d6 + 2d10kh1 + 2`), dessin des dés |
| `public/js/pages-des.js` | Page Dés : lanceur, fil de la table en direct, jets cachés, demandes de jet du meneur |

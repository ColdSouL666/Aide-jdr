# Modèle de données

## V1 (en place)

| Table | Rôle |
|---|---|
| `game_systems` | Systèmes de jeu (`cthulhu7`, `mothership` depuis la V11). `theme` choisit l'ambiance visuelle (`body[data-theme]`). |
| `profiles` | Un profil par compte : pseudo, `is_admin`, `is_active`. Créé par le déclencheur d'inscription. |
| `invitation_codes` | Codes à usage unique. `is_founder` = le premier code, qui donne le rôle admin puis est supprimé. |
| `campaigns` | Campagnes, créées par l'admin uniquement. |
| `campaign_members` | (campagne, compte, rôle `meneur`/`joueur`). Un seul meneur par campagne. |

Sécurité : toutes les tables ont la RLS activée. Fonctions d'aide `is_admin()`, `is_active_user()`,
`is_campaign_member(id)`, `is_campaign_gm(id)`. Les actions sensibles de l'admin passent par des
fonctions `admin_*` qui revérifient `is_admin()`. Un compte désactivé ne voit plus rien.

## V2 (en place) – Fiches

Table `characters` : `campaign_id`, `owner_id` (vide = pas encore attribuée), `system_id` (copié de la
campagne), `name`, `is_public` (faux par défaut), `status` (`actif` / `archive`), `data jsonb` dont la forme
dépend du système (voir `public/js/systemes/cthulhu7.js`), `updated_at` (sert à détecter deux
modifications simultanées).

- Lecture : admin, meneur de la campagne, propriétaire encore membre, et tous les membres si `is_public`.
- Création : admin et meneur (pour n'importe quel membre ou sans propriétaire) ; un joueur pour lui-même.
- Modification : admin, meneur, propriétaire. Seuls l'admin et le meneur changent `owner_id`
  (contrôlé par le déclencheur `characters_before_write`, qui interdit aussi de changer de campagne).
- Suppression : admin et meneur ; le joueur peut seulement archiver.

## V3 (en place) – Inventaire et catalogue

- `item_catalog` : objets par système (`name`, `category`, `period` facultative, `description`,
  `stats` jsonb pour les armes, `price` indicatif, `status` `valide`/`propose`/`refuse`, `proposed_by`).
  Lecture des objets validés par tous ; l'admin gère tout ; un meneur peut proposer (statut forcé à
  `propose` par le déclencheur), l'admin valide ou refuse.
- `character_items` : objets d'une fiche (`catalog_item_id` ou objet libre `custom_*`, `quantity`, `note`,
  `status` `valide`/`en_attente`). Mêmes droits que la fiche. Un objet libre ajouté par un joueur est
  `en_attente` jusqu'à validation par le meneur ; s'il le modifie ensuite, il repasse en attente.
- Catalogue de départ : 40 objets années 1920 (fin de `03_inventaire.sql`).

## V4 (en place) – Journal, PNJ & lieux, règles

Script : `supabase/04_journal_pnj_regles.sql`.

- `journal_entries` : comptes rendus de séance (`session_number`, `title`, `played_on` date réelle,
  `ingame_date` date dans l'histoire, `body`, `is_published`). Meneur et admin lisent et écrivent tout ;
  les membres lisent les comptes rendus publiés.
- `journal_notes` : notes (`entry_id` facultatif, `author_id` imposé par le déclencheur, `body`,
  `is_shared`). L'auteur et **le meneur de la campagne** lisent toujours la note, même privée ;
  les autres membres et l'admin seulement si elle est partagée. Seul l'auteur modifie ou supprime.
- `campaign_cards` : PNJ (`kind = 'pnj'`) et lieux (`'lieu'`) avec `subtitle`, `status`, `description`
  (ce que savent les joueurs), `place_id` (lieu du PNJ), `is_visible`. Les membres ne voient que les
  fiches visibles ; meneur et admin gèrent tout.
- `campaign_card_secrets` : notes secrètes du meneur, dans une table à part pour que les joueurs ne
  puissent jamais les lire (meneur et admin uniquement).
- `journal_entry_cards` : PNJ et lieux cités dans un compte rendu (lisibles si on peut lire les deux).
- `rules_sheets` : fiches de règles par système (`slug`, `title`, `icon`, `summary`, `body` au format
  simple décrit dans le script, `position`). Lecture par tous les comptes actifs, écriture par l'admin.
  Les 6 fiches de L'Appel de Cthulhu V7 sont ajoutées par le script (sans écraser les modifications).

## V5 (en place) – Création de fiche par IA

- `ai_generations` : une ligne par génération (`created_by`, `campaign_id`, `created_at`). Lecture par
  l'admin seulement ; aucune règle d'écriture, seule la fonction serveur (clé de service) ajoute des lignes.
- `ai_quota()` : renvoie `{limite: 15, utilisees, autorise}` ; le jour compte depuis minuit, heure de Paris.
- Fonction serveur `supabase/functions/generer-fiche` : vérifie que l'appelant est admin actif et que la
  limite n'est pas atteinte, appelle l'IA puis renvoie une proposition. Fournisseur : Groq gratuit
  (`openai/gpt-oss-120b`, secret `GROQ_API_KEY`) en priorité, sinon Mistral (`mistral-small-latest`,
  secret `MISTRAL_API_KEY`, offre payante depuis la fin de l'offre gratuite). Le site la vérifie (`depuisIA` dans `cthulhu7.js` :
  plages de création, compétences connues, Mythe à 0, objets du catalogue seulement) avant de l'afficher.
  Rien n'est enregistré sans clic sur « Créer la fiche ».

## V6 (en place) – Mémos de règles, import de PNJ, écran du meneur

- `campaigns.show_reminders` : rappels de règles affichés sur les fiches (par défaut oui). Changé par
  `set_campaign_reminders(campagne, oui/non)`, réservé au meneur et à l'admin.
- `adjust_character_state(fiche, clé, écart)` et `set_character_flag(fiche, clé, oui/non)` : modifient
  une valeur de `data.etat` (PV, PM, SAN, Chance, ou une case blessure/folie) sans réécrire toute la fiche.
  Elles passent par les règles habituelles (admin, meneur, propriétaire).
- La table `characters` est publiée en temps réel (`supabase_realtime`) : la fiche ouverte et l'écran du
  meneur se mettent à jour quand un autre appareil la modifie. Seul un changement d'état est fusionné
  automatiquement si la personne a des modifications en cours ; sinon un message la prévient.
- Mémos : aucune table ajoutée, ils affichent des passages (titres « ## ») des fiches `rules_sheets`
  (table de correspondance `MEMOS` dans `cthulhu7.js`).
- Import / export de PNJ et lieux : format texte décrit dans `public/js/import-pnj.js`, écrit dans
  `campaign_cards` et `campaign_card_secrets`. La fonction serveur `generer-fiche` a un mode `pnj`
  (admin, même limite quotidienne) qui propose des fiches à relire avant import.

## V7 (en place) – Lanceur de dés et historique des jets

Script : `supabase/07_des.sql`.

- Les dés sont lancés **par la base** (`roll_dice`) : le site envoie la composition du jet (groupes de
  dés d2 à d100, « garder les X plus hauts / bas », modificateur), la base tire les valeurs, calcule le
  total et la réussite si un seuil est donné. Pas de critiques ni de maladresses.
- `dice_rolls` : qui, quand, personnage, `visibility` (`table` / `prive` = joueur + meneur / `cache` =
  meneur seul), `request_id`. Les membres voient les jets `table` et `cache` (pour afficher « le meneur a
  lancé des dés en secret ») ; un jet `prive` n'est vu que par son auteur et le meneur.
- `dice_roll_details` : les dés et le total, dans une table à part, lisible seulement pour un jet `table`
  ou par l'auteur et le meneur.
- Suppression (RLS) : chacun ses propres jets, le meneur tous les jets de sa campagne.
- `dice_requests` / `dice_request_targets` : demandes de jet du meneur (raison, jet, seuil par
  personnage calculé depuis la fiche ou fixe, réponses cachées ou non). Le joueur répond par
  `answer_dice_request`, une seule fois par personnage (même si son jet est supprimé ensuite).
  `create_dice_request` ferme les demandes précédentes, `close_dice_request` clôt une demande.
- Tables publiées en temps réel : `dice_rolls`, `dice_requests`, `dice_request_targets`.

## Prévu pour la suite (non codé)

- **Autres systèmes** : nouvelle ligne dans `game_systems` + un thème CSS `body[data-theme="..."]`.

## V8 (en place) – Profils de jeu des PNJ

Script : `supabase/08_profils_pnj.sql`.

- `campaign_card_profiles` : profil de jeu d'un PNJ (`card_id`), réservé au meneur et à l'admin
  (mêmes règles que `campaign_card_secrets`, les joueurs ne le lisent jamais).
  - `source` : le profil tel qu'écrit par le meneur, au format du bloc `Profil :` de l'import
    (caractéristiques, Imp / Carrure / MVT, attaques, esquive, protection, compétences, perte de SAN,
    sortilèges, pouvoirs ; `Exemplaires :` pour un profil de groupe). Le site le lit (`public/js/systemes/cthulhu7-profil-pnj.js` depuis la V12).
  - `tracking` : suivi en jeu, un élément par exemplaire (`nom`, `pv`, `max`, `pm`, `maxPm`, `grave`).
- Les jets lancés depuis un profil passent par `roll_dice` (V7), cachés par défaut, avec une raison
  du type « Jacob Dover : Revolver calibre 45 ».
- Import / export : bloc `Profil :` (avant ou après `Secret :`). Une fiche qui ne contient que son nom
  et un profil met à jour seulement le profil d'un PNJ existant.


## V9 (en place) – Limite de fiches, jets supprimés par le meneur

Script : `supabase/09_limite_fiches_jets.sql`.

- `campaigns.max_characters_per_player` : nombre de fiches **actives** qu'un joueur peut créer
  pour lui-même dans la campagne (1 par défaut, `null` = sans limite). Réglé par le meneur ou
  l'admin avec `set_character_limit(campagne, limite)`.
- Déclencheur `characters_check_limit` : refuse la création d'une fiche (ou le retour en jeu d'une
  fiche archivée) par un joueur qui a atteint la limite. Le meneur et l'admin ne sont pas limités
  et peuvent attribuer une fiche au-delà. Les fiches existantes ne sont pas touchées.
- `dice_rolls` : seul le meneur de la campagne peut supprimer un jet (règle « jets supprimes »).
- Côté site (sans changement de base) : jets lancés depuis la fiche (`public/js/jets-fiche.js`,
  via `roll_dice` et `answer_dice_request`), info-bulles des caractéristiques
  (`DESCRIPTIONS_CARACS` dans le module du système), onglet « Ma fiche » / « Fiches »,
  ambiance appliquée seulement à l'affichage de la page suivante (plus de flash clair).


## V11 (en place) – Mothership

Script : `supabase/10_mothership.sql`.

- Nouvelle ligne `game_systems` : `mothership`, thème `mothership`. Pas encore de fiche
  (pas de module dans `public/js/systemes/`), ni de règles, ni d'objets de catalogue.
- Thème `mothership` : clair par défaut (`data-theme="mothership-labo"`), sombre au choix
  (`mothership-station`) avec le bouton ☾ / ☀ de l'en-tête. Choix gardé dans le navigateur
  (`localStorage`, clé `ambiance-mothership`). Les variantes sont listées dans `public/js/ui.js`.
- Le nom du système s'affiche à côté de « Aide JdR » dans les pages d'une campagne, d'une fiche,
  des règles et du catalogue (`choisirTheme(theme, nom)`).
- Lanceur de dés : jet proposé à l'ouverture et préréglages propres à chaque système
  (`desDuSysteme()` dans `public/js/des.js`).


## V12 (en place) – Préparation multi-système

Pas de script SQL. La fonction serveur `generer-fiche` est à redéployer.

- Tout ce qui était propre à L'Appel de Cthulhu hors de son module y est rangé :
  profils de PNJ (`systemes/cthulhu7-profil-pnj.js`, exposé en `profilPnj`), jets de
  pourcentage et paliers Normal / Difficile / Extrême, préréglage « Jet Cthulhu » (`DES`),
  étiquettes, périodes et champs d'arme du catalogue (`CATALOGUE`), consignes de l'IA
  (`CONSIGNES_IA`, `CONSIGNES_IA_PNJ`), suivi des rappels (`CLES_RAPPELS`, `suiviRappels`),
  vocabulaire (`MOTS` : « investigateurs »).
- Le site n'affiche une fonction que si le module du système la fournit. La liste complète
  est en tête de `public/js/systemes/index.js`.
- `systemes/mothership.js` ne règle que le lanceur de dés. Fiche, profils de PNJ, catalogue
  et IA restent masqués pour Mothership tant que son module ne les définit pas.
- Catalogue : les étiquettes (colonne `category`) restent libres et sont comptées par système.
  Un système dit lesquelles sont des armes (`etiquettesArmes`) et quels champs une arme a
  (`champsArme`) : Mothership pourra avoir « Armes lourdes » avec ses propres champs.
- `generer-fiche` reçoit les consignes dans la demande (`consignes`, 8 000 caractères au plus)
  et ne connaît plus aucun système.


## V13 (en place) – Fiche et PNJ Mothership

Règles suivies : « Mothership Instruction Manual » (2018). Script : `supabase/11_mothership_fiche.sql`
(aucune table nouvelle).

- Fiche Mothership dans `characters.data` : `identite` (classe, niveau, rang, pronoms, bibelot, écusson),
  `stats` (FOR, VIT, INT, COM), `sauvegardes` (SAN, PEU, COR, ARM), `etat` (`sante`, `santeMax` vide =
  2 × Force, `stress`, `resolution`, `panique`), `competences` (`id`, `niveau` forme / expert / maitre,
  `carac`, `nom` facultatif), `armes`, `conditions`, `equipement`, `credits`, `xp`, `notes`.
- `adjust_character_state` accepte aussi `sante`, `stress`, `resolution` ; `set_character_flag` accepte
  `panique` (écran du meneur).
- PNJ : même table `campaign_card_profiles`. `source` au format de
  `public/js/systemes/mothership-profil-pnj.js` (Combat, Instinct, Coups, Loyauté, Santé facultative,
  attaques) ; `tracking` : un élément par exemplaire, `pv`/`max` = Coups restants (ou Santé).
- Jets : d% du livre = `1d100 - 1` (0 à 99), réussi si ≤ valeur, double = critique (00 toujours réussi,
  99 toujours raté), avantage `2d100kl1 - 1`, désavantage `2d100kh1 - 1`, panique `2d10 ≥ Stress + 1`
  puis effet `2d10 + Stress − Résolution`.

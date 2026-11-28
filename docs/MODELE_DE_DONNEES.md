# Modèle de données

## V1 (en place)

| Table | Rôle |
|---|---|
| `game_systems` | Systèmes de jeu (`cthulhu7`). `theme` choisit l'ambiance visuelle (`body[data-theme]`). |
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

## Prévu pour la suite (non codé)

- **V3 – Inventaire** : `item_catalog` (géré par l'admin, par système) et `character_items`
  (`character_id`, `catalog_item_id` nullable, `custom_name`/`custom_description` pour les objets libres
  ajoutés par le meneur, `quantity`).
- **V4 – Création de fiche par IA** : fonction serveur (Supabase Edge Function) appelée par l'admin ou le
  meneur, pour ne pas exposer de clé d'API dans le site.
- **Autres systèmes** : nouvelle ligne dans `game_systems` + un thème CSS `body[data-theme="..."]`.

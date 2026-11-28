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

## Prévu pour la suite (non codé)

- **V2 – Fiches** : table `characters` (`id`, `campaign_id`, `owner_id` nullable pour une fiche créée
  par le meneur puis attribuée, `system_id`, `name`, `description`, `data jsonb` dont la forme dépend
  du système, `is_public` par défaut `false`). RLS : lecture par le propriétaire, le meneur de la
  campagne, l'admin, et tous les membres si `is_public` ; écriture par le propriétaire, le meneur et l'admin.
  Plusieurs personnages par joueur possibles.
- **V3 – Inventaire** : `item_catalog` (géré par l'admin, par système) et `character_items`
  (`character_id`, `catalog_item_id` nullable, `custom_name`/`custom_description` pour les objets libres
  ajoutés par le meneur, `quantity`).
- **V4 – Création de fiche par IA** : fonction serveur (Supabase Edge Function) appelée par l'admin ou le
  meneur, pour ne pas exposer de clé d'API dans le site.
- **Autres systèmes** : nouvelle ligne dans `game_systems` + un thème CSS `body[data-theme="..."]`.

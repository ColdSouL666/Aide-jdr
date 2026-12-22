-- =====================================================================
--  Aide JdR — V14 « HexaCrawl »
--  À coller en entier dans Supabase > SQL Editor, puis « Run ».
--  Le script peut être relancé sans danger (il ne supprime aucune donnée).
--
--  1. Ajoute le système de jeu HexaCrawl (ambiance « dossier », années 1920).
--  2. Permet à l'écran du meneur de donner des points (etat.points).
--  3. Demandes de jet « selon la fiche » : chaque personnage peut lancer un
--     nombre de dés différent (son rang), au lieu du même jet pour tous.
--  4. Fiches de règles HexaCrawl (modifiables ensuite depuis le site ; la
--     fiche « Talents et défauts » et la table d'objectifs servent aussi de
--     listes de choix sur les fiches de personnage).
--  Les fiches de personnage n'ont besoin d'aucune nouvelle table : elles
--  sont rangées comme les autres dans characters.data.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. LE SYSTÈME
-- ---------------------------------------------------------------------
insert into public.game_systems (id, name, theme)
values ('hexacrawl', 'HexaCrawl', 'dossier')
on conflict (id) do update set name = excluded.name, theme = excluded.theme;


-- ---------------------------------------------------------------------
-- 2. VALEURS MODIFIABLES DEPUIS L'ÉCRAN DU MENEUR
--    Comme en V13, plus « points » (points donnés par le meneur, HexaCrawl).
--    HexaCrawl range ses PV dans « pv » et sa Santé mentale dans « san ».
-- ---------------------------------------------------------------------
create or replace function public.adjust_character_state(p_character uuid, p_key text, p_delta integer)
returns json language plpgsql security invoker set search_path = '' as $$
declare
  v_etat jsonb;
begin
  -- pv, pm, san, chance : L'Appel de Cthulhu (pv, san aussi pour HexaCrawl) ;
  -- sante, stress, resolution : Mothership (V13) ; points : HexaCrawl (V14).
  if p_key not in ('pv', 'pm', 'san', 'chance', 'sante', 'stress', 'resolution', 'points')
     or p_delta is null or abs(p_delta) > 999 then
    raise exception 'ACTION_IMPOSSIBLE: valeur non modifiable';
  end if;
  update public.characters
     set data = jsonb_set(
           case when jsonb_typeof(data -> 'etat') = 'object' then data
                else jsonb_set(data, '{etat}', '{}'::jsonb) end,
           array['etat', p_key],
           to_jsonb(greatest(0, least(999,
             coalesce(case when (data -> 'etat' ->> p_key) ~ '^[0-9]+$'
                           then (data -> 'etat' ->> p_key)::integer end, 0) + p_delta))))
   where id = p_character
  returning data -> 'etat' into v_etat;
  if v_etat is null then
    raise exception 'ACTION_IMPOSSIBLE: fiche introuvable ou non modifiable';
  end if;
  return v_etat;
end;
$$;
revoke execute on function public.adjust_character_state(uuid, text, integer) from public, anon;
grant execute on function public.adjust_character_state(uuid, text, integer) to authenticated;


-- ---------------------------------------------------------------------
-- 3. DEMANDES DE JET « SELON LA FICHE »
--    Une cible peut avoir ses propres dés (ex. HexaCrawl : 2d6 garder le
--    meilleur pour un rang 2). Sans dés propres, la cible lance les dés de
--    la demande, comme avant.
-- ---------------------------------------------------------------------
alter table public.dice_request_targets add column if not exists dice jsonb;
alter table public.dice_request_targets add column if not exists modifier integer;
alter table public.dice_request_targets add column if not exists expression text;

create or replace function public.create_dice_request(
  p_campaign uuid, p_label text, p_groups jsonb, p_modifier integer, p_threshold_mode text,
  p_skill_label text, p_hidden boolean, p_targets jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_expr text;
  v_id uuid;
  t jsonb;
  v_perso record;
  v_des jsonb;
  v_modif integer;
begin
  if not public.is_campaign_gm(p_campaign) then
    raise exception 'ACTION_IMPOSSIBLE: seul le meneur peut demander un jet';
  end if;
  if coalesce(trim(p_label), '') = '' then
    raise exception 'ACTION_IMPOSSIBLE: indique la raison du jet';
  end if;
  if jsonb_typeof(p_targets) <> 'array' or jsonb_array_length(p_targets) = 0 then
    raise exception 'ACTION_IMPOSSIBLE: choisis au moins un personnage';
  end if;
  if p_threshold_mode is not null and p_threshold_mode not in ('le', 'ge') then p_threshold_mode := null; end if;
  v_expr := public.dice_expression(p_groups, coalesce(p_modifier, 0));

  update public.dice_requests set is_open = false where campaign_id = p_campaign and is_open;
  insert into public.dice_requests (campaign_id, created_by, label, expression, dice, modifier,
                                    threshold_mode, skill_label, results_hidden)
  values (p_campaign, auth.uid(), left(trim(p_label), 120), v_expr, p_groups, coalesce(p_modifier, 0),
          p_threshold_mode, nullif(left(trim(p_skill_label), 120), ''), coalesce(p_hidden, false))
  returning id into v_id;

  for t in select * from jsonb_array_elements(p_targets) loop
    select c.id, c.name, c.owner_id into v_perso
      from public.characters c
      join public.campaign_members m on m.campaign_id = c.campaign_id and m.user_id = c.owner_id
     where c.id = (t ->> 'character_id')::uuid and c.campaign_id = p_campaign and c.status = 'actif';
    if v_perso.id is null then
      raise exception 'ACTION_IMPOSSIBLE: un des personnages choisis n''a pas de joueur dans la campagne';
    end if;
    -- Dés propres à la cible (V14), vérifiés comme ceux de la demande.
    v_des := case when jsonb_typeof(t -> 'groups') = 'array' then t -> 'groups' end;
    v_modif := case when coalesce(t ->> 'modifier', '') ~ '^-?[0-9]{1,3}$' then (t ->> 'modifier')::integer else 0 end;
    insert into public.dice_request_targets (request_id, character_id, campaign_id, user_id, character_name, threshold,
                                             dice, modifier, expression)
    values (v_id, v_perso.id, p_campaign, v_perso.owner_id, v_perso.name,
            case when p_threshold_mode is not null and coalesce(t ->> 'threshold', '') ~ '^-?[0-9]{1,5}$'
                 then (t ->> 'threshold')::integer end,
            v_des, case when v_des is not null then v_modif end,
            case when v_des is not null then public.dice_expression(v_des, v_modif) end)
    on conflict do nothing;
  end loop;
  return v_id;
end;
$$;

create or replace function public.answer_dice_request(p_request uuid, p_character uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_dem public.dice_requests;
  v_cible public.dice_request_targets;
  v_jet json;
begin
  select * into v_dem from public.dice_requests where id = p_request;
  select * into v_cible from public.dice_request_targets
   where request_id = p_request and character_id = p_character
   for update;
  if v_dem.id is null or v_cible.request_id is null or v_cible.user_id <> auth.uid()
     or not public.is_campaign_member(v_dem.campaign_id) then
    raise exception 'ACTION_IMPOSSIBLE: cette demande ne te concerne pas';
  end if;
  if not v_dem.is_open then
    raise exception 'ACTION_IMPOSSIBLE: le meneur a clos cette demande';
  end if;
  if v_cible.answered_at is not null then
    raise exception 'ACTION_IMPOSSIBLE: tu as déjà répondu à cette demande';
  end if;
  v_jet := public.dice_record(v_dem.campaign_id, p_character, v_cible.character_name,
             case when v_dem.results_hidden then 'prive' else 'table' end, p_request,
             v_dem.label, coalesce(v_cible.dice, v_dem.dice),
             case when v_cible.dice is not null then coalesce(v_cible.modifier, 0) else v_dem.modifier end,
             v_dem.threshold_mode, v_cible.threshold);
  update public.dice_request_targets
     set answered_at = now(), answer_total = (v_jet ->> 'total')::integer,
         answer_success = (v_jet ->> 'success')::boolean, roll_id = (v_jet ->> 'id')::uuid
   where request_id = p_request and character_id = p_character;
  return v_jet;
end;
$$;
revoke execute on function public.create_dice_request(uuid, text, jsonb, integer, text, text, boolean, jsonb) from public, anon;
revoke execute on function public.answer_dice_request(uuid, uuid) from public, anon;
grant execute on function public.create_dice_request(uuid, text, jsonb, integer, text, text, boolean, jsonb) to authenticated;
grant execute on function public.answer_dice_request(uuid, uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 4. FICHES DE RÈGLES HEXACRAWL
--    Ajoutées seulement si elles n'existent pas encore : relancer le script
--    n'écrase pas les modifications faites depuis le site.
--    « talents-et-defauts » : chaque ligne « - **Nom** : effet » des parties
--    « ## Talents » et « ## Défauts » est proposée sur les fiches.
--    « objectifs » : chaque ligne « - » de « ## Table aléatoire » peut
--    être tirée au hasard depuis une fiche.
-- ---------------------------------------------------------------------
insert into public.rules_sheets (system_id, slug, position, icon, title, summary, body) values

('hexacrawl', 'jets-et-difficulte', 10, '🎲', 'Jets et difficulté',
 'On lance autant de d6 que le rang, seul le meilleur dé compte : 4 réussite avec tracas, 5 réussite, 6 critique.',
$txt$Pour une action dont l'issue est incertaine, on lance autant de **d6** que le **rang** de la caractéristique utilisée (Corps, Esprit ou Social, de 1 à 3). **Seul le meilleur dé compte.**

| Meilleur dé | Résultat |
| 1 | Échec avec tracas : raté, et en plus une complication |
| 2 ou 3 | Échec |
| 4 | Réussite avec tracas : c'est réussi, mais avec un prix ou une complication |
| 5 | Réussite |
| 6 | Réussite critique : réussi, avec un effet en plus |

## Difficulté
Le meneur peut rendre une action **facile** (+1 au meilleur dé) ou **difficile** (−1 au meilleur dé). Le résultat reste entre 1 et 6 : un 6 avec −1 devient une simple réussite (5), un 2 avec −1 devient un échec avec tracas (1).

## Talents et défauts
Un talent peut donner **+1 dé** ou **+1 au meilleur dé** dans sa situation ; un défaut donne −1 dé ou −1 au meilleur dé. On ne cumule pas plus de **+2 dés** et **±1 au meilleur dé** sur un même jet.

## Jet opposé
Quand deux personnages s'opposent, chacun lance sa caractéristique : le meilleur dé gagne. En cas d'égalité, on compare le deuxième meilleur dé ; si l'égalité reste, c'est celui qui se défend qui l'emporte.

Exemple : Léa (Corps 2) escalade une falaise glissante (difficile). Elle lance 2d6 : 5 et 3. Son meilleur dé, 5, devient 4 : elle arrive en haut, mais perd son chapeau et sa lanterne.$txt$),

('hexacrawl', 'creation', 20, '📝', 'Créer un personnage',
 'Rangs à répartir, un talent, PV et Santé mentale tirés aux dés.',
$txt$Chaque personnage a trois caractéristiques : **Corps** (force, endurance, adresse physique), **Esprit** (savoir, sang-froid, perception) et **Social** (parler, convaincre, mentir).

## Rangs
Chaque caractéristique commence au **rang 1**. On répartit **3 rangs de plus**, sans dépasser le rang 3 : soit 3 / 2 / 1, soit 2 / 2 / 2. Le rang est le nombre de dés lancés.

## Points de vie et Santé mentale
- **Points de vie** = 3 + 1d6 + rang de Corps (de 5 à 12).
- **Santé mentale** = 50 + 1d20 + 5 × rang d'Esprit (de 56 à 85), jamais plus de 100.
Le site tire ces valeurs depuis la fiche, en les montrant à toute la table.

## Talents
On choisit **1 talent**. On peut prendre un **défaut** pour gagner un talent de plus. La liste est dans la fiche « Talents et défauts ».

## Le reste
Un métier, un objet de départ lié au métier, une arme simple si le meneur le permet. Les **objectifs personnels** sont donnés par le meneur, ou tirés au hasard.$txt$),

('hexacrawl', 'sante-et-folie', 30, '❤️', 'Blessures, Santé mentale et folie',
 '0 PV : mort. Jets de SM en 1d100 comme pour Cthulhu, folie passagère et durable, 0 SM : folie définitive.',
$txt$## Points de vie
Les armes font des dégâts selon la fiche « Affrontements ». À **0 PV**, le personnage **meurt**.

## Récupération
Un tour **sans se déplacer sur une case de village** rend **1d3 PV**. Le talent Médecin soigne aussi (1 PV par tour, 2 sur une réussite, 3 sur un critique). La Santé mentale ne remonte que par les événements et les objectifs.

## Le jet de Santé mentale
Face à l'horreur, on lance **1d100** : réussi si le résultat est **inférieur ou égal à la Santé mentale** actuelle. Chaque horreur indique deux pertes, par exemple **0/1d4** : la première en cas de réussite, la seconde en cas d'échec. La Santé mentale reste entre 0 et 100.

| Horreur | Perte |
| Un cadavre | 0/1d3 |
| Un cadavre mutilé, un proche mort | 1/1d4 |
| Une créature étrange | 1/1d6 |
| Une horreur venue d'ailleurs | 1d4/1d8 |

## Folie passagère
Perdre **5 SM ou plus d'un coup** : jet d'**Esprit**. S'il est **réussi**, le personnage comprend trop bien ce qu'il a vu et devient fou pendant **1d6 tours** (le meneur choisit ou tire l'effet : fuite, paralysie, crise de rire, rage…).

## Folie durable
Perdre **un cinquième ou plus** de sa Santé mentale pendant la **même manche** : folie durable. Le personnage gagne un défaut lié à ce qu'il a vécu (phobie, manie, cauchemars…).

## Folie définitive
À **0 SM**, le personnage sombre dans une folie définitive : il quitte la partie.$txt$),

('hexacrawl', 'affrontements', 40, '⚔️', 'Affrontements entre joueurs',
 'Jets opposés : combat, vol à la tire, intimidation, poursuite. Dégâts des armes.',
$txt$Un affrontement se fait sur la **même case** ou une **case voisine**, et prend l'**action du tour**. Les deux joueurs lancent la caractéristique indiquée : le **meilleur dé gagne** (égalité : deuxième meilleur dé, puis le défenseur).

| Action | Attaque | Défense | Si l'attaquant gagne |
| Combat | Corps | Corps | Il inflige les dégâts de son arme |
| Vol à la tire | Social | Esprit | Il prend un objet au hasard |
| Intimidation | Social | Esprit | La cible recule d'une case et fait un jet de SM (0/1d3) |
| Poursuite | Corps | Corps | Il rattrape la cible (ou la sème s'il fuit) |

## Dégâts
| Arme | Dégâts |
| Poings | 1 |
| Couteau | 1d3 |
| Gourdin | 1d4 |
| Revolver | 1d6 |
| Fusil | 1d8 |

Un **critique** inflige les dégâts maximum. Un résultat **avec tracas** fait aussi subir une complication à l'attaquant (arme enrayée, bruit qui attire du monde, blessure légère…).$txt$),

('hexacrawl', 'talents-et-defauts', 50, '⭐', 'Talents et défauts',
 'La liste proposée sur les fiches : le meneur peut la modifier ici.',
$txt$Cette liste est proposée sur les fiches de personnage. Pour l'adapter à une ambiance (moderne, médiévale…), modifie les lignes en gardant la forme « - **Nom** : effet ». Le prix en points sert pour les talents achetés en cours de partie.

## Talents
- **Bagarreur** : +1 dé au corps à corps.
- **Pisteur** : −1 au coût de déplacement en forêt et en montagne.
- **Œil de lynx** : voit à 2 cases au lieu d'une.
- **Nerfs d'acier** : +10 aux jets de Santé mentale.
- **Érudit** : +1 dé pour déchiffrer un texte ou fouiller des ruines.
- **Baratineur** : relance un dé pour marchander ou mentir.
- **Médecin** : soigne 1 PV par tour sur une case (2 sur une réussite, 3 sur un critique).

## Défauts
- **Phobie** : −1 au meilleur dé et −10 aux jets de SM face à sa peur.
- **Boiteux** : +1 au coût de déplacement, sauf sur les routes.
- **Mauvaise réputation** : −1 dé de Social avec les PNJ des villages.

## Prix
Un talent coûte en général **3 points**, que le meneur donne en cours de partie. Les points ne servent **jamais** à monter un rang.$txt$),

('hexacrawl', 'objectifs', 60, '🎯', 'But de la partie et objectifs',
 'But fixé par la campagne, objectifs personnels secrets, table aléatoire.',
$txt$Le **but de la partie** dépend de la campagne : s'enfuir de la région, être le dernier en vie, ou avoir le plus de **points** à la fin. Les points viennent des **objectifs personnels**, secrets, que chaque joueur reçoit au début.

## Objectifs personnels
Le meneur écrit les objectifs sur les fiches, ou les fait tirer dans la table ci-dessous (bouton « Tirer un objectif » sur la fiche). Chaque objectif rapporte les points indiqués entre parenthèses, une fois atteint.

## Table aléatoire
- **1.** Rapporter l'idole de jade du temple englouti (5 points).
- **2.** Être le premier à atteindre la gare (3 points).
- **3.** Faire signer un aveu au maire du village (4 points).
- **4.** Finir la partie avec au moins trois objets (3 points).
- **5.** Photographier la créature des marais et rester sain d'esprit (5 points).
- **6.** Voler un objet à chacun des autres joueurs (4 points).
- **7.** Visiter les trois chapelles de la carte (4 points).
- **8.** Retrouver le journal du professeur Armitage (4 points).
- **9.** Ne jamais tomber sous la moitié de ses PV (3 points).
- **10.** Convaincre un PNJ de vous suivre jusqu'à la fin (4 points).
- **11.** Explorer la moitié des cases de la carte (5 points).
- **12.** Brûler le grimoire avant qu'un autre ne le lise (4 points).
- **13.** Gagner un affrontement contre chaque autre joueur (5 points).
- **14.** Rapporter une bouteille de whisky de contrebande au port (2 points).
- **15.** Être le seul à connaître l'emplacement du trésor à la fin (4 points).
- **16.** Sauver un autre joueur d'une mort certaine (3 points).
- **17.** Finir la partie sans avoir fouillé de ruine (3 points).
- **18.** Apprendre le nom de la chose sous le lac (5 points).
- **19.** Obtenir trois objets par le marchandage (3 points).
- **20.** Atteindre le phare avant la dernière manche (4 points).$txt$)

on conflict (system_id, slug) do nothing;

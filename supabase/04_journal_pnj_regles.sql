-- =====================================================================
--  Aide JdR — V4 « Journal, PNJ & lieux, fiches de règles »
--  À coller en entier dans Supabase > SQL Editor, puis « Run ».
--  Nécessite 01_fondations.sql, 02_fiches.sql et 03_inventaire.sql.
--  Le script peut être relancé sans danger (il ne supprime aucune donnée).
--
--  - Journal : comptes rendus de séance écrits par le meneur (brouillon ou
--    publié) et notes des joueurs (privées ou partagées). Le meneur lit
--    toutes les notes, même privées.
--  - PNJ et lieux : une fiche par PNJ / lieu, avec un statut et un réglage
--    « visible des joueurs ». Les notes secrètes du meneur sont rangées
--    dans une table à part, que les joueurs ne peuvent jamais lire.
--  - Règles : fiches récapitulatives par système de jeu, modifiables par
--    l'admin, lisibles par tous les comptes actifs.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. TABLES
-- ---------------------------------------------------------------------

-- Comptes rendus de séance (meneur).
create table if not exists public.journal_entries (
  id             uuid primary key default gen_random_uuid(),
  campaign_id    uuid not null references public.campaigns (id) on delete cascade,
  session_number int check (session_number between 0 and 9999),
  title          text not null check (char_length(title) between 1 and 150),
  played_on      date,                       -- date réelle de la séance
  ingame_date    text check (char_length(ingame_date) <= 100),  -- date dans l'histoire
  body           text not null default '' check (char_length(body) <= 50000),
  is_published   boolean not null default false,  -- brouillon tant que false
  created_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists journal_entries_campaign on public.journal_entries (campaign_id);

-- Notes des joueurs (et du meneur), rattachées ou non à une séance.
create table if not exists public.journal_notes (
  id          uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  entry_id    uuid references public.journal_entries (id) on delete set null,
  author_id   uuid references public.profiles (id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 20000),
  is_shared   boolean not null default false,  -- false = privée (auteur + meneur)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists journal_notes_campaign on public.journal_notes (campaign_id);
create index if not exists journal_notes_entry    on public.journal_notes (entry_id);

-- PNJ et lieux d'une campagne.
create table if not exists public.campaign_cards (
  id          uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  kind        text not null check (kind in ('pnj', 'lieu')),
  name        text not null check (char_length(name) between 1 and 120),
  subtitle    text check (char_length(subtitle) <= 200),   -- rôle (PNJ) ou ville / adresse (lieu)
  status      text check (char_length(status) <= 40),     -- Vivant, Mort, Disparu, À explorer…
  description text not null default '' check (char_length(description) <= 20000), -- ce que savent les joueurs
  place_id    uuid references public.campaign_cards (id) on delete set null,      -- lieu où trouver le PNJ
  is_visible  boolean not null default false,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists campaign_cards_campaign on public.campaign_cards (campaign_id, kind);

-- Notes secrètes du meneur sur un PNJ ou un lieu (jamais lisibles par les joueurs).
create table if not exists public.campaign_card_secrets (
  card_id    uuid primary key references public.campaign_cards (id) on delete cascade,
  gm_notes   text not null default '' check (char_length(gm_notes) <= 20000),
  updated_at timestamptz not null default now()
);

-- PNJ et lieux cités dans un compte rendu.
create table if not exists public.journal_entry_cards (
  entry_id uuid not null references public.journal_entries (id) on delete cascade,
  card_id  uuid not null references public.campaign_cards (id) on delete cascade,
  primary key (entry_id, card_id)
);
create index if not exists journal_entry_cards_card on public.journal_entry_cards (card_id);

-- Fiches de règles d'un système de jeu.
create table if not exists public.rules_sheets (
  id         uuid primary key default gen_random_uuid(),
  system_id  text not null references public.game_systems (id) on delete cascade,
  slug       text not null check (slug ~ '^[a-z0-9-]{1,60}$'),
  title      text not null check (char_length(title) between 1 and 120),
  icon       text check (char_length(icon) <= 8),
  summary    text check (char_length(summary) <= 300),
  body       text not null default '' check (char_length(body) <= 50000),
  position   int not null default 100,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (system_id, slug)
);


-- ---------------------------------------------------------------------
-- 2. FONCTIONS D'AIDE
-- ---------------------------------------------------------------------

-- Meneur (ou admin) de la campagne à laquelle appartient ce PNJ / lieu.
create or replace function public.is_card_gm(p_card uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin() or exists (
    select 1 from public.campaign_cards c
     where c.id = p_card and public.is_campaign_gm(c.campaign_id));
$$;

-- Meneur (ou admin) de la campagne de ce compte rendu.
create or replace function public.is_entry_gm(p_entry uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin() or exists (
    select 1 from public.journal_entries e
     where e.id = p_entry and public.is_campaign_gm(e.campaign_id));
$$;


-- ---------------------------------------------------------------------
-- 3. CONTRÔLES AUTOMATIQUES
-- ---------------------------------------------------------------------

create or replace function public.journal_entries_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
  else
    if new.campaign_id <> old.campaign_id then
      raise exception 'ACTION_IMPOSSIBLE: un compte rendu ne peut pas changer de campagne';
    end if;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create or replace trigger journal_entries_before_write
  before insert or update on public.journal_entries
  for each row execute function public.journal_entries_before_write();

create or replace function public.journal_notes_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.author_id := auth.uid();
    new.created_at := now();
  else
    if new.campaign_id <> old.campaign_id then
      raise exception 'ACTION_IMPOSSIBLE: une note ne peut pas changer de campagne';
    end if;
    new.author_id := old.author_id;
    new.created_at := old.created_at;
  end if;
  if new.entry_id is not null and not exists (
       select 1 from public.journal_entries
        where id = new.entry_id and campaign_id = new.campaign_id) then
    raise exception 'ACTION_IMPOSSIBLE: cette séance n''appartient pas à la campagne';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create or replace trigger journal_notes_before_write
  before insert or update on public.journal_notes
  for each row execute function public.journal_notes_before_write();

create or replace function public.campaign_cards_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
  else
    if new.campaign_id <> old.campaign_id or new.kind <> old.kind then
      raise exception 'ACTION_IMPOSSIBLE: un PNJ ou un lieu ne peut pas changer de campagne ni de type';
    end if;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  -- Le lieu associé doit être un lieu de la même campagne.
  if new.place_id is not null and not exists (
       select 1 from public.campaign_cards
        where id = new.place_id and campaign_id = new.campaign_id and kind = 'lieu'
          and id <> new.id) then
    raise exception 'ACTION_IMPOSSIBLE: ce lieu n''existe pas dans la campagne';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create or replace trigger campaign_cards_before_write
  before insert or update on public.campaign_cards
  for each row execute function public.campaign_cards_before_write();

create or replace function public.journal_entry_cards_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
       select 1 from public.journal_entries e
         join public.campaign_cards c on c.campaign_id = e.campaign_id
        where e.id = new.entry_id and c.id = new.card_id) then
    raise exception 'ACTION_IMPOSSIBLE: ce PNJ ou ce lieu n''appartient pas à la campagne';
  end if;
  return new;
end;
$$;
create or replace trigger journal_entry_cards_before_write
  before insert or update on public.journal_entry_cards
  for each row execute function public.journal_entry_cards_before_write();

create or replace function public.touch_updated()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_table_name = 'rules_sheets' then new.updated_by := auth.uid(); end if;
  return new;
end;
$$;
create or replace trigger campaign_card_secrets_touch
  before insert or update on public.campaign_card_secrets
  for each row execute function public.touch_updated();
create or replace trigger rules_sheets_touch
  before insert or update on public.rules_sheets
  for each row execute function public.touch_updated();


-- ---------------------------------------------------------------------
-- 4. RÈGLES DE SÉCURITÉ (RLS)
-- ---------------------------------------------------------------------

alter table public.journal_entries       enable row level security;
alter table public.journal_notes         enable row level security;
alter table public.campaign_cards        enable row level security;
alter table public.campaign_card_secrets enable row level security;
alter table public.journal_entry_cards   enable row level security;
alter table public.rules_sheets          enable row level security;

-- Comptes rendus : le meneur et l'admin voient tout ; les membres voient
-- les comptes rendus publiés. Seuls le meneur et l'admin écrivent.
drop policy if exists "journal lisible" on public.journal_entries;
create policy "journal lisible" on public.journal_entries
  for select to authenticated
  using (public.is_admin() or public.is_campaign_gm(campaign_id)
         or (is_published and public.is_campaign_member(campaign_id)));

drop policy if exists "journal ecrit par le meneur" on public.journal_entries;
create policy "journal ecrit par le meneur" on public.journal_entries
  for all to authenticated
  using (public.is_admin() or public.is_campaign_gm(campaign_id))
  with check (public.is_admin() or public.is_campaign_gm(campaign_id));

-- Notes : l'auteur et le meneur de la campagne voient toujours la note ;
-- les autres membres (et l'admin) seulement si elle est partagée.
drop policy if exists "notes lisibles" on public.journal_notes;
create policy "notes lisibles" on public.journal_notes
  for select to authenticated
  using ((author_id = auth.uid() and public.is_campaign_member(campaign_id))
         or public.is_campaign_gm(campaign_id)
         or (is_shared and (public.is_campaign_member(campaign_id) or public.is_admin())));

drop policy if exists "notes ajoutees" on public.journal_notes;
create policy "notes ajoutees" on public.journal_notes
  for insert to authenticated
  with check (author_id = auth.uid() and public.is_campaign_member(campaign_id));

drop policy if exists "notes modifiees par l'auteur" on public.journal_notes;
create policy "notes modifiees par l'auteur" on public.journal_notes
  for update to authenticated
  using (author_id = auth.uid() and public.is_campaign_member(campaign_id))
  with check (author_id = auth.uid() and public.is_campaign_member(campaign_id));

drop policy if exists "notes supprimees par l'auteur" on public.journal_notes;
create policy "notes supprimees par l'auteur" on public.journal_notes
  for delete to authenticated
  using (author_id = auth.uid() and public.is_campaign_member(campaign_id));

-- PNJ et lieux : visibles des membres seulement si le meneur l'a décidé.
drop policy if exists "pnj lisibles" on public.campaign_cards;
create policy "pnj lisibles" on public.campaign_cards
  for select to authenticated
  using (public.is_admin() or public.is_campaign_gm(campaign_id)
         or (is_visible and public.is_campaign_member(campaign_id)));

drop policy if exists "pnj ecrits par le meneur" on public.campaign_cards;
create policy "pnj ecrits par le meneur" on public.campaign_cards
  for all to authenticated
  using (public.is_admin() or public.is_campaign_gm(campaign_id))
  with check (public.is_admin() or public.is_campaign_gm(campaign_id));

-- Notes secrètes : meneur et admin uniquement, en lecture comme en écriture.
drop policy if exists "secrets du meneur" on public.campaign_card_secrets;
create policy "secrets du meneur" on public.campaign_card_secrets
  for all to authenticated
  using (public.is_card_gm(card_id))
  with check (public.is_card_gm(card_id));

-- Liens séance ↔ PNJ/lieu : lisibles si on peut lire les deux côtés.
drop policy if exists "liens lisibles" on public.journal_entry_cards;
create policy "liens lisibles" on public.journal_entry_cards
  for select to authenticated
  using (exists (select 1 from public.journal_entries e where e.id = entry_id)
         and exists (select 1 from public.campaign_cards c where c.id = card_id));

drop policy if exists "liens ecrits par le meneur" on public.journal_entry_cards;
create policy "liens ecrits par le meneur" on public.journal_entry_cards
  for all to authenticated
  using (public.is_entry_gm(entry_id))
  with check (public.is_entry_gm(entry_id));

-- Règles : lisibles par tous les comptes actifs, modifiées par l'admin.
drop policy if exists "regles lisibles" on public.rules_sheets;
create policy "regles lisibles" on public.rules_sheets
  for select to authenticated
  using (public.is_active_user());

drop policy if exists "regles ecrites par l'admin" on public.rules_sheets;
create policy "regles ecrites par l'admin" on public.rules_sheets
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

grant select, insert, update, delete on
  public.journal_entries, public.journal_notes, public.campaign_cards,
  public.campaign_card_secrets, public.journal_entry_cards, public.rules_sheets
  to authenticated;
revoke execute on function public.journal_entries_before_write()     from public, anon, authenticated;
revoke execute on function public.journal_notes_before_write()       from public, anon, authenticated;
revoke execute on function public.campaign_cards_before_write()      from public, anon, authenticated;
revoke execute on function public.journal_entry_cards_before_write() from public, anon, authenticated;
revoke execute on function public.touch_updated()                    from public, anon, authenticated;
grant execute on function public.is_card_gm(uuid)  to authenticated;
grant execute on function public.is_entry_gm(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 5. FICHES DE RÈGLES DE L'APPEL DE CTHULHU V7
--    Résumés rédigés pour le site (pas des extraits du livre de règles).
--    Ajoutées seulement si elles n'existent pas encore : relancer le script
--    n'écrase pas les modifications faites depuis le site.
--
--    Mise en forme du texte : « ## » titre, « - » liste, « | » tableau
--    (1re ligne = en-têtes), « > » encadré, « Exemple : » exemple,
--    **gras**, *italique*.
-- ---------------------------------------------------------------------

insert into public.rules_sheets (system_id, slug, position, icon, title, summary, body) values

('cthulhu7', 'jets-et-difficulte', 10, '🎲', 'Jets et difficulté',
 'D100, difficulté normale / difficile / extrême, dés bonus et malus, jets forcés et opposés.',
$txt$Pour une action dont l'issue est incertaine, on lance **1D100** (deux dés à dix faces : dizaines et unités). Le jet réussit si le résultat est **inférieur ou égal** à la valeur de la compétence ou de la caractéristique utilisée. Plus le meneur juge l'action dure, plus le seuil à atteindre baisse.

| Difficulté | Il faut faire au plus… | Exemple avec 60 % |
| Normale | la valeur | 60 ou moins |
| Difficile | la moitié | 30 ou moins |
| Extrême | le cinquième | 12 ou moins |

Les fiches de personnage du site affichent déjà la moitié et le cinquième à côté de chaque valeur.

> **Réussite critique :** un 01, toujours. **Maladresse :** un 100 ; ou de 96 à 100 quand la valeur visée est inférieure à 50.

## Qui fixe la difficulté ?
Le meneur, selon la situation. Face à un adversaire qui ne lance pas de dé, il se base sur la compétence de cet adversaire : moins de 50, difficulté normale ; 50 ou plus, difficile ; 90 ou plus, extrême.

## Dés bonus et dés malus
- Une circonstance favorable donne un **dé bonus** : on lance deux dés des dizaines et on garde le plus **bas**.
- Une circonstance défavorable donne un **dé malus** : on garde le plus **haut**.
- Bonus et malus s'annulent un pour un. On en cumule rarement plus de deux.

## Forcer un jet
Après un échec, le joueur peut proposer de retenter sa chance en en faisant plus : prendre son temps, forcer une serrure à coups d'épaule, insister lourdement… Il doit le justifier par ce que fait son personnage. Le meneur annonce alors ce qui risque d'arriver si ce second jet échoue, et les conséquences sont sévères. On ne force pas un jet de combat, de Santé mentale, de Chance ni de dégâts.

## Jet opposé
Quand deux personnages s'affrontent directement (bras de fer, Discrétion contre Écouter, course), chacun lance. On compare les niveaux de réussite : échec, normale, difficile, extrême, critique. Le meilleur l'emporte. En cas d'égalité, la plus haute valeur de compétence gagne.

Exemple : Harvey (Bibliothèque 60 %) cherche un registre dans des archives en désordre. Le meneur fixe la difficulté à « difficile » : il faut faire 30 ou moins. Harvey obtient 47, c'est un échec. Le joueur force le jet : Harvey passe la nuit sur place, au risque d'être surpris par le gardien.$txt$),

('cthulhu7', 'initiative-et-combat', 20, '⚔', 'Initiative et combat',
 'Ordre d''action par DEX, esquiver ou riposter, dégâts, manœuvres, armes à feu.',
$txt$## Qui agit en premier ?
Chacun agit par ordre de **DEX décroissante**. Un personnage qui tient déjà une arme à feu prête à tirer au début du combat compte comme s'il avait 50 points de DEX de plus. En cas d'égalité, la plus haute compétence de combat passe d'abord.

## Un round, une action
À son tour, chacun fait une chose : attaquer, tenter une manœuvre, fuir, lancer un sort, ou toute autre action raisonnable (ouvrir une porte, prendre une arme…). Se défendre contre une attaque ne coûte pas son action.

## Combat rapproché
L'attaquant lance **Combat rapproché**. Le défenseur choisit sa réaction et lance aussi :
- **Esquiver** (jet d'Esquive) : s'il obtient un meilleur niveau de réussite, ou le même, il évite le coup.
- **Riposter** (jet de Combat rapproché) : s'il obtient un meilleur niveau de réussite, c'est lui qui touche et inflige les dégâts. En cas d'égalité, l'attaquant l'emporte.
Les niveaux de réussite, du plus faible au plus fort : échec, normale, difficile, extrême, critique.

> **Débordé :** une fois qu'un personnage s'est défendu dans le round, les attaquants suivants obtiennent un dé bonus contre lui.

**Attaque surprise :** une victime qui ne voit pas venir le coup ne peut pas se défendre. L'attaquant obtient un dé bonus, voire une réussite automatique si le meneur le décide.

## Dégâts
On lance les dégâts de l'arme, plus l'**Impact** pour les coups portés et les objets lancés.
Sur une **réussite extrême** de l'attaquant :
- une arme perforante ou tranchante (couteau, balle, épée) **empale** : dégâts maximum, plus un second jet de dégâts de l'arme ;
- une arme contondante (poing, matraque) inflige ses dégâts maximum, Impact maximum compris.

## Manœuvres
Désarmer, immobiliser, faire tomber, pousser : on utilise Combat rapproché et on compare la **Carrure**. Si celle de la cible dépasse celle de l'attaquant, il subit un dé malus par point d'écart ; à 3 points d'écart ou plus, la manœuvre est impossible.

## Armes à feu
On lance la compétence d'arme à feu. La cible ne peut pas esquiver une balle : il n'y a pas de jet opposé.

| Distance de la cible | Difficulté |
| Jusqu'à la portée de l'arme | Normale |
| Jusqu'au double | Difficile |
| Jusqu'au quadruple | Extrême |

- **À bout portant** (à quelques pas) : un dé bonus.
- **Viser** pendant un round entier : un dé bonus pour le tir suivant.
- Cible petite, rapide (MOV 8 ou plus) ou en partie à couvert : un dé malus.
- Tirer plusieurs balles dans le round avec une arme de poing : un dé malus sur chaque tir.
- Résultat égal ou supérieur à la valeur de **Panne** de l'arme : elle s'enraye.
- **Se mettre à couvert** : une cible qui voit le tireur peut plonger à l'abri (jet d'Esquive). Si elle réussit, le tireur subit un dé malus, mais elle perd sa prochaine attaque.

Exemple : DEX 60, Mortimer agit avant le gardien (DEX 50)… sauf si le gardien a déjà son revolver en main : il compte alors 100 et tire le premier.$txt$),

('cthulhu7', 'blessures-et-soins', 30, '🩸', 'Blessures et soins',
 'Points de vie, blessure grave, personnage mourant, premiers soins et guérison.',
$txt$## Points de vie
**PV max = (CON + TAI) ÷ 10**, arrondi à l'inférieur. Le site le calcule dans le cadre « État » de la fiche.

## Blessure grave
Si une **seule attaque** fait perdre **au moins la moitié des PV max**, c'est une blessure grave :
- on coche « Blessure grave » sur la fiche ;
- le personnage tombe à terre et doit réussir un jet de **CON** pour rester conscient.

> Si une seule attaque fait perdre **plus que les PV max**, le personnage meurt sur le coup.

## Tomber à 0 PV
- **Sans blessure grave :** le personnage perd connaissance, mais sa vie n'est pas en danger.
- **Avec une blessure grave :** il est **mourant**. À la fin de chaque round, il lance sa CON : un échec, et il meurt. Des Premiers soins réussis le stabilisent pour un temps ; un jet de Médecine doit suivre pour le tirer d'affaire.

## Soigner
| Soin | Effet |
| Premiers soins (dans l'heure) | +1 PV, ou stabilise un mourant |
| Médecine (au moins une heure de travail) | +1D3 PV |

Chaque blessure ne profite qu'une fois de chacun de ces soins.

## Guérir avec le temps
- **Sans blessure grave :** on récupère 1 PV par jour de repos.
- **Avec une blessure grave :** un jet de CON par semaine. Réussite : +1D3 PV. Réussite extrême : +2D3 PV et la blessure grave est guérie. De bons soins (hôpital, repos complet) peuvent donner un dé bonus à ce jet.

Exemple : Harvey a 11 PV max. Un coup de couteau lui en retire 6 : c'est la moitié ou plus, donc une blessure grave. Il doit réussir un jet de CON pour ne pas s'évanouir.$txt$),

('cthulhu7', 'sante-mentale-et-folie', 40, '🌀', 'Santé mentale et folie',
 'Jets de SAN, pertes, folie temporaire et durable, accès de folie, regagner de la SAN.',
$txt$## Les valeurs
- **SAN de départ = POU.**
- **SAN max = 99 − Mythe de Cthulhu.** Chaque point de Mythe appris abaisse ce plafond.

## Le jet de Santé mentale
Face à l'horreur, on lance 1D100 : réussite si le résultat est inférieur ou égal à la **SAN actuelle**. La perte s'écrit sous la forme « réussite/échec ». Avec **1/1D6**, on perd 1 point en cas de réussite, 1D6 en cas d'échec. Une maladresse fait perdre le maximum possible.

## Folie temporaire
Si l'on perd **5 points ou plus en un seul jet**, on lance son **INT** :
- **INT réussie :** le personnage comprend vraiment ce qu'il a vu. Il sombre dans une folie temporaire, pour 1D10 heures.
- **INT ratée :** son esprit refuse l'horreur et l'enfouit. Pas de folie, pour cette fois.

## Folie durable
Si l'on perd, au cours d'une même journée de jeu, **un cinquième ou plus** de la SAN qu'on avait au début de cette journée, le personnage devient fou pour une longue période : des mois, jusqu'à ce qu'il soit soigné.

> **SAN à 0 :** folie définitive. Le personnage quitte la partie.

## L'accès de folie
Quand la folie survient, le personnage fait aussitôt un **accès de folie** :
- en présence des autres, le meneur prend le contrôle du personnage pendant 1D10 rounds (fuite, cris, violence, prostration…) ;
- s'il est seul, le meneur raconte ce qu'il a fait pendant 1D10 heures dont il ne garde aucun souvenir.
Il en ressort souvent avec une **phobie** ou une **manie**, à noter dans l'histoire du personnage.

## Pendant la folie
Le personnage reste fragile : toute nouvelle perte de SAN, même petite, déclenche un nouvel accès. Le meneur peut aussi lui faire voir des choses qui n'existent pas.

## Regagner de la SAN
- À la fin d'une aventure réussie : récompense fixée par le meneur.
- En phase d'expérience, chaque compétence qui atteint 90 % ou plus rapporte 2D6 SAN.
- Entre deux aventures : soins en psychanalyse ou en institution.

Exemple : Dr Mortimer (SAN 55) découvre un cadavre mutilé, perte 0/1D3. Il lance 72 : échec, il perd 2 points et passe à 53.$txt$),

('cthulhu7', 'chance', 50, '🍀', 'Chance',
 'Jets de Chance, dépenser des points pour réussir, regagner de la Chance.',
$txt$## La valeur
À la création, **Chance = 3D6 × 5**. Elle se note dans le cadre « État » de la fiche et varie au fil des parties.

## Le jet de Chance
Quand seul le hasard décide (un taxi passe-t-il ? l'arme ramassée est-elle chargée ?), on lance 1D100 : réussite si le résultat est inférieur ou égal à la Chance. Quand le sort de tout le groupe est en jeu, le meneur fait lancer le personnage qui a **la plus faible Chance**.

## Dépenser de la Chance
Règle optionnelle, à confirmer avec le meneur. Après un jet de compétence raté, le joueur peut dépenser des points de Chance, **un pour un**, pour faire baisser son résultat jusqu'au niveau de réussite voulu. Ces points sont perdus.

> **Interdit :** sur un jet de Chance, de Santé mentale ou de dégâts, sur un jet forcé, et pour effacer une maladresse. Une réussite achetée avec de la Chance ne fait pas cocher la compétence.

## Regagner de la Chance
En phase d'expérience, on lance 1D100. Si le résultat est **supérieur** à la Chance actuelle, on gagne 1D10 points (99 au maximum).

Exemple : Harvey (Crochetage 40 %) obtient 46 face à une serrure. Il dépense 6 points de Chance : 46 devient 40, la serrure cède. Sa Chance passe de 55 à 49.$txt$),

('cthulhu7', 'experience', 60, '📈', 'Expérience',
 'Cocher les compétences réussies, jets d''amélioration, phase d''expérience.',
$txt$## Cocher une compétence
Quand un personnage **réussit** un jet de compétence dans une situation qui compte, le joueur coche la case de cette compétence (☐ à gauche de chaque compétence sur la fiche du site). Une seule case par compétence, même après plusieurs réussites.

> **Pas de case pour :** Mythe de Cthulhu et Crédit (ils évoluent avec l'histoire), une réussite obtenue avec un dé bonus, une réussite achetée avec de la Chance.

## La phase d'expérience
À la fin d'une aventure (ou à un moment calme choisi par le meneur), chaque joueur, pour **chaque compétence cochée** :
- lance 1D100 ;
- si le résultat est **supérieur à la valeur** de la compétence, ou supérieur à 95, la compétence gagne **1D10** points ;
- puis il décoche la case.
Plus une compétence est haute, plus elle est difficile à améliorer.

## Bonus de maîtrise
Une compétence qui atteint **90 % ou plus** pendant cette phase rapporte **2D6 points de SAN**.

## Le reste de la phase
- Jet pour regagner de la Chance (voir la fiche « Chance »).
- Récompenses de Santé mentale données par le meneur.
- Mise à jour de l'histoire du personnage : nouvelles personnes importantes, cicatrices, phobies, ouvrages trouvés…

Exemple : Harvey a coché Bibliothèque (60 %). Il lance 83, plus que 60 : il gagne 1D10 et obtient 4. Bibliothèque passe à 64 %.$txt$)

on conflict (system_id, slug) do nothing;

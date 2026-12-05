-- =====================================================================
--  Aide JdR — V7 « Lanceur de dés et historique des jets »
--  À coller en entier dans Supabase > SQL Editor, puis « Run ».
--  Nécessite les scripts 01 à 06.
--  Le script peut être relancé sans danger (il ne supprime aucune donnée).
--
--  - Les dés sont lancés PAR LA BASE (fonction roll_dice) : personne ne
--    peut inventer son résultat. Le site envoie seulement la composition
--    du jet (groupes de dés, « garder les X plus hauts / bas », modificateur).
--  - Historique partagé avec la table, en direct. Trois visibilités :
--      table : toute la table voit le jet ;
--      prive : jet d'un joueur, visible par lui et le meneur ;
--      cache : jet caché du meneur. Les joueurs voient seulement
--              « le meneur a lancé des dés en secret », jamais le résultat.
--    Le détail d'un jet est rangé dans une table à part (dice_roll_details)
--    que la base ne montre qu'aux bonnes personnes.
--  - Suppression d'un jet : un joueur supprime seulement ses propres jets,
--    le meneur peut supprimer tous les jets de sa campagne.
--  - Le meneur peut demander un jet à des joueurs (dice_requests) et voir
--    les réponses. Une réponse ne peut être donnée qu'une fois, même si
--    le jet est ensuite supprimé de l'historique.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. TABLES
-- ---------------------------------------------------------------------

-- Demandes de jet du meneur.
create table if not exists public.dice_requests (
  id             uuid primary key default gen_random_uuid(),
  campaign_id    uuid not null references public.campaigns(id) on delete cascade,
  created_by     uuid not null references public.profiles(id) on delete cascade,
  label          text not null check (char_length(label) between 1 and 120),
  expression     text not null check (char_length(expression) between 1 and 300),
  dice           jsonb not null,                 -- groupes de dés validés
  modifier       integer not null default 0,
  threshold_mode text check (threshold_mode in ('le', 'ge')),   -- null = pas de seuil
  skill_label    text check (char_length(skill_label) <= 120),  -- compétence utilisée pour le seuil
  results_hidden boolean not null default false, -- réponses visibles du meneur seul
  is_open        boolean not null default true,
  created_at     timestamptz not null default now()
);
create index if not exists dice_requests_campagne on public.dice_requests (campaign_id, created_at desc);

-- Jets de dés : ce que toute la table peut savoir (qui, quand, visibilité).
create table if not exists public.dice_rolls (
  id             uuid primary key default gen_random_uuid(),
  campaign_id    uuid not null references public.campaigns(id) on delete cascade,
  author_id      uuid not null references public.profiles(id) on delete cascade,
  character_id   uuid references public.characters(id) on delete set null,
  character_name text check (char_length(character_name) <= 200),
  visibility     text not null default 'table' check (visibility in ('table', 'prive', 'cache')),
  request_id     uuid references public.dice_requests(id) on delete set null,
  created_at     timestamptz not null default now()
);
create index if not exists dice_rolls_campagne on public.dice_rolls (campaign_id, created_at desc);

-- Détail d'un jet (les dés, le total). Lisible par toute la table pour un
-- jet « table », sinon seulement par l'auteur et le meneur.
create table if not exists public.dice_roll_details (
  roll_id        uuid primary key references public.dice_rolls(id) on delete cascade,
  campaign_id    uuid not null references public.campaigns(id) on delete cascade,
  author_id      uuid not null references public.profiles(id) on delete cascade,
  visibility     text not null check (visibility in ('table', 'prive', 'cache')),
  label          text check (char_length(label) <= 120),
  expression     text not null,
  groups         jsonb not null,                 -- [{n, f, garde, k, signe, des: [{v, g}], somme}]
  modifier       integer not null default 0,
  total          integer not null,
  threshold_mode text check (threshold_mode in ('le', 'ge')),
  threshold      integer,
  success        boolean
);

-- Personnes à qui une demande est adressée, et leur réponse.
create table if not exists public.dice_request_targets (
  request_id     uuid not null references public.dice_requests(id) on delete cascade,
  character_id   uuid not null references public.characters(id) on delete cascade,
  campaign_id    uuid not null references public.campaigns(id) on delete cascade,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  character_name text not null,
  threshold      integer,
  answered_at    timestamptz,
  answer_total   integer,
  answer_success boolean,
  roll_id        uuid references public.dice_rolls(id) on delete set null,
  primary key (request_id, character_id)
);
create index if not exists dice_request_targets_joueur on public.dice_request_targets (user_id, answered_at);


-- ---------------------------------------------------------------------
-- 2. RÈGLES D'ACCÈS (RLS)
--    Aucune règle d'ajout ni de modification : les jets et les demandes
--    passent uniquement par les fonctions de la partie 3.
-- ---------------------------------------------------------------------
alter table public.dice_requests        enable row level security;
alter table public.dice_rolls           enable row level security;
alter table public.dice_roll_details    enable row level security;
alter table public.dice_request_targets enable row level security;

-- Historique : les membres voient les jets « table » et les jets cachés du
-- meneur (sans leur détail) ; un jet « prive » n'est vu que par son auteur
-- et le meneur. L'admin voit ce que voit un joueur.
drop policy if exists "jets lisibles" on public.dice_rolls;
create policy "jets lisibles" on public.dice_rolls
  for select to authenticated
  using (
    (public.is_campaign_member(campaign_id) or public.is_admin())
    and (visibility in ('table', 'cache')
         or (author_id = auth.uid() and public.is_active_user())
         or public.is_campaign_gm(campaign_id))
  );

-- Suppression : chacun ses propres jets, le meneur tous les jets.
drop policy if exists "jets supprimes" on public.dice_rolls;
create policy "jets supprimes" on public.dice_rolls
  for delete to authenticated
  using (
    (author_id = auth.uid() and public.is_campaign_member(campaign_id))
    or public.is_campaign_gm(campaign_id)
  );

-- Détail : jets « table » pour toute la table, sinon auteur et meneur.
drop policy if exists "details lisibles" on public.dice_roll_details;
create policy "details lisibles" on public.dice_roll_details
  for select to authenticated
  using (
    (public.is_campaign_member(campaign_id) or public.is_admin())
    and (visibility = 'table'
         or (author_id = auth.uid() and public.is_active_user())
         or public.is_campaign_gm(campaign_id))
  );

-- Demandes : le meneur, et chaque joueur pour les lignes qui le concernent.
drop policy if exists "cibles lisibles" on public.dice_request_targets;
create policy "cibles lisibles" on public.dice_request_targets
  for select to authenticated
  using (
    (user_id = auth.uid() and public.is_campaign_member(campaign_id))
    or public.is_campaign_gm(campaign_id)
  );

drop policy if exists "demandes lisibles" on public.dice_requests;
create policy "demandes lisibles" on public.dice_requests
  for select to authenticated
  using (
    public.is_campaign_gm(campaign_id)
    or (public.is_campaign_member(campaign_id) and exists (
          select 1 from public.dice_request_targets t
          where t.request_id = id and t.user_id = auth.uid()))
  );

grant select on public.dice_requests, public.dice_roll_details, public.dice_request_targets to authenticated;
grant select, delete on public.dice_rolls to authenticated;


-- ---------------------------------------------------------------------
-- 3. FONCTIONS
-- ---------------------------------------------------------------------

-- Vérifie la composition d'un jet et renvoie son écriture (ex. « 3d6 + 2d10kh1 - 1d4 + 2 »).
-- Groupes : [{n: nombre de dés, f: faces, garde: tout|haut|bas, k: combien garder, signe: 1|-1}]
create or replace function public.dice_expression(p_groups jsonb, p_modifier integer)
returns text language plpgsql immutable set search_path = '' as $$
declare
  g jsonb;
  v_n integer; v_f integer; v_k integer; v_signe integer; v_garde text;
  v_total_des integer := 0;
  v_texte text := '';
  v_morceau text;
begin
  if jsonb_typeof(p_groups) <> 'array' or jsonb_array_length(p_groups) not between 1 and 10 then
    raise exception 'ACTION_IMPOSSIBLE: il faut entre 1 et 10 groupes de dés';
  end if;
  if p_modifier is null or abs(p_modifier) > 999 then
    raise exception 'ACTION_IMPOSSIBLE: le modificateur doit être entre -999 et 999';
  end if;
  for g in select * from jsonb_array_elements(p_groups) loop
    if jsonb_typeof(g) <> 'object' or coalesce(g ->> 'n', '') !~ '^[0-9]{1,3}$'
       or coalesce(g ->> 'f', '') !~ '^[0-9]{1,3}$' then
      raise exception 'ACTION_IMPOSSIBLE: groupe de dés invalide';
    end if;
    v_n := (g ->> 'n')::integer;
    v_f := (g ->> 'f')::integer;
    v_garde := coalesce(g ->> 'garde', 'tout');
    v_signe := case when g ->> 'signe' = '-1' then -1 else 1 end;
    v_k := case when coalesce(g ->> 'k', '') ~ '^[0-9]{1,3}$' then (g ->> 'k')::integer else v_n end;
    if v_f not in (2, 3, 4, 6, 8, 10, 12, 20, 100) then
      raise exception 'ACTION_IMPOSSIBLE: dé d% inconnu', v_f;
    end if;
    if v_n not between 1 and 50 then
      raise exception 'ACTION_IMPOSSIBLE: entre 1 et 50 dés par groupe';
    end if;
    if v_garde not in ('tout', 'haut', 'bas') then
      raise exception 'ACTION_IMPOSSIBLE: choix des dés gardés invalide';
    end if;
    if v_garde <> 'tout' and v_k not between 1 and v_n then
      raise exception 'ACTION_IMPOSSIBLE: on ne peut pas garder % dés sur %', v_k, v_n;
    end if;
    v_total_des := v_total_des + v_n;
    v_morceau := v_n || 'd' || v_f ||
      case when v_garde = 'tout' or v_k >= v_n then ''
           when v_garde = 'haut' then 'kh' || v_k else 'kl' || v_k end;
    v_texte := case when v_texte = '' then (case when v_signe = -1 then '-' else '' end) || v_morceau
                    else v_texte || (case when v_signe = -1 then ' - ' else ' + ' end) || v_morceau end;
  end loop;
  if v_total_des > 100 then
    raise exception 'ACTION_IMPOSSIBLE: 100 dés au plus par jet';
  end if;
  if p_modifier <> 0 then
    v_texte := v_texte || (case when p_modifier > 0 then ' + ' else ' - ' end) || abs(p_modifier);
  end if;
  return v_texte;
end;
$$;

-- Lance les dés (composition déjà vérifiée). Renvoie {groups, total}.
create or replace function public.dice_throw(p_groups jsonb, p_modifier integer)
returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  g jsonb;
  v_n integer; v_f integer; v_k integer; v_signe integer; v_garde text;
  v_vals integer[];
  v_gardes integer[];
  v_des jsonb;
  v_somme integer;
  v_total integer := p_modifier;
  v_res jsonb := '[]'::jsonb;
begin
  for g in select * from jsonb_array_elements(p_groups) loop
    v_n := (g ->> 'n')::integer;
    v_f := (g ->> 'f')::integer;
    v_garde := coalesce(g ->> 'garde', 'tout');
    v_signe := case when g ->> 'signe' = '-1' then -1 else 1 end;
    v_k := case when coalesce(g ->> 'k', '') ~ '^[0-9]{1,3}$' then (g ->> 'k')::integer else v_n end;
    if v_garde = 'tout' or v_k >= v_n then v_garde := 'tout'; v_k := v_n; end if;

    select array_agg(1 + floor(random() * v_f)::integer) into v_vals from generate_series(1, v_n);

    -- Positions des dés gardés : les k plus hauts (ou plus bas).
    select array_agg(i) into v_gardes from (
      select i from generate_subscripts(v_vals, 1) as i
      order by case when v_garde = 'bas' then v_vals[i] else -v_vals[i] end, i
      limit v_k) s;

    select jsonb_agg(jsonb_build_object('v', v_vals[i], 'g', i = any (v_gardes)) order by i),
           coalesce(sum(v_vals[i]) filter (where i = any (v_gardes)), 0)
      into v_des, v_somme
      from generate_subscripts(v_vals, 1) as i;

    v_somme := v_somme * v_signe;
    v_total := v_total + v_somme;
    v_res := v_res || jsonb_build_array(jsonb_build_object(
      'n', v_n, 'f', v_f, 'garde', v_garde, 'k', v_k, 'signe', v_signe, 'des', v_des, 'somme', v_somme));
  end loop;
  return jsonb_build_object('groups', v_res, 'total', v_total);
end;
$$;

-- Enregistre un jet (utilisé par roll_dice et answer_dice_request).
create or replace function public.dice_record(
  p_campaign uuid, p_character uuid, p_character_name text, p_visibility text, p_request uuid,
  p_label text, p_groups jsonb, p_modifier integer, p_threshold_mode text, p_threshold integer)
returns json language plpgsql volatile set search_path = '' as $$
declare
  v_expr text := public.dice_expression(p_groups, p_modifier);
  v_jet jsonb := public.dice_throw(p_groups, p_modifier);
  v_total integer := (v_jet ->> 'total')::integer;
  v_succes boolean;
  v_id uuid;
  v_cree timestamptz;
begin
  if p_threshold_mode is not null and p_threshold is null then p_threshold_mode := null; end if;
  if p_threshold_mode is null then p_threshold := null; end if;
  v_succes := case p_threshold_mode when 'le' then v_total <= p_threshold
                                    when 'ge' then v_total >= p_threshold end;
  insert into public.dice_rolls (campaign_id, author_id, character_id, character_name, visibility, request_id)
  values (p_campaign, auth.uid(), p_character, p_character_name, p_visibility, p_request)
  returning id, created_at into v_id, v_cree;
  insert into public.dice_roll_details (roll_id, campaign_id, author_id, visibility, label, expression,
                                        groups, modifier, total, threshold_mode, threshold, success)
  values (v_id, p_campaign, auth.uid(), p_visibility, nullif(left(trim(p_label), 120), ''), v_expr,
          v_jet -> 'groups', p_modifier, v_total, p_threshold_mode, p_threshold, v_succes);
  return json_build_object('id', v_id, 'created_at', v_cree, 'visibility', p_visibility,
    'character_id', p_character, 'character_name', p_character_name, 'request_id', p_request,
    'label', nullif(left(trim(p_label), 120), ''), 'expression', v_expr, 'groups', v_jet -> 'groups',
    'modifier', p_modifier, 'total', v_total, 'threshold_mode', p_threshold_mode,
    'threshold', p_threshold, 'success', v_succes);
end;
$$;
revoke execute on function public.dice_throw(jsonb, integer) from public, anon, authenticated;
revoke execute on function public.dice_record(uuid, uuid, text, text, uuid, text, jsonb, integer, text, integer)
  from public, anon, authenticated;

-- Jet libre d'un membre de la campagne.
-- p_visibility : 'table', 'prive' (joueur : lui + le meneur) ou 'cache' (meneur seul).
create or replace function public.roll_dice(
  p_campaign uuid, p_groups jsonb, p_modifier integer default 0, p_label text default null,
  p_threshold_mode text default null, p_threshold integer default null,
  p_visibility text default 'table', p_character uuid default null)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_meneur boolean := public.is_campaign_gm(p_campaign);
  v_nom text;
begin
  if not public.is_campaign_member(p_campaign) then
    raise exception 'ACTION_IMPOSSIBLE: seuls les membres de la campagne peuvent lancer les dés ici';
  end if;
  if p_visibility not in ('table', 'prive', 'cache') then p_visibility := 'table'; end if;
  if v_meneur and p_visibility = 'prive' then p_visibility := 'cache'; end if;
  if not v_meneur and p_visibility = 'cache' then p_visibility := 'prive'; end if;
  if p_threshold_mode is not null and p_threshold_mode not in ('le', 'ge') then p_threshold_mode := null; end if;
  if p_threshold is not null and abs(p_threshold) > 99999 then
    raise exception 'ACTION_IMPOSSIBLE: seuil trop grand';
  end if;
  if p_character is not null then
    select name into v_nom from public.characters
     where id = p_character and campaign_id = p_campaign
       and (owner_id = auth.uid() or v_meneur);
    if v_nom is null then
      raise exception 'ACTION_IMPOSSIBLE: personnage introuvable';
    end if;
  end if;
  return public.dice_record(p_campaign, p_character, v_nom, p_visibility, null,
                            p_label, p_groups, coalesce(p_modifier, 0), p_threshold_mode, p_threshold);
end;
$$;

-- Le meneur demande un jet à des personnages de sa campagne.
-- p_targets : [{character_id, threshold}] (threshold vide = pas de seuil pour ce personnage).
-- Une nouvelle demande ferme les précédentes.
create or replace function public.create_dice_request(
  p_campaign uuid, p_label text, p_groups jsonb, p_modifier integer, p_threshold_mode text,
  p_skill_label text, p_hidden boolean, p_targets jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_expr text;
  v_id uuid;
  t jsonb;
  v_perso record;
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
    insert into public.dice_request_targets (request_id, character_id, campaign_id, user_id, character_name, threshold)
    values (v_id, v_perso.id, p_campaign, v_perso.owner_id, v_perso.name,
            case when p_threshold_mode is not null and coalesce(t ->> 'threshold', '') ~ '^-?[0-9]{1,5}$'
                 then (t ->> 'threshold')::integer end)
    on conflict do nothing;
  end loop;
  return v_id;
end;
$$;

-- Le meneur clôt une demande (les joueurs ne peuvent plus y répondre).
create or replace function public.close_dice_request(p_request uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.dice_requests set is_open = false
   where id = p_request and public.is_campaign_gm(campaign_id);
  if not found then
    raise exception 'ACTION_IMPOSSIBLE: demande introuvable';
  end if;
end;
$$;

-- Un joueur répond à une demande : la base lance les dés demandés, avec le
-- seuil fixé par le meneur. Une seule réponse par personnage.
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
             v_dem.label, v_dem.dice, v_dem.modifier, v_dem.threshold_mode, v_cible.threshold);
  update public.dice_request_targets
     set answered_at = now(), answer_total = (v_jet ->> 'total')::integer,
         answer_success = (v_jet ->> 'success')::boolean, roll_id = (v_jet ->> 'id')::uuid
   where request_id = p_request and character_id = p_character;
  return v_jet;
end;
$$;

revoke execute on function public.roll_dice(uuid, jsonb, integer, text, text, integer, text, uuid) from public, anon;
revoke execute on function public.create_dice_request(uuid, text, jsonb, integer, text, text, boolean, jsonb) from public, anon;
revoke execute on function public.close_dice_request(uuid) from public, anon;
revoke execute on function public.answer_dice_request(uuid, uuid) from public, anon;
grant execute on function public.dice_expression(jsonb, integer) to authenticated;
grant execute on function public.roll_dice(uuid, jsonb, integer, text, text, integer, text, uuid) to authenticated;
grant execute on function public.create_dice_request(uuid, text, jsonb, integer, text, text, boolean, jsonb) to authenticated;
grant execute on function public.close_dice_request(uuid) to authenticated;
grant execute on function public.answer_dice_request(uuid, uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 4. EN DIRECT
--    Le fil de la table, les demandes et les réponses se mettent à jour
--    sans recharger la page (les règles de lecture s'appliquent).
-- ---------------------------------------------------------------------
do $$
declare
  v_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array array['dice_rolls', 'dice_requests', 'dice_request_targets'] loop
      if not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_table) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end loop;
  end if;
end;
$$;

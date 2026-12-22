-- =====================================================================
--  Aide JdR — V15 « Carte HexaCrawl »
--  À coller en entier dans Supabase > SQL Editor, puis « Run ».
--  Le script peut être relancé sans danger (il ne supprime aucune donnée).
--
--  Carte hexagonale (côtés plats au nord et au sud, colonnes impaires
--  décalées vers le bas), types de cases propres à chaque campagne (nom,
--  coût de déplacement, images de tuiles), contenus des cases (événements,
--  PNJ, objets, lieux), pions et tours de jeu.
--
--  Brouillard de guerre PAR JOUEUR, garanti par la base : les joueurs ne
--  lisent jamais les tables de la carte directement. Ils passent par la
--  fonction hex_vue, qui ne renvoie que ce que leur personnage a vu. Seul
--  le meneur lit et modifie les tables.
--
--  Images des tuiles : dossier de stockage « hexacrawl » (lecture publique,
--  écriture par le meneur de la campagne). Les types de cases ne sont pas
--  secrets ; ce qui est caché, c'est OÙ ils sont sur la carte.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. TABLES
-- ---------------------------------------------------------------------
create table if not exists public.hex_maps (
  id            uuid primary key default gen_random_uuid(),
  campaign_id   uuid not null references public.campaigns (id) on delete cascade,
  name          text not null default 'Carte' check (char_length(name) between 1 and 100),
  cols          smallint not null check (cols between 3 and 30),
  rows          smallint not null check (rows between 3 and 30),
  is_active     boolean not null default true,
  round         integer not null default 1,
  turn_order    uuid[] not null default '{}',     -- personnages, dans l'ordre de jeu
  turn_index    integer not null default 0,
  pm_per_turn   smallint not null default 3 check (pm_per_turn between 1 and 20),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists hex_maps_campagne on public.hex_maps (campaign_id);

-- Types de cases : propres à la campagne (ambiance 1920, médiévale…).
-- cost null = infranchissable.
create table if not exists public.hex_terrains (
  id          uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 60),
  cost        smallint check (cost between 1 and 9),
  color       text not null default '#b9a77a' check (color ~ '^#[0-9a-fA-F]{6}$'),
  images      text[] not null default '{}',       -- chemins dans le stockage « hexacrawl »
  position    integer not null default 100,
  created_at  timestamptz not null default now()
);
create index if not exists hex_terrains_campagne on public.hex_terrains (campaign_id);

create table if not exists public.hex_tiles (
  map_id     uuid not null references public.hex_maps (id) on delete cascade,
  c          smallint not null,
  r          smallint not null,
  terrain_id uuid references public.hex_terrains (id) on delete set null,
  name       text check (char_length(name) <= 60),    -- nom de lieu affiché sur la case
  primary key (map_id, c, r)
);

-- Contenu d'une case. hidden = il faut fouiller la case pour le trouver.
-- test = { "carac": "CORPS", "mod": -1, "pv": 2, "sm": 3, "echec": "texte" }
create table if not exists public.hex_contents (
  id         uuid primary key default gen_random_uuid(),
  map_id     uuid not null references public.hex_maps (id) on delete cascade,
  c          smallint not null,
  r          smallint not null,
  kind       text not null check (kind in ('evenement', 'pnj', 'objet', 'lieu')),
  title      text not null check (char_length(title) between 1 and 120),
  body       text not null default '' check (char_length(body) <= 4000),
  gm_note    text not null default '' check (char_length(gm_note) <= 4000),
  hidden     boolean not null default false,
  test       jsonb,
  taken_by   uuid references public.characters (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists hex_contents_case on public.hex_contents (map_id, c, r);

-- Vision de chaque personnage : 1 = case aperçue (terrain), 2 = explorée.
create table if not exists public.hex_vision (
  map_id       uuid not null references public.hex_maps (id) on delete cascade,
  character_id uuid not null references public.characters (id) on delete cascade,
  c            smallint not null,
  r            smallint not null,
  level        smallint not null check (level in (1, 2)),
  primary key (map_id, character_id, c, r)
);

create table if not exists public.hex_tokens (
  map_id       uuid not null references public.hex_maps (id) on delete cascade,
  character_id uuid not null references public.characters (id) on delete cascade,
  c            smallint not null,
  r            smallint not null,
  pm           smallint not null default 3,
  searched     boolean not null default false,       -- a déjà fouillé ce tour-ci
  color        text not null default '#7c2516' check (color ~ '^#[0-9a-fA-F]{6}$'),
  primary key (map_id, character_id)
);

-- Contenus découverts par chaque personnage.
create table if not exists public.hex_discoveries (
  map_id       uuid not null references public.hex_maps (id) on delete cascade,
  character_id uuid not null references public.characters (id) on delete cascade,
  content_id   uuid not null references public.hex_contents (id) on delete cascade,
  found_at     timestamptz not null default now(),
  primary key (character_id, content_id)
);

-- Journal de la carte : character_id null = visible par toute la table.
create table if not exists public.hex_log (
  id           bigint generated always as identity primary key,
  map_id       uuid not null references public.hex_maps (id) on delete cascade,
  character_id uuid references public.characters (id) on delete cascade,
  text         text not null check (char_length(text) <= 500),
  created_at   timestamptz not null default now()
);
create index if not exists hex_log_carte on public.hex_log (map_id, created_at);


-- ---------------------------------------------------------------------
-- 2. OUTILS
-- ---------------------------------------------------------------------
create or replace function public.hex_campaign(p_map uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select campaign_id from public.hex_maps where id = p_map;
$$;

-- Distance entre deux cases (colonnes impaires décalées vers le bas).
create or replace function public.hex_dist(c1 integer, r1 integer, c2 integer, r2 integer)
returns integer language sql immutable set search_path = '' as $$
  select greatest(abs(c1 - c2),
                  abs((r1 - (c1 - (c1 & 1)) / 2) - (r2 - (c2 - (c2 & 1)) / 2)),
                  abs((-c1 - (r1 - (c1 - (c1 & 1)) / 2)) - (-c2 - (r2 - (c2 - (c2 & 1)) / 2))));
$$;

-- Rayon de vision d'un personnage : 1 case, 2 avec le talent Œil de lynx.
create or replace function public.hex_vision_radius(p_character uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select case when exists (
    select 1 from public.characters ch, jsonb_array_elements(case when jsonb_typeof(ch.data -> 'talents') = 'array'
                                                                  then ch.data -> 'talents' else '[]'::jsonb end) t
     where ch.id = p_character
       and translate(lower(coalesce(t ->> 'nom', '')), 'œ', 'o') in ('oil de lynx', 'oeil de lynx')
       and coalesce((t ->> 'defaut')::boolean, false) = false)
  then 2 else 1 end;
$$;

-- Le personnage explore une case : elle devient explorée, les cases dans
-- son rayon deviennent aperçues, et il découvre les contenus visibles de la
-- case (pas ceux qu'il faut fouiller). Renvoie les contenus découverts.
create or replace function public.hex_explore(p_map uuid, p_character uuid, p_c integer, p_r integer)
returns setof uuid language plpgsql security definer set search_path = '' as $$
declare
  v_map public.hex_maps;
  v_rayon integer := public.hex_vision_radius(p_character);
begin
  select * into v_map from public.hex_maps where id = p_map;
  insert into public.hex_vision (map_id, character_id, c, r, level)
  select p_map, p_character, cc, rr, case when cc = p_c and rr = p_r then 2 else 1 end
    from generate_series(greatest(0, p_c - v_rayon), least(v_map.cols - 1, p_c + v_rayon)) cc,
         generate_series(greatest(0, p_r - v_rayon - 1), least(v_map.rows - 1, p_r + v_rayon + 1)) rr
   where public.hex_dist(cc, rr, p_c, p_r) <= v_rayon
  on conflict (map_id, character_id, c, r) do update set level = greatest(public.hex_vision.level, excluded.level);

  return query
  insert into public.hex_discoveries (map_id, character_id, content_id)
  select p_map, p_character, x.id from public.hex_contents x
   where x.map_id = p_map and x.c = p_c and x.r = p_r and not x.hidden
     and (x.taken_by is null or x.taken_by = p_character)
  on conflict do nothing
  returning content_id;
end;
$$;
revoke execute on function public.hex_explore(uuid, uuid, integer, integer) from public, anon, authenticated;

-- Qui peut agir pour ce personnage : son joueur, ou le meneur.
create or replace function public.hex_check_player(p_map uuid, p_character uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  v_camp uuid := public.hex_campaign(p_map);
begin
  if v_camp is null then raise exception 'ACTION_IMPOSSIBLE: carte introuvable'; end if;
  if public.is_campaign_gm(v_camp) then return true; end if;
  if not exists (select 1 from public.characters where id = p_character and campaign_id = v_camp and owner_id = auth.uid())
     or not public.is_campaign_member(v_camp) then
    raise exception 'ACTION_IMPOSSIBLE: ce personnage n''est pas le tien';
  end if;
  return false;
end;
$$;
revoke execute on function public.hex_check_player(uuid, uuid) from public, anon, authenticated;

-- Le tour est-il celui de ce personnage ? (sans ordre de jeu : chacun joue)
create or replace function public.hex_check_turn(p_map uuid, p_character uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  v_map public.hex_maps;
begin
  select * into v_map from public.hex_maps where id = p_map;
  if cardinality(v_map.turn_order) > 0
     and v_map.turn_order[(v_map.turn_index % cardinality(v_map.turn_order)) + 1] <> p_character then
    raise exception 'ACTION_IMPOSSIBLE: ce n''est pas le tour de ce personnage';
  end if;
end;
$$;
revoke execute on function public.hex_check_turn(uuid, uuid) from public, anon, authenticated;

create or replace function public.hex_touch(p_map uuid)
returns void language sql security definer set search_path = '' as $$
  update public.hex_maps set updated_at = now() where id = p_map;
$$;
revoke execute on function public.hex_touch(uuid) from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 3. CE QUE VOIT CHACUN : hex_vue
--    Meneur sans personnage : tout. Meneur avec un personnage : la carte
--    telle que ce personnage la voit (« Carte vue par »). Joueur : la carte
--    de son personnage, rien d'autre.
-- ---------------------------------------------------------------------
create or replace function public.hex_vue(p_map uuid, p_character uuid default null)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_map public.hex_maps;
  v_meneur boolean;
  v_perso uuid := p_character;
  v_tout boolean;
  v_rayon integer;
  v_pion public.hex_tokens;
begin
  select * into v_map from public.hex_maps where id = p_map;
  if v_map.id is null or not (public.is_campaign_member(v_map.campaign_id) or public.is_admin()) then
    raise exception 'ACTION_IMPOSSIBLE: carte introuvable';
  end if;
  v_meneur := public.is_campaign_gm(v_map.campaign_id) or public.is_admin();
  if not v_meneur then
    if v_perso is null then
      select t.character_id into v_perso from public.hex_tokens t join public.characters ch on ch.id = t.character_id
       where t.map_id = p_map and ch.owner_id = auth.uid() limit 1;
    elsif not exists (select 1 from public.characters where id = v_perso and owner_id = auth.uid()) then
      raise exception 'ACTION_IMPOSSIBLE: ce personnage n''est pas le tien';
    end if;
  end if;
  v_tout := v_meneur and v_perso is null;
  select * into v_pion from public.hex_tokens where map_id = p_map and character_id = v_perso;
  v_rayon := case when v_perso is null then 0 else public.hex_vision_radius(v_perso) end;

  return json_build_object(
    'meneur', v_meneur,
    'personnage', v_perso,
    'carte', json_build_object('id', v_map.id, 'name', v_map.name, 'cols', v_map.cols, 'rows', v_map.rows,
       'round', v_map.round, 'turn_order', v_map.turn_order, 'turn_index', v_map.turn_index,
       'pm_per_turn', v_map.pm_per_turn, 'is_active', v_map.is_active,
       'actif', case when cardinality(v_map.turn_order) > 0
                     then v_map.turn_order[(v_map.turn_index % cardinality(v_map.turn_order)) + 1] end),
    'rayon', v_rayon,
    'terrains', coalesce((select json_agg(json_build_object('id', t.id, 'name', t.name, 'cost', t.cost,
        'color', t.color, 'images', t.images, 'position', t.position) order by t.position, t.name)
        from public.hex_terrains t where t.campaign_id = v_map.campaign_id), '[]'),
    -- cases : niveau 2 = explorée, 1 = aperçue (null pour le meneur qui voit tout)
    'cases', coalesce((select json_agg(json_build_object('c', x.c, 'r', x.r, 't', x.terrain_id,
        'nom', case when v_tout or v.level = 2 then x.name end, 'niveau', v.level))
        from public.hex_tiles x
        left join public.hex_vision v on v.map_id = x.map_id and v.character_id = v_perso and v.c = x.c and v.r = x.r
        where x.map_id = p_map and (v_tout or v.level is not null)), '[]'),
    -- pions : tous pour le meneur ; sinon le sien et ceux dans son rayon de vision
    'pions', coalesce((select json_agg(json_build_object('character_id', t.character_id, 'name', ch.name,
        'c', t.c, 'r', t.r, 'pm', case when v_meneur or t.character_id = v_perso then t.pm end,
        'searched', case when v_meneur or t.character_id = v_perso then t.searched end,
        'color', t.color, 'moi', ch.owner_id = auth.uid()))
        from public.hex_tokens t join public.characters ch on ch.id = t.character_id
        where t.map_id = p_map and (v_tout or t.character_id = v_perso
          or (v_pion.character_id is not null and public.hex_dist(t.c, t.r, v_pion.c, v_pion.r) <= v_rayon))), '[]'),
    'contenus', coalesce((select json_agg(json_build_object('id', x.id, 'c', x.c, 'r', x.r, 'kind', x.kind,
        'title', x.title, 'body', x.body, 'test', x.test, 'hidden', x.hidden,
        'gm_note', case when v_meneur then x.gm_note end,
        'pris', x.taken_by is not null, 'pris_par_moi', x.taken_by is not distinct from v_perso and x.taken_by is not null,
        'decouvert', v_tout or d.content_id is not null) order by x.created_at)
        from public.hex_contents x
        left join public.hex_discoveries d on d.content_id = x.id and d.character_id = v_perso
        where x.map_id = p_map and (v_tout or d.content_id is not null)), '[]'),
    'journal', coalesce((select json_agg(json_build_object('id', l.id, 'quand', l.created_at, 'texte', l.text,
        'prive', l.character_id is not null) order by l.created_at desc, l.id desc)
        from (select * from public.hex_log l where l.map_id = p_map
                and (v_tout or l.character_id is null or l.character_id = v_perso)
              order by l.created_at desc, l.id desc limit 80) l), '[]'),
    -- vision de chaque personnage : pour le meneur seulement
    'visions', case when v_meneur then coalesce((select json_object_agg(z.character_id, z.cases) from (
        select character_id, json_agg(json_build_array(c, r, level)) cases from public.hex_vision
         where map_id = p_map group by character_id) z), '{}') end
  );
end;
$$;
revoke execute on function public.hex_vue(uuid, uuid) from public, anon;
grant execute on function public.hex_vue(uuid, uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 4. ACTIONS DES JOUEURS
-- ---------------------------------------------------------------------
-- Déplacement : p_path = [[c, r], [c, r]…] (cases traversées, sans la case
-- de départ). Chaque pas va sur une case voisine, déjà vue par le
-- personnage, franchissable ; le total ne dépasse pas ses points de
-- mouvement. Chaque case traversée est explorée.
create or replace function public.hex_move(p_map uuid, p_character uuid, p_path jsonb)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_map public.hex_maps;
  v_pion public.hex_tokens;
  v_meneur boolean := public.hex_check_player(p_map, p_character);
  v_c integer; v_r integer; v_nc integer; v_nr integer;
  v_cout integer; v_total integer := 0;
  v_pas jsonb;
  v_nouveaux uuid[] := '{}';
  v_nom text;
begin
  select * into v_map from public.hex_maps where id = p_map for update;
  if not v_map.is_active then raise exception 'ACTION_IMPOSSIBLE: la partie est en pause'; end if;
  perform public.hex_check_turn(p_map, p_character);
  select * into v_pion from public.hex_tokens where map_id = p_map and character_id = p_character for update;
  if v_pion.character_id is null then raise exception 'ACTION_IMPOSSIBLE: ce personnage n''a pas de pion sur la carte'; end if;
  if jsonb_typeof(p_path) <> 'array' or jsonb_array_length(p_path) = 0 or jsonb_array_length(p_path) > 20 then
    raise exception 'ACTION_IMPOSSIBLE: chemin invalide';
  end if;
  v_c := v_pion.c; v_r := v_pion.r;
  for v_pas in select * from jsonb_array_elements(p_path) loop
    v_nc := (v_pas ->> 0)::integer; v_nr := (v_pas ->> 1)::integer;
    if v_nc is null or v_nr is null or v_nc < 0 or v_nr < 0 or v_nc >= v_map.cols or v_nr >= v_map.rows
       or public.hex_dist(v_c, v_r, v_nc, v_nr) <> 1 then
      raise exception 'ACTION_IMPOSSIBLE: on ne se déplace que d''une case voisine à l''autre';
    end if;
    if not v_meneur and not exists (select 1 from public.hex_vision where map_id = p_map and character_id = p_character
                                       and c = v_nc and r = v_nr) then
      raise exception 'ACTION_IMPOSSIBLE: on ne va que sur des cases déjà vues';
    end if;
    select t.cost into v_cout from public.hex_tiles x left join public.hex_terrains t on t.id = x.terrain_id
     where x.map_id = p_map and x.c = v_nc and x.r = v_nr;
    if not found then v_cout := 1; end if;
    if v_cout is null and exists (select 1 from public.hex_tiles x join public.hex_terrains t on t.id = x.terrain_id
                                   where x.map_id = p_map and x.c = v_nc and x.r = v_nr) then
      raise exception 'ACTION_IMPOSSIBLE: case infranchissable';
    end if;
    v_total := v_total + coalesce(v_cout, 1);
    v_c := v_nc; v_r := v_nr;
  end loop;
  if v_total > v_pion.pm then
    raise exception 'ACTION_IMPOSSIBLE: pas assez de points de mouvement (% pour %)', v_total, v_pion.pm;
  end if;

  update public.hex_tokens set c = v_c, r = v_r, pm = pm - v_total where map_id = p_map and character_id = p_character;
  for v_pas in select * from jsonb_array_elements(p_path) loop
    v_nouveaux := v_nouveaux || array(select public.hex_explore(p_map, p_character, (v_pas ->> 0)::integer, (v_pas ->> 1)::integer));
  end loop;
  select name into v_nom from public.characters where id = p_character;
  insert into public.hex_log (map_id, character_id, text)
  values (p_map, p_character, format('%s avance jusqu''en %s%s (%s PM).', v_nom, chr(65 + v_c % 26), v_r + 1, v_total));
  insert into public.hex_log (map_id, character_id, text)
  select p_map, p_character, format('Découvert en %s%s : %s.', chr(65 + x.c % 26), x.r + 1, x.title)
    from public.hex_contents x where x.id = any(v_nouveaux);
  perform public.hex_touch(p_map);
  return json_build_object('cout', v_total, 'nouveaux', to_json(v_nouveaux), 'vue', public.hex_vue(p_map, p_character));
end;
$$;

-- Fouille de la case du pion : une fois par tour. Trouve les contenus
-- cachés ; un objet trouvé est pris (il n'est plus là pour les autres).
create or replace function public.hex_search(p_map uuid, p_character uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_pion public.hex_tokens;
  v_trouves uuid[];
  v_nom text;
begin
  perform public.hex_check_player(p_map, p_character);
  perform public.hex_check_turn(p_map, p_character);
  select * into v_pion from public.hex_tokens where map_id = p_map and character_id = p_character for update;
  if v_pion.character_id is null then raise exception 'ACTION_IMPOSSIBLE: ce personnage n''a pas de pion sur la carte'; end if;
  if v_pion.searched then raise exception 'ACTION_IMPOSSIBLE: une seule fouille par tour'; end if;
  update public.hex_tokens set searched = true where map_id = p_map and character_id = p_character;
  update public.hex_contents set taken_by = p_character
   where map_id = p_map and c = v_pion.c and r = v_pion.r and kind = 'objet' and taken_by is null;
  select array_agg(x.id) into v_trouves from public.hex_contents x
   where x.map_id = p_map and x.c = v_pion.c and x.r = v_pion.r
     and (x.taken_by is null or x.taken_by = p_character)
     and not exists (select 1 from public.hex_discoveries d where d.character_id = p_character and d.content_id = x.id);
  insert into public.hex_discoveries (map_id, character_id, content_id)
  select p_map, p_character, unnest(coalesce(v_trouves, '{}')) on conflict do nothing;
  select name into v_nom from public.characters where id = p_character;
  insert into public.hex_log (map_id, character_id, text)
  values (p_map, p_character, format('%s fouille la case %s%s : %s.', v_nom, chr(65 + v_pion.c % 26), v_pion.r + 1,
    coalesce((select string_agg(title, ', ') from public.hex_contents where id = any(v_trouves)), 'rien de plus')));
  perform public.hex_touch(p_map);
  return json_build_object('trouves', to_json(coalesce(v_trouves, '{}')), 'vue', public.hex_vue(p_map, p_character));
end;
$$;

-- Fin de tour : le tour passe au personnage suivant, qui retrouve ses
-- points de mouvement et sa fouille.
create or replace function public.hex_end_turn(p_map uuid, p_character uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_map public.hex_maps;
  v_n integer;
  v_suivant uuid;
  v_nom text;
begin
  perform public.hex_check_player(p_map, p_character);
  perform public.hex_check_turn(p_map, p_character);
  select * into v_map from public.hex_maps where id = p_map for update;
  v_n := cardinality(v_map.turn_order);
  select name into v_nom from public.characters where id = p_character;
  if v_n = 0 then
    update public.hex_tokens set pm = v_map.pm_per_turn, searched = false where map_id = p_map and character_id = p_character;
    insert into public.hex_log (map_id, text) values (p_map, format('%s termine son tour.', v_nom));
  else
    update public.hex_maps set turn_index = (turn_index + 1) % v_n,
                               round = round + case when (turn_index + 1) % v_n = 0 then 1 else 0 end
     where id = p_map returning * into v_map;
    v_suivant := v_map.turn_order[v_map.turn_index + 1];
    update public.hex_tokens set pm = v_map.pm_per_turn, searched = false where map_id = p_map and character_id = v_suivant;
    insert into public.hex_log (map_id, text)
    values (p_map, format('%s termine son tour. À %s de jouer (manche %s).', v_nom,
      (select name from public.characters where id = v_suivant), v_map.round));
  end if;
  perform public.hex_touch(p_map);
  return public.hex_vue(p_map, case when public.is_campaign_gm(v_map.campaign_id) then null else p_character end);
end;
$$;

-- Meneur : poser (ou déplacer librement) un pion ; la case est explorée.
create or replace function public.hex_place(p_map uuid, p_character uuid, p_c integer, p_r integer, p_color text default null)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_map public.hex_maps;
begin
  select * into v_map from public.hex_maps where id = p_map;
  if v_map.id is null or not public.is_campaign_gm(v_map.campaign_id) then
    raise exception 'ACTION_IMPOSSIBLE: seul le meneur pose les pions';
  end if;
  if not exists (select 1 from public.characters where id = p_character and campaign_id = v_map.campaign_id) then
    raise exception 'ACTION_IMPOSSIBLE: personnage introuvable';
  end if;
  if p_c < 0 or p_r < 0 or p_c >= v_map.cols or p_r >= v_map.rows then
    raise exception 'ACTION_IMPOSSIBLE: case hors de la carte';
  end if;
  insert into public.hex_tokens (map_id, character_id, c, r, pm, color)
  values (p_map, p_character, p_c, p_r, v_map.pm_per_turn, coalesce(p_color, '#7c2516'))
  on conflict (map_id, character_id) do update set c = excluded.c, r = excluded.r,
    color = coalesce(p_color, public.hex_tokens.color);
  perform public.hex_explore(p_map, p_character, p_c, p_r);
  perform public.hex_touch(p_map);
  return public.hex_vue(p_map, null);
end;
$$;

-- Meneur : révéler ou recacher des cases pour un personnage.
-- p_level : 0 = inconnue, 1 = aperçue, 2 = explorée.
create or replace function public.hex_reveal(p_map uuid, p_character uuid, p_cells jsonb, p_level integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_map public.hex_maps;
  v_case jsonb;
begin
  select * into v_map from public.hex_maps where id = p_map;
  if v_map.id is null or not public.is_campaign_gm(v_map.campaign_id) then
    raise exception 'ACTION_IMPOSSIBLE: seul le meneur révèle des cases';
  end if;
  for v_case in select * from jsonb_array_elements(p_cells) loop
    if p_level = 0 then
      delete from public.hex_vision where map_id = p_map and character_id = p_character
         and c = (v_case ->> 0)::integer and r = (v_case ->> 1)::integer;
    elsif p_level = 2 then
      perform public.hex_explore(p_map, p_character, (v_case ->> 0)::integer, (v_case ->> 1)::integer);
    else
      insert into public.hex_vision (map_id, character_id, c, r, level)
      values (p_map, p_character, (v_case ->> 0)::integer, (v_case ->> 1)::integer, 1)
      on conflict (map_id, character_id, c, r) do update set level = 1;
    end if;
  end loop;
  perform public.hex_touch(p_map);
end;
$$;

-- Meneur : créer une carte remplie d'un type de case.
create or replace function public.hex_create_map(p_campaign uuid, p_name text, p_cols integer, p_rows integer, p_terrain uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not public.is_campaign_gm(p_campaign) then
    raise exception 'ACTION_IMPOSSIBLE: seul le meneur crée une carte';
  end if;
  update public.hex_maps set is_active = false where campaign_id = p_campaign and is_active;
  insert into public.hex_maps (campaign_id, name, cols, rows)
  values (p_campaign, coalesce(nullif(trim(p_name), ''), 'Carte'), p_cols, p_rows) returning id into v_id;
  insert into public.hex_tiles (map_id, c, r, terrain_id)
  select v_id, cc, rr, p_terrain from generate_series(0, p_cols - 1) cc, generate_series(0, p_rows - 1) rr;
  return v_id;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['hex_move(uuid, uuid, jsonb)', 'hex_search(uuid, uuid)', 'hex_end_turn(uuid, uuid)',
                           'hex_place(uuid, uuid, integer, integer, text)', 'hex_reveal(uuid, uuid, jsonb, integer)',
                           'hex_create_map(uuid, text, integer, integer, uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;


-- ---------------------------------------------------------------------
-- 5. RÈGLES D'ACCÈS (RLS)
--    Le meneur lit et écrit tout. Les membres ne lisent que la liste des
--    cartes et les types de cases ; le reste passe par hex_vue.
-- ---------------------------------------------------------------------
alter table public.hex_maps        enable row level security;
alter table public.hex_terrains    enable row level security;
alter table public.hex_tiles       enable row level security;
alter table public.hex_contents    enable row level security;
alter table public.hex_vision      enable row level security;
alter table public.hex_tokens      enable row level security;
alter table public.hex_discoveries enable row level security;
alter table public.hex_log         enable row level security;

drop policy if exists "cartes lues par les membres" on public.hex_maps;
create policy "cartes lues par les membres" on public.hex_maps for select to authenticated
  using (public.is_admin() or public.is_campaign_member(campaign_id));
drop policy if exists "cartes gerees par le meneur" on public.hex_maps;
create policy "cartes gerees par le meneur" on public.hex_maps for all to authenticated
  using (public.is_campaign_gm(campaign_id)) with check (public.is_campaign_gm(campaign_id));

drop policy if exists "types lus par les membres" on public.hex_terrains;
create policy "types lus par les membres" on public.hex_terrains for select to authenticated
  using (public.is_admin() or public.is_campaign_member(campaign_id));
drop policy if exists "types geres par le meneur" on public.hex_terrains;
create policy "types geres par le meneur" on public.hex_terrains for all to authenticated
  using (public.is_campaign_gm(campaign_id)) with check (public.is_campaign_gm(campaign_id));

do $$
declare
  v_table text;
begin
  foreach v_table in array array['hex_tiles', 'hex_contents', 'hex_vision', 'hex_tokens', 'hex_discoveries', 'hex_log'] loop
    execute format('drop policy if exists "carte geree par le meneur" on public.%I', v_table);
    execute format('create policy "carte geree par le meneur" on public.%I for all to authenticated
      using (public.is_campaign_gm(public.hex_campaign(map_id))) with check (public.is_campaign_gm(public.hex_campaign(map_id)))', v_table);
  end loop;
end $$;

grant select, insert, update, delete on public.hex_maps, public.hex_terrains, public.hex_tiles, public.hex_contents,
  public.hex_vision, public.hex_tokens, public.hex_discoveries, public.hex_log to authenticated;


-- ---------------------------------------------------------------------
-- 6. EN DIRECT
--    Chaque action met à jour hex_maps.updated_at : les membres, qui
--    peuvent lire hex_maps, sont prévenus et redemandent leur vue.
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'hex_maps') then
    alter publication supabase_realtime add table public.hex_maps;
  end if;
end $$;


-- ---------------------------------------------------------------------
-- 7. IMAGES DES TUILES (stockage Supabase)
--    Dossier « hexacrawl », un sous-dossier par campagne :
--    hexacrawl/<id de la campagne>/<fichier>. Lecture publique (les types
--    de cases ne sont pas secrets), écriture par le meneur de la campagne.
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('hexacrawl', 'hexacrawl', true, 2097152, array['image/png', 'image/webp', 'image/jpeg'])
    on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

    drop policy if exists "hexacrawl tuiles ajoutees par le meneur" on storage.objects;
    create policy "hexacrawl tuiles ajoutees par le meneur" on storage.objects for insert to authenticated
      with check (bucket_id = 'hexacrawl'
        and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
        and public.is_campaign_gm(((storage.foldername(name))[1])::uuid));
    drop policy if exists "hexacrawl tuiles modifiees par le meneur" on storage.objects;
    create policy "hexacrawl tuiles modifiees par le meneur" on storage.objects for update to authenticated
      using (bucket_id = 'hexacrawl'
        and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
        and public.is_campaign_gm(((storage.foldername(name))[1])::uuid));
    drop policy if exists "hexacrawl tuiles supprimees par le meneur" on storage.objects;
    create policy "hexacrawl tuiles supprimees par le meneur" on storage.objects for delete to authenticated
      using (bucket_id = 'hexacrawl'
        and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
        and public.is_campaign_gm(((storage.foldername(name))[1])::uuid));
  end if;
end $$;

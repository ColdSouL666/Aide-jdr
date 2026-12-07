-- =====================================================================
--  Aide JdR — V9 « Limite de fiches par joueur, jets supprimés par le meneur »
--  À coller en entier dans Supabase > SQL Editor, puis « Run ».
--  Le script peut être relancé sans danger (il ne supprime aucune donnée).
--
--  - Suppression d'un jet de l'historique : réservée au meneur de la
--    campagne (un joueur ne peut plus supprimer ses propres jets).
--  - Nombre de fiches qu'un joueur peut créer pour lui-même dans une
--    campagne : 1 par défaut, réglable par le meneur (ou « sans limite »).
--    Seules les fiches actives comptent (une fiche archivée libère la place).
--    Le meneur et l'admin n'ont pas de limite et peuvent attribuer une fiche
--    à un joueur même au-delà. Les fiches déjà créées ne sont pas touchées.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. JETS : suppression par le meneur seulement
-- ---------------------------------------------------------------------
drop policy if exists "jets supprimes" on public.dice_rolls;
create policy "jets supprimes" on public.dice_rolls
  for delete to authenticated
  using (public.is_campaign_gm(campaign_id));


-- ---------------------------------------------------------------------
-- 2. LIMITE DE FICHES PAR JOUEUR
-- ---------------------------------------------------------------------
-- null = sans limite.
alter table public.campaigns add column if not exists max_characters_per_player smallint default 1;
alter table public.campaigns drop constraint if exists campaigns_max_characters_check;
alter table public.campaigns add constraint campaigns_max_characters_check
  check (max_characters_per_player is null or max_characters_per_player between 1 and 20);

-- Réglage par le meneur (ou l'admin). p_limit null = sans limite.
create or replace function public.set_character_limit(p_campaign uuid, p_limit integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (public.is_admin() or public.is_campaign_gm(p_campaign)) then
    raise exception 'ACTION_IMPOSSIBLE: seul le meneur peut changer ce réglage';
  end if;
  if p_limit is not null and (p_limit < 1 or p_limit > 20) then
    raise exception 'ACTION_IMPOSSIBLE: la limite doit être entre 1 et 20 fiches';
  end if;
  update public.campaigns set max_characters_per_player = p_limit where id = p_campaign;
end;
$$;
revoke execute on function public.set_character_limit(uuid, integer) from public, anon;
grant execute on function public.set_character_limit(uuid, integer) to authenticated;

-- Contrôle à la création d'une fiche, et quand un joueur ramène en jeu une
-- fiche archivée. S'applique seulement à un joueur qui agit pour lui-même.
create or replace function public.characters_check_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_limite  integer;
  v_actives integer;
begin
  -- Script lancé depuis le SQL Editor, admin ou meneur : pas de limite.
  if auth.uid() is null or public.is_admin() or public.is_campaign_gm(new.campaign_id) then
    return new;
  end if;
  if new.owner_id is null or new.owner_id <> auth.uid() or new.status <> 'actif' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'actif' then
    return new;   -- la fiche comptait déjà
  end if;

  select max_characters_per_player into v_limite from public.campaigns where id = new.campaign_id;
  if v_limite is null then
    return new;
  end if;

  -- Évite que deux créations simultanées passent toutes les deux.
  perform pg_advisory_xact_lock(hashtext(new.campaign_id::text || new.owner_id::text));
  select count(*) into v_actives from public.characters
   where campaign_id = new.campaign_id and owner_id = new.owner_id
     and status = 'actif' and id <> new.id;

  if v_actives >= v_limite then
    raise exception 'ACTION_IMPOSSIBLE: limite atteinte (% personnage(s) actif(s) par joueur dans cette campagne). Archive un personnage ou demande au meneur.', v_limite;
  end if;
  return new;
end;
$$;
revoke execute on function public.characters_check_limit() from public, anon, authenticated;

create or replace trigger characters_check_limit
  before insert or update of status, owner_id on public.characters
  for each row execute function public.characters_check_limit();

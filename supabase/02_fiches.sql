-- =====================================================================
--  Aide JdR — V2 « Fiches de personnage »
--  À coller en entier dans Supabase > SQL Editor, puis « Run ».
--  Nécessite d'avoir lancé 01_fondations.sql avant.
--  Le script peut être relancé sans danger (il ne supprime aucune donnée).
--
--  Une fiche appartient à une campagne. Son contenu (caractéristiques,
--  compétences, histoire…) est rangé dans « data » et sa forme dépend du
--  système de jeu : on pourra ajouter d'autres systèmes sans toucher la table.
-- =====================================================================

create table if not exists public.characters (
  id          uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  -- Joueur à qui la fiche est attribuée (vide = pas encore attribuée).
  owner_id    uuid references public.profiles (id) on delete set null,
  system_id   text not null references public.game_systems (id),
  name        text not null check (char_length(name) between 1 and 100),
  -- Privée par défaut ; « publique » = lisible par les membres de la campagne.
  is_public   boolean not null default false,
  -- « archive » : personnage mort, fou ou retiré.
  status      text not null default 'actif' check (status in ('actif', 'archive')),
  data        jsonb not null default '{}'::jsonb,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists characters_campaign on public.characters (campaign_id);
create index if not exists characters_owner    on public.characters (owner_id);


-- ---------------------------------------------------------------------
-- Contrôles automatiques à chaque création / modification
-- ---------------------------------------------------------------------
create or replace function public.characters_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_gere boolean := public.is_admin() or public.is_campaign_gm(new.campaign_id);
begin
  if tg_op = 'INSERT' then
    -- Le système de jeu est toujours celui de la campagne.
    select system_id into new.system_id from public.campaigns where id = new.campaign_id;
    new.created_by := auth.uid();
    new.created_at := now();
  else
    if new.campaign_id <> old.campaign_id or new.system_id <> old.system_id then
      raise exception 'ACTION_IMPOSSIBLE: une fiche ne peut pas changer de campagne';
    end if;
    if new.owner_id is distinct from old.owner_id and not v_gere then
      raise exception 'ACTION_IMPOSSIBLE: seul le meneur peut attribuer une fiche';
    end if;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;

  -- Le propriétaire doit faire partie de la campagne.
  if new.owner_id is not null and not exists (
       select 1 from public.campaign_members
        where campaign_id = new.campaign_id and user_id = new.owner_id) then
    raise exception 'ACTION_IMPOSSIBLE: ce joueur ne fait pas partie de la campagne';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create or replace trigger characters_before_write
  before insert or update on public.characters
  for each row execute function public.characters_before_write();


-- ---------------------------------------------------------------------
-- Règles de sécurité (RLS)
-- ---------------------------------------------------------------------
alter table public.characters enable row level security;

-- Lecture : admin, meneur de la campagne, propriétaire (s'il est toujours
-- dans la campagne), ou tout membre si la fiche est publique.
drop policy if exists "fiches lisibles" on public.characters;
create policy "fiches lisibles" on public.characters
  for select to authenticated
  using (
    public.is_admin()
    or public.is_campaign_gm(campaign_id)
    or (owner_id = auth.uid() and public.is_campaign_member(campaign_id))
    or (is_public and public.is_campaign_member(campaign_id))
  );

-- Création : l'admin et le meneur (pour n'importe quel membre ou sans
-- propriétaire) ; un joueur seulement pour lui-même.
drop policy if exists "fiches creees" on public.characters;
create policy "fiches creees" on public.characters
  for insert to authenticated
  with check (
    public.is_admin()
    or public.is_campaign_gm(campaign_id)
    or (owner_id = auth.uid() and public.is_campaign_member(campaign_id))
  );

-- Modification : admin, meneur, propriétaire.
drop policy if exists "fiches modifiees" on public.characters;
create policy "fiches modifiees" on public.characters
  for update to authenticated
  using (
    public.is_admin()
    or public.is_campaign_gm(campaign_id)
    or (owner_id = auth.uid() and public.is_campaign_member(campaign_id))
  )
  with check (
    public.is_admin()
    or public.is_campaign_gm(campaign_id)
    or (owner_id = auth.uid() and public.is_campaign_member(campaign_id))
  );

-- Suppression définitive : admin et meneur uniquement
-- (le joueur peut archiver, pas supprimer).
drop policy if exists "fiches supprimees" on public.characters;
create policy "fiches supprimees" on public.characters
  for delete to authenticated
  using (public.is_admin() or public.is_campaign_gm(campaign_id));

grant select, insert, update, delete on public.characters to authenticated;
revoke execute on function public.characters_before_write() from public, anon, authenticated;

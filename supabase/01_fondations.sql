-- =====================================================================
--  Aide JdR — V1 « Les fondations »
--  À coller en entier dans Supabase > SQL Editor, puis cliquer « Run ».
--  Le script peut être relancé sans danger (il ne supprime aucune donnée).
--
--  Contenu :
--    1. Tables : systèmes de jeu, profils, codes d'invitation,
--       campagnes, membres des campagnes
--    2. Inscription réservée aux personnes ayant un code d'invitation
--       (vérifié par la base elle-même, impossible à contourner)
--    3. Règles de sécurité (RLS) : qui peut voir / modifier quoi
--    4. Fonctions réservées à l'admin
--    5. Création du code fondateur (le tout premier compte = admin)
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. TABLES
-- ---------------------------------------------------------------------

-- Systèmes de jeu (L'Appel de Cthulhu V7 pour commencer, Mothership ajouté en V11 : 10_mothership.sql).
-- « theme » sert à choisir l'ambiance visuelle du site pour ce système.
create table if not exists public.game_systems (
  id    text primary key,
  name  text not null,
  theme text not null default 'defaut'
);

insert into public.game_systems (id, name, theme)
values ('cthulhu7', 'L''Appel de Cthulhu V7', 'dossier')
on conflict (id) do nothing;

-- Un profil par compte (créé automatiquement à l'inscription).
create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  username   text not null check (char_length(username) between 2 and 30),
  is_admin   boolean not null default false,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_username_unique
  on public.profiles (lower(username));

-- Codes d'invitation à usage unique.
create table if not exists public.invitation_codes (
  code       text primary key,
  is_founder boolean not null default false,
  note       text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  used_by    uuid references public.profiles (id) on delete set null,
  used_at    timestamptz,
  revoked_at timestamptz
);

-- Campagnes (créées uniquement par l'admin).
create table if not exists public.campaigns (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 100),
  description text,
  system_id   text not null references public.game_systems (id),
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- Qui participe à quelle campagne, et avec quel rôle.
-- Le rôle dépend de la campagne : on peut être meneur ici et joueur là.
create table if not exists public.campaign_members (
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  role        text not null check (role in ('meneur', 'joueur')),
  added_at    timestamptz not null default now(),
  primary key (campaign_id, user_id)
);
-- Un seul meneur par campagne.
create unique index if not exists campaign_one_meneur
  on public.campaign_members (campaign_id) where role = 'meneur';
create index if not exists campaign_members_user
  on public.campaign_members (user_id);


-- ---------------------------------------------------------------------
-- 2. FONCTIONS D'AIDE (utilisées par les règles de sécurité)
-- ---------------------------------------------------------------------

create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and is_active);
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and is_admin and is_active);
$$;

create or replace function public.is_campaign_member(p_campaign uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_active_user() and exists (
    select 1 from public.campaign_members
    where campaign_id = p_campaign and user_id = auth.uid());
$$;

create or replace function public.is_campaign_gm(p_campaign uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_active_user() and exists (
    select 1 from public.campaign_members
    where campaign_id = p_campaign and user_id = auth.uid() and role = 'meneur');
$$;


-- ---------------------------------------------------------------------
-- 3. INSCRIPTION AVEC CODE D'INVITATION
--    Se déclenche à chaque création de compte. Sans code valide,
--    la création du compte est annulée par la base.
-- ---------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_code     text := upper(trim(coalesce(new.raw_user_meta_data ->> 'invite_code', '')));
  v_username text := trim(coalesce(new.raw_user_meta_data ->> 'username', ''));
  v_invite   public.invitation_codes%rowtype;
begin
  select * into v_invite from public.invitation_codes
   where code = v_code for update;

  if not found or v_invite.used_at is not null or v_invite.revoked_at is not null then
    raise exception 'INVITATION_INVALIDE: code d''invitation invalide ou déjà utilisé';
  end if;

  if char_length(v_username) < 2 or char_length(v_username) > 30 then
    raise exception 'PSEUDO_INVALIDE: le pseudo doit faire entre 2 et 30 caractères';
  end if;

  if exists (select 1 from public.profiles where lower(username) = lower(v_username)) then
    raise exception 'PSEUDO_PRIS: ce pseudo est déjà utilisé';
  end if;

  insert into public.profiles (id, username, is_admin)
  values (new.id, v_username, v_invite.is_founder);

  if v_invite.is_founder then
    -- Le code fondateur ne sert qu'une fois : il est détruit.
    delete from public.invitation_codes where code = v_code;
  else
    update public.invitation_codes
       set used_by = new.id, used_at = now()
     where code = v_code;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Vérification rapide d'un code AVANT l'inscription (pour afficher un
-- message clair). La vraie vérification reste celle du déclencheur.
create or replace function public.check_invitation_code(p_code text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.invitation_codes
                 where code = upper(trim(p_code))
                   and used_at is null and revoked_at is null);
$$;

-- Vérifie si un pseudo est libre (message clair à l'inscription).
create or replace function public.is_username_available(p_username text)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.profiles
                     where lower(username) = lower(trim(p_username)));
$$;


-- ---------------------------------------------------------------------
-- 4. RÈGLES DE SÉCURITÉ (Row Level Security)
-- ---------------------------------------------------------------------

alter table public.game_systems     enable row level security;
alter table public.profiles         enable row level security;
alter table public.invitation_codes enable row level security;
alter table public.campaigns        enable row level security;
alter table public.campaign_members enable row level security;

-- Systèmes de jeu : lisibles par tous les comptes actifs.
drop policy if exists "systemes lisibles" on public.game_systems;
create policy "systemes lisibles" on public.game_systems
  for select to authenticated using (public.is_active_user());

-- Profils : chaque compte actif voit la liste des pseudos (utile pour
-- ajouter des joueurs). On voit toujours son propre profil (pour savoir
-- si on est désactivé). Aucune modification directe : seul l'admin passe
-- par ses fonctions dédiées.
drop policy if exists "profils lisibles" on public.profiles;
create policy "profils lisibles" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_active_user());

-- Codes d'invitation : visibles uniquement par l'admin.
drop policy if exists "codes admin" on public.invitation_codes;
create policy "codes admin" on public.invitation_codes
  for select to authenticated using (public.is_admin());

-- Campagnes : visibles par l'admin et par leurs membres.
drop policy if exists "campagnes lisibles" on public.campaigns;
create policy "campagnes lisibles" on public.campaigns
  for select to authenticated
  using (public.is_admin() or public.is_campaign_member(id));

drop policy if exists "campagnes creees par admin" on public.campaigns;
create policy "campagnes creees par admin" on public.campaigns
  for insert to authenticated with check (public.is_admin());

drop policy if exists "campagnes modifiees par admin" on public.campaigns;
create policy "campagnes modifiees par admin" on public.campaigns
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "campagnes supprimees par admin" on public.campaigns;
create policy "campagnes supprimees par admin" on public.campaigns
  for delete to authenticated using (public.is_admin());

-- Membres : visibles par l'admin et par les membres de la campagne.
drop policy if exists "membres lisibles" on public.campaign_members;
create policy "membres lisibles" on public.campaign_members
  for select to authenticated
  using (public.is_admin() or public.is_campaign_member(campaign_id));

-- Ajout : l'admin peut tout faire ; le meneur peut seulement ajouter
-- des JOUEURS (comptes existants et actifs) à SA campagne.
drop policy if exists "membres ajoutes" on public.campaign_members;
create policy "membres ajoutes" on public.campaign_members
  for insert to authenticated
  with check (
    public.is_admin()
    or (role = 'joueur'
        and public.is_campaign_gm(campaign_id)
        and exists (select 1 from public.profiles p
                    where p.id = user_id and p.is_active))
  );

-- Changement de rôle (ex. changer de meneur) : admin uniquement.
drop policy if exists "membres modifies par admin" on public.campaign_members;
create policy "membres modifies par admin" on public.campaign_members
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Retrait : l'admin, ou le meneur pour les joueurs de sa campagne.
drop policy if exists "membres retires" on public.campaign_members;
create policy "membres retires" on public.campaign_members
  for delete to authenticated
  using (public.is_admin()
         or (role = 'joueur' and public.is_campaign_gm(campaign_id)));


-- ---------------------------------------------------------------------
-- 5. FONCTIONS RÉSERVÉES À L'ADMIN
-- ---------------------------------------------------------------------

-- Génère un nouveau code d'invitation (format JDR-XXXX-XXXX).
create or replace function public.admin_create_invitation(p_note text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_raw  text;
  v_code text;
begin
  if not public.is_admin() then
    raise exception 'ACCES_REFUSE: réservé à l''admin';
  end if;
  -- Alphabet sans caractères ambigus (pas de 0/O, 1/I/L).
  v_raw := translate(upper(replace(gen_random_uuid()::text, '-', '')),
                     '0O1IL', 'XYZWV');
  v_code := 'JDR-' || substr(v_raw, 1, 4) || '-' || substr(v_raw, 5, 4);
  insert into public.invitation_codes (code, note, created_by)
  values (v_code, nullif(trim(p_note), ''), auth.uid());
  return v_code;
end;
$$;

-- Révoque un code pas encore utilisé.
create or replace function public.admin_revoke_invitation(p_code text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'ACCES_REFUSE: réservé à l''admin';
  end if;
  update public.invitation_codes
     set revoked_at = now()
   where code = p_code and used_at is null and revoked_at is null;
end;
$$;

-- Liste des comptes avec leur e-mail (l'e-mail n'est visible que par l'admin).
create or replace function public.admin_list_users()
returns table (id uuid, username text, email text, is_admin boolean,
               is_active boolean, created_at timestamptz, last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'ACCES_REFUSE: réservé à l''admin';
  end if;
  return query
    select p.id, p.username, u.email::text, p.is_admin, p.is_active,
           p.created_at, u.last_sign_in_at
      from public.profiles p
      join auth.users u on u.id = p.id
     order by p.username;
end;
$$;

-- Active / désactive un compte. Un compte désactivé ne voit plus rien
-- et ne peut plus se connecter.
create or replace function public.admin_set_user_active(p_user uuid, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'ACCES_REFUSE: réservé à l''admin';
  end if;
  if p_user = auth.uid() then
    raise exception 'ACTION_IMPOSSIBLE: tu ne peux pas désactiver ton propre compte';
  end if;
  update public.profiles set is_active = p_active where id = p_user;
  -- Bloque aussi la connexion côté Supabase (si les droits le permettent).
  begin
    update auth.users
       set banned_until = case when p_active then null else 'infinity'::timestamptz end
     where id = p_user;
  exception when others then
    null; -- la désactivation dans « profiles » suffit à tout bloquer
  end;
end;
$$;


-- ---------------------------------------------------------------------
-- 6. DROITS D'ACCÈS AUX FONCTIONS
-- ---------------------------------------------------------------------

revoke execute on function public.admin_create_invitation(text)       from public, anon;
revoke execute on function public.admin_revoke_invitation(text)       from public, anon;
revoke execute on function public.admin_list_users()                  from public, anon;
revoke execute on function public.admin_set_user_active(uuid, boolean) from public, anon;
revoke execute on function public.handle_new_user()                   from public, anon, authenticated;

grant execute on function public.admin_create_invitation(text)        to authenticated;
grant execute on function public.admin_revoke_invitation(text)        to authenticated;
grant execute on function public.admin_list_users()                   to authenticated;
grant execute on function public.admin_set_user_active(uuid, boolean) to authenticated;
grant execute on function public.check_invitation_code(text)          to anon, authenticated;
grant execute on function public.is_username_available(text)          to anon, authenticated;


-- Accès aux tables via l'API du site (les règles RLS ci-dessus filtrent
-- ensuite ligne par ligne). Les nouveaux projets Supabase ne donnent plus
-- ces droits automatiquement.
grant select on public.game_systems, public.profiles, public.invitation_codes,
                public.campaigns, public.campaign_members to authenticated;
grant insert, update, delete on public.campaigns, public.campaign_members to authenticated;


-- ---------------------------------------------------------------------
-- 7. CODE FONDATEUR
--    Créé seulement s'il n'existe encore aucun admin.
--    Le code s'affiche en bas, dans l'onglet « Results ».
-- ---------------------------------------------------------------------

do $$
declare
  v_raw text;
begin
  if not exists (select 1 from public.profiles where is_admin)
     and not exists (select 1 from public.invitation_codes where is_founder) then
    v_raw := translate(upper(replace(gen_random_uuid()::text, '-', '')),
                       '0O1IL', 'XYZWV');
    insert into public.invitation_codes (code, is_founder, note)
    values ('FONDATEUR-' || substr(v_raw, 1, 6), true, 'Premier compte : admin');
  end if;
end;
$$;

select coalesce(
  (select 'Ton code fondateur : ' || code from public.invitation_codes where is_founder),
  'Un admin existe déjà : pas de code fondateur.'
) as resultat;

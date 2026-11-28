-- =====================================================================
--  Aide JdR — V3 « Inventaire et catalogue d'objets »
--  À coller en entier dans Supabase > SQL Editor, puis « Run ».
--  Nécessite 01_fondations.sql et 02_fiches.sql.
--  Le script peut être relancé sans danger (il ne supprime aucune donnée,
--  et le catalogue de départ n'est ajouté que si le catalogue est vide).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. TABLES
-- ---------------------------------------------------------------------

-- Catalogue d'objets, par système de jeu. Géré par l'admin ; le meneur
-- peut proposer un objet (statut « propose ») que l'admin valide ou refuse.
create table if not exists public.item_catalog (
  id          uuid primary key default gen_random_uuid(),
  system_id   text not null references public.game_systems (id),
  name        text not null check (char_length(name) between 1 and 100),
  category    text not null default 'Divers',
  period      text,                           -- ex. « Années 1920 » ; vide = toutes époques
  description text,
  stats       jsonb not null default '{}'::jsonb, -- armes : competence, degats, portee, attaques, munitions, panne
  price       text,                           -- indication libre, ex. « ~25 $ »
  status      text not null default 'valide' check (status in ('valide', 'propose', 'refuse')),
  proposed_by uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists item_catalog_system on public.item_catalog (system_id, status);

-- Objets portés par une fiche : soit un objet du catalogue, soit un objet libre.
create table if not exists public.character_items (
  id                 uuid primary key default gen_random_uuid(),
  character_id       uuid not null references public.characters (id) on delete cascade,
  catalog_item_id    uuid references public.item_catalog (id) on delete set null,
  custom_name        text check (custom_name is null or char_length(custom_name) between 1 and 100),
  custom_description text,
  custom_stats       jsonb not null default '{}'::jsonb,
  quantity           integer not null default 1 check (quantity between 0 and 9999),
  note               text,
  -- Un objet libre ajouté par un joueur attend la validation du meneur.
  status             text not null default 'valide' check (status in ('valide', 'en_attente')),
  added_by           uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now()
);
create index if not exists character_items_character on public.character_items (character_id);


-- ---------------------------------------------------------------------
-- 2. FONCTIONS D'AIDE
-- ---------------------------------------------------------------------

-- Est meneur d'au moins une campagne (peut proposer des objets au catalogue).
create or replace function public.is_gm_anywhere()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_active_user() and exists (
    select 1 from public.campaign_members where user_id = auth.uid() and role = 'meneur');
$$;

-- Mêmes règles que la lecture / modification des fiches (voir 02_fiches.sql).
create or replace function public.can_read_character(p_character uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.characters c
     where c.id = p_character
       and (public.is_admin()
            or public.is_campaign_gm(c.campaign_id)
            or ((c.owner_id = auth.uid() or c.is_public) and public.is_campaign_member(c.campaign_id))));
$$;

create or replace function public.can_edit_character(p_character uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.characters c
     where c.id = p_character
       and (public.is_admin()
            or public.is_campaign_gm(c.campaign_id)
            or (c.owner_id = auth.uid() and public.is_campaign_member(c.campaign_id))));
$$;

-- Meneur de la campagne de cette fiche (ou admin).
create or replace function public.is_character_gm(p_character uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin() or exists (
    select 1 from public.characters c
     where c.id = p_character and public.is_campaign_gm(c.campaign_id));
$$;


-- ---------------------------------------------------------------------
-- 3. CONTRÔLES AUTOMATIQUES
-- ---------------------------------------------------------------------

-- Catalogue : un ajout par quelqu'un qui n'est pas admin est toujours une proposition.
create or replace function public.item_catalog_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- (auth.uid() est vide quand le script est lancé depuis le SQL Editor.)
  if tg_op = 'INSERT' and auth.uid() is not null and not public.is_admin() then
    new.status := 'propose';
    new.proposed_by := auth.uid();
    new.created_at := now();
  end if;
  return new;
end;
$$;

create or replace trigger item_catalog_before_write
  before insert on public.item_catalog
  for each row execute function public.item_catalog_before_write();

-- Inventaire : statut calculé par la base, jamais choisi par le joueur.
create or replace function public.character_items_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_gm boolean := public.is_character_gm(new.character_id);
begin
  if tg_op = 'INSERT' then
    if new.catalog_item_id is null and coalesce(trim(new.custom_name), '') = '' then
      raise exception 'ACTION_IMPOSSIBLE: un objet libre doit avoir un nom';
    end if;
    if new.catalog_item_id is not null and not exists (
         select 1 from public.item_catalog
          where id = new.catalog_item_id and status = 'valide') then
      raise exception 'ACTION_IMPOSSIBLE: cet objet n''est pas (encore) dans le catalogue';
    end if;
    new.added_by := auth.uid();
    new.created_at := now();
    new.status := case when new.catalog_item_id is null and not v_gm then 'en_attente' else 'valide' end;
  else
    if new.character_id <> old.character_id
       or new.catalog_item_id is distinct from old.catalog_item_id then
      raise exception 'ACTION_IMPOSSIBLE: modification non autorisée';
    end if;
    new.added_by := old.added_by;
    new.created_at := old.created_at;
    if not v_gm then
      -- Seul le meneur valide ; un joueur qui modifie un objet libre le renvoie en attente.
      if new.status <> old.status then
        raise exception 'ACTION_IMPOSSIBLE: seul le meneur valide les objets';
      end if;
      if old.catalog_item_id is null and (
           new.custom_name is distinct from old.custom_name
        or new.custom_description is distinct from old.custom_description
        or new.custom_stats is distinct from old.custom_stats) then
        new.status := 'en_attente';
      end if;
    end if;
  end if;
  return new;
end;
$$;

create or replace trigger character_items_before_write
  before insert or update on public.character_items
  for each row execute function public.character_items_before_write();


-- ---------------------------------------------------------------------
-- 4. RÈGLES DE SÉCURITÉ (RLS)
-- ---------------------------------------------------------------------

alter table public.item_catalog    enable row level security;
alter table public.character_items enable row level security;

-- Catalogue : objets validés visibles par tous les comptes actifs ;
-- l'admin voit tout ; un meneur voit aussi ses propres propositions.
drop policy if exists "catalogue lisible" on public.item_catalog;
create policy "catalogue lisible" on public.item_catalog
  for select to authenticated
  using (public.is_active_user()
         and (status = 'valide' or public.is_admin() or proposed_by = auth.uid()));

drop policy if exists "catalogue ajout" on public.item_catalog;
create policy "catalogue ajout" on public.item_catalog
  for insert to authenticated
  with check (public.is_admin() or public.is_gm_anywhere());

drop policy if exists "catalogue modifie par admin" on public.item_catalog;
create policy "catalogue modifie par admin" on public.item_catalog
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "catalogue supprime par admin" on public.item_catalog;
create policy "catalogue supprime par admin" on public.item_catalog
  for delete to authenticated using (public.is_admin());

-- Inventaire : mêmes droits que la fiche.
drop policy if exists "inventaire lisible" on public.character_items;
create policy "inventaire lisible" on public.character_items
  for select to authenticated using (public.can_read_character(character_id));

drop policy if exists "inventaire ajout" on public.character_items;
create policy "inventaire ajout" on public.character_items
  for insert to authenticated with check (public.can_edit_character(character_id));

drop policy if exists "inventaire modifie" on public.character_items;
create policy "inventaire modifie" on public.character_items
  for update to authenticated
  using (public.can_edit_character(character_id))
  with check (public.can_edit_character(character_id));

drop policy if exists "inventaire retire" on public.character_items;
create policy "inventaire retire" on public.character_items
  for delete to authenticated using (public.can_edit_character(character_id));

grant execute on function public.is_gm_anywhere() to authenticated;
grant select, insert, update, delete on public.item_catalog    to authenticated;
grant select, insert, update, delete on public.character_items to authenticated;


-- ---------------------------------------------------------------------
-- 5. CATALOGUE DE DÉPART — L'Appel de Cthulhu, années 1920
--    (prix indicatifs et arrondis ; uniquement si le catalogue est vide)
-- ---------------------------------------------------------------------
insert into public.item_catalog (system_id, name, category, period, description, stats, price)
select 'cthulhu7', v.name, v.category, 'Années 1920', v.description, v.stats::jsonb, v.price
from (values
  -- Armes
  ('Revolver .38', 'Armes', 'Revolver à six coups, l''arme de poing la plus répandue.',
   '{"competence":"Arme de poing","degats":"1D10","portee":"15 m","attaques":"1 (3)","munitions":"6","panne":"100"}', '~25 $'),
  ('Pistolet automatique .45', 'Armes', 'Pistolet semi-automatique de l''armée, robuste et puissant.',
   '{"competence":"Arme de poing","degats":"1D10+2","portee":"15 m","attaques":"1 (3)","munitions":"7","panne":"100"}', '~40 $'),
  ('Fusil de chasse cal. 12 (canon long)', 'Armes', 'Fusil à deux coups ; les dégâts baissent avec la distance.',
   '{"competence":"Fusil / Fusil de chasse","degats":"4D6 / 2D6 / 1D6","portee":"10 / 20 / 50 m","attaques":"1 ou 2","munitions":"2","panne":"100"}', '~40 $'),
  ('Fusil de chasse cal. 12 (canon scié)', 'Armes', 'Canons raccourcis : facile à cacher, efficace de près seulement.',
   '{"competence":"Fusil / Fusil de chasse","degats":"4D6 / 1D6","portee":"5 / 10 m","attaques":"1 ou 2","munitions":"2","panne":"100"}', '~40 $'),
  ('Carabine Winchester', 'Armes', 'Carabine à levier de sous-garde, précise à moyenne distance.',
   '{"competence":"Fusil / Fusil de chasse","degats":"2D6","portee":"50 m","attaques":"1","munitions":"6","panne":"98"}', '~50 $'),
  ('Mitraillette Thompson', 'Armes', 'La « Tommy gun » des gangsters. Bruyante et voyante.',
   '{"competence":"Mitraillette","degats":"1D10+2","portee":"20 m","attaques":"1 ou rafale","munitions":"20 / 30 / 50","panne":"96"}', '~200 $'),
  ('Couteau', 'Armes', 'Couteau de chasse ou de poche.',
   '{"competence":"Corps à corps","degats":"1D4 + Impact","portee":"Contact","attaques":"1"}', '~2 $'),
  ('Matraque', 'Armes', 'Matraque de police ou gourdin.',
   '{"competence":"Corps à corps","degats":"1D6 + Impact","portee":"Contact","attaques":"1"}', '~3 $'),
  ('Poing américain', 'Armes', 'Se glisse dans la poche, renforce les coups de poing.',
   '{"competence":"Corps à corps","degats":"1D3+1 + Impact","portee":"Contact","attaques":"1"}', '~1 $'),
  ('Bâton de dynamite', 'Armes', 'Explosif à mèche. Dégâts réduits avec la distance à l''explosion.',
   '{"competence":"Lancer","degats":"4D10 (rayon 3 m)","portee":"Lancer","attaques":"1"}', '~2 $'),
  -- Équipement
  ('Lampe torche', 'Équipement', 'Lampe électrique à piles, autonomie de quelques heures.', '{}', '~2 $'),
  ('Lanterne à pétrole', 'Équipement', 'Éclaire largement mais se renverse facilement.', '{}', '~1 $'),
  ('Corde (15 m)', 'Équipement', 'Corde de chanvre solide.', '{}', '~1 $'),
  ('Pied-de-biche', 'Équipement', 'Pour forcer portes, caisses et cercueils. Peut servir d''arme improvisée.', '{}', '~1 $'),
  ('Crochets de serrurier', 'Équipement', 'Trousse de crochets ; leur possession peut attirer des ennuis.', '{}', '~5 $'),
  ('Appareil photo', 'Équipement', 'Appareil pliant à pellicule.', '{}', '~15 $'),
  ('Jumelles', 'Équipement', 'Jumelles de campagne.', '{}', '~30 $'),
  ('Boussole', 'Équipement', 'Boussole de poche.', '{}', '~2 $'),
  ('Trousse de premiers soins', 'Équipement', 'Bandages, antiseptique, attelles.', '{}', '~5 $'),
  ('Briquet', 'Équipement', 'Briquet à essence.', '{}', '~1 $'),
  ('Boîte d''allumettes', 'Équipement', 'Une cinquantaine d''allumettes.', '{}', '~0,05 $'),
  ('Montre de gousset', 'Équipement', 'Montre de poche à chaîne.', '{}', '~10 $'),
  -- Documents
  ('Carnet de notes', 'Documents', 'Pour consigner indices et témoignages.', '{}', '~0,20 $'),
  ('Carte routière', 'Documents', 'Carte de la région.', '{}', '~0,50 $'),
  ('Journal du jour', 'Documents', 'Le quotidien local.', '{}', '~0,05 $'),
  ('Ouvrage d''occultisme', 'Documents', 'Traité ésotérique de seconde main, d''intérêt variable.', '{}', '~10 $'),
  ('Dictionnaire de latin', 'Documents', 'Indispensable pour les vieux grimoires.', '{}', '~3 $'),
  ('Lettre de recommandation', 'Documents', 'Ouvre certaines portes (bibliothèques, archives, notables).', '{}', null),
  -- Vie courante
  ('Billet de train', 'Vie courante', 'Trajet longue distance en seconde classe.', '{}', '~20 $'),
  ('Ford T', 'Vie courante', 'L''automobile populaire de l''époque.', '{}', '~360 $'),
  ('Valise', 'Vie courante', 'Valise de voyage en cuir.', '{}', '~10 $'),
  ('Costume de soirée', 'Vie courante', 'Pour les galas et les clubs huppés.', '{}', '~40 $'),
  ('Flasque', 'Vie courante', 'Flasque de poche… Prohibition oblige, le contenu est une autre histoire.', '{}', '~2 $'),
  ('Paquet de cigarettes', 'Vie courante', 'Vingt cigarettes.', '{}', '~0,15 $'),
  -- Médical et divers
  ('Laudanum', 'Médical', 'Teinture d''opium contre la douleur. Risque d''accoutumance.', '{}', '~1 $'),
  ('Morphine', 'Médical', 'Ampoules et seringue. Normalement sur ordonnance.', '{}', '~2 $'),
  ('Sels d''ammoniaque', 'Médical', 'Pour ranimer une personne évanouie.', '{}', '~0,50 $'),
  ('Menottes', 'Divers', 'Menottes en acier avec leur clé.', '{}', '~5 $'),
  ('Stylo à gaz lacrymogène', 'Divers', 'Gaz irritant à courte portée.', '{}', '~5 $'),
  ('Sifflet', 'Divers', 'Sifflet de police, pour donner l''alerte.', '{}', '~0,25 $')
) as v(name, category, description, stats, price)
where not exists (select 1 from public.item_catalog where system_id = 'cthulhu7');

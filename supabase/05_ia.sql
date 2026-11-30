-- =====================================================================
--  Aide JdR — V5 « Création de fiche par IA »
--  À coller en entier dans Supabase > SQL Editor, puis « Run ».
--  Le script peut être relancé sans danger.
--
--  La clé de l'IA (Mistral) n'est jamais dans la base ni dans le site :
--  elle est rangée dans les secrets des Edge Functions (MISTRAL_API_KEY).
--  Cette table compte seulement les générations, pour la limite par jour.
-- =====================================================================

create table if not exists public.ai_generations (
  id          bigint generated always as identity primary key,
  created_by  uuid references public.profiles (id) on delete set null,
  campaign_id uuid references public.campaigns (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists ai_generations_date on public.ai_generations (created_at);

alter table public.ai_generations enable row level security;
-- Aucune règle d'écriture : seule la fonction serveur (clé de service) ajoute des lignes.
drop policy if exists "generations lisibles par l'admin" on public.ai_generations;
create policy "generations lisibles par l'admin" on public.ai_generations
  for select to authenticated using (public.is_admin());
grant select on public.ai_generations to authenticated;
-- La fonction serveur (clé de service) lit le profil de l'appelant et ajoute les lignes.
grant select on public.profiles to service_role;
grant select, insert on public.ai_generations to service_role;

-- Limite quotidienne (jour de Paris) et nombre déjà utilisé.
create or replace function public.ai_quota()
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'limite', 15,
    'utilisees', (select count(*) from public.ai_generations
                   where created_at >= (date_trunc('day', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris')),
    'autorise', public.is_admin());
$$;
revoke execute on function public.ai_quota() from public, anon;
grant execute on function public.ai_quota() to authenticated, service_role;

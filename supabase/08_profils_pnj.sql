-- =====================================================================
--  Aide JdR — V8 « Profils de jeu des PNJ »
--  À coller en entier dans Supabase > SQL Editor, puis « Run ».
--  Le script peut être relancé sans danger.
--
--  Un PNJ (ou un groupe de PNJ identiques) peut avoir un profil de jeu :
--  caractéristiques, combat, compétences, pouvoirs. Il est écrit dans le
--  même format texte que l'import (bloc « Profil : »), et le site le lit.
--  Les PV et PM sont suivis en direct, un par exemplaire pour un groupe.
--  Comme les notes du meneur, le profil n'est JAMAIS lisible par les joueurs.
-- =====================================================================

create table if not exists public.campaign_card_profiles (
  card_id    uuid primary key references public.campaign_cards (id) on delete cascade,
  -- Le profil tel qu'écrit par le meneur (format « Profil : » de l'import).
  source     text not null default '' check (char_length(source) <= 20000),
  -- Suivi en jeu : [{ "nom": "Tête noire 1", "pv": 4, "max": 10, "pm": 9, "maxPm": 9, "grave": true }]
  tracking   jsonb not null default '[]'::jsonb
             check (jsonb_typeof(tracking) = 'array' and jsonb_array_length(tracking) <= 50),
  updated_at timestamptz not null default now()
);

create or replace trigger campaign_card_profiles_touch
  before insert or update on public.campaign_card_profiles
  for each row execute function public.touch_updated();

-- Seuls le meneur de la campagne et l'admin lisent et écrivent les profils.
alter table public.campaign_card_profiles enable row level security;

drop policy if exists "profils du meneur" on public.campaign_card_profiles;
create policy "profils du meneur" on public.campaign_card_profiles
  for all to authenticated
  using (public.is_card_gm(card_id))
  with check (public.is_card_gm(card_id));

revoke all on public.campaign_card_profiles from anon;
grant select, insert, update, delete on public.campaign_card_profiles to authenticated;

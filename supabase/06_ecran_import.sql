-- =====================================================================
--  Aide JdR — V6 « Mémos sur la fiche, import de PNJ, écran du meneur »
--  À coller en entier dans Supabase > SQL Editor, puis « Run ».
--  Le script peut être relancé sans danger.
-- =====================================================================

-- 1. Rappels de règles sur les fiches : activés par défaut, le meneur
--    (ou l'admin) peut les couper pour sa campagne.
alter table public.campaigns add column if not exists show_reminders boolean not null default true;

create or replace function public.set_campaign_reminders(p_campaign uuid, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (public.is_admin() or public.is_campaign_gm(p_campaign)) then
    raise exception 'ACTION_IMPOSSIBLE: seul le meneur peut changer ce réglage';
  end if;
  update public.campaigns set show_reminders = p_on where id = p_campaign;
end;
$$;
revoke execute on function public.set_campaign_reminders(uuid, boolean) from public, anon;
grant execute on function public.set_campaign_reminders(uuid, boolean) to authenticated;


-- 2. Écran du meneur : modifier une valeur d'état (PV, PM, SAN, Chance) ou
--    une case (blessure grave, folie…) sans réécrire toute la fiche.
--    Ces fonctions passent par les règles habituelles (RLS) : seuls l'admin,
--    le meneur et le propriétaire peuvent modifier la fiche.
create or replace function public.adjust_character_state(p_character uuid, p_key text, p_delta integer)
returns json language plpgsql security invoker set search_path = '' as $$
declare
  v_etat jsonb;
begin
  if p_key not in ('pv', 'pm', 'san', 'chance') or p_delta is null or abs(p_delta) > 999 then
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

create or replace function public.set_character_flag(p_character uuid, p_key text, p_on boolean)
returns json language plpgsql security invoker set search_path = '' as $$
declare
  v_etat jsonb;
begin
  if p_key not in ('blessure_grave', 'mourant', 'inconscient', 'folie_temp', 'folie_indef') or p_on is null then
    raise exception 'ACTION_IMPOSSIBLE: case non modifiable';
  end if;
  update public.characters
     set data = jsonb_set(
           case when jsonb_typeof(data -> 'etat') = 'object' then data
                else jsonb_set(data, '{etat}', '{}'::jsonb) end,
           array['etat', p_key], to_jsonb(p_on))
   where id = p_character
  returning data -> 'etat' into v_etat;
  if v_etat is null then
    raise exception 'ACTION_IMPOSSIBLE: fiche introuvable ou non modifiable';
  end if;
  return v_etat;
end;
$$;
revoke execute on function public.adjust_character_state(uuid, text, integer) from public, anon;
revoke execute on function public.set_character_flag(uuid, text, boolean) from public, anon;
grant execute on function public.adjust_character_state(uuid, text, integer) to authenticated;
grant execute on function public.set_character_flag(uuid, text, boolean) to authenticated;


-- 3. Mise à jour en direct : les fiches ouvertes et l'écran du meneur sont
--    prévenus quand une fiche change (les règles de lecture s'appliquent).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'characters') then
    alter publication supabase_realtime add table public.characters;
  end if;
end;
$$;

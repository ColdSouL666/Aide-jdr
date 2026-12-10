-- =====================================================================
--  Aide JdR — V13 « Fiche Mothership »
--  À coller en entier dans Supabase > SQL Editor, puis « Run ».
--  Le script peut être relancé sans danger (il ne supprime aucune donnée).
--
--  Les fiches Mothership n'ont besoin d'aucune nouvelle table : elles sont
--  rangées comme les autres dans characters.data. Ce script permet seulement
--  à l'écran du meneur de modifier la Santé, les Blessures, le Stress et
--  l'Armure d'une fiche Mothership, et de cocher « En panique ».
--  Les valeurs de L'Appel de Cthulhu restent modifiables comme avant.
-- =====================================================================

create or replace function public.adjust_character_state(p_character uuid, p_key text, p_delta integer)
returns json language plpgsql security invoker set search_path = '' as $$
declare
  v_etat jsonb;
begin
  -- pv, pm, san, chance : L'Appel de Cthulhu ; sante, blessures, stress, armure : Mothership (V13).
  if p_key not in ('pv', 'pm', 'san', 'chance', 'sante', 'blessures', 'stress', 'armure')
     or p_delta is null or abs(p_delta) > 999 then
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
  -- Cases de Cthulhu, puis « panique » pour Mothership (V13).
  if p_key not in ('blessure_grave', 'mourant', 'inconscient', 'folie_temp', 'folie_indef', 'panique')
     or p_on is null then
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

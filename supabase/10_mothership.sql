-- =====================================================================
--  Aide JdR — V11 « Mothership »
--  À coller en entier dans Supabase > SQL Editor, puis « Run ».
--  Le script peut être relancé sans danger (il ne supprime aucune donnée).
--
--  Ajoute le système de jeu Mothership. On peut alors créer une campagne
--  Mothership depuis la page Admin. Pas encore de fiche de personnage,
--  d'aide-mémoire de règles ni d'objets de catalogue pour ce système.
--  Ambiance « mothership » : thème clair, avec un thème sombre au choix.
-- =====================================================================

insert into public.game_systems (id, name, theme)
values ('mothership', 'Mothership', 'mothership')
on conflict (id) do update set name = excluded.name, theme = excluded.theme;

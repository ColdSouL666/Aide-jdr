# Mettre en route la V1 (à faire une seule fois)

Compte environ 10 minutes, de préférence sur PC.

## Étape 1 : créer la base de données dans Supabase

1. Ouvre ton projet sur https://supabase.com/dashboard
2. Dans le menu de gauche, clique sur **SQL Editor**.
3. Clique sur **New query** (ou le bouton « + »).
4. Ouvre le fichier [`supabase/01_fondations.sql`](../supabase/01_fondations.sql), copie **tout** son contenu
   (sur GitHub : bouton « Copy raw file » en haut à droite du fichier) et colle-le dans l'éditeur.
5. Clique sur **Run** (en bas à droite).
6. En bas, dans l'onglet **Results**, tu vois : `Ton code fondateur : FONDATEUR-XXXXXX`.
   **Note ce code** : c'est lui qui fera de ton compte le compte admin.

> Si Supabase affiche un avertissement du type « destructive operation », clique sur **Run this query** :
> le script ne supprime aucune donnée, il remplace seulement d'anciennes versions de règles.

Tu peux relancer le script plus tard sans risque. Tant que tu n'as pas créé ton compte,
il réaffiche le même code fondateur.

## Étape 2 : indiquer l'adresse du site à Supabase

Sans ça, les liens des e-mails (confirmation, mot de passe oublié) ne renverraient pas vers ton site.

1. Menu de gauche : **Authentication**, puis **URL Configuration**.
2. **Site URL** : colle l'adresse de ton site (celle qui finit par `.workers.dev`), par exemple
   `https://aide-jdr.ton-pseudo.workers.dev` (sans rien après), puis **Save**.
3. Dans **Redirect URLs**, clique sur **Add URL** et ajoute la même adresse suivie de `/**`,
   par exemple `https://aide-jdr.ton-pseudo.workers.dev/**`, puis **Save**.

Vérifie aussi dans **Authentication → Sign In / Providers** que l'inscription par **Email** est activée
et que « Allow new users to sign up » est coché : c'est le code d'invitation qui bloque les inconnus.

## Étape 3 : créer ton compte admin

1. Ouvre le site, clique sur **J'ai un code d'invitation**.
2. Entre le code fondateur, ton pseudo, ton e-mail et un mot de passe.
3. Clique sur le lien reçu par e-mail (regarde dans les spams), puis connecte-toi.
4. L'onglet **Admin** apparaît en haut : c'est gagné. Le code fondateur est détruit automatiquement.

Ton identifiant admin est donc simplement ton e-mail + ton mot de passe, comme pour tout le monde.
Si tu l'oublies : « Mot de passe oublié ? » sur la page de connexion.

## Étape 4 : inviter tes amis

1. **Admin → Invitations** : écris le prénom de la personne et clique **Générer un code**.
2. **Copier le message d'invitation** et envoie-le-lui (Discord, SMS…).
3. Chaque code ne sert qu'une fois. Tu peux révoquer un code non utilisé.

> Le service d'e-mail gratuit de Supabase n'envoie que quelques e-mails par heure.
> Si plusieurs amis s'inscrivent en même temps, certains devront peut-être attendre un peu
> avant de recevoir leur e-mail de confirmation.

## Étape 5 : créer une campagne

**Admin → Campagnes** : nom, système (L'Appel de Cthulhu V7), meneur et joueurs.
Le meneur pourra ensuite ajouter ou retirer lui-même des joueurs ayant déjà un compte.

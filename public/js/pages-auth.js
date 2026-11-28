// Pages liées au compte : connexion, inscription, mot de passe, mon compte.
import { sb } from "./supabase.js";
import { etat, naviguer } from "./state.js";
import { render, esc, message, traduireErreur } from "./ui.js";

const MDP_MIN = 8;
const adresseSite = () => location.origin + location.pathname;

function cadre(titre, contenu, sousTitre = "") {
  return `
  <section class="carte carte-etroite">
    <p class="tampon">Aide JdR</p>
    <h1>${titre}</h1>
    ${sousTitre ? `<p class="discret">${sousTitre}</p>` : ""}
    ${contenu}
  </section>`;
}

// Désactive le bouton pendant l'envoi pour éviter les doubles clics.
async function pendant(form, action) {
  const bouton = form.querySelector("button[type=submit]");
  bouton.disabled = true;
  try { await action(); } finally { bouton.disabled = false; }
}

export function pageConnexion() {
  render(cadre("Connexion", `
    <form id="f" class="formulaire">
      <label>E-mail <input name="email" type="email" autocomplete="email" required></label>
      <label>Mot de passe <input name="mdp" type="password" autocomplete="current-password" required></label>
      <p class="message" hidden></p>
      <button type="submit" class="principal">Se connecter</button>
    </form>
    <p class="liens">
      <a href="#/mot-de-passe-oublie">Mot de passe oublié ?</a>
      <a href="#/inscription">J'ai un code d'invitation</a>
    </p>`));
  const f = document.getElementById("f");
  const zone = f.querySelector(".message");
  if (etat.erreurLien) { message(zone, etat.erreurLien); etat.erreurLien = null; }
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    pendant(f, async () => {
      message(zone, "");
      const { error } = await sb.auth.signInWithPassword({
        email: f.email.value.trim(), password: f.mdp.value,
      });
      if (error) message(zone, traduireErreur(error));
      // En cas de succès, la page d'accueil s'affiche automatiquement.
    });
  });
}

export function pageInscription() {
  render(cadre("Inscription", `
    <form id="f" class="formulaire">
      <label>Code d'invitation <input name="code" autocomplete="off" required placeholder="JDR-XXXX-XXXX"></label>
      <label>Pseudo <input name="pseudo" minlength="2" maxlength="30" required autocomplete="nickname"></label>
      <label>E-mail <input name="email" type="email" autocomplete="email" required></label>
      <label>Mot de passe <small>(${MDP_MIN} caractères minimum)</small>
        <input name="mdp" type="password" minlength="${MDP_MIN}" autocomplete="new-password" required></label>
      <label>Confirme le mot de passe
        <input name="mdp2" type="password" minlength="${MDP_MIN}" autocomplete="new-password" required></label>
      <p class="message" hidden></p>
      <button type="submit" class="principal">Créer mon compte</button>
    </form>
    <p class="liens"><a href="#/connexion">J'ai déjà un compte</a></p>`,
    "L'inscription se fait uniquement avec un code donné par l'admin."));
  const f = document.getElementById("f");
  const zone = f.querySelector(".message");
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    pendant(f, async () => {
      message(zone, "");
      const code = f.code.value.trim().toUpperCase();
      const pseudo = f.pseudo.value.trim();
      if (f.mdp.value !== f.mdp2.value) return message(zone, "Les deux mots de passe sont différents.");
      if (pseudo.length < 2) return message(zone, "Le pseudo doit faire au moins 2 caractères.");

      // Vérifications préalables pour un message clair (la base revérifie de toute façon).
      const [c, p] = await Promise.all([
        sb.rpc("check_invitation_code", { p_code: code }),
        sb.rpc("is_username_available", { p_username: pseudo }),
      ]);
      if (c.error || p.error) return message(zone, traduireErreur(c.error || p.error));
      if (!c.data) return message(zone, "Code d'invitation invalide ou déjà utilisé.");
      if (!p.data) return message(zone, "Ce pseudo est déjà utilisé, choisis-en un autre.");

      const { data, error } = await sb.auth.signUp({
        email: f.email.value.trim(),
        password: f.mdp.value,
        options: { data: { invite_code: code, username: pseudo }, emailRedirectTo: adresseSite() },
      });
      if (error) return message(zone, traduireErreur(error));
      if (data.user && data.user.identities && data.user.identities.length === 0) {
        return message(zone, "Cette adresse e-mail a déjà un compte. Utilise « Mot de passe oublié » si besoin.");
      }
      if (!data.session) {
        render(cadre("Presque fini !", `
          <p>Un e-mail de confirmation vient d'être envoyé à <strong>${esc(f.email.value.trim())}</strong>.</p>
          <p>Clique sur le lien qu'il contient pour activer ton compte (pense à regarder dans les spams).</p>
          <p class="liens"><a href="#/connexion">Retour à la connexion</a></p>`));
      }
    });
  });
}

export function pageMotDePasseOublie() {
  render(cadre("Mot de passe oublié", `
    <form id="f" class="formulaire">
      <label>E-mail <input name="email" type="email" autocomplete="email" required></label>
      <p class="message" hidden></p>
      <button type="submit" class="principal">Recevoir un lien</button>
    </form>
    <p class="liens"><a href="#/connexion">Retour à la connexion</a></p>`,
    "Tu vas recevoir un e-mail avec un lien pour choisir un nouveau mot de passe."));
  const f = document.getElementById("f");
  const zone = f.querySelector(".message");
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    pendant(f, async () => {
      const { error } = await sb.auth.resetPasswordForEmail(f.email.value.trim(), { redirectTo: adresseSite() });
      if (error) return message(zone, traduireErreur(error));
      message(zone, "Si un compte existe pour cette adresse, un e-mail vient d'être envoyé. Pense à regarder dans les spams.", "succes");
    });
  });
}

function formulaireNouveauMdp(texteBouton) {
  return `
    <form id="f-mdp" class="formulaire">
      <label>Nouveau mot de passe <small>(${MDP_MIN} caractères minimum)</small>
        <input name="mdp" type="password" minlength="${MDP_MIN}" autocomplete="new-password" required></label>
      <label>Confirme le mot de passe
        <input name="mdp2" type="password" minlength="${MDP_MIN}" autocomplete="new-password" required></label>
      <p class="message" hidden></p>
      <button type="submit" class="principal">${texteBouton}</button>
    </form>`;
}

function brancherNouveauMdp(apresSucces) {
  const f = document.getElementById("f-mdp");
  const zone = f.querySelector(".message");
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    pendant(f, async () => {
      if (f.mdp.value !== f.mdp2.value) return message(zone, "Les deux mots de passe sont différents.");
      const { error } = await sb.auth.updateUser({ password: f.mdp.value });
      if (error) return message(zone, traduireErreur(error));
      f.reset();
      message(zone, "Mot de passe modifié.", "succes");
      apresSucces?.();
    });
  });
}

export function pageNouveauMotDePasse() {
  render(cadre("Nouveau mot de passe", formulaireNouveauMdp("Enregistrer")));
  brancherNouveauMdp(() => {
    etat.recuperation = false;
    setTimeout(() => naviguer("/"), 1200);
  });
}

export function pageCompte() {
  const p = etat.profil;
  render(`
  <section class="carte carte-etroite">
    <h1>Mon compte</h1>
    <dl class="infos">
      <dt>Pseudo</dt><dd>${esc(p.username)}</dd>
      <dt>E-mail</dt><dd>${esc(etat.session.user.email)}</dd>
      ${p.is_admin ? `<dt>Statut</dt><dd><span class="badge">Admin</span></dd>` : ""}
    </dl>
    <h2>Changer de mot de passe</h2>
    ${formulaireNouveauMdp("Changer le mot de passe")}
    <hr>
    <button id="deconnexion" class="secondaire">Se déconnecter</button>
  </section>`);
  brancherNouveauMdp();
  document.getElementById("deconnexion").addEventListener("click", async () => {
    await sb.auth.signOut();
    naviguer("/connexion");
  });
}

export function pageCompteBloque() {
  render(cadre("Compte indisponible", `
    <p>Ce compte est désactivé ou incomplet. Contacte l'admin si c'est une erreur.</p>
    <button id="deconnexion" class="secondaire">Se déconnecter</button>`));
  document.getElementById("deconnexion").addEventListener("click", () => sb.auth.signOut());
}

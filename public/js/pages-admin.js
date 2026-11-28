// Espace admin : codes d'invitation, comptes, campagnes.
import { sb } from "./supabase.js";
import { etat, naviguer } from "./state.js";
import { render, esc, message, traduireErreur, dateFr, confirmerEnDeuxTemps } from "./ui.js";

const ONGLETS = { invitations: "Invitations", comptes: "Comptes", campagnes: "Campagnes" };

function verifier({ data, error }) {
  if (error) throw new Error(traduireErreur(error));
  return data;
}

function cadre(onglet, contenu) {
  return `
  <section>
    <h1>Administration</h1>
    <nav class="onglets">
      ${Object.entries(ONGLETS).map(([cle, nom]) =>
        `<a href="#/admin/${cle}" class="${cle === onglet ? "actif" : ""}">${nom}</a>`).join("")}
    </nav>
    <div class="carte">${contenu}<p class="message" id="msg" hidden></p></div>
  </section>`;
}

export async function pageAdmin(onglet) {
  if (onglet === "comptes") return pageComptes();
  if (onglet === "campagnes") return pageCampagnes();
  return pageInvitations();
}

// --- Invitations -------------------------------------------------------

function etatCode(c) {
  if (c.revoked_at) return `<span class="badge gris">Révoqué</span>`;
  if (c.used_at) return `<span class="badge gris">Utilisé par ${esc(c.utilise_par?.username || "?")}</span>`;
  return `<span class="badge vert">Disponible</span>`;
}

async function pageInvitations(nouveauCode = null) {
  const codes = verifier(await sb.from("invitation_codes")
    .select("code, note, created_at, used_at, revoked_at, is_founder, utilise_par:profiles!invitation_codes_used_by_fkey(username)")
    .order("created_at", { ascending: false }));

  render(cadre("invitations", `
    <h2>Nouveau code d'invitation</h2>
    <p class="discret">Chaque code permet de créer <strong>un seul</strong> compte. Envoie-le à la personne avec l'adresse du site.</p>
    <form id="f-code" class="en-ligne">
      <input name="note" maxlength="80" placeholder="Pour qui ? (ex. Julien)" aria-label="Note">
      <button type="submit" class="principal">Générer un code</button>
    </form>
    ${nouveauCode ? `
      <div class="code-genere">
        <span class="code">${esc(nouveauCode)}</span>
        <button class="secondaire" id="copier">Copier le message d'invitation</button>
      </div>` : ""}

    <h2>Codes existants</h2>
    ${codes.length ? `<div class="tableau-defilant"><table>
      <thead><tr><th>Code</th><th>Note</th><th>Créé le</th><th>État</th><th></th></tr></thead>
      <tbody>${codes.map((c) => `
        <tr>
          <td class="code">${esc(c.code)}</td>
          <td>${esc(c.note || "")}</td>
          <td>${dateFr(c.created_at)}</td>
          <td>${etatCode(c)}</td>
          <td>${!c.used_at && !c.revoked_at
            ? `<button class="petit" data-revoquer="${esc(c.code)}">Révoquer</button>` : ""}</td>
        </tr>`).join("")}</tbody>
    </table></div>` : `<p class="vide">Aucun code pour l'instant.</p>`}`));

  const zone = document.getElementById("msg");
  document.getElementById("f-code").addEventListener("submit", async (e) => {
    e.preventDefault();
    const { data, error } = await sb.rpc("admin_create_invitation", { p_note: e.target.note.value });
    if (error) return message(zone, traduireErreur(error));
    pageInvitations(data);
  });

  document.getElementById("copier")?.addEventListener("click", async (e) => {
    const texte = `Salut ! Voici ton invitation pour le site de JdR : ${location.origin}/#/inscription\n` +
      `Ton code d'invitation (à usage unique) : ${nouveauCode}`;
    try {
      await navigator.clipboard.writeText(texte);
      e.target.textContent = "Copié !";
    } catch {
      message(zone, texte, "succes");
    }
  });

  document.querySelectorAll("[data-revoquer]").forEach((b) => b.addEventListener("click", () =>
    confirmerEnDeuxTemps(b, async () => {
      const { error } = await sb.rpc("admin_revoke_invitation", { p_code: b.dataset.revoquer });
      if (error) return message(zone, traduireErreur(error));
      pageInvitations();
    })));
}

// --- Comptes -----------------------------------------------------------

async function pageComptes() {
  const comptes = verifier(await sb.rpc("admin_list_users"));
  render(cadre("comptes", `
    <h2>Comptes (${comptes.length})</h2>
    <p class="discret">Un compte désactivé ne peut plus se connecter ni voir les campagnes. Tu peux le réactiver à tout moment.</p>
    <div class="tableau-defilant"><table>
      <thead><tr><th>Pseudo</th><th>E-mail</th><th>Inscrit le</th><th>Dernière connexion</th><th>État</th><th></th></tr></thead>
      <tbody>${comptes.map((u) => `
        <tr class="${u.is_active ? "" : "inactif"}">
          <td>${esc(u.username)} ${u.is_admin ? `<span class="badge">Admin</span>` : ""}</td>
          <td>${esc(u.email)}</td>
          <td>${dateFr(u.created_at)}</td>
          <td>${dateFr(u.last_sign_in_at)}</td>
          <td>${u.is_active ? `<span class="badge vert">Actif</span>` : `<span class="badge gris">Désactivé</span>`}</td>
          <td>${u.id === etat.profil.id ? "" : u.is_active
            ? `<button class="petit" data-actif="0" data-id="${esc(u.id)}">Désactiver</button>`
            : `<button class="petit" data-actif="1" data-id="${esc(u.id)}">Réactiver</button>`}</td>
        </tr>`).join("")}</tbody>
    </table></div>`));

  const zone = document.getElementById("msg");
  document.querySelectorAll("[data-actif]").forEach((b) => b.addEventListener("click", () => {
    const action = async () => {
      const { error } = await sb.rpc("admin_set_user_active", { p_user: b.dataset.id, p_active: b.dataset.actif === "1" });
      if (error) return message(zone, traduireErreur(error));
      pageComptes();
    };
    if (b.dataset.actif === "0") confirmerEnDeuxTemps(b, action); else action();
  }));
}

// --- Campagnes ---------------------------------------------------------

async function pageCampagnes() {
  const [systemes, profils, campagnes] = await Promise.all([
    sb.from("game_systems").select("id, name").order("name").then(verifier),
    sb.from("profiles").select("id, username").eq("is_active", true).order("username").then(verifier),
    sb.from("campaigns").select("id, name, created_at, game_systems(name), campaign_members(role, profiles(username))")
      .order("created_at", { ascending: false }).then(verifier),
  ]);

  render(cadre("campagnes", `
    <h2>Nouvelle campagne</h2>
    <form id="f-campagne" class="formulaire">
      <label>Nom <input name="nom" maxlength="100" required placeholder="ex. Les Masques de Nyarlathotep"></label>
      <label>Système de jeu
        <select name="systeme" required>${systemes.map((s) =>
          `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("")}</select></label>
      <label>Description <small>(facultatif)</small> <textarea name="description" rows="3"></textarea></label>
      <label>Meneur
        <select name="meneur" required>
          <option value="">— Choisir —</option>
          ${profils.map((p) => `<option value="${esc(p.id)}">${esc(p.username)}</option>`).join("")}
        </select></label>
      <fieldset>
        <legend>Joueurs <small>(tu pourras en ajouter plus tard)</small></legend>
        <div class="cases">${profils.map((p) => `
          <label class="case"><input type="checkbox" name="joueurs" value="${esc(p.id)}"> ${esc(p.username)}</label>`).join("")}
        </div>
      </fieldset>
      <button type="submit" class="principal">Créer la campagne</button>
    </form>

    <h2>Toutes les campagnes (${campagnes.length})</h2>
    ${campagnes.length ? `<ul class="liste">${campagnes.map((c) => {
      const mj = c.campaign_members.find((m) => m.role === "meneur");
      const nbJ = c.campaign_members.filter((m) => m.role === "joueur").length;
      return `<li><a href="#/campagne/${esc(c.id)}">${esc(c.name)}</a>
        <small>${esc(c.game_systems?.name || "")} · Meneur : ${esc(mj?.profiles?.username || "aucun")} · ${nbJ} joueur${nbJ > 1 ? "s" : ""}</small></li>`;
    }).join("")}</ul>` : `<p class="vide">Aucune campagne pour l'instant.</p>`}`));

  const zone = document.getElementById("msg");
  const f = document.getElementById("f-campagne");
  // Le meneur ne peut pas aussi être coché comme joueur.
  f.meneur.addEventListener("change", () => {
    f.querySelectorAll("input[name=joueurs]").forEach((cb) => {
      cb.disabled = cb.value === f.meneur.value;
      if (cb.disabled) cb.checked = false;
    });
  });

  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const bouton = f.querySelector("button[type=submit]");
    bouton.disabled = true;
    try {
      const { data: camp, error } = await sb.from("campaigns").insert({
        name: f.nom.value.trim(),
        system_id: f.systeme.value,
        description: f.description.value.trim() || null,
        created_by: etat.profil.id,
      }).select("id").single();
      if (error) return message(zone, traduireErreur(error));

      const joueurs = [...f.querySelectorAll("input[name=joueurs]:checked")].map((cb) => cb.value);
      const lignes = [{ campaign_id: camp.id, user_id: f.meneur.value, role: "meneur" },
        ...joueurs.map((uid) => ({ campaign_id: camp.id, user_id: uid, role: "joueur" }))];
      const { error: e2 } = await sb.from("campaign_members").insert(lignes);
      if (e2) return message(zone, "Campagne créée, mais erreur sur les membres : " + traduireErreur(e2));
      naviguer("/campagne/" + camp.id);
    } finally {
      bouton.disabled = false;
    }
  });
}

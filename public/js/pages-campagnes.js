// Pages « Mes campagnes » et « Campagne ».
import { sb } from "./supabase.js";
import { etat, naviguer } from "./state.js";
import { render, choisirTheme, esc, message, traduireErreur, nomRole, confirmerEnDeuxTemps } from "./ui.js";
import { SYSTEMES } from "./systemes/index.js";
import { ongletsCampagne, chargerFichesOnglet } from "./campagne-commun.js";
import { ouvrirCreationIA, fermerIA } from "./ia.js";

function verifier({ data, error }) {
  if (error) throw new Error(traduireErreur(error));
  return data;
}

function listePersonnages(liste, pseudo, moiId) {
  if (!liste.length) return `<p class="vide">Aucun personnage visible pour l'instant.</p>`;
  return `<ul class="liste liste-persos">${liste.map((f) => `
    <li>
      <a href="#/fiche/${esc(f.id)}" class="perso-lien">${esc(f.name)}</a>
      <span class="perso-infos">
        ${f.occupation ? `<span class="discret">${esc(f.occupation)}</span>` : ""}
        <span>${f.owner_id ? (f.owner_id === moiId ? "<strong>à toi</strong>" : esc(pseudo(f.owner_id) || "?")) : "<em>non attribué</em>"}</span>
        ${f.is_public ? `<span class="badge vert">Public</span>` : `<span class="badge gris">Privé</span>`}
      </span>
    </li>`).join("")}</ul>`;
}

function carteCampagne(c, role) {
  return `
  <a class="dossier" href="#/campagne/${esc(c.id)}">
    <span class="dossier-onglet">${esc(c.game_systems?.name || c.system_id)}</span>
    <span class="dossier-titre">${esc(c.name)}</span>
    <span class="badge ${role ? "role-" + role : ""}">${role ? nomRole(role) : "Admin"}</span>
  </a>`;
}

export async function pageAccueil() {
  const moi = etat.profil;
  const membres = verifier(await sb.from("campaign_members")
    .select("role, campaigns(id, name, system_id, game_systems(name))")
    .eq("user_id", moi.id));
  const miennes = membres.filter((m) => m.campaigns)
    .sort((a, b) => a.campaigns.name.localeCompare(b.campaigns.name, "fr"));

  let autres = [];
  if (moi.is_admin) {
    const toutes = verifier(await sb.from("campaigns")
      .select("id, name, system_id, game_systems(name)").order("name"));
    const ids = new Set(miennes.map((m) => m.campaigns.id));
    autres = toutes.filter((c) => !ids.has(c.id));
  }

  const mesPersos = verifier(await sb.from("characters")
    .select("id, name, status, occupation:data->identite->>occupation, campaigns(name)")
    .eq("owner_id", moi.id).eq("status", "actif").order("name"));

  render(`
  <section>
    <h1>Mes campagnes</h1>
    <p class="discret">Bonjour ${esc(moi.username)}.</p>
    ${miennes.length
      ? `<div class="grille">${miennes.map((m) => carteCampagne(m.campaigns, m.role)).join("")}</div>`
      : `<p class="vide">Tu ne participes encore à aucune campagne.${moi.is_admin
          ? ` <a href="#/admin/campagnes">Créer une campagne</a>` : " Ton meneur ou l'admin t'y ajoutera."}</p>`}
    ${mesPersos.length ? `
      <h2>Mes personnages</h2>
      <ul class="liste liste-persos">${mesPersos.map((p) => `
        <li><a href="#/fiche/${esc(p.id)}" class="perso-lien">${esc(p.name)}</a>
          <span class="perso-infos"><span class="discret">${esc(p.occupation || "")}</span>
          <span>${esc(p.campaigns?.name || "")}</span></span></li>`).join("")}</ul>` : ""}
    ${autres.length ? `
      <h2>Autres campagnes <small>(visibles car tu es admin)</small></h2>
      <div class="grille">${autres.map((c) => carteCampagne(c, null)).join("")}</div>` : ""}
  </section>`);
}

export async function pageCampagne(id) {
  const moi = etat.profil;
  const c = verifier(await sb.from("campaigns")
    .select("id, name, description, system_id, created_at, max_characters_per_player, game_systems(name, theme)")
    .eq("id", id).maybeSingle());
  if (!c) {
    render(`<section class="carte"><h1>Campagne introuvable</h1>
      <p>Elle n'existe pas ou tu n'en fais pas partie.</p><p><a href="#/">Retour</a></p></section>`);
    return;
  }
  // Ambiance visuelle propre au système de jeu.
  choisirTheme(c.game_systems?.theme, c.game_systems?.name);

  const membres = verifier(await sb.from("campaign_members")
    .select("user_id, role, profiles(username, is_active)").eq("campaign_id", id));
  const meneur = membres.find((m) => m.role === "meneur");
  const joueurs = membres.filter((m) => m.role === "joueur")
    .sort((a, b) => (a.profiles?.username || "").localeCompare(b.profiles?.username || "", "fr"));
  const monRole = membres.find((m) => m.user_id === moi.id)?.role;
  const peutGererJoueurs = moi.is_admin || monRole === "meneur";

  // Fiches visibles par moi (la base ne renvoie que celles que j'ai le droit de voir).
  const fiches = verifier(await sb.from("characters")
    .select("id, name, owner_id, is_public, status, occupation:data->identite->>occupation")
    .eq("campaign_id", id).order("name"));
  // Objets libres ajoutés par des joueurs, en attente de validation (meneur / admin).
  const enAttente = peutGererJoueurs ? verifier(await sb.from("character_items")
    .select("id, custom_name, custom_description, quantity, fiche:characters!inner(id, name, campaign_id)")
    .eq("status", "en_attente").eq("fiche.campaign_id", id)) : [];
  const pseudo = (uid) => membres.find((m) => m.user_id === uid)?.profiles?.username;
  await chargerFichesOnglet(id, peutGererJoueurs);

  // Comptes qu'on peut ajouter : actifs et pas déjà dans la campagne.
  let candidats = [];
  if (peutGererJoueurs) {
    const profils = verifier(await sb.from("profiles")
      .select("id, username").eq("is_active", true).order("username"));
    const dejaLa = new Set(membres.map((m) => m.user_id));
    candidats = profils.filter((p) => !dejaLa.has(p.id));
  }

  // Limite de fiches par joueur (V9) : null = sans limite. Seules les fiches actives comptent.
  const limite = c.max_characters_per_player ?? null;
  const actives = (uid) => fiches.filter((f) => f.owner_id === uid && f.status !== "archive").length;
  const limiteAtteinte = !peutGererJoueurs && monRole === "joueur" && limite !== null && actives(moi.id) >= limite;
  const texteLimite = (n) => n === null ? "sans limite" : `${n} fiche${n > 1 ? "s" : ""} active${n > 1 ? "s" : ""} par joueur`;

  const nom = (m) => esc(m.profiles?.username || "?") +
    (m.profiles && !m.profiles.is_active ? ` <small>(désactivé)</small>` : "");

  render(`
  ${ongletsCampagne(c, "campagne", peutGererJoueurs)}
  <section class="carte fiche-campagne">
    <p class="tampon">${esc(c.game_systems?.name || c.system_id)}</p>
    ${monRole ? `<p>Ton rôle : <span class="badge role-${monRole}">${nomRole(monRole)}</span></p>` : ""}
    ${c.description ? `<p class="description">${esc(c.description)}</p>` : ""}

    <h2>Meneur</h2>
    <p>${meneur ? nom(meneur) : `<em>Aucun meneur désigné</em>`}</p>
    ${moi.is_admin ? `
      <form id="f-meneur" class="en-ligne">
        <select name="meneur" aria-label="Choisir le meneur">
          <option value="">— Choisir un meneur —</option>
          ${[...joueurs.map((j) => ({ id: j.user_id, username: j.profiles?.username })), ...candidats]
            .map((p) => `<option value="${esc(p.id)}">${esc(p.username)}</option>`).join("")}
        </select>
        <button type="submit" class="secondaire">${meneur ? "Changer de meneur" : "Désigner"}</button>
      </form>` : ""}

    <h2>Joueurs <small>(${joueurs.length})</small></h2>
    ${joueurs.length ? `<ul class="liste">${joueurs.map((j) => `
      <li><span>${nom(j)}</span>
        ${peutGererJoueurs ? `<button class="petit" data-retirer="${esc(j.user_id)}">Retirer</button>` : ""}
      </li>`).join("")}</ul>` : `<p class="vide">Aucun joueur pour l'instant.</p>`}

    ${peutGererJoueurs ? `
      <form id="f-ajout" class="en-ligne">
        <select name="joueur" aria-label="Ajouter un joueur" ${candidats.length ? "" : "disabled"}>
          <option value="">${candidats.length ? "— Ajouter un joueur —" : "Tous les comptes sont déjà dans la campagne"}</option>
          ${candidats.map((p) => `<option value="${esc(p.id)}">${esc(p.username)}</option>`).join("")}
        </select>
        <button type="submit" class="principal" ${candidats.length ? "" : "disabled"}>Ajouter</button>
      </form>
      ${!moi.is_admin ? `<p class="discret">Tu peux ajouter les personnes qui ont déjà un compte. Pour inviter quelqu'un de nouveau, demande un code à l'admin.</p>` : ""}` : ""}

    ${enAttente.length ? `
      <div class="bloc-attente">
        <h2>Objets à valider (${enAttente.length})</h2>
        <ul class="liste">${enAttente.map((o) => `
          <li><span><strong>${esc(o.custom_name)}</strong>${o.quantity > 1 ? ` ×${o.quantity}` : ""}
            <small class="discret">pour <a href="#/fiche/${esc(o.fiche.id)}">${esc(o.fiche.name)}</a></small>
            ${o.custom_description ? `<br><small>${esc(o.custom_description)}</small>` : ""}</span>
            <span class="en-ligne">
              <button type="button" class="petit principal" data-valider-objet="${esc(o.id)}">Valider</button>
              <button type="button" class="petit danger-leger" data-refuser-objet="${esc(o.id)}">Refuser</button>
            </span></li>`).join("")}</ul>
      </div>` : ""}

    <h2>Personnages</h2>
    ${listePersonnages(fiches.filter((f) => f.status !== "archive"), pseudo, moi.id)}
    ${fiches.some((f) => f.status === "archive") ? `
      <details class="archives"><summary>Archives (${fiches.filter((f) => f.status === "archive").length})</summary>
        ${listePersonnages(fiches.filter((f) => f.status === "archive"), pseudo, moi.id)}
      </details>` : ""}
    ${limiteAtteinte && SYSTEMES[c.system_id]?.nouvelleFiche ? `
      <p class="discret limite-atteinte">Tu as déjà ${actives(moi.id) > 1 ? `${actives(moi.id)} personnages actifs` : "ton personnage"} dans cette campagne
        (${texteLimite(limite)}). Pour en créer un autre, archive un personnage (mort, folie…) ou demande au meneur.</p>` : ""}
    ${(monRole || moi.is_admin) && SYSTEMES[c.system_id]?.nouvelleFiche && !limiteAtteinte ? `
      <form id="f-perso" class="en-ligne">
        <input name="nom" maxlength="100" required placeholder="Nom du nouveau personnage" aria-label="Nom du personnage">
        ${peutGererJoueurs ? `
          <select name="proprio" aria-label="Attribuer à">
            <option value="">Non attribué (à attribuer plus tard)</option>
            ${membres.map((m) => `<option value="${esc(m.user_id)}" ${m.user_id === moi.id && monRole === "joueur" ? "selected" : ""}>Pour ${esc(m.profiles?.username || "?")}</option>`).join("")}
          </select>` : ""}
        <button type="submit" class="principal">Créer la fiche</button>
      </form>` : ""}
    ${peutGererJoueurs ? `
      <div class="limite-fiches">
        <label for="limite-fiches"><strong>Fiches par joueur</strong>
          <select id="limite-fiches">
            ${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${limite === n ? "selected" : ""}>${n}</option>`).join("")}
            ${limite !== null && limite > 5 ? `<option value="${limite}" selected>${limite}</option>` : ""}
            <option value="" ${limite === null ? "selected" : ""}>Sans limite</option>
          </select></label>
        <p class="discret">Nombre de personnages actifs qu'un joueur peut créer lui-même (les archivés ne comptent pas).
          Toi, ${moi.is_admin && monRole !== "meneur" ? "l'admin" : "le meneur"}, tu n'as pas de limite et tu peux attribuer une fiche à un joueur même au-delà.</p>
        ${joueurs.length ? `<p class="compte-fiches">${joueurs.map((j) => {
          const n = actives(j.user_id);
          return `<span>${esc(j.profiles?.username || "?")} : ${n}${limite !== null ? ` / ${limite}` : ""}${limite !== null && n >= limite ? ` <span class="complet">· complet</span>` : ""}</span>`;
        }).join("")}</p>` : ""}
      </div>` : ""}
    ${moi.is_admin && SYSTEMES[c.system_id]?.contexteIA && SYSTEMES[c.system_id].CONSIGNES_IA ? `
      <p><button type="button" class="secondaire" id="creer-ia">✨ Créer un personnage avec l'IA</button></p>` : ""}
    <p class="message" id="msg" hidden></p>

    ${moi.is_admin ? `
      <details class="zone-admin">
        <summary>Modifier la campagne (admin)</summary>
        <form id="f-edit" class="formulaire">
          <label>Nom <input name="nom" maxlength="100" required value="${esc(c.name)}"></label>
          <label>Description <textarea name="description" rows="4">${esc(c.description || "")}</textarea></label>
          <button type="submit" class="principal">Enregistrer</button>
        </form>
        <div class="suppression-campagne">
          <button type="button" id="supprimer" class="danger-leger">Supprimer la campagne</button>
          <div id="confirmer-suppression" class="confirmer-suppression" hidden>
            <p>Supprimer « ${esc(c.name)} » et tout ce qu'elle contient (fiches, journal, PNJ et lieux, jets de dés) ?
              <strong>C'est définitif.</strong></p>
            <button type="button" id="suppression-oui" class="danger">Oui, supprimer définitivement</button>
            <button type="button" id="suppression-non" class="secondaire">Annuler</button>
          </div>
          <p class="message" id="msg-suppression" hidden></p>
        </div>
      </details>` : ""}
  </section>`);

  const zone = document.getElementById("msg");
  const recharger = () => pageCampagne(id);
  const agir = async (promesse) => {
    const { error } = await promesse;
    if (error) { message(zone, traduireErreur(error)); return false; }
    await recharger();
    return true;
  };

  document.querySelectorAll("[data-valider-objet]").forEach((b) => b.addEventListener("click", () =>
    agir(sb.from("character_items").update({ status: "valide" }).eq("id", b.dataset.validerObjet))));
  document.querySelectorAll("[data-refuser-objet]").forEach((b) => b.addEventListener("click", () =>
    agir(sb.from("character_items").delete().eq("id", b.dataset.refuserObjet))));

  etat.nettoyage = fermerIA;
  document.getElementById("creer-ia")?.addEventListener("click", () =>
    ouvrirCreationIA({ c, membres, systeme: SYSTEMES[c.system_id] }));

  document.getElementById("f-perso")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const proprio = peutGererJoueurs ? (f.proprio.value || null) : moi.id;
    const { data, error } = await sb.from("characters").insert({
      campaign_id: id, system_id: c.system_id, owner_id: proprio,
      name: f.nom.value.trim(), data: SYSTEMES[c.system_id].nouvelleFiche(),
    }).select("id").single();
    if (error) return message(zone, traduireErreur(error));
    naviguer("/fiche/" + data.id);
  });

  document.getElementById("limite-fiches")?.addEventListener("change", (e) => {
    const v = e.target.value;
    agir(sb.rpc("set_character_limit", { p_campaign: id, p_limit: v === "" ? null : +v }));
  });

  document.getElementById("f-ajout")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const uid = e.target.joueur.value;
    if (uid) agir(sb.from("campaign_members").insert({ campaign_id: id, user_id: uid, role: "joueur" }));
  });

  document.querySelectorAll("[data-retirer]").forEach((b) => b.addEventListener("click", () =>
    confirmerEnDeuxTemps(b, () => agir(sb.from("campaign_members").delete()
      .eq("campaign_id", id).eq("user_id", b.dataset.retirer)))));

  document.getElementById("f-meneur")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const uid = e.target.meneur.value;
    if (!uid) return;
    // L'ancien meneur est retiré de la campagne, le nouveau prend sa place.
    if (meneur) {
      const { error } = await sb.from("campaign_members").delete()
        .eq("campaign_id", id).eq("user_id", meneur.user_id);
      if (error) return message(zone, traduireErreur(error));
    }
    agir(sb.from("campaign_members").upsert(
      { campaign_id: id, user_id: uid, role: "meneur" }, { onConflict: "campaign_id,user_id" }));
  });

  document.getElementById("f-edit")?.addEventListener("submit", (e) => {
    e.preventDefault();
    agir(sb.from("campaigns").update({
      name: e.target.nom.value.trim(),
      description: e.target.description.value.trim() || null,
    }).eq("id", id));
  });

  // Suppression : une vraie demande de confirmation (qui ne disparaît pas toute seule),
  // et le résultat affiché juste à côté du bouton, pas en haut de la page.
  const boutonSuppr = document.getElementById("supprimer");
  const blocConfirmer = document.getElementById("confirmer-suppression");
  const zoneSuppr = document.getElementById("msg-suppression");
  const boutonOui = document.getElementById("suppression-oui");
  boutonSuppr?.addEventListener("click", () => {
    boutonSuppr.hidden = true;
    blocConfirmer.hidden = false;
    message(zoneSuppr, "");
  });
  document.getElementById("suppression-non")?.addEventListener("click", () => {
    blocConfirmer.hidden = true;
    boutonSuppr.hidden = false;
  });
  boutonOui?.addEventListener("click", async () => {
    boutonOui.disabled = true;
    message(zoneSuppr, "Suppression en cours…", "succes");
    const { data, error } = await sb.from("campaigns").delete().eq("id", id).select("id");
    boutonOui.disabled = false;
    if (error) return message(zoneSuppr, traduireErreur(error));
    // Sans erreur mais sans ligne supprimée : la base a refusé en silence (droits).
    if (!data?.length) return message(zoneSuppr, "La campagne n'a pas été supprimée : seul l'admin peut le faire.");
    naviguer("/");
  });
}

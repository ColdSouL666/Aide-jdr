// Page « Fiche de personnage » (commune à tous les systèmes de jeu).
import { sb } from "./supabase.js";
import { etat, naviguer } from "./state.js";
import { render, esc, message, traduireErreur, confirmerEnDeuxTemps } from "./ui.js";
import { SYSTEMES } from "./systemes/index.js";
import * as inv from "./inventaire.js";

function verifier({ data, error }) {
  if (error) throw new Error(traduireErreur(error));
  return data;
}

// Lit / écrit une valeur dans un objet à partir d'un chemin « a.b.0.c ».
function ecrire(obj, chemin, valeur) {
  const morceaux = chemin.split(".");
  let o = obj;
  for (const m of morceaux.slice(0, -1)) o = o[m];
  o[morceaux.at(-1)] = valeur;
}

export async function pageFiche(id) {
  const moi = etat.profil;
  const fiche = verifier(await sb.from("characters")
    .select("id, name, campaign_id, owner_id, system_id, is_public, status, data, updated_at, campaigns(name), proprietaire:profiles!characters_owner_id_fkey(username)")
    .eq("id", id).maybeSingle());
  if (!fiche) {
    render(`<section class="carte"><h1>Fiche introuvable</h1>
      <p>Elle n'existe pas, ou elle est privée.</p><p><a href="#/">Retour</a></p></section>`);
    return;
  }
  const systeme = SYSTEMES[fiche.system_id];
  document.body.dataset.theme = "dossier";

  const membres = verifier(await sb.from("campaign_members")
    .select("user_id, role, profiles(username)").eq("campaign_id", fiche.campaign_id));
  const monRole = membres.find((m) => m.user_id === moi.id)?.role;
  const peutGerer = moi.is_admin || monRole === "meneur";
  const peutModifier = peutGerer || fiche.owner_id === moi.id;

  // Inventaire (enregistré à chaque action, indépendamment du bouton « Enregistrer »).
  let objets = await inv.chargerInventaire(id);
  const catalogue = peutModifier ? await inv.chargerCatalogue(fiche.system_id) : [];

  // État local de la fiche, modifié pendant la saisie puis enregistré d'un coup.
  const local = {
    name: fiche.name, is_public: fiche.is_public, status: fiche.status, owner_id: fiche.owner_id,
    data: systeme ? systeme.completer(fiche.data) : fiche.data,
  };
  let versionChargee = fiche.updated_at;
  let modifie = false;

  const nomProprio = (uid) => membres.find((m) => m.user_id === uid)?.profiles?.username
    || (uid === fiche.owner_id ? fiche.proprietaire?.username : null);

  function entete() {
    const archive = local.status === "archive";
    return `
    <header class="dossier-entete">
      <p class="fil"><a href="#/campagne/${esc(fiche.campaign_id)}">← ${esc(fiche.campaigns?.name || "Campagne")}</a></p>
      <div class="tampons">
        <span class="tampon">${local.is_public ? "Dossier consultable" : "Confidentiel"}</span>
        ${archive ? `<span class="tampon tampon-archive">Classé — archivé</span>` : ""}
      </div>
      ${peutModifier
        ? `<input class="nom-personnage" data-champ="name" value="${esc(local.name)}" maxlength="100" aria-label="Nom du personnage">`
        : `<h1 class="nom-personnage">${esc(local.name)}</h1>`}
      <p class="sous-titre">Investigateur ${local.owner_id ? `de <strong>${esc(nomProprio(local.owner_id) || "?")}</strong>` : "<em>non attribué</em>"}
        ${!peutModifier ? `<span class="badge gris">Lecture seule</span>` : ""}</p>

      ${peutModifier ? `
      <div class="reglages-fiche">
        <label class="case"><input type="checkbox" data-champ="is_public" ${local.is_public ? "checked" : ""}>
          Visible par les autres membres de la campagne (lecture seule)</label>
        ${peutGerer ? `
        <label class="en-ligne-label">Attribuée à
          <select data-champ="owner_id">
            <option value="">— Personne —</option>
            ${membres.map((m) => `<option value="${esc(m.user_id)}" ${m.user_id === local.owner_id ? "selected" : ""}>${esc(m.profiles?.username || "?")}${m.role === "meneur" ? " (meneur)" : ""}</option>`).join("")}
          </select></label>` : ""}
        <span class="boutons-fiche">
          <button type="button" class="secondaire petit" id="archiver">${archive ? "Ramener en jeu" : "Archiver (mort, folie…)"}</button>
          ${peutGerer ? `<button type="button" class="danger-leger petit" id="supprimer-fiche">Supprimer</button>` : ""}
        </span>
      </div>` : ""}
    </header>`;
  }

  async function rechargerInventaire() {
    objets = await inv.chargerInventaire(id);
    afficherTout();
    inv.rafraichirPanneau();
  }

  // Panneau d'ajout (catalogue + objet libre), par-dessus la fiche.
  const ouvrirCatalogue = ({ texte = "", categorie = "" }) => inv.ouvrirPanneau({
    catalogue, getItems: () => objets, characterId: id, estMeneur: peutGerer,
    recharger: rechargerInventaire, texte, categorie,
  });

  function afficherTout() {
    const y = window.scrollY;
    render(`
    <article class="dossier-fiche ${local.status === "archive" ? "est-archive" : ""}">
      ${entete()}
      <div id="corps-fiche">${systeme
        ? systeme.afficher(local.data, peutModifier, {
            armesInventaire: inv.armesInventaire(objets),
            inventaireHtml: inv.afficherInventaire(objets, { peutModifier, estMeneur: peutGerer }),
          })
        : `<p class="vide">Ce système de jeu n'est pas encore pris en charge par le site.</p>`}</div>
      <p class="message" id="msg" hidden></p>
    </article>
    ${peutModifier ? `
    <div class="barre-enregistrer">
      <span id="etat-sauvegarde" class="discret">${modifie ? "Modifications non enregistrées" : "Tout est enregistré"}</span>
      <button type="button" class="principal" id="enregistrer" ${modifie ? "" : "disabled"}>Enregistrer</button>
    </div>` : ""}`);
    window.scrollTo(0, y);
    brancher();
  }

  function marquerModifie() {
    modifie = true;
    const e = document.getElementById("etat-sauvegarde");
    if (e) { e.textContent = "Modifications non enregistrées"; e.className = "attention"; }
    const b = document.getElementById("enregistrer");
    if (b) b.disabled = false;
  }

  async function enregistrer() {
    const bouton = document.getElementById("enregistrer");
    const zone = document.getElementById("msg");
    if (!local.name.trim()) return message(zone, "Le personnage doit avoir un nom.");
    bouton.disabled = true;
    const maj = { name: local.name.trim(), is_public: local.is_public, status: local.status, data: local.data };
    if (peutGerer) maj.owner_id = local.owner_id || null;
    const { data, error } = await sb.from("characters").update(maj)
      .eq("id", id).eq("updated_at", versionChargee).select("updated_at");
    if (error) { bouton.disabled = false; return message(zone, traduireErreur(error)); }
    if (!data.length) {
      bouton.disabled = false;
      return message(zone, "Quelqu'un d'autre (le meneur ou le joueur) a modifié cette fiche entre-temps. " +
        "Copie tes changements de côté, puis recharge la page pour voir sa version.");
    }
    versionChargee = data[0].updated_at;
    modifie = false;
    message(zone, "");
    const e = document.getElementById("etat-sauvegarde");
    e.textContent = "Enregistré ✓"; e.className = "succes-texte";
  }

  function brancher() {
    const racine = document.getElementById("app");

    racine.querySelectorAll("[data-champ]").forEach((el) => el.addEventListener("input", () => {
      const champ = el.dataset.champ;
      local[champ] = el.type === "checkbox" ? el.checked : el.value;
      marquerModifie();
      if (champ !== "name") afficherTout();
    }));

    racine.querySelectorAll("[data-path]").forEach((el) => el.addEventListener("input", () => {
      let v = el.type === "checkbox" ? el.checked : el.value;
      if (el.type === "number") v = v === "" ? null : Math.max(0, Math.floor(+v));
      ecrire(local.data, el.dataset.path, v);
      marquerModifie();
      systeme?.rafraichirCalculs(racine, local.data);
    }));

    systeme?.brancherActions(racine, local.data, () => { marquerModifie(); afficherTout(); });

    inv.brancherInventaire(racine, { items: objets, recharger: rechargerInventaire, ouvrir: ouvrirCatalogue });
    racine.querySelector("#ajout-arme")?.addEventListener("click", () => ouvrirCatalogue({ categorie: "Armes" }));

    document.getElementById("archiver")?.addEventListener("click", () => {
      local.status = local.status === "archive" ? "actif" : "archive";
      marquerModifie(); afficherTout();
    });

    const suppr = document.getElementById("supprimer-fiche");
    suppr?.addEventListener("click", () => confirmerEnDeuxTemps(suppr, async () => {
      const { error } = await sb.from("characters").delete().eq("id", id);
      if (error) return message(document.getElementById("msg"), traduireErreur(error));
      modifie = false;
      naviguer("/campagne/" + fiche.campaign_id);
    }));

    document.getElementById("enregistrer")?.addEventListener("click", enregistrer);
  }

  // Raccourci clavier Ctrl+S / Cmd+S.
  const raccourci = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && document.getElementById("enregistrer")) {
      e.preventDefault();
      if (modifie) enregistrer();
    }
  };
  document.addEventListener("keydown", raccourci);

  // Évite de perdre des modifications en quittant la page.
  etat.nonEnregistre = () => modifie;
  etat.nettoyage = () => { document.removeEventListener("keydown", raccourci); inv.fermerPanneau(); };

  afficherTout();
}

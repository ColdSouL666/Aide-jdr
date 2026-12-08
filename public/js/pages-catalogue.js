// Page « Catalogue d'objets » : consultation pour tous, gestion par l'admin,
// propositions par les meneurs (validées ou refusées d'un clic par l'admin).
import { sb } from "./supabase.js";
import { etat } from "./state.js";
import { render, choisirTheme, esc, message, traduireErreur, confirmerEnDeuxTemps } from "./ui.js";
import { catalogueDuSysteme } from "./systemes/index.js";

// Les étiquettes (catégories), périodes et champs d'arme dépendent du système
// (CATALOGUE dans son module, V12). Les étiquettes restent libres : on peut en
// taper une nouvelle (ex. « Armes lourdes ») ; celles du module sont proposées.

function verifier({ data, error }) {
  if (error) throw new Error(traduireErreur(error));
  return data;
}

// Filtres gardés entre deux affichages (pendant la visite).
const filtres = { texte: "", categorie: "", periode: "", systeme: "" };

export async function pageCatalogue() {
  const moi = etat.profil;
  const [systemes, objets, estMeneur] = await Promise.all([
    sb.from("game_systems").select("id, name, theme").order("name").then(verifier),
    sb.from("item_catalog").select("id, system_id, name, category, period, description, stats, price, status, proposed_by, proposeur:profiles!item_catalog_proposed_by_fkey(username)")
      .order("category").order("name").then(verifier),
    moi.is_admin ? Promise.resolve(true) : sb.rpc("is_gm_anywhere").then(verifier),
  ]);
  if (!filtres.systeme) filtres.systeme = systemes[0]?.id || "";

  const valides = objets.filter((o) => o.status === "valide");
  const propositions = objets.filter((o) => o.status !== "valide");
  // Recalculés à chaque affichage, pour le système choisi dans les filtres.
  let categories = [], periodes = [], cat = catalogueDuSysteme(filtres.systeme);
  function majEtiquettes() {
    cat = catalogueDuSysteme(filtres.systeme);
    const duSysteme = valides.filter((o) => o.system_id === filtres.systeme);
    categories = [...new Set([...cat.etiquettes, ...duSysteme.map((o) => o.category)])];
    periodes = [...new Set([...cat.periodes, ...duSysteme.map((o) => o.period).filter(Boolean)])];
    if (filtres.categorie && !categories.includes(filtres.categorie)) filtres.categorie = "";
    if (filtres.periode && !periodes.includes(filtres.periode)) filtres.periode = "";
  }
  let enEdition = null; // objet en cours de modification (admin)
  let messageSucces = null; // affiché après le prochain affichage

  const correspond = (o) => {
    const t = filtres.texte.trim().toLowerCase();
    return o.system_id === filtres.systeme
      && (!filtres.categorie || o.category === filtres.categorie)
      && (!filtres.periode || o.period === filtres.periode || !o.period)
      && (!t || `${o.name} ${o.description || ""}`.toLowerCase().includes(t));
  };

  const stats = (o) => catalogueDuSysteme(o.system_id).champsArme.filter(([k]) => o.stats?.[k])
    .map(([k, t]) => `<span><em>${t}</em> ${esc(o.stats[k])}</span>`).join("");

  const carteObjet = (o) => `
    <li class="fiche-objet">
      <div class="fiche-objet-tete">
        <strong>${esc(o.name)}</strong>
        ${o.period ? `<span class="badge gris">${esc(o.period)}</span>` : ""}
        ${o.price ? `<span class="prix">${esc(o.price)}</span>` : ""}
      </div>
      ${o.description ? `<p>${esc(o.description)}</p>` : ""}
      ${stats(o) ? `<p class="stats-arme">${stats(o)}</p>` : ""}
      ${moi.is_admin ? `<p class="actions-objet">
        <button type="button" class="petit secondaire" data-modifier="${esc(o.id)}">Modifier</button>
        <button type="button" class="petit danger-leger" data-supprimer="${esc(o.id)}">Supprimer</button></p>` : ""}
    </li>`;

  function formulaire(o) {
    const s = o?.stats || {};
    return `
    <form id="f-catalogue" class="formulaire">
      <div class="grille-champs">
        <label>Nom <input name="nom" maxlength="100" required value="${esc(o?.name || "")}"></label>
        <label>Catégorie <input name="categorie" list="liste-categories" required value="${esc(o?.category || cat.etiquetteParDefaut)}"></label>
        <label>Période <small>(facultatif)</small> <input name="periode" list="liste-periodes" value="${esc(o?.period || "")}" placeholder="Toutes époques"></label>
        <label>Prix indicatif <input name="prix" value="${esc(o?.price || "")}" placeholder="${esc(cat.exemplePrix)}"></label>
      </div>
      <datalist id="liste-categories">${categories.map((c) => `<option value="${esc(c)}">`).join("")}</datalist>
      <datalist id="liste-periodes">${periodes.map((p) => `<option value="${esc(p)}">`).join("")}</datalist>
      <label>Description <textarea name="description" rows="2">${esc(o?.description || "")}</textarea></label>
      ${cat.champsArme.length ? `<details ${Object.keys(s).length ? "open" : ""}><summary>Caractéristiques d'arme (si c'est une arme)</summary>
        <div class="grille-champs">${cat.champsArme.map(([k, t]) =>
          `<label>${t}<input name="arme_${k}" value="${esc(s[k] || "")}"></label>`).join("")}</div>
      </details>` : ""}
      <div class="en-ligne">
        <button type="submit" class="principal">${o ? "Enregistrer" : moi.is_admin ? "Ajouter au catalogue" : "Proposer cet objet"}</button>
        ${o ? `<button type="button" class="secondaire" id="annuler-edition">Annuler</button>` : ""}
      </div>
    </form>`;
  }

  function afficher() {
    majEtiquettes();
    const liste = valides.filter(correspond);
    const parCategorie = categories.map((c) => [c, liste.filter((o) => o.category === c)]).filter(([, l]) => l.length);
    const aValider = propositions.filter((o) => o.status === "propose");
    const mesPropositions = propositions.filter((o) => o.proposed_by === moi.id);

    const sys = systemes.find((s) => s.id === filtres.systeme);
    choisirTheme(sys?.theme, sys?.name);
    render(`
    <section class="catalogue">
      <h1>Catalogue d'objets</h1>

      ${moi.is_admin && aValider.length ? `
      <div class="carte bloc-propositions">
        <h2>Propositions à valider (${aValider.length})</h2>
        <ul class="liste">${aValider.map((o) => `
          <li><span><strong>${esc(o.name)}</strong> <small class="discret">${esc(o.category)}${o.period ? " · " + esc(o.period) : ""} — proposé par ${esc(o.proposeur?.username || "?")}</small>
            ${o.description ? `<br><small>${esc(o.description)}</small>` : ""}</span>
            <span class="en-ligne">
              <button type="button" class="petit principal" data-accepter="${esc(o.id)}">Valider</button>
              <button type="button" class="petit danger-leger" data-rejeter="${esc(o.id)}">Refuser</button>
            </span></li>`).join("")}</ul>
      </div>` : ""}

      <div class="carte filtres-catalogue">
        <input id="filtre-texte" type="search" placeholder="Rechercher (nom, description)…" value="${esc(filtres.texte)}" aria-label="Rechercher">
        ${systemes.length > 1 ? `<select id="filtre-systeme" aria-label="Système">${systemes.map((s) =>
          `<option value="${esc(s.id)}" ${s.id === filtres.systeme ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select>` : ""}
        <select id="filtre-categorie" aria-label="Catégorie">
          <option value="">Toutes les catégories</option>
          ${categories.map((c) => `<option ${c === filtres.categorie ? "selected" : ""}>${esc(c)}</option>`).join("")}
        </select>
        ${periodes.length ? `<select id="filtre-periode" aria-label="Période">
          <option value="">Toutes les périodes</option>
          ${periodes.map((p) => `<option ${p === filtres.periode ? "selected" : ""}>${esc(p)}</option>`).join("")}
        </select>` : ""}
      </div>

      <p class="discret">${liste.length} objet${liste.length > 1 ? "s" : ""}</p>
      ${parCategorie.length ? parCategorie.map(([c, l]) => `
        <h2>${esc(c)}</h2>
        <ul class="grille-objets">${l.map(carteObjet).join("")}</ul>`).join("")
        : `<p class="vide">Aucun objet ne correspond.</p>`}

      ${estMeneur ? `
      <div class="carte" id="zone-formulaire">
        <h2>${enEdition ? "Modifier « " + esc(enEdition.name) + " »" : moi.is_admin ? "Ajouter un objet" : "Proposer un objet au catalogue"}</h2>
        ${!moi.is_admin ? `<p class="discret">L'objet sera ajouté au catalogue une fois validé par l'admin.</p>` : ""}
        ${formulaire(enEdition)}
        <p class="message" id="msg" hidden></p>
      </div>` : ""}

      ${!moi.is_admin && mesPropositions.length ? `
      <div class="carte">
        <h2>Mes propositions</h2>
        <ul class="liste">${mesPropositions.map((o) => `<li><span>${esc(o.name)}</span>
          ${o.status === "refuse" ? `<span class="badge gris">Refusé</span>` : `<span class="badge attente">En attente</span>`}</li>`).join("")}</ul>
      </div>` : ""}
    </section>`);
    brancher();
    if (messageSucces) { message(document.getElementById("msg"), messageSucces, "succes"); messageSucces = null; }
  }

  async function recharger() {
    const frais = verifier(await sb.from("item_catalog").select("id, system_id, name, category, period, description, stats, price, status, proposed_by, proposeur:profiles!item_catalog_proposed_by_fkey(username)")
      .order("category").order("name"));
    valides.splice(0, valides.length, ...frais.filter((o) => o.status === "valide"));
    propositions.splice(0, propositions.length, ...frais.filter((o) => o.status !== "valide"));
    enEdition = null;
    afficher();
  }

  function brancher() {
    const relire = (id, cle) => document.getElementById(id)?.addEventListener("input", (e) => {
      filtres[cle] = e.target.value;
      const pos = e.target.selectionStart;
      afficher();
      if (id === "filtre-texte") {
        const champ = document.getElementById(id);
        champ.focus(); champ.setSelectionRange(pos, pos);
      }
    });
    relire("filtre-texte", "texte"); relire("filtre-categorie", "categorie");
    relire("filtre-periode", "periode"); relire("filtre-systeme", "systeme");

    const zone = document.getElementById("msg");
    const agir = async (promesse, succes = null) => {
      const { error } = await promesse;
      if (error) return message(zone || document.querySelector(".message"), traduireErreur(error));
      messageSucces = succes;
      await recharger();
    };

    document.querySelectorAll("[data-accepter]").forEach((b) => b.addEventListener("click", () =>
      agir(sb.from("item_catalog").update({ status: "valide" }).eq("id", b.dataset.accepter))));
    document.querySelectorAll("[data-rejeter]").forEach((b) => b.addEventListener("click", () =>
      agir(sb.from("item_catalog").update({ status: "refuse" }).eq("id", b.dataset.rejeter))));
    document.querySelectorAll("[data-supprimer]").forEach((b) => b.addEventListener("click", () =>
      confirmerEnDeuxTemps(b, () => agir(sb.from("item_catalog").delete().eq("id", b.dataset.supprimer)))));
    document.querySelectorAll("[data-modifier]").forEach((b) => b.addEventListener("click", () => {
      enEdition = valides.find((o) => o.id === b.dataset.modifier);
      afficher();
      document.getElementById("zone-formulaire")?.scrollIntoView({ behavior: "smooth" });
    }));
    document.getElementById("annuler-edition")?.addEventListener("click", () => { enEdition = null; afficher(); });

    document.getElementById("f-catalogue")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const f = e.target;
      const statsArme = {};
      cat.champsArme.forEach(([k]) => { const v = f["arme_" + k].value.trim(); if (v) statsArme[k] = v; });
      const ligne = {
        name: f.nom.value.trim(), category: f.categorie.value.trim() || "Divers",
        period: f.periode.value.trim() || null, price: f.prix.value.trim() || null,
        description: f.description.value.trim() || null,
        stats: cat.champsArme.length ? statsArme : enEdition?.stats || {},
      };
      if (enEdition) return agir(sb.from("item_catalog").update(ligne).eq("id", enEdition.id));
      agir(sb.from("item_catalog").insert({ ...ligne, system_id: filtres.systeme }),
        moi.is_admin ? "Objet ajouté au catalogue." : "Proposition envoyée à l'admin.");
    });
  }

  afficher();
}

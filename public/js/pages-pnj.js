// PNJ et lieux d'une campagne : le meneur décide de ce que voient les joueurs.
import { sb } from "./supabase.js";
import { etat, naviguer } from "./state.js";
import { render, esc, message, traduireErreur, confirmerEnDeuxTemps, normaliserTexte } from "./ui.js";
import { verifier, chargerCampagne, ongletsCampagne, texteLibre, initiales } from "./campagne-commun.js";

export const STATUTS = {
  pnj: ["Vivant", "Mort", "Disparu", "En fuite", "Inconnu"],
  lieu: ["À explorer", "Exploré", "Détruit", "Inaccessible", "Inconnu"],
};
const CLASSE_STATUT = {
  "Vivant": "vivant", "Mort": "mort", "Disparu": "disparu", "En fuite": "disparu", "Inconnu": "inconnu",
  "À explorer": "vivant", "Exploré": "inconnu", "Détruit": "mort", "Inaccessible": "disparu",
};
const badgeStatut = (s) => s ? `<span class="badge statut-${CLASSE_STATUT[s] || "inconnu"}">${esc(s)}</span>` : "";

// type : "pnj" ou "lieux" (adresse) ; vue : id, "nouveau" ; action : "modifier"
export async function pagePnj(campagneId, type = "pnj", vue, action) {
  const ctx = await chargerCampagne(campagneId);
  if (!ctx) return;
  const { c, gere } = ctx;
  const kind = type === "lieux" ? "lieu" : "pnj";
  const base = `/campagne/${c.id}/${type}`;

  const cartes = verifier(await sb.from("campaign_cards")
    .select("id, kind, name, subtitle, status, description, place_id, is_visible, updated_at")
    .eq("campaign_id", c.id).order("name"));
  const liste = cartes.filter((k) => k.kind === kind);
  const lieux = cartes.filter((k) => k.kind === "lieu");
  const nb = { pnj: cartes.filter((k) => k.kind === "pnj").length, lieu: lieux.length };

  const courante = vue && vue !== "nouveau" ? cartes.find((k) => k.id === vue && k.kind === kind) : null;
  const edition = gere && (vue === "nouveau" || (courante && action === "modifier"));

  // Détails réservés au meneur, et séances où la fiche est citée.
  let secret = "";
  let seances = [];
  if (courante) {
    if (gere) {
      const s = verifier(await sb.from("campaign_card_secrets").select("gm_notes").eq("card_id", courante.id).maybeSingle());
      secret = s?.gm_notes || "";
    }
    const l = verifier(await sb.from("journal_entry_cards")
      .select("journal_entries(id, session_number, title, is_published)").eq("card_id", courante.id));
    seances = l.map((x) => x.journal_entries).filter(Boolean)
      .sort((a, b) => (a.session_number ?? 0) - (b.session_number ?? 0));
  }

  const etiquette = kind === "pnj" ? { un: "PNJ", nouveau: "+ Nouveau PNJ", sous: "Rôle / profession", vide: "Aucun PNJ" }
    : { un: "lieu", nouveau: "+ Nouveau lieu", sous: "Ville / adresse", vide: "Aucun lieu" };

  const vignette = (k) => {
    const lieu = k.place_id && cartes.find((x) => x.id === k.place_id);
    return `
    <li><a class="carte-pnj ${courante?.id === k.id ? "selection" : ""} ${k.is_visible ? "" : "cache"}" href="#${base}/${esc(k.id)}"
        data-nom="${esc(normaliserTexte(k.name + " " + (k.subtitle || "")))}" data-statut="${esc(k.status || "")}">
      ${kind === "pnj" ? `<span class="portrait" aria-hidden="true">${esc(initiales(k.name))}</span>` : ""}
      <h3>${kind === "lieu" ? "📍 " : ""}${esc(k.name)}</h3>
      ${k.subtitle ? `<p>${esc(k.subtitle)}</p>` : ""}
      ${lieu ? `<p class="discret">📍 ${esc(lieu.name)}</p>` : ""}
      <p>${badgeStatut(k.status)}</p>
      ${gere ? `<p class="visibilite">${k.is_visible ? "👁 Visible des joueurs" : "🔒 Caché aux joueurs"}</p>` : ""}
    </a></li>`;
  };

  const detail = (k) => {
    const lieu = k.place_id && cartes.find((x) => x.id === k.place_id);
    const presents = kind === "lieu" ? cartes.filter((x) => x.kind === "pnj" && x.place_id === k.id) : [];
    const lienCarte = (x) => `<a href="#/campagne/${esc(c.id)}/${x.kind === "pnj" ? "pnj" : "lieux"}/${esc(x.id)}">${x.kind === "pnj" ? "👤" : "📍"} ${esc(x.name)}</a>`;
    const tousLiens = [
      ...(lieu ? [lienCarte(lieu)] : []),
      ...presents.map(lienCarte),
      ...seances.map((s) => `<a href="#/campagne/${esc(c.id)}/journal/${esc(s.id)}">📜 ${s.session_number != null ? `Séance ${s.session_number}` : esc(s.title)}${s.is_published ? "" : " (brouillon)"}</a>`),
    ];
    return `
    <article class="detail-pnj" id="detail">
      ${kind === "pnj" ? `<span class="portrait grand" aria-hidden="true">${esc(initiales(k.name))}</span>` : ""}
      <span class="tampon">${kind === "pnj" ? "Dossier PNJ" : "Dossier lieu"}</span>
      <h2 class="titre-cr">${kind === "lieu" ? "📍 " : ""}${esc(k.name)}</h2>
      <p class="meta">${k.subtitle ? `<span>${esc(k.subtitle)}</span>` : ""}${badgeStatut(k.status)}
        ${lieu ? `<span>📍 ${esc(lieu.name)}</span>` : ""}
        ${gere ? (k.is_visible ? `<span class="badge vert">👁 Visible des joueurs</span>` : `<span class="badge cadenas">🔒 Caché aux joueurs</span>`) : ""}</p>
      ${gere ? `<p class="en-ligne">
        <a class="bouton secondaire petit" href="#${base}/${esc(k.id)}/modifier">Modifier</a>
        <button type="button" class="secondaire petit" id="basculer-visible">${k.is_visible ? "Cacher aux joueurs" : "Montrer aux joueurs"}</button>
      </p>` : ""}
      <h3>Ce que savent les investigateurs</h3>
      ${k.description ? texteLibre(k.description) : `<p class="vide">Rien pour l'instant.</p>`}
      ${gere ? `<div class="notes-secretes">
        <h3>🔒 Notes du meneur <small>(jamais visibles des joueurs)</small></h3>
        ${secret ? texteLibre(secret) : `<p class="vide">Aucune note secrète.</p>`}
      </div>` : ""}
      ${tousLiens.length ? `<h3>${kind === "lieu" && presents.length ? "PNJ présents et liens" : "Liens"}</h3>
        <p class="liens-pnj">${tousLiens.join("")}</p>` : ""}
    </article>`;
  };

  const formulaire = (k) => `
    <form id="f-carte" class="formulaire detail-pnj">
      <h2 class="titre-cr">${k ? `Modifier « ${esc(k.name)} »` : kind === "pnj" ? "Nouveau PNJ" : "Nouveau lieu"}</h2>
      <div class="grille-champs">
        <label>Nom <input name="name" maxlength="120" required value="${esc(k?.name || "")}"></label>
        <label>${etiquette.sous} <input name="subtitle" maxlength="200" value="${esc(k?.subtitle || "")}"></label>
        <label>Statut <select name="status">
          <option value="">—</option>
          ${[...new Set([...STATUTS[kind], ...(k?.status ? [k.status] : [])])].map((s) =>
            `<option ${s === k?.status ? "selected" : ""}>${esc(s)}</option>`).join("")}
        </select></label>
        ${kind === "pnj" ? `<label>Lieu où le trouver <select name="place_id">
          <option value="">—</option>
          ${lieux.map((l) => `<option value="${esc(l.id)}" ${l.id === k?.place_id ? "selected" : ""}>${esc(l.name)}</option>`).join("")}
        </select></label>` : ""}
      </div>
      <label>Ce que savent les investigateurs
        <textarea name="description" rows="6" maxlength="20000" placeholder="Visible des joueurs si la fiche est visible">${esc(k?.description || "")}</textarea></label>
      <label class="notes-secretes">🔒 Notes du meneur (jamais visibles des joueurs)
        <textarea name="gm_notes" rows="5" maxlength="20000" placeholder="Secrets, motivations, statistiques…">${esc(secret)}</textarea></label>
      <label class="case"><input type="checkbox" name="is_visible" ${k?.is_visible ? "checked" : ""}> Visible des joueurs</label>
      <div class="en-ligne">
        <button type="submit" class="principal">Enregistrer</button>
        <a class="bouton secondaire" href="#${base}${k ? "/" + esc(k.id) : ""}">Annuler</a>
        ${k ? `<button type="button" class="danger-leger" id="suppr-carte">Supprimer</button>` : ""}
      </div>
      <p class="message" id="msg-carte" hidden></p>
    </form>`;

  render(`
  ${ongletsCampagne(c, "pnj")}
  <section class="carte page-pnj">
    <div class="barre-pnj">
      <nav class="onglets" aria-label="PNJ ou lieux">
        <a href="#/campagne/${esc(c.id)}/pnj" class="${kind === "pnj" ? "actif" : ""}">PNJ (${nb.pnj})</a>
        <a href="#/campagne/${esc(c.id)}/lieux" class="${kind === "lieu" ? "actif" : ""}">Lieux (${nb.lieu})</a>
      </nav>
      <span class="filtres-pnj">
        <input type="search" id="recherche-pnj" placeholder="Rechercher…" aria-label="Rechercher">
        <select id="filtre-statut" aria-label="Filtrer par statut"><option value="">Tous les statuts</option>
          ${STATUTS[kind].map((s) => `<option>${esc(s)}</option>`).join("")}</select>
        ${gere ? `<a class="bouton principal" href="#${base}/nouveau">${etiquette.nouveau}</a>` : ""}
      </span>
    </div>
    ${gere ? `<p class="aide">Les fiches cachées (bord en pointillés) ne sont visibles que par toi. Les notes du meneur ne sont jamais montrées aux joueurs.</p>` : ""}
    ${liste.length ? `<ul class="grille-pnj" id="grille-pnj">${liste.map(vignette).join("")}</ul>
      <p class="vide" id="aucun-resultat" hidden>Aucun résultat.</p>`
      : `<p class="vide">${etiquette.vide} ${gere ? "pour l'instant." : "visible pour l'instant : le meneur les dévoilera au fil de la partie."}</p>`}
    ${edition ? formulaire(vue === "nouveau" ? null : courante)
      : courante ? detail(courante)
      : vue ? `<p class="vide">Cette fiche n'existe pas ou n'est pas visible.</p>` : ""}
  </section>`);

  if (courante || edition) document.getElementById(edition ? "f-carte" : "detail")?.scrollIntoView({ block: "start" });

  // Recherche et filtre (sur la page, sans recharger).
  const recherche = document.getElementById("recherche-pnj");
  const filtre = document.getElementById("filtre-statut");
  const filtrer = () => {
    const q = normaliserTexte(recherche.value.trim());
    const st = filtre.value;
    let visibles = 0;
    document.querySelectorAll("#grille-pnj > li").forEach((li) => {
      const a = li.firstElementChild;
      const ok = (!q || a.dataset.nom.includes(q)) && (!st || a.dataset.statut === st);
      li.hidden = !ok;
      if (ok) visibles++;
    });
    const aucun = document.getElementById("aucun-resultat");
    if (aucun) aucun.hidden = visibles > 0;
  };
  recherche.addEventListener("input", filtrer);
  filtre.addEventListener("change", filtrer);

  document.getElementById("basculer-visible")?.addEventListener("click", async (e) => {
    e.target.disabled = true;
    const { error } = await sb.from("campaign_cards").update({ is_visible: !courante.is_visible }).eq("id", courante.id);
    if (error) { e.target.disabled = false; return window.console.error(error); }
    pagePnj(campagneId, type, vue, action);
  });

  const form = document.getElementById("f-carte");
  if (!form) return;
  let modifie = false;
  etat.nonEnregistre = () => modifie;
  form.addEventListener("input", () => { modifie = true; });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const zone = document.getElementById("msg-carte");
    const valeurs = {
      name: form.name.value.trim(), subtitle: form.subtitle.value.trim() || null,
      status: form.status.value || null, description: form.description.value,
      is_visible: form.is_visible.checked,
    };
    if (kind === "pnj") valeurs.place_id = form.place_id.value || null;
    const existante = vue === "nouveau" ? null : courante;
    const rep = existante
      ? await sb.from("campaign_cards").update(valeurs).eq("id", existante.id).select("id").single()
      : await sb.from("campaign_cards").insert({ ...valeurs, kind, campaign_id: c.id }).select("id").single();
    if (rep.error) return message(zone, traduireErreur(rep.error));
    const id = rep.data.id;
    if (form.gm_notes.value !== secret) {
      const r = await sb.from("campaign_card_secrets").upsert({ card_id: id, gm_notes: form.gm_notes.value });
      if (r.error) return message(zone, traduireErreur(r.error));
    }
    modifie = false;
    naviguer(`${base}/${id}`);
  });
  const suppr = document.getElementById("suppr-carte");
  suppr?.addEventListener("click", () => confirmerEnDeuxTemps(suppr, async () => {
    const { error } = await sb.from("campaign_cards").delete().eq("id", courante.id);
    if (error) return message(document.getElementById("msg-carte"), traduireErreur(error));
    modifie = false;
    naviguer(base);
  }));
}

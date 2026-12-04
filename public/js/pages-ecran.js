// Écran du meneur (V6) : l'état de tous les personnages de la campagne,
// modifiable pendant la partie, mis à jour en direct.
import { sb } from "./supabase.js";
import { etat } from "./state.js";
import { render, esc, message, traduireErreur } from "./ui.js";
import { verifier, chargerCampagne, ongletsCampagne } from "./campagne-commun.js";
import { SYSTEMES } from "./systemes/index.js";
import { ouvrirMemo, fermerMemo } from "./memos.js";

export async function pageEcran(campagneId) {
  const ctx = await chargerCampagne(campagneId);
  if (!ctx) return;
  const { c, gere, pseudo } = ctx;
  if (!gere) {
    render(`${ongletsCampagne(c, "campagne")}<section class="carte"><p class="vide">L'écran est réservé au meneur de la campagne.</p></section>`);
    return;
  }
  const systeme = SYSTEMES[c.system_id];
  if (!systeme?.resumeEcran) {
    render(`${ongletsCampagne(c, "ecran", true)}<section class="carte"><p class="vide">L'écran n'est pas encore disponible pour ce système de jeu.</p></section>`);
    return;
  }
  const lienRegles = `#/campagne/${c.id}/regles`;
  const champs = "id, name, owner_id, status, data, updated_at";
  let fiches = verifier(await sb.from("characters").select(champs)
    .eq("campaign_id", c.id).eq("status", "actif").order("name"));
  const suivis = new Map(fiches.map((f) => [f.id, { sanDebut: f.data?.etat?.san, perteSan: 0 }]));
  const rappelsParFiche = new Map();
  let rappelsActifs = c.show_reminders !== false;

  const carte = (f) => {
    const d = systeme.completer(f.data);
    const r = systeme.resumeEcran(d);
    const rap = rappelsActifs ? rappelsParFiche.get(f.id) || [] : [];
    const alerte = r.etats.some((e) => e.actif) || r.jauges.some((j) => j.cle === "pv" && j.valeur === 0);
    return `
    <article class="carte-ecran ${alerte ? "en-alerte" : ""}" data-fiche="${esc(f.id)}">
      <header>
        <h2><a href="#/fiche/${esc(f.id)}">${esc(f.name)}</a></h2>
        <p class="discret">${f.owner_id ? esc(pseudo(f.owner_id) || "?") : "<em>non attribué</em>"}${r.sousTitre ? ` · ${esc(r.sousTitre)}` : ""}</p>
      </header>
      <div class="jauges-ecran">${r.jauges.map((j) => `
        <div class="jauge-ecran ${j.cle === "pv" && j.max && j.valeur !== null && j.valeur <= Math.ceil(j.max / 2) ? "basse" : ""}">
          <span class="jauge-nom">${esc(j.nom)}</span>
          <span class="jauge-commandes">
            <button type="button" class="petit secondaire" data-ajuster="${j.cle}" data-delta="-1" aria-label="${esc(j.nom)} moins 1">−</button>
            <input type="number" inputmode="numeric" min="0" max="999" value="${j.valeur ?? ""}" data-valeur="${j.cle}" aria-label="${esc(j.nom)}">
            <button type="button" class="petit secondaire" data-ajuster="${j.cle}" data-delta="1" aria-label="${esc(j.nom)} plus 1">+</button>
          </span>
          <span class="jauge-max">${j.max != null ? `/ ${j.max}` : ""}</span>
        </div>`).join("")}
      </div>
      <div class="etats-ecran">${r.etats.map((e) => `
        <button type="button" class="pastille ${e.actif ? "active" : ""}" data-etat="${e.cle}" aria-pressed="${e.actif}">${esc(e.nom)}</button>`).join("")}
      </div>
      <p class="competences-ecran">${r.competences.map((x) => `<span>${esc(x.nom)} <strong>${x.valeur}</strong></span>`).join("")}</p>
      <p class="discret petit-texte">${esc(r.derives)}</p>
      ${rap.length ? `<div class="rappels">${rap.map((x) => `
        <div class="rappel"><span class="rappel-texte">⚠ ${esc(x.texte)}</span>
          <span class="rappel-actions">
            <button type="button" class="petit secondaire" data-voir-memo="${esc(x.cle)}">Voir la règle</button>
            <button type="button" class="petit secondaire" data-fermer-rappel="${esc(x.cle)}" aria-label="Fermer ce rappel">✕</button>
          </span></div>`).join("")}</div>` : ""}
      <p class="message" data-msg hidden></p>
    </article>`;
  };

  render(`
  ${ongletsCampagne(c, "ecran", true)}
  <section class="carte page-ecran">
    <div class="barre-ecran">
      <h2>🛡 Écran du meneur</h2>
      <label class="case"><input type="checkbox" id="rappels-campagne" ${rappelsActifs ? "checked" : ""}>
        Rappels de règles sur les fiches</label>
    </div>
    <p class="aide">Les changements sont enregistrés tout de suite et apparaissent sur les fiches des joueurs.
      Tape une valeur ou utilise − / +. Les fiches archivées ne sont pas affichées.</p>
    <div class="grille-ecran" id="grille-ecran">
      ${fiches.length ? fiches.map(carte).join("") : `<p class="vide">Aucun personnage actif dans cette campagne.</p>`}
    </div>
    <p class="message" id="msg" hidden></p>
  </section>`);

  const grille = document.getElementById("grille-ecran");

  function remplacer(f) {
    const i = fiches.findIndex((x) => x.id === f.id);
    if (i < 0) return;
    fiches[i] = f;
    const ancien = grille.querySelector(`[data-fiche="${CSS.escape(f.id)}"]`);
    if (!ancien) return;
    const focus = document.activeElement?.dataset?.valeur;
    ancien.outerHTML = carte(f);
    if (focus) grille.querySelector(`[data-fiche="${CSS.escape(f.id)}"] [data-valeur="${focus}"]`)?.focus();
  }

  // Applique un nouvel état renvoyé par la base, et calcule les rappels.
  function appliquerEtat(f, nouvelEtat) {
    const avant = { ...(f.data?.etat || {}) };
    const data = { ...(f.data || {}), etat: { ...avant, ...nouvelEtat } };
    const d = systeme.completer(data);
    const suivi = suivis.get(f.id) || { sanDebut: avant.san, perteSan: 0 };
    let liste = rappelsParFiche.get(f.id) || [];
    for (const cle of ["pv", "san", "chance"]) {
      const a = avant[cle], b = data.etat[cle];
      if (a === b) continue;
      if (cle === "san" && Number(b) < Number(a)) suivi.perteSan += Number(a) - Number(b);
      const nouveaux = systeme.rappels?.(cle, a, b, d, suivi) || [];
      liste = [...liste.filter((x) => !nouveaux.some((y) => y.cle === x.cle)), ...nouveaux];
    }
    suivis.set(f.id, suivi);
    rappelsParFiche.set(f.id, liste);
    remplacer({ ...f, data });
  }

  async function ajuster(id, cle, delta) {
    const f = fiches.find((x) => x.id === id);
    if (!f || !delta) return;
    const { data, error } = await sb.rpc("adjust_character_state", { p_character: id, p_key: cle, p_delta: delta });
    if (error) return message(grille.querySelector(`[data-fiche="${CSS.escape(id)}"] [data-msg]`), traduireErreur(error));
    appliquerEtat(f, data);
  }

  grille.addEventListener("click", async (e) => {
    const article = e.target.closest("[data-fiche]");
    if (!article) return;
    const id = article.dataset.fiche;
    const f = fiches.find((x) => x.id === id);
    const b = e.target.closest("button");
    if (!b || !f) return;
    if (b.dataset.ajuster) return ajuster(id, b.dataset.ajuster, +b.dataset.delta);
    if (b.dataset.etat) {
      b.disabled = true;
      const actif = b.getAttribute("aria-pressed") !== "true";
      const { data, error } = await sb.rpc("set_character_flag", { p_character: id, p_key: b.dataset.etat, p_on: actif });
      if (error) { b.disabled = false; return message(article.querySelector("[data-msg]"), traduireErreur(error)); }
      return appliquerEtat(f, data);
    }
    if (b.dataset.voirMemo) {
      const r = (rappelsParFiche.get(id) || []).find((x) => x.cle === b.dataset.voirMemo);
      if (r?.memo) ouvrirMemo({ systemId: c.system_id, memo: r.memo, lienRegles });
      return;
    }
    if (b.dataset.fermerRappel) {
      rappelsParFiche.set(id, (rappelsParFiche.get(id) || []).filter((x) => x.cle !== b.dataset.fermerRappel));
      remplacer(f);
    }
  });

  grille.addEventListener("change", (e) => {
    const champ = e.target.closest("[data-valeur]");
    if (!champ || champ.value === "") return;
    const id = champ.closest("[data-fiche]").dataset.fiche;
    const f = fiches.find((x) => x.id === id);
    const actuel = Number(f?.data?.etat?.[champ.dataset.valeur]) || 0;
    const voulu = Math.max(0, Math.min(999, Math.floor(+champ.value)));
    ajuster(id, champ.dataset.valeur, voulu - actuel);
  });

  document.getElementById("rappels-campagne").addEventListener("change", async (e) => {
    const { error } = await sb.rpc("set_campaign_reminders", { p_campaign: c.id, p_on: e.target.checked });
    if (error) { e.target.checked = !e.target.checked; return message(document.getElementById("msg"), traduireErreur(error)); }
    rappelsActifs = e.target.checked;
    fiches.forEach(remplacer);
  });

  // En direct : un joueur modifie sa fiche (PV, compétences…).
  const canal = sb.channel("ecran-" + c.id)
    .on("postgres_changes", { event: "*", schema: "public", table: "characters", filter: `campaign_id=eq.${c.id}` },
      async (p) => {
        const id = p.new?.id || p.old?.id;
        if (!id) return;
        const { data: f } = await sb.from("characters").select(champs).eq("id", id).maybeSingle();
        const connu = fiches.find((x) => x.id === id);
        if (!f || f.status !== "actif") {
          if (connu) { fiches = fiches.filter((x) => x.id !== id); grille.querySelector(`[data-fiche="${CSS.escape(id)}"]`)?.remove(); }
          return;
        }
        if (!connu) { fiches.push(f); grille.insertAdjacentHTML("beforeend", carte(f)); return; }
        if (f.updated_at === connu.updated_at) return;
        appliquerEtat(connu, f.data?.etat || {});
        remplacer(f);
      })
    .subscribe();

  etat.nettoyage = () => { fermerMemo(); sb.removeChannel(canal); };
}

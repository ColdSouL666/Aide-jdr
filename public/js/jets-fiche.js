// Jets de dés depuis la fiche de personnage (V9), sans quitter la page :
// - clic sur une valeur de la fiche (compétence, SAN, Chance, 🎲 d'une arme pour
//   Cthulhu) → le jet part tout de suite et s'affiche dans un encart flottant ;
// - clic sur une caractéristique → info-bulle (description + paliers du système,
//   ex. Normal / Difficile / Extrême pour Cthulhu) ;
// Le jet (dé, seuil, niveau de réussite) vient du module du système (V12).
// - bouton « 🎲 Lanceur » → panneau avec le lanceur complet, les demandes du
//   meneur et les derniers jets de la table, en direct.
// Les dés sont toujours tirés par la base (roll_dice, answer_dice_request).
import { sb } from "./supabase.js";
import { esc, message, traduireErreur } from "./ui.js";
import {
  TYPES_RAPIDES, lire, expressionDe, pourLaBase, htmlResultat, htmlPetitsDes, htmlVerdict, signeSeuil, desDuSysteme,
} from "./des.js";

const CHAMPS_JET = "id, author_id, character_id, character_name, visibility, request_id, created_at, " +
  "d:dice_roll_details(label, expression, groups, modifier, total, threshold_mode, threshold, success)";
const NB_DERNIERS = 8;
const CLE_VISIBILITE = "aide-jdr-visibilite-jets-fiche";

/**
 * options : { campagneId, ficheId, nomPerso(), donnees(), armesInv(), systeme,
 *             peutLancer, estMeneur, estProprietaire, pseudo(uid) }
 * Renvoie une fonction de nettoyage (à appeler en quittant la page).
 */
export function installerJetsFiche(o) {
  const { campagneId, ficheId, systeme, peutLancer, estMeneur, estProprietaire } = o;
  let visibilite = localStorage.getItem(CLE_VISIBILITE) || "table";
  if (estMeneur && visibilite === "prive") visibilite = "cache";
  if (!estMeneur && visibilite === "cache") visibilite = "prive";
  let enCours = false;
  let dernierJet = null;     // pour « Relancer »
  let paliersOuverts = {};    // dé et type de seuil de l'info-bulle ouverte
  let demandes = [];         // demandes de jet ouvertes pour ce personnage
  let derniers = [];         // derniers jets de la table
  let panneau = null;

  // --- Éléments ajoutés à la page ---------------------------------------------
  const flottant = document.createElement("div");
  flottant.className = "jet-flottant jet-flottant-fiche";
  flottant.hidden = true;
  flottant.setAttribute("aria-live", "polite");
  document.body.appendChild(flottant);

  let bouton = null;
  if (peutLancer) {
    bouton = document.createElement("button");
    bouton.type = "button";
    bouton.className = "principal bouton-lanceur";
    bouton.innerHTML = `🎲 Lanceur <span class="non-lus" hidden></span>`;
    bouton.addEventListener("click", ouvrirPanneau);
    document.body.appendChild(bouton);
  }

  const optionsVisibilite = () => estMeneur
    ? `<option value="table" ${visibilite === "table" ? "selected" : ""}>👁 Toute la table</option>
       <option value="cache" ${visibilite === "cache" ? "selected" : ""}>🔒 Jet caché (moi seul)</option>`
    : `<option value="table" ${visibilite === "table" ? "selected" : ""}>👁 Toute la table</option>
       <option value="prive" ${visibilite === "prive" ? "selected" : ""}>🔒 Moi + le meneur</option>`;
  const choisirVisibilite = (v) => { visibilite = v; localStorage.setItem(CLE_VISIBILITE, v); };

  // --- Lancer -----------------------------------------------------------------------
  async function lancer(expr, label, seuil, mode = "le") {
    const lu = lire(expr);
    if (lu.erreur) return { erreur: `« ${expr} » : ${lu.erreur}` };
    const { data, error } = await sb.rpc("roll_dice", {
      p_campaign: campagneId, p_groups: pourLaBase(lu.groupes), p_modifier: lu.modif,
      p_label: String(label || "").slice(0, 120) || null,
      p_threshold_mode: seuil != null ? mode : null, p_threshold: seuil ?? null,
      p_visibility: visibilite, p_character: ficheId,
    });
    if (error) return { erreur: traduireErreur(error) };
    ajouterDernier(data);
    return { data };
  }

  const ligneJet = (lib, d) => `<div class="jet-ligne"><span class="lib">${esc(lib)}</span>${htmlPetitsDes(d)}
    <span class="jet-fin">${htmlVerdict(d.success)}<span class="tot">${d.total}</span></span></div>`;

  function ouvrirFlottant(titre, sous, corps) {
    flottant.innerHTML = `<header><div><strong>${esc(titre)}</strong>${sous ? `<small>${esc(sous)}</small>` : ""}</div>
      <button type="button" class="fermer" data-fermer-jet aria-label="Fermer">✕</button></header>${corps}
      <div class="relancer"><button type="button" class="secondaire petit" data-relancer>↻ Relancer</button>
        <button type="button" class="secondaire petit" data-ouvrir-lanceur>Plus d'options…</button></div>
      <p class="choix-visi"><label>Envoyé au fil de la table ·
        <select data-visibilite aria-label="Qui voit le résultat">${optionsVisibilite()}</select></label></p>`;
    flottant.hidden = false;
  }

  // jet = { nom, expr, seuil, mode, degats, competence } (voir systeme.jetDepuisFiche)
  async function jetFiche(jet) {
    if (enCours || !jet) return;
    enCours = true;
    dernierJet = jet;
    const perso = o.nomPerso();
    try {
      // Tirage de création (ex. PV de départ) : le total est reporté sur la fiche.
      if (jet.seuil == null && jet.tirage) {
        const r = await lancer(jet.expr, jet.nom);
        if (r.erreur) return ouvrirFlottant(`${perso} — ${jet.nom}`, "", `<p class="message erreur">${esc(r.erreur)}</p>`);
        const valeur = jet.max != null ? Math.min(jet.max, r.data.total) : r.data.total;
        const reporte = jet.remplir?.length && o.remplir ? o.remplir(Object.fromEntries(jet.remplir.map((p) => [p, valeur]))) : false;
        return ouvrirFlottant(`${perso} — ${jet.nom}`, jet.explication || jet.expr.toUpperCase(), ligneJet("Total", r.data) +
          (reporte ? `<p class="niveau">Reporté sur la fiche : <strong>${valeur}</strong>. Pense à enregistrer.</p>` : ""));
      }
      if (jet.seuil == null && jet.degats) {
        const r = await lancer(jet.degats, `Dégâts — ${jet.nom}`);
        return ouvrirFlottant(`${perso} — ${jet.nom}`, `Dégâts : ${jet.degats.toUpperCase()}`,
          r.erreur ? `<p class="message erreur">${esc(r.erreur)}</p>` : ligneJet("Dégâts", r.data));
      }
      if (jet.seuil == null) {
        return ouvrirFlottant(`${perso} — ${jet.nom}`, "", `<p class="message erreur">Pas de valeur à lancer : remplis-la d'abord sur la fiche.</p>`);
      }
      const titre = jet.competence ? `${jet.nom} (${jet.competence})` : jet.nom;
      const mode = jet.mode || "le";
      const r = await lancer(jet.expr, titre, jet.seuil, mode);
      if (r.erreur) return ouvrirFlottant(`${perso} — ${titre}`, "", `<p class="message erreur">${esc(r.erreur)}</p>`);
      const niveau = systeme?.niveauReussite?.(r.data.total, jet.seuil, mode);
      const apres = r.data.success === false ? jet.apresEchec : r.data.success ? jet.apresReussite : "";
      const siEchec = apres ? `<p class="niveau">${esc(apres)}</p>` : "";
      // Jet qui suit (ex. effet de panique), proposé selon le résultat.
      const suite = jet.suite && (jet.suite.quand !== "echec" || r.data.success === false)
        ? `<button type="button" class="principal petit" data-suite-jet>${esc(jet.suite.libelle)} : ${esc(jet.suite.expr.toUpperCase())}</button><div class="ligne-suite"></div>` : "";
      const ecriture = systeme?.libelleJet?.(jet.expr) || jet.expr.toUpperCase();
      ouvrirFlottant(`${perso} — ${titre}`, `${ecriture}, réussite si ${signeSeuil(mode)} ${jet.seuil}`,
        ligneJet("Jet", r.data) + (niveau ? `<p class="niveau">Niveau de réussite : <strong>${niveau}</strong></p>` : "") + siEchec + suite +
        (jet.degats ? `<button type="button" class="${r.data.success ? "principal" : "secondaire"} petit" data-degats>
          💥 Lancer les dégâts : ${esc(jet.degats.toUpperCase())}</button><div class="ligne-suite"></div>` : ""));
    } finally {
      enCours = false;
    }
  }

  async function jetSuite(b) {
    if (enCours || !dernierJet?.suite) return;
    enCours = true;
    b.disabled = true;
    const r = await lancer(dernierJet.suite.expr, dernierJet.suite.libelle.replace(/^\W+/, ""));
    enCours = false;
    const zone = flottant.querySelector(".ligne-suite");
    if (zone) zone.innerHTML = r.erreur ? `<p class="message erreur">${esc(r.erreur)}</p>` : ligneJet("Effet", r.data);
    b.disabled = false;
  }

  async function jetDegats(b) {
    if (enCours || !dernierJet?.degats) return;
    enCours = true;
    b.disabled = true;
    const r = await lancer(dernierJet.degats, `Dégâts — ${dernierJet.nom}`);
    enCours = false;
    const zone = flottant.querySelector(".ligne-suite");
    if (zone) zone.innerHTML = r.erreur ? `<p class="message erreur">${esc(r.erreur)}</p>` : ligneJet("Dégâts", r.data);
    b.disabled = false;
  }

  const jetDeCle = (cle) => systeme?.jetDepuisFiche?.(o.donnees(), cle, o.armesInv());

  // --- Info-bulle des caractéristiques -------------------------------------------
  function fermerBulle() { document.querySelectorAll(".bulle-carac").forEach((b) => b.remove()); }

  function ouvrirBulle(cible) {
    const cle = cible.dataset.carac;
    const deja = document.querySelector(".bulle-carac")?.dataset.cle === cle;
    fermerBulle();
    if (deja) return;
    const [quoi, sert] = systeme?.DESCRIPTIONS_CARACS?.[cle] || ["", ""];
    const nom = systeme?.NOMS_CARACS?.[cle] || cle;
    const jet = jetDeCle("carac:" + cle);
    const v = jet?.seuil;
    const b = document.createElement("div");
    b.className = "bulle-carac";
    b.dataset.cle = cle;
    b.setAttribute("role", "dialog");
    b.setAttribute("aria-label", nom);
    const paliers = v == null ? [] : systeme?.paliersJet?.(v, jet) || [{ libelle: "🎲 Lancer", suffixe: "", seuil: v }];
    b.innerHTML = `<h4>${esc(nom)} <small>(${cle === "EDU" ? "ÉDU" : esc(cle)})</small></h4>
      ${quoi ? `<p>${esc(quoi)}</p>` : ""}${sert ? `<p class="sert">${esc(sert)}</p>` : ""}
      ${systeme?.AIDE_PALIERS ? `<p class="sert">${systeme.AIDE_PALIERS}</p>` : ""}
      ${peutLancer && paliers.length ? `<div class="seuils">${paliers.map((p) =>
        `<button type="button" data-seuil="${p.seuil}" data-nomjet="${esc(nom + p.suffixe)}"${p.expr ? ` data-expr="${esc(p.expr)}"` : ""}>${p.libelle}<b>${esc(p.affiche ?? p.seuil)}</b></button>`).join("")}</div>` : ""}`;
    paliersOuverts = { expr: jet?.expr, mode: jet?.mode, apresEchec: jet?.apresEchec, apresReussite: jet?.apresReussite };
    document.body.appendChild(b);
    const r = cible.getBoundingClientRect();
    const gauche = Math.min(Math.max(8, r.left + scrollX + r.width / 2 - 30), scrollX + document.documentElement.clientWidth - b.offsetWidth - 8);
    b.style.left = gauche + "px";
    b.style.top = (r.bottom + scrollY + 8) + "px";
    b.style.setProperty("--fleche", Math.max(10, r.left + scrollX + r.width / 2 - gauche - 7) + "px");
    b.querySelector("button")?.focus({ preventScroll: true });
  }

  // --- Panneau lanceur -------------------------------------------------------------
  function ouvrirPanneau() {
    fermerPanneau();
    flottant.hidden = true;
    const el = document.createElement("div");
    el.className = "panneau-fond";
    el.innerHTML = `
    <div class="panneau panneau-lanceur" role="dialog" aria-modal="true" aria-labelledby="titre-lanceur">
      <header class="panneau-tete"><h2 id="titre-lanceur">🎲 Lancer des dés</h2>
        <button type="button" class="petit" data-fermer-panneau aria-label="Fermer">✕</button></header>
      <div class="panneau-corps">
        <div id="lanceur-demandes"></div>
        <h3>Lancer rapide <small>— un clic ajoute un dé</small></h3>
        <div class="des-rapides">${TYPES_RAPIDES.map((f) =>
          `<button type="button" data-ajout="${f}" aria-label="Ajouter un d${f}"><span class="forme f-d${f}"></span>d${f}</button>`).join("")}</div>
        <h3>Composer le jet</h3>
        <div class="expression"><input id="lanceur-expr" autocomplete="off" spellcheck="false" autocapitalize="off" value="${esc(desDuSysteme(systeme).jetParDefaut)}" aria-label="Jet à lancer"></div>
        <p class="aide">Ex. <code>3d6 + 2d10 + 1d4</code>, <code>4d6kh3</code> (garder les 3 plus hauts), <code>1d100 + 1d6 - 2</code>.
          <button type="button" class="lien petit" data-vider-expr>Effacer</button></p>
        <div class="options-jet">
          <label>Pour quoi ? <small>(facultatif)</small><input id="lanceur-raison" maxlength="120" placeholder="ex. Bibliothèque, dégâts du revolver…"></label>
          <label>Seuil de réussite <small>(facultatif)</small>
            <span class="seuil"><select id="lanceur-mode" aria-label="Type de seuil">
              <option value="le">Total ≤ seuil</option><option value="ge">Total ≥ seuil</option></select>
              <input id="lanceur-seuil" type="number" inputmode="numeric" placeholder="—" aria-label="Seuil"></span></label>
          <label>Qui voit le résultat ?<select data-visibilite>${optionsVisibilite()}</select></label>
        </div>
        <button type="button" class="principal bouton-lancer" data-lancer-panneau>🎲 Lancer</button>
        <p class="message" id="lanceur-msg" hidden></p>
        <div id="lanceur-resultat"></div>
        <h3>Derniers jets de la table</h3>
        <ul class="mini-fil" id="lanceur-fil"></ul>
        <p><a href="#/campagne/${esc(campagneId)}/des/${esc(ficheId)}">Ouvrir l'onglet Dés (historique complet) →</a></p>
      </div>
    </div>`;
    el.addEventListener("click", (e) => { if (e.target === el) fermerPanneau(); });
    document.body.appendChild(el);
    document.body.classList.add("panneau-ouvert");
    panneau = el;
    dessinerDemandes();
    dessinerDerniers();
    el.querySelector("#lanceur-expr").addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); lancerPanneau(); }
    });
    el.querySelector("[data-lancer-panneau]").focus();
  }

  function fermerPanneau() {
    if (!panneau) return;
    panneau.remove();
    panneau = null;
    document.body.classList.remove("panneau-ouvert");
    bouton?.focus({ preventScroll: true });
  }

  function ajouterDe(f) {
    const champ = panneau.querySelector("#lanceur-expr");
    const lu = lire(champ.value);
    if (lu.erreur || !champ.value.trim()) { champ.value = `1d${f}`; return; }
    const g = lu.groupes.find((x) => x.f === f && x.garde === "tout" && x.signe !== -1);
    if (g) g.n += 1; else lu.groupes.push({ n: 1, f, garde: "tout", k: 1, signe: 1 });
    champ.value = expressionDe(lu.groupes, lu.modif);
  }

  async function lancerPanneau() {
    if (enCours || !panneau) return;
    const zone = panneau.querySelector("#lanceur-msg");
    message(zone, "");
    const expr = panneau.querySelector("#lanceur-expr").value.trim();
    const lu = lire(expr);
    if (lu.erreur) return message(zone, lu.erreur);
    const seuilTxt = panneau.querySelector("#lanceur-seuil").value.trim();
    const seuil = seuilTxt === "" ? null : Math.trunc(+seuilTxt);
    enCours = true;
    const b = panneau.querySelector("[data-lancer-panneau]");
    b.disabled = true;
    const r = await lancer(expr, panneau.querySelector("#lanceur-raison").value.trim(), seuil,
      panneau.querySelector("#lanceur-mode").value);
    enCours = false;
    if (!panneau) return;
    b.disabled = false;
    if (r.erreur) return message(zone, r.erreur);
    panneau.querySelector("#lanceur-resultat").innerHTML = htmlResultat(r.data);
  }

  // --- Demandes du meneur (joueur propriétaire) ------------------------------------
  async function chargerDemandes() {
    if (!peutLancer || estMeneur || !estProprietaire) return;
    const { data, error } = await sb.from("dice_request_targets")
      .select("*, " +
        "demande:dice_requests(id, label, expression, threshold_mode, skill_label, results_hidden, is_open, created_at)")
      .eq("campaign_id", campagneId).eq("character_id", ficheId);
    if (error) return;
    demandes = (data || []).filter((t) => t.demande?.is_open && !t.answered_at);
    const pastille = bouton?.querySelector(".non-lus");
    if (pastille) { pastille.textContent = demandes.length; pastille.hidden = !demandes.length; }
    if (bouton) bouton.classList.toggle("demande-en-attente", demandes.length > 0);
    dessinerDemandes();
  }

  function dessinerDemandes() {
    const zone = panneau?.querySelector("#lanceur-demandes");
    if (!zone) return;
    zone.innerHTML = demandes.map((t) => {
      const d = t.demande;
      const seuil = d.threshold_mode && t.threshold != null
        ? `, réussite si <strong>${signeSeuil(d.threshold_mode)} ${t.threshold}</strong>${d.skill_label ? ` (${esc(d.skill_label)})` : ""}` : "";
      return `<div class="demande-recue"><p>📨 <strong>Le meneur te demande un jet :</strong> ${esc(d.label || "Jet")} —
        <strong>${esc(systeme?.libelleJet?.(t.expression || d.expression) || (t.expression || d.expression).toUpperCase())}</strong>${seuil}${d.results_hidden ? " · 🔒 résultat vu par le meneur seul" : ""}</p>
        <button type="button" class="principal petit" data-repondre="${esc(d.id)}">Lancer maintenant</button></div>`;
    }).join("");
  }

  async function repondre(b) {
    b.disabled = true;
    const { data, error } = await sb.rpc("answer_dice_request", { p_request: b.dataset.repondre, p_character: ficheId });
    if (error) { b.disabled = false; return message(panneau?.querySelector("#lanceur-msg"), traduireErreur(error)); }
    ajouterDernier(data);
    const res = panneau?.querySelector("#lanceur-resultat");
    if (res) res.innerHTML = htmlResultat(data, { titre: `📨 ${data.label || "Jet"} (demandé par le meneur)` });
    await chargerDemandes();
  }

  // --- Derniers jets de la table ---------------------------------------------------
  async function chargerDerniers() {
    const { data } = await sb.from("dice_rolls").select(CHAMPS_JET)
      .eq("campaign_id", campagneId).order("created_at", { ascending: false }).limit(NB_DERNIERS);
    derniers = data || [];
    dessinerDerniers();
  }

  function ajouterDernier(j) {
    const d = j.d || { label: j.label, expression: j.expression, groups: j.groups, modifier: j.modifier,
      total: j.total, threshold_mode: j.threshold_mode, threshold: j.threshold, success: j.success };
    if (derniers.some((x) => x.id === j.id)) return;
    derniers = [{ id: j.id, author_id: j.author_id || o.moiId, character_name: j.character_name, visibility: j.visibility, d }, ...derniers]
      .slice(0, NB_DERNIERS);
    dessinerDerniers();
  }

  function dessinerDerniers() {
    const zone = panneau?.querySelector("#lanceur-fil");
    if (!zone) return;
    zone.innerHTML = derniers.map((j) => {
      const qui = esc(o.pseudo(j.author_id) || "?") + (j.character_name ? " — " + esc(j.character_name) : "");
      if (!j.d) return `<li><span>${qui}</span><span class="discret">🎲 jet secret</span></li>`;
      return `<li><span>${qui}${j.d.label ? ` · ${esc(j.d.label)}` : ""}${j.visibility !== "table" ? " 🔒" : ""}</span>
        <span>${htmlVerdict(j.d.success)} <b>${j.d.total}</b></span></li>`;
    }).join("") || `<li class="vide">Aucun jet pour l'instant.</li>`;
  }

  async function jetArrive(id) {
    if (derniers.some((x) => x.id === id)) return;
    const { data } = await sb.from("dice_rolls").select(CHAMPS_JET).eq("id", id).maybeSingle();
    if (data) ajouterDernier(data);
  }

  let canal = null;
  if (peutLancer) {
    canal = sb.channel("jets-fiche-" + ficheId)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "dice_rolls", filter: `campaign_id=eq.${campagneId}` },
        (p) => p.new?.id && jetArrive(p.new.id))
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "dice_rolls" }, (p) => {
        if (!p.old?.id) return;
        derniers = derniers.filter((x) => x.id !== p.old.id);
        dessinerDerniers();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "dice_request_targets", filter: `campaign_id=eq.${campagneId}` },
        () => chargerDemandes())
      .on("postgres_changes", { event: "*", schema: "public", table: "dice_requests", filter: `campaign_id=eq.${campagneId}` },
        () => chargerDemandes())
      .subscribe();
    chargerDemandes();
    chargerDerniers();
  }

  // --- Événements --------------------------------------------------------------------
  const clic = (e) => {
    if (!e.target.closest(".bulle-carac") && !e.target.closest("[data-carac]")) fermerBulle();
    const cible = e.target.closest("[data-carac], [data-jet], [data-seuil], button");
    if (!cible) return;
    if (cible.dataset.carac) { e.preventDefault(); return ouvrirBulle(cible); }
    if (cible.dataset.jet && peutLancer && cible.closest("#app") && !e.target.closest("input, select, textarea")) {
      e.preventDefault();
      return jetFiche(jetDeCle(cible.dataset.jet));
    }
    if (cible.dataset.seuil && cible.closest(".bulle-carac")) {
      fermerBulle();
      return jetFiche({ nom: cible.dataset.nomjet, ...paliersOuverts, seuil: +cible.dataset.seuil,
        ...(cible.dataset.expr ? { expr: cible.dataset.expr } : {}) });
    }
    if (cible.hasAttribute("data-fermer-jet")) { flottant.hidden = true; return; }
    if (cible.hasAttribute("data-relancer")) return jetFiche(dernierJet);
    if (cible.hasAttribute("data-degats")) return jetDegats(cible);
    if (cible.hasAttribute("data-suite-jet")) return jetSuite(cible);
    if (cible.hasAttribute("data-ouvrir-lanceur")) return ouvrirPanneau();
    if (cible.hasAttribute("data-fermer-panneau")) return fermerPanneau();
    if (cible.hasAttribute("data-lancer-panneau")) return lancerPanneau();
    if (cible.hasAttribute("data-vider-expr")) { panneau.querySelector("#lanceur-expr").value = ""; return; }
    if (cible.dataset.ajout && panneau?.contains(cible)) return ajouterDe(+cible.dataset.ajout);
    if (cible.dataset.repondre && panneau?.contains(cible)) return repondre(cible);
  };
  const changement = (e) => { if (e.target.matches("[data-visibilite]")) choisirVisibilite(e.target.value); };
  const clavier = (e) => {
    if (e.key === "Escape") {
      if (document.querySelector(".bulle-carac")) return fermerBulle();
      if (panneau) return fermerPanneau();
      flottant.hidden = true;
      return;
    }
    // Les noms cliquables (role="button") se lancent aussi au clavier.
    if ((e.key === "Enter" || e.key === " ") && e.target.matches?.('[data-jet][role="button"]')) {
      e.preventDefault();
      e.target.click();
    }
  };
  document.addEventListener("click", clic);
  document.addEventListener("change", changement);
  document.addEventListener("keydown", clavier);

  return () => {
    document.removeEventListener("click", clic);
    document.removeEventListener("change", changement);
    document.removeEventListener("keydown", clavier);
    fermerBulle();
    fermerPanneau();
    flottant.remove();
    bouton?.remove();
    if (canal) sb.removeChannel(canal);
  };
}

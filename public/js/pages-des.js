// Page « Dés » d'une campagne (V7) : lanceur de dés partagé, historique en
// direct (le « fil de la table »), jets cachés du meneur, demandes de jet.
// Les dés sont lancés par la base (roll_dice, answer_dice_request).
import { sb } from "./supabase.js";
import { etat } from "./state.js";
import { render, esc, message, traduireErreur } from "./ui.js";
import { verifier, chargerCampagne, ongletsCampagne } from "./campagne-commun.js";
import { SYSTEMES } from "./systemes/index.js";
import { chargerInventaire, armesInventaire } from "./inventaire.js";
import {
  TYPES, TYPES_RAPIDES, MAX_GROUPES, desDuSysteme, lire, expressionDe, libelleGarde, pourLaBase,
  htmlResultat, htmlPetitsDes, htmlVerdict, signeSeuil,
} from "./des.js";

const CHAMPS_JET = "id, author_id, character_id, character_name, visibility, request_id, created_at, " +
  "d:dice_roll_details(label, expression, groups, modifier, total, threshold_mode, threshold, success)";
const NB_JETS = 300;            // jets chargés à l'ouverture de la page
const ECRAN_ETROIT = 960;       // en dessous : historique dans un panneau à ouvrir

const jour = (iso) => new Date(iso).toLocaleDateString("sv");   // AAAA-MM-JJ, heure locale
const heure = (iso) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const dateCourte = (j) => { const [a, m, d] = j.split("-").map(Number);
  return new Date(a, m - 1, d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }); };
// Détail renvoyé par la base → forme commune avec celui des jets chargés.
const detailDe = (j) => ({ label: j.label, expression: j.expression, groups: j.groups, modifier: j.modifier,
  total: j.total, threshold_mode: j.threshold_mode, threshold: j.threshold, success: j.success });

export async function pageDes(campagneId, ficheDemandee) {
  const ctx = await chargerCampagne(campagneId);
  if (!ctx) return;
  const { c, membres, pseudo, estMembre, estMeneur, gere } = ctx;
  const moi = etat.profil;
  const systeme = SYSTEMES[c.system_id];
  const { jetParDefaut, prereglages } = desDuSysteme(systeme);
  const ecritureJet = (e) => systeme?.libelleJet?.(e) || String(e || "").toUpperCase();

  // Personnages : les miens (pour « Depuis ma fiche ») ; tous pour le meneur (demandes).
  const persos = verifier(await sb.from("characters").select("id, name, owner_id, data")
    .eq("campaign_id", c.id).eq("status", "actif").order("name"));
  const mesPersos = persos.filter((p) => p.owner_id === moi.id);
  const membresIds = new Set(membres.map((m) => m.user_id));
  const persosJoueurs = persos.filter((p) => p.owner_id && p.owner_id !== moi.id && membresIds.has(p.owner_id));
  let persoId = mesPersos.find((p) => p.id === ficheDemandee)?.id || mesPersos[0]?.id || "";
  const armesParPerso = new Map();

  let jets = verifier(await sb.from("dice_rolls").select(CHAMPS_JET)
    .eq("campaign_id", c.id).order("created_at", { ascending: false }).limit(NB_JETS));

  // Composition du jet en cours.
  const compo = { groupes: lire(jetParDefaut).groupes, modif: 0 };
  const filtres = { qui: "tous", jour: "dernier" };
  let nonLus = 0;
  let mesDemandes = [];   // joueur : lignes de demandes qui me concernent
  let demandeMeneur = null; // meneur : dernière demande et ses cibles

  const estAuteurMeneur = (uid) => membres.some((m) => m.user_id === uid && m.role === "meneur");

  // --- Squelette de la page ------------------------------------------------
  const optionsVisibilite = estMeneur
    ? `<option value="table">👁 Toute la table</option><option value="cache">🔒 Jet caché (moi seul)</option>`
    : `<option value="table">👁 Toute la table</option><option value="prive">🔒 Moi + le meneur</option>`;

  render(`<div id="racine-des">
  ${ongletsCampagne(c, "des", gere)}
  <section class="carte page-des">
    <div class="grille-des">
      <div>
        <div id="demandes-recues"></div>
        <span class="tampon">Lanceur de dés</span>
        <p class="aide qui-joue" id="qui-joue"></p>

        ${estMembre ? `
        <div class="bloc-des">
          <h2 style="margin-top:4px">Lancer rapide <small>— un clic ajoute un dé au jet</small></h2>
          <div class="des-rapides">${TYPES_RAPIDES.map((f) =>
            `<button type="button" data-ajout="${f}" aria-label="Ajouter un d${f}"><span class="forme f-d${f}"></span>d${f}</button>`).join("")}</div>
        </div>

        <div class="bloc-des" id="bloc-fiche" hidden></div>

        <div class="bloc-des">
          <h2>Composer le jet <small>— plusieurs groupes de dés lancés ensemble</small></h2>
          <div id="groupes"></div>
          <div class="ligne-modif">
            <button type="button" class="secondaire petit" id="ajouter-groupe">+ Ajouter un groupe de dés</button>
            <label>Modificateur
              <span class="compteur"><button type="button" data-modif="-1" aria-label="Modificateur moins 1">−</button><span class="compteur-valeur" id="modif">+0</span><button type="button" data-modif="1" aria-label="Modificateur plus 1">+</button></span>
            </label>
            <button type="button" class="secondaire petit" id="vider">Tout effacer</button>
          </div>

          <label for="expression" style="margin-top:6px">Ou écris le jet directement
            <small>Exemples : <code>3d6 + 2d10 + 1d4</code>, <code>4d6kh3</code> (garder les 3 plus hauts), <code>2d20kl1</code> (garder le plus bas), <code>1d100 + 1d6 - 2</code>. Tu peux aussi écrire <code>gh</code> / <code>gb</code> (garder haut / bas).</small></label>
          <div class="expression"><input id="expression" autocomplete="off" spellcheck="false" autocapitalize="off"></div>
          <p class="expression-etat" id="expression-etat"></p>

          <div class="prereglages"><small>Préréglages :</small>${prereglages.map((p, i) =>
            `<button type="button" data-prereglage="${i}" title="${esc(p.s)}"><strong>${esc(p.t)}</strong> <small>· ${esc(p.s)}</small></button>`).join("")}</div>
        </div>

        <div class="options-jet">
          <label>Pour quoi ? <small>(facultatif)</small><input id="raison" maxlength="120" placeholder="ex. Bibliothèque, dégâts du revolver…"></label>
          <label>Seuil de réussite <small>(facultatif)</small>
            <span class="seuil">
              <select id="seuil-mode" aria-label="Type de seuil">
                <option value="">Aucun</option>
                <option value="ge">Total ≥ seuil</option>
                <option value="le">Total ≤ seuil</option>
              </select>
              <input id="seuil" type="number" inputmode="numeric" placeholder="—" aria-label="Seuil">
            </span>
          </label>
          <label>Qui voit le résultat ?<select id="visibilite">${optionsVisibilite}</select></label>
        </div>

        <button type="button" class="principal bouton-lancer" id="lancer">🎲 Lancer</button>
        <p class="message" id="msg-lancer" hidden></p>
        <div id="resultat"></div>
        ` : `<p class="vide">Tu n'es pas membre de cette campagne : tu peux lire l'historique, mais pas lancer de dés ici.</p>`}

        ${estMeneur ? `<div class="zone-demande" id="zone-demande"></div>` : ""}
      </div>

      <aside class="fil-table" id="fil-table" aria-label="Historique des jets">
        <span class="poignee"></span>
        <h2>Fil de la table <span class="en-direct" id="en-direct">en direct</span>
          <button type="button" class="secondaire petit fermer-historique" id="fermer-historique">✕ Fermer</button></h2>
        <div class="filtres-fil">
          <select id="filtre-qui" aria-label="Quels jets">
            <option value="tous">Tous les jets</option><option value="miens">Mes jets</option><option value="demandes">Demandés par le meneur</option>
          </select>
          <select id="filtre-jour" aria-label="Quelle séance"></select>
        </div>
        <ul class="entrees-fil" id="fil"></ul>
      </aside>
    </div>
  </section>
  <div class="fond-historique" id="fond-historique"></div>
  <button type="button" class="bouton-historique" id="bouton-historique">📜 Historique <span id="nb-jets">(0)</span> <span class="non-lus" id="non-lus"></span></button></div>`);

  const $ = (id) => document.getElementById(id);
  const fil = $("fil");

  // --- Qui joue, et jets depuis la fiche -----------------------------------
  function dessinerQuiJoue() {
    const zone = $("qui-joue");
    if (!estMembre) { zone.hidden = true; return; }
    const choix = mesPersos.length > 1
      ? `<select id="choix-perso" aria-label="Personnage">${mesPersos.map((p) =>
          `<option value="${esc(p.id)}" ${p.id === persoId ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select>`
      : mesPersos[0] ? `<strong>${esc(mesPersos[0].name)}</strong>` : "";
    zone.innerHTML = estMeneur
      ? `Tu es <strong>${esc(moi.username)}, meneur</strong>. Tes jets peuvent être cachés aux joueurs.${mesPersos.length ? ` Tes jets de fiche : ${choix}.` : ""}`
      : mesPersos.length
        ? `Tu joues <strong>${esc(moi.username)}</strong> — ${choix}.`
        : `Tu n'as pas de personnage actif dans cette campagne : tes jets apparaîtront sous ton pseudo.`;
  }

  async function dessinerFiche() {
    const bloc = $("bloc-fiche");
    if (!bloc) return;
    const perso = mesPersos.find((p) => p.id === persoId);
    if (!perso || !systeme?.jetsFiche) { bloc.hidden = true; return; }
    if (!armesParPerso.has(perso.id)) {
      armesParPerso.set(perso.id, []);
      try { armesParPerso.set(perso.id, armesInventaire(await chargerInventaire(perso.id))); } catch { /* sans l'inventaire */ }
    }
    const tous = systeme.jetsFiche(perso.data, armesParPerso.get(perso.id));
    const favoris = tous.filter((j) => j.favori);
    const categories = [...new Set(tous.map((j) => j.categorie))];
    bloc.hidden = false;
    bloc.innerHTML = `
      <h2>Depuis ma fiche <small>— ${esc(perso.name)}</small></h2>
      <div class="depuis-fiche">${favoris.map((j) =>
        `<button type="button" data-jet-fiche="${esc(j.cle)}">${esc(j.nom)} <b>${esc(j.affiche ?? (j.seuil != null ? (j.mode === "ge" ? `≥ ${j.seuil}` : `${j.seuil} %`) : j.expr))}</b></button>`).join("")}</div>
      <div class="autre-jet-fiche">
        <select id="autre-jet" aria-label="Autre jet de la fiche"><option value="">Autre jet de la fiche…</option>
          ${categories.map((cat) => `<optgroup label="${esc(cat)}">${tous.filter((j) => j.categorie === cat).map((j) =>
            `<option value="${esc(j.cle)}">${esc(j.nom)} — ${esc(j.affiche ?? (j.seuil != null ? (j.mode === "ge" ? `≥ ${j.seuil}` : `${j.seuil} %`) : j.expr))}</option>`).join("")}</optgroup>`).join("")}
        </select>
        <button type="button" class="secondaire petit" id="lancer-autre">Lancer</button>
      </div>`;
    bloc._jets = tous;
  }

  // --- Composition ---------------------------------------------------------
  function dessinerGroupes() {
    const zone = $("groupes");
    if (!zone) return;
    zone.innerHTML = compo.groupes.map((g, i) => `
      <div class="groupe">
        <span class="num">Groupe ${i + 1}</span>
        <span class="compteur"><button type="button" data-g="${i}" data-n="-1" aria-label="Un dé de moins">−</button><span class="compteur-valeur">${g.n}</span><button type="button" data-g="${i}" data-n="1" aria-label="Un dé de plus">+</button></span>
        <select data-g="${i}" data-champ="f" aria-label="Type de dé">${TYPES.map((f) => `<option value="${f}" ${f === g.f ? "selected" : ""}>d${f}</option>`).join("")}</select>
        <span class="garder">
          <select data-g="${i}" data-champ="garde" aria-label="Dés gardés">
            <option value="tout" ${g.garde === "tout" ? "selected" : ""}>Garder tous les dés</option>
            <option value="haut" ${g.garde === "haut" ? "selected" : ""}>Garder les plus hauts</option>
            <option value="bas" ${g.garde === "bas" ? "selected" : ""}>Garder les plus bas</option>
          </select>
          ${g.garde !== "tout" ? `<span class="compteur" title="Combien en garder"><button type="button" data-g="${i}" data-k="-1" aria-label="Garder un dé de moins">−</button><span class="compteur-valeur">${g.k}</span><button type="button" data-g="${i}" data-k="1" aria-label="Garder un dé de plus">+</button></span>` : ""}
        </span>
        <button type="button" class="retirer" data-retirer="${i}" title="Retirer ce groupe" aria-label="Retirer le groupe ${i + 1}">✕</button>
        <span class="resume">${g.signe === -1 ? "soustrait · " : ""}${g.n} d${g.f} lancé${g.n > 1 ? "s" : ""} — ${libelleGarde(g)}</span>
      </div>`).join("") || `<p class="vide">Aucun dé : clique sur un dé ci-dessus ou ajoute un groupe.</p>`;
    $("modif").textContent = (compo.modif >= 0 ? "+" : "−") + Math.abs(compo.modif);
    const ex = $("expression");
    if (document.activeElement !== ex) ex.value = expressionDe(compo.groupes, compo.modif);
    const e = $("expression-etat");
    e.className = "expression-etat";
    e.textContent = "";
  }

  function appliquerExpression(expr, { raison, mode, seuil } = {}) {
    const lu = lire(expr);
    if (lu.erreur) return false;
    compo.groupes = lu.groupes;
    compo.modif = lu.modif;
    if (raison !== undefined) $("raison").value = raison;
    if (mode !== undefined) $("seuil-mode").value = mode || "";
    if (seuil !== undefined) $("seuil").value = seuil ?? "";
    dessinerGroupes();
    return true;
  }

  // --- Lancer ----------------------------------------------------------------
  let lancementEnCours = false;
  async function lancer() {
    if (lancementEnCours) return;
    const zone = $("msg-lancer");
    message(zone, "");
    const ex = $("expression");
    const lu = lire(ex.value);
    if (lu.erreur) { montrerErreur(lu.erreur); ex.focus(); return; }
    compo.groupes = lu.groupes; compo.modif = lu.modif;
    let mode = $("seuil-mode").value || null;
    const seuilTxt = $("seuil").value.trim();
    if (mode && seuilTxt === "") mode = null;
    lancementEnCours = true;
    $("lancer").disabled = true;
    const { data, error } = await sb.rpc("roll_dice", {
      p_campaign: c.id, p_groups: pourLaBase(lu.groupes), p_modifier: lu.modif,
      p_label: $("raison").value.trim() || null, p_threshold_mode: mode,
      p_threshold: mode ? Math.trunc(+seuilTxt) : null,
      p_visibility: $("visibilite").value, p_character: persoId || null,
    });
    lancementEnCours = false;
    $("lancer").disabled = false;
    if (error) return message(zone, traduireErreur(error));
    montrerResultat(data);
  }

  function montrerResultat(data, titre) {
    const niveau = systeme?.niveauJet?.(data);
    $("resultat").innerHTML = htmlResultat(data, { titre }) + (niveau ? `<p class="niveau-jet grand">${esc(niveau)}</p>` : "");
    if (innerWidth <= ECRAN_ETROIT) $("resultat").scrollIntoView({ behavior: "smooth", block: "nearest" });
    ajouterJet({
      id: data.id, author_id: moi.id, character_id: data.character_id, character_name: data.character_name,
      visibility: data.visibility, request_id: data.request_id, created_at: data.created_at, d: detailDe(data),
    }, true);
  }

  function montrerErreur(t) { const e = $("expression-etat"); e.className = "expression-etat ko"; e.textContent = "⚠ " + t; }

  // --- Fil de la table ---------------------------------------------------------
  const visible = (j) => {
    if (filtres.qui === "miens" && j.author_id !== moi.id) return false;
    if (filtres.qui === "demandes" && !j.request_id) return false;
    const jj = filtres.jour === "dernier" ? jours()[0] : filtres.jour;
    return filtres.jour === "tous" || !jj || jour(j.created_at) === jj;
  };
  const jours = () => [...new Set(jets.map((j) => jour(j.created_at)))];   // jets triés du plus récent au plus ancien

  function dessinerFiltreJour() {
    const liste = jours();
    const aujourdhui = jour(new Date().toISOString());
    const nom = (j) => (j === aujourdhui ? "Séance du jour" : `Séance du ${dateCourte(j)}`);
    if (filtres.jour !== "dernier" && filtres.jour !== "tous" && !liste.includes(filtres.jour)) filtres.jour = "dernier";
    $("filtre-jour").innerHTML = `
      <option value="dernier" ${filtres.jour === "dernier" ? "selected" : ""}>${liste[0] ? `Dernière séance (${liste[0] === aujourdhui ? "aujourd'hui" : dateCourte(liste[0])})` : "Dernière séance"}</option>
      ${liste.slice(1).map((j) => `<option value="${j}" ${filtres.jour === j ? "selected" : ""}>${nom(j)}</option>`).join("")}
      <option value="tous" ${filtres.jour === "tous" ? "selected" : ""}>Toutes les séances</option>`;
  }

  function htmlEntree(j, nouvelle) {
    const auteur = pseudo(j.author_id) || "?";
    const quand = jour(j.created_at) === jour(new Date().toISOString()) ? heure(j.created_at)
      : `${dateCourte(jour(j.created_at))} ${heure(j.created_at)}`;
    const qui = `${esc(auteur)}${j.character_name ? " — " + esc(j.character_name) : estAuteurMeneur(j.author_id) ? " — meneur" : ""}`;
    if (!j.d) {
      return `<li class="entree secret ${nouvelle ? "nouvelle" : ""}" data-id="${esc(j.id)}">
        <header><span class="qui">${qui}</span><span>${quand}</span></header>🎲 Le meneur a lancé des dés en secret…</li>`;
    }
    const d = j.d;
    const peutSupprimer = estMeneur;   // V9 : seul le meneur retire un jet de l'historique
    const badge = j.visibility === "cache" ? `<span class="badge cadenas">🔒 Caché</span> `
      : j.visibility === "prive" ? `<span class="badge cadenas">🔒 ${j.author_id === moi.id ? "Moi" : esc(auteur)} + meneur</span> ` : "";
    return `<li class="entree ${j.visibility !== "table" ? "cache" : ""} ${nouvelle ? "nouvelle" : ""}" data-id="${esc(j.id)}">
      <header><span class="qui">${qui}</span><span>${quand}
        ${peutSupprimer ? `<button type="button" class="suppr" data-suppr="${esc(j.id)}" title="Supprimer ce jet de l'historique" aria-label="Supprimer ce jet">🗑</button>` : ""}</span></header>
      <div class="quoi">${badge}${j.request_id ? "📨 " : ""}${esc(d.label || "Jet libre")}
        <code>${esc(d.expression)}${d.threshold_mode ? ` ${signeSeuil(d.threshold_mode)} ${d.threshold}` : ""}</code></div>
      <div class="bas">${htmlPetitsDes(d)}
        <span class="case-total ${d.success === true ? "ok" : d.success === false ? "ko" : ""}"><span class="tot">${d.total}</span>${htmlVerdict(d.success)}</span></div>
      ${systeme?.niveauJet?.(d) ? `<div class="niveau-jet">${esc(systeme.niveauJet(d))}</div>` : ""}
      ${peutSupprimer ? `<div class="confirmer">Supprimer ce jet de l'historique ? Il disparaîtra pour toute la table.
        <div class="boutons"><button type="button" class="danger petit" data-oui="${esc(j.id)}">Oui, supprimer</button>
        <button type="button" class="secondaire petit" data-non="${esc(j.id)}">Annuler</button></div></div>` : ""}
    </li>`;
  }

  function dessinerFil() {
    dessinerFiltreJour();
    const liste = jets.filter(visible);
    fil.innerHTML = liste.length ? liste.map((j) => htmlEntree(j)).join("")
      : `<li class="vide">${jets.length ? "Aucun jet pour ce filtre." : "Aucun jet pour l'instant. Le premier jet lancé apparaîtra ici pour toute la table."}</li>`;
    majCompteur();
  }

  function majCompteur() {
    $("nb-jets").textContent = `(${jets.filter(visible).length})`;
    $("non-lus").textContent = nonLus ? `+${nonLus} nouveau${nonLus > 1 ? "x" : ""}` : "";
  }

  // Ajoute un jet au fil (s'il n'y est pas déjà : le direct renvoie aussi nos propres jets).
  function ajouterJet(j, nouvelle) {
    if (jets.some((x) => x.id === j.id)) return;
    const dernierJourAvant = jours()[0];
    jets.unshift(j);
    jets.sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (nouvelle && j.author_id !== moi.id && innerWidth <= ECRAN_ETROIT && !document.body.classList.contains("historique-ouvert")) nonLus++;
    if (jours()[0] !== dernierJourAvant || !fil.querySelector("[data-id]")) { dessinerFil(); return; }
    dessinerFiltreJour();
    if (!visible(j)) { majCompteur(); return; }
    const i = jets.filter(visible).findIndex((x) => x.id === j.id);
    const tmp = document.createElement("template");
    tmp.innerHTML = htmlEntree(j, nouvelle).trim();
    const avant = fil.children[i];
    fil.insertBefore(tmp.content.firstChild, avant || null);
    majCompteur();
  }

  function retirerJet(id) {
    if (!jets.some((x) => x.id === id)) return;
    jets = jets.filter((x) => x.id !== id);
    const li = fil.querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (!li) { majCompteur(); return; }
    li.classList.add("part");
    setTimeout(() => { li.remove(); if (!fil.children.length) dessinerFil(); else majCompteur(); }, 300);
  }

  async function supprimerJet(id, bouton) {
    bouton.disabled = true;
    const { data, error } = await sb.from("dice_rolls").delete().eq("id", id).select("id");
    if (error || !data?.length) {
      bouton.disabled = false;
      const li = fil.querySelector(`[data-id="${CSS.escape(id)}"] .confirmer`);
      if (li) li.firstChild.textContent = error ? traduireErreur(error) + " " : "Tu ne peux pas supprimer ce jet. ";
      return;
    }
    retirerJet(id);
  }

  // --- Historique sur téléphone ---------------------------------------------------
  function historique(ouvrir) {
    document.body.classList.toggle("historique-ouvert", ouvrir);
    if (ouvrir) { nonLus = 0; majCompteur(); $("fermer-historique").focus(); }
  }

  // --- Demandes de jet : côté joueur ---------------------------------------------
  async function chargerMesDemandes() {
    if (!estMembre || estMeneur) return;
    const { data, error } = await sb.from("dice_request_targets")
      .select("*, " +
        "demande:dice_requests(id, label, expression, threshold_mode, skill_label, results_hidden, is_open, created_at)")
      .eq("campaign_id", c.id).eq("user_id", moi.id);
    if (error) return;
    mesDemandes = (data || []).filter((t) => t.demande?.is_open)
      .sort((a, b) => b.demande.created_at.localeCompare(a.demande.created_at));
    dessinerMesDemandes();
  }

  function dessinerMesDemandes() {
    const zone = $("demandes-recues");
    if (!zone) return;
    zone.innerHTML = mesDemandes.map((t) => {
      const d = t.demande;
      const seuil = d.threshold_mode && t.threshold != null
        ? `, réussite si <strong>${signeSeuil(d.threshold_mode)} ${t.threshold}</strong>${d.skill_label ? ` (${esc(d.skill_label)})` : ""}` : "";
      const pour = mesPersos.length > 1 || !mesPersos.some((p) => p.id === t.character_id) ? ` pour <strong>${esc(t.character_name)}</strong>` : "";
      if (t.answered_at) {
        return `<div class="demande-recue"><p>✅ Réponse envoyée au meneur${pour} : ${esc(d.label)} —
          <strong>${t.answer_total}</strong>${t.answer_success != null ? ` — ${t.answer_success ? "Réussite" : "Échec"}` : ""}</p></div>`;
      }
      return `<div class="demande-recue"><p>📨 <strong>Le meneur te demande un jet${pour} :</strong> ${esc(d.label)} —
        <strong>${esc(ecritureJet(t.expression || d.expression))}</strong>${seuil}${d.results_hidden ? " · 🔒 résultat vu par le meneur seul" : ""}</p>
        <button type="button" class="principal petit" data-repondre="${esc(d.id)}" data-perso="${esc(t.character_id)}">Lancer maintenant</button>
        <p class="message" data-msg-demande="${esc(d.id)}" hidden></p></div>`;
    }).join("");
  }

  async function repondre(bouton) {
    bouton.disabled = true;
    const { data, error } = await sb.rpc("answer_dice_request", { p_request: bouton.dataset.repondre, p_character: bouton.dataset.perso });
    if (error) {
      bouton.disabled = false;
      return message(document.querySelector(`[data-msg-demande="${CSS.escape(bouton.dataset.repondre)}"]`), traduireErreur(error));
    }
    montrerResultat(data, `📨 ${data.label || "Jet"} (demandé par le meneur)`);
    await chargerMesDemandes();
  }

  // --- Demandes de jet : côté meneur ---------------------------------------------
  const seuilsPossibles = systeme?.seuilsDemande ? systeme.seuilsDemande() : [];

  function dessinerZoneDemande() {
    const zone = $("zone-demande");
    if (!zone) return;
    const categories = [...new Set(seuilsPossibles.map((s) => s.categorie))];
    zone.innerHTML = `
      <h2>📨 Demander un jet aux joueurs</h2>
      ${persosJoueurs.length ? `
      <form class="formulaire" id="form-demande" style="gap:10px">
        <fieldset><legend>Qui doit lancer ?</legend>
          <div class="cases">${persosJoueurs.map((p) => `
            <label class="case"><input type="checkbox" name="cible" value="${esc(p.id)}" checked> ${esc(pseudo(p.owner_id) || "?")} — ${esc(p.name)}</label>`).join("")}
          </div>
        </fieldset>
        <div class="options-jet">
          <label>Raison<input name="raison" maxlength="120" required placeholder="ex. Écouter"></label>
          <label>Jet<input name="jet" value="${esc(jetParDefaut)}" autocomplete="off" spellcheck="false" autocapitalize="off"></label>
          <label>Réussite si
            <select name="mode">
              ${seuilsPossibles.length ? `<option value="fiche">${esc(systeme?.LIBELLE_DEMANDE || "≤ compétence sur la fiche")}</option>` : ""}
              <option value="le">≤ un nombre fixe</option>
              <option value="ge">≥ un nombre fixe</option>
              <option value="aucun" ${seuilsPossibles.length ? "" : "selected"}>pas de seuil</option>
            </select>
          </label>
        </div>
        <div class="options-jet" id="detail-seuil">
          <label data-pour="fiche">${esc(systeme?.NOM_SEUIL_DEMANDE || "Compétence de la fiche")}
            <select name="competence"><option value="">— choisir —</option>${categories.map((cat) => `<optgroup label="${esc(cat)}">${
              seuilsPossibles.filter((s) => s.categorie === cat).map((s) => `<option value="${esc(s.cle)}">${esc(s.nom)}</option>`).join("")}</optgroup>`).join("")}
            </select>${systeme?.AIDE_DEMANDE ? `<small>${esc(systeme.AIDE_DEMANDE)}</small>` : ""}</label>
          <label data-pour="fixe">Nombre<input name="nombre" type="number" inputmode="numeric" value="50"></label>
        </div>
        <div class="en-ligne" style="margin:0;align-items:center">
          <label class="case"><input type="checkbox" name="cache"> Résultats visibles par moi seul</label>
          <button type="submit" class="principal" style="margin-left:auto">Envoyer la demande</button>
        </div>
        <p class="message" id="msg-demande" hidden></p>
      </form>` : `<p class="vide">Aucun personnage actif n'est attribué à un joueur de la campagne.</p>`}
      <div id="demande-en-cours"></div>`;
    majDetailSeuil();
    dessinerDemandeEnCours();
  }

  function majDetailSeuil() {
    const f = $("form-demande");
    if (!f) return;
    const mode = f.mode.value;
    f.querySelector('[data-pour="fiche"]').style.display = mode === "fiche" ? "" : "none";
    f.querySelector('[data-pour="fixe"]').style.display = mode === "le" || mode === "ge" ? "" : "none";
    $("detail-seuil").style.display = mode === "aucun" ? "none" : "";
  }

  async function chargerDemandeMeneur() {
    if (!estMeneur) return;
    const { data } = await sb.from("dice_requests")
      .select("id, label, expression, threshold_mode, skill_label, results_hidden, is_open, created_at, " +
        "cibles:dice_request_targets(character_id, user_id, character_name, threshold, answered_at, answer_total, answer_success)")
      .eq("campaign_id", c.id).order("created_at", { ascending: false }).limit(1);
    demandeMeneur = data?.[0] || null;
    dessinerDemandeEnCours();
  }

  function dessinerDemandeEnCours() {
    const zone = $("demande-en-cours");
    if (!zone) return;
    const d = demandeMeneur;
    if (!d) { zone.innerHTML = ""; return; }
    const cibles = [...(d.cibles || [])].sort((a, b) => a.character_name.localeCompare(b.character_name, "fr"));
    const seuilTxt = d.threshold_mode ? ` ${signeSeuil(d.threshold_mode)} ${d.skill_label ? esc(d.skill_label) : "seuil"}` : "";
    zone.innerHTML = `
      <h3 style="margin:16px 0 4px">${d.is_open ? "Demande en cours" : "Dernière demande (close)"} :
        ${esc(d.label)} (${esc(d.expression.toUpperCase())}${seuilTxt})${d.results_hidden ? " — 🔒 résultats cachés" : ""}</h3>
      <div class="tableau-defilant">
        <table class="tableau-demande">
          <thead><tr><th>Joueur</th><th>Seuil</th><th>Résultat</th></tr></thead>
          <tbody>${cibles.map((t) => `<tr>
            <td><strong>${esc(pseudo(t.user_id) || "?")}</strong> — ${esc(t.character_name)}</td>
            <td>${d.threshold_mode && t.threshold != null ? `${signeSeuil(d.threshold_mode)} ${t.threshold}` : "—"}</td>
            <td>${t.answered_at ? `<span class="tot">${t.answer_total}</span> ${htmlVerdict(t.answer_success)}`
              : d.is_open ? `<span class="badge attente">⏳ en attente</span>` : `<span class="discret">pas de réponse</span>`}</td></tr>`).join("")}
          </tbody>
        </table>
      </div>
      ${d.is_open ? `<p class="en-ligne" style="justify-content:flex-end"><button type="button" class="secondaire petit" id="clore-demande">Clore la demande</button></p>` : ""}`;
  }

  async function envoyerDemande(f) {
    const zone = $("msg-demande");
    message(zone, "");
    const cibles = [...f.querySelectorAll('[name="cible"]:checked')].map((x) => x.value);
    if (!cibles.length) return message(zone, "Choisis au moins un personnage.");
    const lu = lire(f.jet.value);
    if (lu.erreur) return message(zone, lu.erreur);
    const mode = f.mode.value;
    let raison = f.raison.value.trim();
    let seuils = {};
    const desParCible = {};
    let modeBase = null;
    let nomCompetence = null;
    if (mode === "fiche") {
      const cle = f.competence.value;
      if (!cle) return message(zone, "Choisis la compétence à comparer.");
      nomCompetence = seuilsPossibles.find((s) => s.cle === cle)?.nom || null;
      modeBase = "le";
      for (const id of cibles) seuils[id] = systeme.valeurSeuil(persos.find((p) => p.id === id)?.data, cle);
      // V14 : dés propres à chaque personnage (ex. HexaCrawl : autant de dés que le rang).
      if (systeme.jetDemande) {
        for (const id of cibles) {
          const j = systeme.jetDemande(persos.find((p) => p.id === id)?.data, cle, lu.modif);
          if (!j) continue;
          const luCible = lire(j.expr);
          if (luCible.erreur) continue;
          desParCible[id] = { groups: pourLaBase(luCible.groupes), modifier: luCible.modif };
          seuils[id] = j.seuil;
          modeBase = j.mode || modeBase;
        }
      }
      if (!raison) raison = nomCompetence;
    } else if (mode === "le" || mode === "ge") {
      if (f.nombre.value === "") return message(zone, "Indique le nombre à atteindre.");
      modeBase = mode;
      for (const id of cibles) seuils[id] = Math.trunc(+f.nombre.value);
    }
    if (!raison) return message(zone, "Indique la raison du jet.");
    const bouton = f.querySelector('[type="submit"]');
    bouton.disabled = true;
    const { error } = await sb.rpc("create_dice_request", {
      p_campaign: c.id, p_label: raison, p_groups: pourLaBase(lu.groupes), p_modifier: lu.modif,
      p_threshold_mode: modeBase, p_skill_label: nomCompetence, p_hidden: f.cache.checked,
      p_targets: cibles.map((id) => ({ character_id: id, threshold: seuils[id] ?? null, ...(desParCible[id] || {}) })),
    });
    bouton.disabled = false;
    if (error) return message(zone, traduireErreur(error));
    message(zone, "Demande envoyée aux joueurs.", "succes");
    await chargerDemandeMeneur();
  }

  // --- Événements --------------------------------------------------------------------
  // Écouteurs posés sur un élément recréé à chaque affichage (et non sur #app,
  // qui reste en place : sinon chaque visite de la page ajoutait un écouteur de plus).
  const page = $("racine-des");
  page.addEventListener("click", async (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.id === "bouton-historique") return historique(true);
    if (b.id === "fermer-historique") return historique(false);
    if (b.dataset.suppr) {
      fil.querySelectorAll(".entree.a-confirmer").forEach((x) => x.classList.remove("a-confirmer"));
      fil.querySelector(`[data-id="${CSS.escape(b.dataset.suppr)}"]`)?.classList.add("a-confirmer");
      return;
    }
    if (b.dataset.non) return fil.querySelector(`[data-id="${CSS.escape(b.dataset.non)}"]`)?.classList.remove("a-confirmer");
    if (b.dataset.oui) return supprimerJet(b.dataset.oui, b);
    if (b.dataset.repondre) return repondre(b);
    if (b.id === "clore-demande") {
      b.disabled = true;
      const { error } = await sb.rpc("close_dice_request", { p_request: demandeMeneur.id });
      if (error) { b.disabled = false; return; }
      return chargerDemandeMeneur();
    }
    if (b.id === "lancer") return lancer();
    if (b.dataset.ajout) {
      const f = +b.dataset.ajout;
      const g = compo.groupes.find((x) => x.f === f && x.signe !== -1);
      if (g) g.n = Math.min(50, g.n + 1);
      else if (compo.groupes.length < MAX_GROUPES) compo.groupes.push({ n: 1, f, garde: "tout", k: 1, signe: 1 });
      return dessinerGroupes();
    }
    if (b.dataset.n) {
      const g = compo.groupes[b.dataset.g];
      g.n = Math.max(1, Math.min(50, g.n + +b.dataset.n));
      g.k = Math.min(g.k, g.n);
      return dessinerGroupes();
    }
    if (b.dataset.k) {
      const g = compo.groupes[b.dataset.g];
      g.k = Math.max(1, Math.min(g.n, g.k + +b.dataset.k));
      return dessinerGroupes();
    }
    if (b.dataset.retirer) { compo.groupes.splice(+b.dataset.retirer, 1); return dessinerGroupes(); }
    if (b.dataset.modif) { compo.modif = Math.max(-999, Math.min(999, compo.modif + +b.dataset.modif)); return dessinerGroupes(); }
    if (b.id === "ajouter-groupe") {
      if (compo.groupes.length < MAX_GROUPES) compo.groupes.push({ n: 1, f: 6, garde: "tout", k: 1, signe: 1 });
      return dessinerGroupes();
    }
    if (b.id === "vider") {
      compo.groupes = []; compo.modif = 0;
      $("raison").value = ""; $("seuil-mode").value = ""; $("seuil").value = "";
      return dessinerGroupes();
    }
    if (b.dataset.prereglage) {
      const p = prereglages[+b.dataset.prereglage];
      return appliquerExpression(p.expr, { raison: p.raison, mode: p.mode || "", seuil: p.mode ? (p.seuil ?? $("seuil").value) : "" });
    }
    if (b.dataset.jetFiche || b.id === "lancer-autre") {
      const cle = b.dataset.jetFiche || $("autre-jet").value;
      const j = $("bloc-fiche")._jets?.find((x) => x.cle === cle);
      if (!j) return;
      if (appliquerExpression(j.expr, { raison: j.nom, mode: j.seuil != null ? (j.mode || "le") : "", seuil: j.seuil ?? "" })) lancer();
    }
  });

  page.addEventListener("change", async (ev) => {
    const s = ev.target;
    if (s.id === "choix-perso") { persoId = s.value; return dessinerFiche(); }
    if (s.id === "filtre-qui") { filtres.qui = s.value; return dessinerFil(); }
    if (s.id === "filtre-jour") { filtres.jour = s.value; return dessinerFil(); }
    if (s.name === "mode" && s.form?.id === "form-demande") return majDetailSeuil();
    if (s.name === "competence" && s.form?.id === "form-demande") {
      const f = s.form;
      const nom = seuilsPossibles.find((x) => x.cle === s.value)?.nom;
      if (nom && (!f.raison.value.trim() || f.raison.dataset.auto === "1")) { f.raison.value = nom; f.raison.dataset.auto = "1"; }
      return;
    }
    if (s.dataset.g == null) return;
    const g = compo.groupes[s.dataset.g];
    if (s.dataset.champ === "f") g.f = +s.value;
    if (s.dataset.champ === "garde") { g.garde = s.value; if (g.k >= g.n) g.k = Math.max(1, g.n - 1); }
    dessinerGroupes();
  });

  page.addEventListener("input", (ev) => {
    if (ev.target.name === "raison" && ev.target.form?.id === "form-demande") ev.target.dataset.auto = "";
    if (ev.target.id !== "expression") return;
    const lu = lire(ev.target.value);
    if (lu.erreur) return montrerErreur(lu.erreur);
    compo.groupes = lu.groupes; compo.modif = lu.modif;
    dessinerGroupes();
    $("expression-etat").textContent = "✓ " + lu.groupes.map((g) => `${g.signe === -1 ? "− " : ""}${g.n}d${g.f} (${libelleGarde(g)})`).join(" + ")
      + (lu.modif ? ` ${lu.modif > 0 ? "+" : "−"} ${Math.abs(lu.modif)}` : "");
  });

  page.addEventListener("keydown", (ev) => {
    if (ev.target.id === "expression" && ev.key === "Enter") { ev.preventDefault(); lancer(); }
  });

  page.addEventListener("submit", (ev) => {
    if (ev.target.id !== "form-demande") return;
    ev.preventDefault();
    envoyerDemande(ev.target);
  });

  $("fond-historique").addEventListener("click", () => historique(false));
  const echap = (ev) => { if (ev.key === "Escape" && document.body.classList.contains("historique-ouvert")) historique(false); };
  document.addEventListener("keydown", echap);

  // --- En direct -------------------------------------------------------------------
  async function jetArrive(id) {
    if (jets.some((x) => x.id === id)) return;
    const { data } = await sb.from("dice_rolls").select(CHAMPS_JET).eq("id", id).maybeSingle();
    if (data) ajouterJet(data, true);
  }

  const canal = sb.channel("des-" + c.id)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "dice_rolls", filter: `campaign_id=eq.${c.id}` },
      (p) => p.new?.id && jetArrive(p.new.id))
    .on("postgres_changes", { event: "DELETE", schema: "public", table: "dice_rolls" },
      (p) => p.old?.id && retirerJet(p.old.id))
    .on("postgres_changes", { event: "*", schema: "public", table: "dice_request_targets", filter: `campaign_id=eq.${c.id}` },
      () => (estMeneur ? chargerDemandeMeneur() : chargerMesDemandes()))
    .on("postgres_changes", { event: "*", schema: "public", table: "dice_requests", filter: `campaign_id=eq.${c.id}` },
      () => (estMeneur ? chargerDemandeMeneur() : chargerMesDemandes()))
    .subscribe((statut) => {
      const temoin = $("en-direct");
      if (!temoin) return;
      const ok = statut === "SUBSCRIBED";
      temoin.classList.toggle("coupe", !ok);
      temoin.textContent = ok ? "en direct" : "reconnexion…";
      // Après une coupure, on recharge ce qui a pu changer.
      if (ok && temoin.dataset.dejaConnecte) rattraper();
      if (ok) temoin.dataset.dejaConnecte = "1";
    });

  async function rattraper() {
    const { data } = await sb.from("dice_rolls").select(CHAMPS_JET)
      .eq("campaign_id", c.id).order("created_at", { ascending: false }).limit(NB_JETS);
    if (data) { jets = data; dessinerFil(); }
    chargerMesDemandes();
    chargerDemandeMeneur();
  }

  etat.nettoyage = () => {
    sb.removeChannel(canal);
    document.removeEventListener("keydown", echap);
    document.body.classList.remove("historique-ouvert");
  };

  // --- Premier affichage ----------------------------------------------------------
  dessinerQuiJoue();
  dessinerGroupes();
  dessinerFil();
  dessinerZoneDemande();
  if (estMembre && !mesPersos.length) $("bloc-fiche")?.remove();
  await Promise.all([dessinerFiche(), chargerMesDemandes(), chargerDemandeMeneur()]);
}

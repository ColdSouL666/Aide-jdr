// PNJ et lieux d'une campagne : le meneur décide de ce que voient les joueurs.
import { sb } from "./supabase.js";
import { etat, naviguer } from "./state.js";
import { render, esc, message, traduireErreur, confirmerEnDeuxTemps, normaliserTexte } from "./ui.js";
import { verifier, chargerCampagne, ongletsCampagne, texteLibre, initiales } from "./campagne-commun.js";
import { lireImport, preparerImport, versTexte, iaVersTexte } from "./import-pnj.js";
import {
  lireProfil, htmlProfil, resumeProfil, estGroupe, suiviInitial, suiviValide, fusionnerSuivi, blesser,
  niveauReussite, MODELE_PROFIL, MAX_EXEMPLAIRES,
} from "./profil-pnj.js";
import { lire, pourLaBase, htmlPetitsDes, htmlVerdict } from "./des.js";

// Profils de jeu (V8) de la campagne, pour le meneur : Map card_id → { source, tracking }.
// Si le script 08 n'est pas encore passé, la table n'existe pas : on continue sans profils.
async function chargerProfils(campagneId) {
  const { data, error } = await sb.from("campaign_card_profiles")
    .select("card_id, source, tracking, campaign_cards!inner(campaign_id)")
    .eq("campaign_cards.campaign_id", campagneId);
  if (error) return { profils: new Map(), indispo: true };
  return { profils: new Map(data.map((x) => [x.card_id, x])), indispo: false };
}

const AIDE_FORMAT_PROFIL = `<details class="apercu aide-profil"><summary>Aide-mémoire de l'écriture du profil</summary>
<pre class="exemple-import">Exemplaires : 4                     ← facultatif : profil de groupe
  (ou des noms : Tête noire au couteau, Tête noire à la batte, …)
FOR 55   CON 50   TAI 55   DEX 50   INT 50     ← « – » pour une case vide
APP 45   POU 45   ÉDU 60   SAN 40   PV 10      ← (texte) après une valeur = remarque
Imp : 0   Carrure : 0   MVT : 6/12 (en volant)   PM : 9
Attaques par round : 1
Combat
- Couteau 40 % (20/8), dégâts 1D4+2          ← une ligne par attaque
- Titiller 40 % (20/8), effet 1D6+1 (rounds)  ← « effet » au lieu de « dégâts »
Esquive 25 % (12/5)
Protection : 2 points (peau)                  ← le nombre est déduit des blessures
Compétences : Discrétion 30 %, Écouter 30 %
Perte de SAN : 0/1D6 à la vue de la créature
Sortilèges : Appeler le Noir
Pouvoirs :
Texte libre, sur plusieurs lignes si besoin.</pre></details>`;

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

  if (vue === "importer") return pageImport(ctx, cartes, type);
  const { profils, indispo: profilsIndispo } = gere && kind === "pnj" ? await chargerProfils(c.id) : { profils: new Map(), indispo: false };

  const courante = vue && vue !== "nouveau" ? cartes.find((k) => k.id === vue && k.kind === kind) : null;
  const edition = gere && (vue === "nouveau" || (courante && action === "modifier"));
  const editionProfil = gere && kind === "pnj" && courante && action === "profil" && !profilsIndispo;
  const profilCourant = courante ? profils.get(courante.id) : null;
  let pr = profilCourant ? lireProfil(profilCourant.source) : null;
  let suivi = pr ? suiviValide(profilCourant.tracking, pr) : [];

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
      <p>${badgeStatut(k.status)}${(() => {
        const p = profils.get(k.id);
        if (!p) return "";
        const n = lireProfil(p.source).exemplaires?.length;
        return `${n ? ` <span class="badge a-groupe">👥 ×${n}</span>` : ""} <span class="badge a-profil">📊 Profil</span>`;
      })()}</p>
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
      ${blocProfil(k)}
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

  // Profil de jeu (meneur seulement).
  let jetsCaches = true;
  try { jetsCaches = localStorage.getItem("aide-jdr-jets-pnj-caches") !== "0"; } catch { /* stockage bloqué */ }
  const blocProfil = (k) => {
    if (!gere || kind !== "pnj") return "";
    if (profilsIndispo) return `<p class="message erreur">Profils de jeu indisponibles : lance d'abord le script <code>08_profils_pnj.sql</code> dans Supabase.</p>`;
    if (!pr) return `<p class="en-ligne ajout-profil"><a class="bouton secondaire petit" href="#${base}/${esc(k.id)}/profil">📊 Ajouter un profil de jeu</a>
      <span class="aide">Caractéristiques, combat, compétences, PV suivis en direct. Visible par toi seul.</span></p>`;
    return `<section class="profil" id="profil">
      <div class="profil-tete"><h3>📊 Profil de jeu${estGroupe(pr) ? ` — groupe de <span id="nb-exemplaires">${suivi.length}</span>` : ""} <small>· visible par toi seul</small></h3>
        <span class="profil-actions">
          <label class="case" title="Les jets lancés d'ici sont cachés aux joueurs"><input type="checkbox" id="jets-caches" ${jetsCaches ? "checked" : ""}> Jets cachés</label>
          <a class="bouton secondaire petit" href="#${base}/${esc(k.id)}/profil">✎ Modifier le profil</a></span></div>
      <p class="aide">Clique sur une valeur pour lancer 1D100 (½ et ⅕ en petit), ou sur des dégâts pour les lancer. Les jets vont dans le fil de la table (onglet Dés).</p>
      <div id="profil-contenu">${htmlProfil(pr, suivi, { interactif: true })}</div>
      <p class="aide etat-suivi" id="etat-suivi" aria-live="polite"></p>
    </section>`;
  };

  const formulaireProfil = (k) => `
    <form id="f-profil" class="formulaire detail-pnj">
      <h2 class="titre-cr">📊 Profil de jeu de « ${esc(k.name)} »</h2>
      <p class="aide">Écris ou colle le profil du livre presque tel quel. L'aperçu se met à jour pendant que tu tapes. Visible par toi seul, jamais par les joueurs.</p>
      ${AIDE_FORMAT_PROFIL}
      <div class="editeur-profil">
        <label>Profil
          <textarea name="source" rows="20" maxlength="20000" spellcheck="false">${esc(profilCourant?.source ?? MODELE_PROFIL)}</textarea></label>
        <div class="apercu-profil" id="apercu-profil"></div>
      </div>
      <div class="en-ligne">
        <button type="submit" class="principal">Enregistrer le profil</button>
        <a class="bouton secondaire" href="#${base}/${esc(k.id)}">Annuler</a>
        ${profilCourant ? `<button type="button" class="danger-leger" id="suppr-profil">Supprimer le profil</button>` : ""}
      </div>
      <p class="message" id="msg-profil" hidden></p>
    </form>`;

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
  ${ongletsCampagne(c, "pnj", gere)}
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
        ${gere ? `<a class="bouton principal" href="#${base}/nouveau">${etiquette.nouveau}</a>
          <a class="bouton secondaire" href="#${base}/importer">Importer / exporter</a>` : ""}
      </span>
    </div>
    ${gere ? `<p class="aide">Les fiches cachées (bord en pointillés) ne sont visibles que par toi. Les notes du meneur ne sont jamais montrées aux joueurs.</p>` : ""}
    ${liste.length ? `<ul class="grille-pnj" id="grille-pnj">${liste.map(vignette).join("")}</ul>
      <p class="vide" id="aucun-resultat" hidden>Aucun résultat.</p>`
      : `<p class="vide">${etiquette.vide} ${gere ? "pour l'instant." : "visible pour l'instant : le meneur les dévoilera au fil de la partie."}</p>`}
    ${edition ? formulaire(vue === "nouveau" ? null : courante)
      : editionProfil ? formulaireProfil(courante)
      : courante ? detail(courante)
      : vue ? `<p class="vide">Cette fiche n'existe pas ou n'est pas visible.</p>` : ""}
  </section>
  <div class="jet-flottant" id="jet-flottant" hidden></div>`);

  if (courante || edition) document.getElementById(edition ? "f-carte" : editionProfil ? "f-profil" : "detail")?.scrollIntoView({ block: "start" });
  let bilan = null;
  try { bilan = sessionStorage.getItem("aide-jdr-bilan-import"); sessionStorage.removeItem("aide-jdr-bilan-import"); } catch { /* stockage bloqué */ }
  if (bilan) {
    document.querySelector(".page-pnj .barre-pnj")?.insertAdjacentHTML("afterend", `<p class="message succes">Import terminé : ${esc(bilan)}.</p>`);
  }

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

  if (pr && document.getElementById("profil")) brancherProfil();
  if (editionProfil) brancherEditionProfil();

  // --- Profil : jets, PV et PM ---------------------------------------------
  function brancherProfil() {
    const zone = document.getElementById("profil");
    const flottant = document.getElementById("jet-flottant");
    let enCours = false;
    let minuterie = null;

    const redessiner = () => {
      const qui = document.getElementById("qui-agit")?.value;
      document.getElementById("profil-contenu").innerHTML = htmlProfil(pr, suivi, { interactif: true });
      const sel = document.getElementById("qui-agit");
      if (sel && qui != null && !sel.options[+qui]?.disabled) sel.value = qui;
      const nb = document.getElementById("nb-exemplaires");
      if (nb) nb.textContent = suivi.length;
    };
    const etatSuivi = (t, erreur = false) => {
      const e = document.getElementById("etat-suivi");
      e.textContent = t;
      e.classList.toggle("erreur", erreur);
    };
    // Les PV / PM sont enregistrés peu après le dernier clic.
    const sauver = () => {
      redessiner();
      etatSuivi("Enregistrement…");
      clearTimeout(minuterie);
      minuterie = setTimeout(async () => {
        const { error } = await sb.from("campaign_card_profiles").update({ tracking: suivi }).eq("card_id", courante.id);
        etatSuivi(error ? "PV non enregistrés : " + traduireErreur(error) : "PV et PM enregistrés ✓", !!error);
      }, 500);
    };
    etat.nonEnregistre = () => false;

    const nomActeur = () => {
      if (!estGroupe(pr)) return courante.name;
      const e = suivi[+(document.getElementById("qui-agit")?.value || 0)];
      if (!e) return courante.name;
      return /^Exemplaire \d+$/.test(e.nom) ? `${courante.name} n°${e.nom.replace(/\D+/g, "")}` : e.nom;
    };

    async function jet(expr, label, seuil) {
      const lu = lire(expr);
      if (lu.erreur) return { erreur: `« ${expr} » : ${lu.erreur}` };
      const { data, error } = await sb.rpc("roll_dice", {
        p_campaign: c.id, p_groups: pourLaBase(lu.groupes), p_modifier: lu.modif,
        p_label: label.slice(0, 120), p_threshold_mode: seuil != null ? "le" : null,
        p_threshold: seuil ?? null, p_visibility: jetsCaches ? "cache" : "table",
      });
      return error ? { erreur: traduireErreur(error) } : { data };
    }
    const ligneJet = (lib, d) => `<div class="jet-ligne"><span class="lib">${esc(lib)}</span>${htmlPetitsDes(d)}
      <span class="jet-fin">${htmlVerdict(d.success)}<span class="tot">${d.total}</span></span></div>`;
    const pied = () => `<p class="aide">${jetsCaches
      ? "🔒 Ajouté au fil de la table en <strong>jet caché</strong> : les joueurs voient seulement que le meneur a lancé des dés."
      : "👁 Ajouté au fil de la table, visible de tous."}</p>`;
    const ouvrir = (titre, sous, corps) => {
      flottant.innerHTML = `<header><div><strong>${esc(titre)}</strong><small>${esc(sous)}</small></div>
        <button type="button" class="fermer" id="fermer-jet" aria-label="Fermer">✕</button></header>${corps}${pied()}`;
      flottant.hidden = false;
    };

    async function jetPourcentage(action, v, degats, effet) {
      const acteur = nomActeur();
      const r = await jet("1d100", `${acteur} : ${action}`, v);
      if (r.erreur) return ouvrir(`${acteur} — ${action}`, "", `<p class="message erreur">${esc(r.erreur)}</p>`);
      const niveau = niveauReussite(r.data.total, v);
      ouvrir(`${acteur} — ${action}`, `1D100, réussite si ≤ ${v}`,
        ligneJet("Jet", r.data) + (niveau ? `<p class="niveau">Niveau de réussite : ${niveau}</p>` : "") +
        (degats ? `<button type="button" class="${r.data.success ? "principal" : "secondaire"} petit bouton-suite"
            data-jet="des" data-des="${esc(degats)}" data-nom="${esc(action)} (${effet ? "effet" : "dégâts"})" data-suite="1">
            ${effet ? "✦ Lancer l'effet" : "💥 Lancer les dégâts"} : ${esc(degats)}</button><div id="ligne-suite"></div>` : ""));
    }
    async function jetDes(action, expr, suite) {
      const acteur = nomActeur();
      const r = await jet(expr, `${acteur} : ${action}`);
      const corps = r.erreur ? `<p class="message erreur">${esc(r.erreur)}</p>` : ligneJet(action.replace(/^.*\((.*)\)$/, "$1"), r.data);
      const cible = suite && document.getElementById("ligne-suite");
      if (cible) { cible.innerHTML = corps; return; }
      ouvrir(`${acteur} — ${action}`, expr, corps);
    }

    const clic = async (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.id === "fermer-jet") { flottant.hidden = true; return; }
      if (b.dataset.jet) {
        if (enCours) return;
        enCours = true;
        b.disabled = true;
        try {
          if (b.dataset.jet === "pct") await jetPourcentage(b.dataset.nom, +b.dataset.v);
          else if (b.dataset.jet === "attaque") { const a = pr.attaques[+b.dataset.i]; await jetPourcentage(a.nom, a.v, a.des, a.effet); }
          else if (b.dataset.jet === "des") await jetDes(b.dataset.nom, b.dataset.des, b.dataset.suite);
        } finally { enCours = false; if (b.isConnected) b.disabled = false; }
        return;
      }
      if (b.dataset.suivi) {
        const s = suivi[+b.dataset.suivi];
        const cle = b.dataset.cle, max = cle === "pv" ? s.max : s.maxPm;
        s[cle] = Math.max(0, Math.min(max, (+s[cle] || 0) + +b.dataset.pas));
        if (cle === "pv" && s.pv >= s.max) s.grave = false;
        return sauver();
      }
      if (b.dataset.blesser) {
        const i = +b.dataset.blesser;
        const deg = +zone.querySelector(`[data-blessure="${i}"]`).value;
        if (!(deg > 0)) return zone.querySelector(`[data-blessure="${i}"]`).focus();
        const prot = zone.querySelector(`[data-protection="${i}"]`)?.checked ? pr.protection : 0;
        blesser(suivi[i], Math.min(deg, 999), prot);
        return sauver();
      }
      if (b.hasAttribute("data-ajout-exemplaire")) {
        if (suivi.length >= MAX_EXEMPLAIRES) return;
        const pv = pr.caracs.PV || 0;
        suivi.push({ nom: `Exemplaire ${suivi.length + 1}`, pv, max: pv, grave: false });
        return sauver();
      }
      if (b.hasAttribute("data-soigner")) {
        suivi.forEach((s) => { s.pv = s.max; s.grave = false; if (s.maxPm != null) s.pm = s.maxPm; });
        return sauver();
      }
    };
    zone.addEventListener("click", clic);
    flottant.addEventListener("click", clic);
    zone.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target.dataset.blessure != null) {
        e.preventDefault();
        zone.querySelector(`[data-blesser="${e.target.dataset.blessure}"]`)?.click();
      }
    });
    document.getElementById("jets-caches").addEventListener("change", (e) => {
      jetsCaches = e.target.checked;
      try { localStorage.setItem("aide-jdr-jets-pnj-caches", jetsCaches ? "1" : "0"); } catch { /* stockage bloqué */ }
    });
  }

  function brancherEditionProfil() {
    const f = document.getElementById("f-profil");
    const apercu = document.getElementById("apercu-profil");
    let modifie = false;
    etat.nonEnregistre = () => modifie;
    const maj = () => {
      const p = lireProfil(f.source.value);
      apercu.innerHTML = `<strong>Aperçu</strong><p class="aide">${esc(resumeProfil(p))}</p>
        ${p.avert.length ? `<ul class="avertissements-import">${p.avert.map((a) => `<li>Ligne non comprise, gardée dans les pouvoirs : « ${esc(a)} »</li>`).join("")}</ul>` : ""}
        <div class="profil profil-apercu">${htmlProfil(p, suiviInitial(p))}</div>`;
    };
    maj();
    f.source.addEventListener("input", () => { modifie = true; maj(); });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const zone = document.getElementById("msg-profil");
      const source = f.source.value.trim();
      if (!source) return message(zone, "Le profil est vide. Pour l'enlever, utilise « Supprimer le profil ».");
      const p = lireProfil(source);
      const tracking = pr ? fusionnerSuivi(suivi, p) : suiviInitial(p);
      const { error } = await sb.from("campaign_card_profiles").upsert({ card_id: courante.id, source, tracking });
      if (error) return message(zone, traduireErreur(error));
      modifie = false;
      naviguer(`${base}/${courante.id}`);
    });
    const suppr = document.getElementById("suppr-profil");
    suppr?.addEventListener("click", () => confirmerEnDeuxTemps(suppr, async () => {
      const { error } = await sb.from("campaign_card_profiles").delete().eq("card_id", courante.id);
      if (error) return message(document.getElementById("msg-profil"), traduireErreur(error));
      modifie = false;
      naviguer(`${base}/${courante.id}`);
    }));
  }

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

// --- Import / export (V6) ------------------------------------------------

const EXEMPLE = `# Lieu : Bibliothèque Orne
Sous-titre : Université Miskatonic, Arkham
Visible : oui
La grande bibliothèque de l'université. Silence de rigueur.
Secret : Le Necronomicon est dans la réserve, salle 3.

# PNJ : Henry Armitage
Sous-titre : Bibliothécaire en chef
Statut : Vivant
Lieu : Bibliothèque Orne
Visible : non
Vieil homme érudit, méfiant envers les curieux.
Secret : Il sait ce qui s'est passé à Dunwich.`;

async function pageImport(ctx, cartes, type) {
  const { c } = ctx;
  const moi = etat.profil;
  const retour = `#/campagne/${c.id}/${type}`;
  if (!ctx.gere) {
    render(`${ongletsCampagne(c, "pnj")}<section class="carte"><p class="vide">L'import est réservé au meneur.</p></section>`);
    return;
  }
  let preparees = [];

  render(`
  ${ongletsCampagne(c, "pnj", true)}
  <section class="carte page-pnj page-import">
    <p class="fil"><a href="${retour}">← PNJ et lieux</a></p>
    <h2 class="titre-cr">Importer des PNJ et des lieux</h2>
    ${moi.is_admin ? `
    <details class="ia-pnj" id="ia-pnj">
      <summary>✨ Les faire proposer par l'IA</summary>
      <form id="f-ia-pnj" class="formulaire">
        <label>Décris le scénario ou ce dont tu as besoin
          <textarea name="description" rows="4" maxlength="1000"
            placeholder="ex. Petit port de pêche du Massachusetts en 1925 : un culte local, le maire complice, une vieille église et le phare abandonné."></textarea></label>
        <div class="en-ligne">
          <button type="submit" class="principal" id="generer-pnj">Proposer des PNJ et des lieux</button>
          <span class="compteur-ia" id="compteur-ia"></span>
        </div>
        <p class="aide">La proposition s'ajoute au texte ci-dessous : tu la relis et la modifies avant d'importer.
          Elle compte dans la même limite quotidienne que la création de personnages.</p>
        <p class="message" id="msg-ia" hidden></p>
      </form>
    </details>` : ""}
    <form id="f-import" class="formulaire">
      <label>Texte à importer
        <textarea id="texte-import" rows="14" spellcheck="false" placeholder="${esc(EXEMPLE)}"></textarea></label>
      <div class="en-ligne">
        <button type="submit" class="principal">Analyser</button>
        <label class="bouton secondaire fichier">📄 Choisir un fichier
          <input type="file" id="fichier-import" accept=".txt,.md,.json,text/plain,application/json" hidden></label>
      </div>
      <details class="apercu"><summary>Voir le format</summary>
        <ul>
          <li>Une fiche commence par <code># PNJ : Nom</code> ou <code># Lieu : Nom</code>.</li>
          <li>Lignes facultatives : <code>Sous-titre :</code>, <code>Statut :</code>, <code>Lieu :</code> (pour un PNJ),
            <code>Visible : oui</code> ou <code>non</code>. Sans « Visible », la fiche est <strong>cachée</strong> aux joueurs.</li>
          <li>Le reste du texte devient ce que savent les investigateurs.</li>
          <li>Tout ce qui suit <code>Secret :</code> va dans les notes du meneur, jamais visibles des joueurs.</li>
          <li>Pour un PNJ, tout ce qui suit <code>Profil :</code> est son profil de jeu (statistiques), jamais visible des joueurs non plus.
            Il peut se placer avant ou après le secret. Une fiche qui ne contient que son nom et un profil met à jour seulement le profil.</li>
          <li>Le JSON est aussi accepté : <code>[{"type": "pnj", "nom": "…", "sous_titre": "…", "statut": "…", "lieu": "…", "visible": false, "description": "…", "secret": "…"}]</code>.</li>
        </ul>
        <pre class="exemple-import">${esc(EXEMPLE)}</pre>
      </details>
      ${AIDE_FORMAT_PROFIL}
      <p class="message" id="msg-import" hidden></p>
    </form>
    <div id="apercu-import"></div>

    <h2 class="titre-cr">Exporter</h2>
    <p class="aide">Le même format, pour sauvegarder ou recopier les fiches dans une autre campagne.</p>
    <div class="en-ligne">
      <label class="case"><input type="checkbox" id="export-secrets" checked> Inclure les notes du meneur et les fiches cachées</label>
      <button type="button" class="secondaire" id="exporter">Préparer l'export (${cartes.length} fiche${cartes.length > 1 ? "s" : ""})</button>
    </div>
    <div id="zone-export"></div>
  </section>`);

  const texte = document.getElementById("texte-import");
  const zoneMsg = document.getElementById("msg-import");
  let modifie = false;
  etat.nonEnregistre = () => modifie && texte.value.trim() !== "";
  texte.addEventListener("input", () => { modifie = true; });

  document.getElementById("fichier-import").addEventListener("change", async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 1_000_000) return message(zoneMsg, "Fichier trop gros (1 Mo au plus).");
    texte.value = await f.text();
    modifie = true;
    analyser();
  });

  function analyser() {
    const { cartes: lues, erreurs } = lireImport(texte.value);
    preparees = preparerImport(lues, cartes, STATUTS).map((x) => {
      if (!x.profil) return x;
      if (x.kind !== "pnj") return { ...x, profil: "", avertissements: [...x.avertissements, "Profil ignoré : seuls les PNJ ont un profil de jeu."] };
      const pr = lireProfil(x.profil);
      const profilSeul = !x.description.trim() && !x.secret.trim() && !x.subtitle && !x.status && !x.lieu && x.visible === null;
      const avert = pr.avert.length ? [`Profil : ${pr.avert.length} ligne${pr.avert.length > 1 ? "s" : ""} non comprise${pr.avert.length > 1 ? "s" : ""}, gardée${pr.avert.length > 1 ? "s" : ""} dans les pouvoirs (${pr.avert.slice(0, 2).map((a) => `« ${a.slice(0, 40)} »`).join(", ")}${pr.avert.length > 2 ? "…" : ""}).`] : [];
      return { ...x, pr, profilSeul, avertissements: [...x.avertissements, ...avert] };
    });
    const ligne = (x, i) => `
      <li class="ligne-import ${x.doublon ? "ignoree" : ""}">
        <span class="import-nom">${x.kind === "pnj" ? "👤" : "📍"} <strong>${esc(x.name)}</strong>
          ${x.subtitle ? `<small>${esc(x.subtitle)}</small>` : ""}</span>
        <span class="import-infos">
          ${x.status ? badgeStatut(x.status) : ""}
          ${x.lieu ? `<span class="discret">📍 ${esc(x.lieu)}</span>` : ""}
          <span class="badge ${x.visible ? "vert" : "cadenas"}">${x.visible ? "👁 Visible" : "🔒 Cachée"}</span>
          ${x.secret ? `<span class="badge cadenas" title="Notes du meneur">🔒 Secret</span>` : ""}
          ${x.profil && x.kind === "pnj" ? `<span class="badge a-profil" title="${esc(resumeProfil(x.pr))}">📊 Profil${x.pr.exemplaires ? ` ×${x.pr.exemplaires.length}` : ""}</span>` : ""}
          ${x.existante && !x.doublon ? `<select data-choix="${i}" aria-label="Fiche déjà présente">
            <option value="ignorer">Déjà présente : ignorer</option>
            <option value="maj" ${x.profilSeul ? "selected" : ""}>Déjà présente : ${x.profilSeul ? "mettre à jour le profil" : "mettre à jour"}</option></select>` : x.doublon ? "" : `<span class="badge">Nouvelle</span>`}
        </span>
        ${x.profil && x.kind === "pnj" ? `<span class="resume-profil discret">📊 ${esc(resumeProfil(x.pr))}</span>` : ""}
        ${x.avertissements.length ? `<ul class="avertissements-import">${x.avertissements.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>` : ""}
      </li>`;
    document.getElementById("apercu-import").innerHTML = `
      <div class="apercu-import">
        <h3>Aperçu : ${preparees.length} fiche${preparees.length > 1 ? "s" : ""} reconnue${preparees.length > 1 ? "s" : ""}</h3>
        ${erreurs.length ? `<ul class="corrections-ia">${erreurs.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>` : ""}
        ${preparees.length ? `<ul class="liste-import">${preparees.map(ligne).join("")}</ul>
          <div class="en-ligne">
            <button type="button" class="principal" id="lancer-import"></button>
            <span class="discret">Rien n'est enregistré avant ce clic.</span>
          </div>` : ""}
        <p class="message" id="msg-lancer" hidden></p>
      </div>`;
    majBouton();
    document.querySelectorAll("[data-choix]").forEach((s) => s.addEventListener("change", majBouton));
    document.getElementById("lancer-import")?.addEventListener("click", importer);
  }

  const aImporter = () => preparees.filter((x, i) => !x.doublon &&
    (!x.existante || document.querySelector(`[data-choix="${i}"]`)?.value === "maj"));
  function majBouton() {
    const b = document.getElementById("lancer-import");
    if (!b) return;
    const liste = aImporter();
    const n = liste.length, maj = liste.filter((x) => x.existante).length, nouv = n - maj;
    b.disabled = n === 0;
    b.textContent = !n ? "Rien à ajouter" : [nouv ? `Ajouter ${nouv} fiche${nouv > 1 ? "s" : ""}` : "", maj ? `${nouv ? "m" : "M"}ettre à jour ${maj} fiche${maj > 1 ? "s" : ""}` : ""].filter(Boolean).join(", ");
  }

  document.getElementById("f-import").addEventListener("submit", (e) => { e.preventDefault(); message(zoneMsg, ""); analyser(); });

  async function importer() {
    const b = document.getElementById("lancer-import");
    const zone = document.getElementById("msg-lancer");
    const liste = aImporter().sort((a, x) => (a.kind === x.kind ? 0 : a.kind === "lieu" ? -1 : 1));
    b.disabled = true;
    const norm = (t) => normaliserTexte(t).replace(/[^a-z0-9]+/g, " ").trim();
    const lieux = new Map(cartes.filter((x) => x.kind === "lieu").map((x) => [norm(x.name), x.id]));
    let ajoutees = 0, majs = 0;
    for (const x of liste) {
      b.textContent = `Import… ${ajoutees + majs + 1} / ${liste.length}`;
      const place = x.kind === "pnj" && x.lieu ? lieux.get(norm(x.lieu)) || null : undefined;
      let rep;
      if (x.existante) {
        const maj = {};
        if (x.subtitle) maj.subtitle = x.subtitle;
        if (x.status) maj.status = x.status;
        if (x.description.trim()) maj.description = x.description;
        if (x.visible !== null) maj.is_visible = x.visible;
        if (place) maj.place_id = place;
        rep = Object.keys(maj).length
          ? await sb.from("campaign_cards").update(maj).eq("id", x.existante.id).select("id").single()
          : { data: { id: x.existante.id } };
      } else {
        rep = await sb.from("campaign_cards").insert({
          campaign_id: c.id, kind: x.kind, name: x.name, subtitle: x.subtitle || null, status: x.status || null,
          description: x.description, is_visible: x.visible === true, place_id: place || null,
        }).select("id").single();
      }
      if (rep.error) {
        message(zone, `Arrêt à « ${x.name} » : ${traduireErreur(rep.error)} (${ajoutees} ajoutée${ajoutees > 1 ? "s" : ""}, ${majs} mise${majs > 1 ? "s" : ""} à jour avant l'erreur).`);
        b.textContent = "Import interrompu";
        return;
      }
      if (x.kind === "lieu") lieux.set(norm(x.name), rep.data.id);
      if (x.secret.trim()) {
        const r = await sb.from("campaign_card_secrets").upsert({ card_id: rep.data.id, gm_notes: x.secret });
        if (r.error) { message(zone, `Notes secrètes de « ${x.name} » non enregistrées : ${traduireErreur(r.error)}`); return; }
      }
      if (x.profil && x.kind === "pnj") {
        let tracking = suiviInitial(x.pr);
        if (x.existante) {
          const a = await sb.from("campaign_card_profiles").select("source, tracking").eq("card_id", rep.data.id).maybeSingle();
          if (a.data) tracking = fusionnerSuivi(suiviValide(a.data.tracking, lireProfil(a.data.source)), x.pr);
        }
        const r = await sb.from("campaign_card_profiles").upsert({ card_id: rep.data.id, source: x.profil, tracking });
        if (r.error) {
          message(zone, `Profil de « ${x.name} » non enregistré : ${/campaign_card_profiles/.test(r.error.message || "") ? "lance d'abord le script 08_profils_pnj.sql dans Supabase" : traduireErreur(r.error)}`);
          return;
        }
      }
      if (x.existante) majs++; else ajoutees++;
    }
    modifie = false;
    const bilan = [ajoutees ? `${ajoutees} fiche${ajoutees > 1 ? "s" : ""} ajoutée${ajoutees > 1 ? "s" : ""}` : "",
      majs ? `${majs} mise${majs > 1 ? "s" : ""} à jour` : ""].filter(Boolean).join(", ");
    try { sessionStorage.setItem("aide-jdr-bilan-import", bilan); } catch { /* stockage bloqué */ }
    naviguer(`/campagne/${c.id}/${liste.some((x) => x.kind === "pnj") ? "pnj" : "lieux"}`);
  }

  // Proposition par l'IA (admin)
  const fIA = document.getElementById("f-ia-pnj");
  if (fIA) {
    const compteur = document.getElementById("compteur-ia");
    const afficherQuota = (q) => {
      compteur.textContent = `${q.utilisees} sur ${q.limite} aujourd'hui`;
      compteur.classList.toggle("epuise", q.utilisees >= q.limite);
      document.getElementById("generer-pnj").disabled = q.utilisees >= q.limite;
    };
    sb.rpc("ai_quota").then(({ data }) => data && afficherQuota(data));
    fIA.addEventListener("submit", async (e) => {
      e.preventDefault();
      const zone = document.getElementById("msg-ia");
      const description = fIA.description.value.trim();
      if (description.length < 5) return message(zone, "Décris le scénario en une phrase au moins.");
      const bouton = document.getElementById("generer-pnj");
      bouton.disabled = true;
      const ancien = bouton.textContent;
      bouton.textContent = "L'IA réfléchit… (jusqu'à une minute)";
      message(zone, "");
      const contexte = `Fiches déjà présentes dans la campagne (ne pas les recréer, mais on peut y rattacher des PNJ) :\n${
        cartes.map((x) => `- ${x.kind === "pnj" ? "PNJ" : "Lieu"} : ${x.name}${x.subtitle ? ` (${x.subtitle})` : ""}`).join("\n") || "aucune"}\n\n` +
        `Statuts possibles pour un PNJ : ${STATUTS.pnj.join(", ")}. Pour un lieu : ${STATUTS.lieu.join(", ")}.`;
      const { data, error } = await sb.functions.invoke("generer-fiche", {
        body: { mode: "pnj", description, campaign_id: c.id, contexte },
      });
      bouton.textContent = ancien;
      let rep = data;
      if (error) {
        try { rep = await error.context.json(); } catch { rep = { erreur: traduireErreur(error) }; }
      }
      if (rep?.utilisees != null) afficherQuota({ utilisees: rep.utilisees, limite: rep.limite || 15 });
      else bouton.disabled = false;
      if (rep?.erreur || !rep?.proposition) return message(zone, rep?.erreur || "Réponse vide de l'IA. Réessaie.");
      const { texte: propose, nombre } = iaVersTexte(rep.proposition);
      if (!nombre) return message(zone, "L'IA n'a proposé aucune fiche exploitable. Reformule et réessaie.");
      texte.value = (texte.value.trim() ? texte.value.trim() + "\n\n" : "") + propose;
      modifie = true;
      message(zone, `${nombre} fiche${nombre > 1 ? "s" : ""} proposée${nombre > 1 ? "s" : ""} : relis-les dans le texte ci-dessous, puis importe.`, "succes");
      analyser();
    });
  }

  // Export
  document.getElementById("exporter").addEventListener("click", async () => {
    const avecSecrets = document.getElementById("export-secrets").checked;
    const secrets = new Map();
    if (avecSecrets) {
      const s = verifier(await sb.from("campaign_card_secrets")
        .select("card_id, gm_notes, campaign_cards!inner(campaign_id)").eq("campaign_cards.campaign_id", c.id));
      s.forEach((x) => secrets.set(x.card_id, x.gm_notes));
    }
    const profilsExport = avecSecrets ? (await chargerProfils(c.id)).profils : new Map();
    const textesProfils = new Map([...profilsExport].map(([id, p]) => [id, p.source]));
    const liste = avecSecrets ? cartes : cartes.filter((x) => x.is_visible);
    const contenu = versTexte(liste, secrets, { avecSecrets, profils: textesProfils });
    const nomFichier = `pnj-lieux-${normaliserTexte(c.name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "campagne"}.txt`;
    document.getElementById("zone-export").innerHTML = `
      <textarea id="texte-export" rows="12" readonly spellcheck="false">${esc(contenu)}</textarea>
      <div class="en-ligne">
        <button type="button" class="secondaire" id="copier-export">Copier</button>
        <button type="button" class="secondaire" id="telecharger-export">Télécharger ${esc(nomFichier)}</button>
        <span class="discret" id="etat-export">${liste.length} fiche${liste.length > 1 ? "s" : ""}${avecSecrets ? ", avec les notes du meneur : ne pas partager aux joueurs" : ", sans secrets"}</span>
      </div>`;
    document.getElementById("copier-export").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(contenu); document.getElementById("etat-export").textContent = "Copié ✓"; }
      catch { document.getElementById("texte-export").select(); }
    });
    document.getElementById("telecharger-export").addEventListener("click", () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([contenu], { type: "text/plain;charset=utf-8" }));
      a.download = nomFichier;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  });
}

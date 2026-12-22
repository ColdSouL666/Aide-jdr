// Page « Fiche de personnage » (commune à tous les systèmes de jeu).
import { sb } from "./supabase.js";
import { etat, naviguer } from "./state.js";
import { render, choisirTheme, esc, message, traduireErreur, confirmerEnDeuxTemps } from "./ui.js";
import { SYSTEMES, motsDuSysteme, catalogueDuSysteme } from "./systemes/index.js";
import * as inv from "./inventaire.js";
import { ouvrirMemo, fermerMemo, afficherRappels } from "./memos.js";
import { ongletsCampagne, chargerFichesOnglet } from "./campagne-commun.js";
import { installerJetsFiche } from "./jets-fiche.js";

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
    .select("id, name, campaign_id, owner_id, system_id, is_public, status, data, updated_at, campaigns(name, show_reminders), game_systems(name, theme), proprietaire:profiles!characters_owner_id_fkey(username)")
    .eq("id", id).maybeSingle());
  if (!fiche) {
    render(`<section class="carte"><h1>Fiche introuvable</h1>
      <p>Elle n'existe pas, ou elle est privée.</p><p><a href="#/">Retour</a></p></section>`);
    return;
  }
  const systeme = SYSTEMES[fiche.system_id];
  choisirTheme(fiche.game_systems?.theme, fiche.game_systems?.name);

  const membres = verifier(await sb.from("campaign_members")
    .select("user_id, role, profiles(username)").eq("campaign_id", fiche.campaign_id));
  const monRole = membres.find((m) => m.user_id === moi.id)?.role;
  const peutGerer = moi.is_admin || monRole === "meneur";
  const peutModifier = peutGerer || fiche.owner_id === moi.id;
  // Jets depuis la fiche (V9) : le propriétaire et le meneur, s'ils sont membres de la campagne.
  const peutLancer = !!monRole && (fiche.owner_id === moi.id || monRole === "meneur");
  // Barre d'onglets de la campagne (V9), avec « Ma fiche » / « Fiches ».
  const avecOnglets = !!monRole || moi.is_admin;
  if (avecOnglets) await chargerFichesOnglet(fiche.campaign_id, peutGerer);

  // Inventaire (enregistré à chaque action, indépendamment du bouton « Enregistrer »).
  let objets = await inv.chargerInventaire(id);
  const catalogue = peutModifier ? await inv.chargerCatalogue(fiche.system_id) : [];

  // État local de la fiche, modifié pendant la saisie puis enregistré d'un coup.
  const local = {
    name: fiche.name, is_public: fiche.is_public, status: fiche.status, owner_id: fiche.owner_id,
    data: systeme?.completer ? systeme.completer(fiche.data) : fiche.data,
  };
  let versionChargee = fiche.updated_at;
  let modifie = false;
  let enregistrementEnCours = false;
  // Dernière version connue de la base (pour fusionner les changements faits ailleurs).
  let base = { name: fiche.name, is_public: fiche.is_public, status: fiche.status, owner_id: fiche.owner_id,
    data: structuredClone(local.data) };

  // Mémos et rappels de règles (V6).
  const lienRegles = `#/campagne/${fiche.campaign_id}/regles`;
  const rappelsActifs = fiche.campaigns?.show_reminders !== false && !!systeme?.rappels;
  let rappels = [];
  const etatConnu = { ...(local.data.etat || {}) };
  const suivi = systeme?.suiviRappels?.(local.data) || {};
  function montrerRappels() {
    afficherRappels(document.getElementById("rappels"), rappels, {
      systemId: fiche.system_id, lienRegles, fermer: (cle) => { rappels = rappels.filter((r) => r.cle !== cle); },
    });
  }
  function noterChangementEtat(cle, valeur) {
    const avant = etatConnu[cle];
    etatConnu[cle] = valeur;
    if (!rappelsActifs || !(systeme.CLES_RAPPELS || []).includes(cle)) return;
    const nouveaux = systeme.rappels(cle, avant, valeur, local.data, suivi);
    if (!nouveaux.length) return;
    rappels = [...rappels.filter((r) => !nouveaux.some((x) => x.cle === r.cle)), ...nouveaux];
    montrerRappels();
  }

  const nomProprio = (uid) => membres.find((m) => m.user_id === uid)?.profiles?.username
    || (uid === fiche.owner_id ? fiche.proprietaire?.username : null);

  function entete() {
    const archive = local.status === "archive";
    return `
    <header class="dossier-entete">
      ${avecOnglets ? "" : `<p class="fil"><a href="#/campagne/${esc(fiche.campaign_id)}">← ${esc(fiche.campaigns?.name || "Campagne")}</a></p>`}
      <div class="tampons">
        <span class="tampon">${local.is_public ? "Dossier consultable" : "Confidentiel"}</span>
        ${archive ? `<span class="tampon tampon-archive">Classé — archivé</span>` : ""}
      </div>
      ${peutModifier
        ? `<input class="nom-personnage" data-champ="name" value="${esc(local.name)}" maxlength="100" aria-label="Nom du personnage">`
        : `<h1 class="nom-personnage">${esc(local.name)}</h1>`}
      <p class="sous-titre">${esc(motsDuSysteme(fiche.system_id).personnage)} ${local.owner_id ? `de <strong>${esc(nomProprio(local.owner_id) || "?")}</strong>` : "<em>non attribué</em>"}
        ${!peutModifier ? `<span class="badge gris">Lecture seule</span>` : ""}</p>
      ${peutLancer && systeme?.jetDepuisFiche && systeme.ASTUCE_JETS ? `<p class="astuce-jet">${esc(systeme.ASTUCE_JETS)}</p>` : ""}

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
    recharger: rechargerInventaire, texte, categorie, ...catalogueDuSysteme(fiche.system_id),
  });

  function afficherTout() {
    const y = window.scrollY;
    render(`
    ${avecOnglets ? ongletsCampagne({ id: fiche.campaign_id, name: fiche.campaigns?.name || "Campagne", system_id: fiche.system_id }, "fiche", peutGerer, id) : ""}
    <article class="carte dossier-fiche ${local.status === "archive" ? "est-archive" : ""}">
      ${entete()}
      <div id="rappels" class="rappels" aria-live="polite"></div>
      <div id="corps-fiche">${systeme?.afficher
        ? systeme.afficher(local.data, peutModifier, {
            armesInventaire: inv.armesInventaire(objets),
            jets: peutLancer,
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
    montrerRappels();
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
    const copie = structuredClone({ ...local, ...maj, owner_id: maj.owner_id ?? local.owner_id });
    enregistrementEnCours = true;
    const { data, error } = await sb.from("characters").update(maj)
      .eq("id", id).eq("updated_at", versionChargee).select("updated_at");
    enregistrementEnCours = false;
    if (error) { bouton.disabled = false; return message(zone, traduireErreur(error)); }
    if (!data.length) {
      bouton.disabled = false;
      return message(zone, "Quelqu'un d'autre (le meneur ou le joueur) a modifié cette fiche entre-temps. " +
        "Copie tes changements de côté, puis recharge la page pour voir sa version.");
    }
    versionChargee = data[0].updated_at;
    base = { name: copie.name, is_public: copie.is_public, status: copie.status, owner_id: copie.owner_id, data: copie.data };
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
      systeme?.rafraichirCalculs?.(racine, local.data);
    }));
    // Rappels : seulement quand la saisie est terminée (sortie du champ, Entrée).
    racine.querySelectorAll('[data-path^="etat."]').forEach((el) => el.addEventListener("change", () => {
      const cle = el.dataset.path.slice(5);
      noterChangementEtat(cle, local.data.etat[cle]);
    }));
    racine.querySelectorAll("[data-memo]").forEach((b) => b.addEventListener("click", (e) => {
      e.preventDefault();
      const memo = systeme?.MEMOS?.[b.dataset.memo];
      if (memo) ouvrirMemo({ systemId: fiche.system_id, memo, lienRegles });
    }));

    systeme?.brancherActions?.(racine, local.data, () => { marquerModifie(); afficherTout(); });

    inv.brancherInventaire(racine, { items: objets, recharger: rechargerInventaire, ouvrir: ouvrirCatalogue });
    racine.querySelector("#ajout-arme")?.addEventListener("click", () => ouvrirCatalogue({ categorie: catalogueDuSysteme(fiche.system_id).etiquettesArmes[0] || "" }));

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
  // Mise à jour en direct (V6) : le meneur change les PV depuis son écran, ou
  // le joueur modifie sa fiche sur un autre appareil.
  const meme = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  async function recevoir() {
    if (enregistrementEnCours) return;
    // On relit la fiche (le message reçu sert seulement de signal).
    const { data: ligne } = await sb.from("characters")
      .select("name, is_public, status, owner_id, data, updated_at").eq("id", id).maybeSingle();
    if (!ligne || enregistrementEnCours || ligne.updated_at === versionChargee) return;
    const distant = {
      name: ligne.name, is_public: ligne.is_public, status: ligne.status, owner_id: ligne.owner_id,
      data: systeme?.completer ? systeme.completer(ligne.data) : ligne.data,
    };
    const sansEtat = (x) => ({ ...x, data: { ...x.data, etat: undefined } });
    const zone = document.getElementById("msg");
    if (meme(sansEtat(distant), sansEtat(base))) {
      // Seul l'état (PV, SAN…) a changé : on l'applique sans toucher au reste.
      const racine = document.getElementById("app");
      for (const [cle, valeur] of Object.entries(distant.data.etat || {})) {
        if (meme(valeur, base.data.etat?.[cle])) continue;
        local.data.etat[cle] = valeur;
        const champ = racine.querySelector(`[data-path="etat.${cle}"]`);
        if (champ) {
          if (champ.type === "checkbox") champ.checked = !!valeur; else champ.value = valeur ?? "";
          champ.classList.add("vient-de-changer");
          setTimeout(() => champ.classList.remove("vient-de-changer"), 2500);
        }
        noterChangementEtat(cle, valeur);
      }
      base = distant;
      versionChargee = ligne.updated_at;
      systeme?.rafraichirCalculs?.(racine, local.data);
      return;
    }
    if (!modifie) {
      Object.assign(local, structuredClone(distant));
      base = distant;
      versionChargee = ligne.updated_at;
      Object.assign(etatConnu, local.data.etat || {});
      afficherTout();
      message(document.getElementById("msg"), "La fiche vient d'être modifiée ailleurs : elle est à jour.", "succes");
      return;
    }
    message(zone, "Quelqu'un d'autre vient de modifier cette fiche. Copie tes changements de côté, " +
      "puis recharge la page pour voir sa version.");
  }
  const canal = sb.channel("fiche-" + id)
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "characters", filter: `id=eq.${id}` },
      () => recevoir())
    .subscribe();

  const nettoyerJets = installerJetsFiche({
    campagneId: fiche.campaign_id, ficheId: id, systeme, peutLancer,
    estMeneur: monRole === "meneur", estProprietaire: fiche.owner_id === moi.id, moiId: moi.id,
    nomPerso: () => local.name || fiche.name, donnees: () => local.data, armesInv: () => inv.armesInventaire(objets),
    pseudo: (uid) => membres.find((m) => m.user_id === uid)?.profiles?.username,
    // Tirage de création (V14) : reporte le total sur la fiche, à enregistrer.
    remplir: peutModifier ? (valeurs) => {
      for (const [chemin, v] of Object.entries(valeurs)) ecrire(local.data, chemin, v);
      marquerModifie(); afficherTout();
      return true;
    } : null,
  });

  etat.nettoyage = () => {
    nettoyerJets();
    document.removeEventListener("keydown", raccourci); inv.fermerPanneau(); fermerMemo();
    sb.removeChannel(canal);
  };

  afficherTout();
}

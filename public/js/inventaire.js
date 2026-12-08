// Inventaire d'une fiche : objets du catalogue + objets libres.
// Chaque action est enregistrée tout de suite (pas besoin du bouton « Enregistrer »).
//
// L'ajout passe par un panneau « catalogue » (ouvert par-dessus la fiche) :
// recherche tolérante, filtres, bouton ＋ par objet, et création d'un objet
// libre quand la recherche ne trouve rien.
import { sb } from "./supabase.js";
import { esc, message, traduireErreur, confirmerEnDeuxTemps } from "./ui.js";

const CAT_LIBRES = "Objets libres";

export async function chargerInventaire(characterId) {
  const { data, error } = await sb.from("character_items")
    .select("id, catalog_item_id, custom_name, custom_description, custom_stats, quantity, note, status, created_at, objet:item_catalog(name, category, period, description, stats, price)")
    .eq("character_id", characterId).order("created_at");
  if (error) throw new Error(traduireErreur(error));
  return data;
}

export async function chargerCatalogue(systemId) {
  const { data, error } = await sb.from("item_catalog")
    .select("id, name, category, period, description, stats, price").eq("system_id", systemId).eq("status", "valide")
    .order("category").order("name");
  if (error) throw new Error(traduireErreur(error));
  return data;
}

export const nomObjet = (it) => it.objet?.name || it.custom_name || "(objet retiré du catalogue)";
const statsObjet = (it) => (it.catalog_item_id ? it.objet?.stats : it.custom_stats) || {};
const categorieObjet = (it) => (it.catalog_item_id ? it.objet?.category || "Divers" : CAT_LIBRES);

// Texte sans accents ni majuscules, pour une recherche tolérante.
export const normaliser = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Tous les mots tapés doivent apparaître (nom, catégorie ou description).
// Les objets dont le NOM correspond passent en premier.
export function rechercher(catalogue, texte, { categorie = "", periode = "" } = {}) {
  const mots = normaliser(texte).split(/\s+/).filter(Boolean);
  return catalogue
    .filter((o) => (!categorie || o.category === categorie) && (!periode || !o.period || o.period === periode))
    .map((o) => {
      const nom = normaliser(o.name);
      const tout = `${nom} ${normaliser(o.category)} ${normaliser(o.description)}`;
      if (!mots.every((m) => tout.includes(m))) return null;
      const score = !mots.length ? 0 : nom.startsWith(mots[0]) ? 0 : mots.every((m) => nom.includes(m)) ? 1 : 2;
      return [score, o];
    })
    .filter(Boolean)
    .sort((a, b) => a[0] - b[0] || a[1].category.localeCompare(b[1].category, "fr") || a[1].name.localeCompare(b[1].name, "fr"))
    .map(([, o]) => o);
}

// Armes de l'inventaire, à afficher aussi dans le tableau des armes de la fiche.
export function armesInventaire(items) {
  return items.filter((it) => it.status === "valide" && statsObjet(it).degats)
    .map((it) => ({ nom: nomObjet(it) + (it.quantity > 1 ? ` (×${it.quantity})` : ""), ...statsObjet(it) }));
}

// --- Liste de l'inventaire sur la fiche --------------------------------

export function afficherInventaire(items, { peutModifier, estMeneur }) {
  const ligne = (it) => {
    const attente = it.status === "en_attente";
    const st = statsObjet(it);
    const details = [it.objet?.price, st.degats ? `Dégâts ${st.degats}` : ""].filter(Boolean).map(esc).join(" · ");
    const desc = it.objet?.description || it.custom_description;
    return `
    <li class="objet ${attente ? "en-attente" : ""}">
      <div class="objet-titre">
        ${desc ? `<details class="objet-plus"><summary><strong>${esc(nomObjet(it))}</strong></summary>
          <small class="objet-desc">${esc(desc)}</small></details>` : `<strong>${esc(nomObjet(it))}</strong>`}
        ${attente ? `<span class="badge attente">En attente du meneur</span>` : ""}
        ${details ? `<small class="discret">${details}</small>` : ""}
      </div>
      <div class="objet-actions">
        ${peutModifier ? `
          <span class="compteur" aria-label="Quantité">
            <button type="button" class="petit" data-moins="${esc(it.id)}" ${it.quantity <= 1 ? "disabled" : ""} aria-label="Retirer un">−</button>
            <span class="compteur-valeur">${it.quantity}</span>
            <button type="button" class="petit" data-plus="${esc(it.id)}" aria-label="Ajouter un">+</button>
          </span>
          <input class="objet-note" placeholder="Note" maxlength="200" value="${esc(it.note || "")}" data-note="${esc(it.id)}" aria-label="Note">`
        : `<span class="compteur-valeur">×${it.quantity}</span>${it.note ? `<small class="discret">${esc(it.note)}</small>` : ""}`}
        ${attente && estMeneur ? `
          <button type="button" class="petit principal" data-valider="${esc(it.id)}">Valider</button>
          <button type="button" class="petit danger-leger" data-refuser="${esc(it.id)}">Refuser</button>` : ""}
        ${peutModifier && !(attente && estMeneur) ? `<button type="button" class="petit retirer-ligne" data-retirer-objet="${esc(it.id)}" aria-label="Retirer l'objet">✕</button>` : ""}
      </div>
    </li>`;
  };

  // Rangement par catégorie (objets libres à la fin).
  const groupes = new Map();
  for (const it of items) {
    const c = categorieObjet(it);
    if (!groupes.has(c)) groupes.set(c, []);
    groupes.get(c).push(it);
  }
  const ordre = [...groupes.keys()].sort((a, b) =>
    (a === CAT_LIBRES) - (b === CAT_LIBRES) || a.localeCompare(b, "fr"));

  return `
  <div id="inventaire">
    ${peutModifier ? `
    <div class="barre-inventaire">
      <input type="search" id="recherche-rapide" placeholder="Ajouter un objet : tape son nom (ex. lampe, rev…)" autocomplete="off" aria-label="Chercher un objet à ajouter">
      <button type="button" class="principal" id="ouvrir-catalogue">+ Parcourir le catalogue</button>
    </div>` : ""}
    ${items.length ? ordre.map((c) => `
      <h3 class="categorie-inventaire">${esc(c)} <small>(${groupes.get(c).length})</small></h3>
      <ul class="inventaire">${groupes.get(c).map(ligne).join("")}</ul>`).join("")
      : `<p class="vide">Aucun objet pour l'instant.</p>`}
    <p class="message" id="msg-inventaire" hidden></p>
  </div>`;
}

export function brancherInventaire(racine, { items, recharger, ouvrir }) {
  const zone = racine.querySelector("#msg-inventaire");
  const agir = async (promesse) => {
    const { error } = await promesse;
    if (error) { message(zone, traduireErreur(error)); return; }
    await recharger();
  };
  const quantite = (id) => items.find((it) => it.id === id)?.quantity ?? 1;

  racine.querySelector("#ouvrir-catalogue")?.addEventListener("click", () => ouvrir({}));
  const rapide = racine.querySelector("#recherche-rapide");
  rapide?.addEventListener("input", () => {
    const texte = rapide.value;
    rapide.value = "";
    ouvrir({ texte });
  });

  racine.querySelectorAll("[data-plus]").forEach((b) => b.addEventListener("click", () =>
    agir(sb.from("character_items").update({ quantity: Math.min(9999, quantite(b.dataset.plus) + 1) }).eq("id", b.dataset.plus))));
  racine.querySelectorAll("[data-moins]").forEach((b) => b.addEventListener("click", () =>
    agir(sb.from("character_items").update({ quantity: Math.max(1, quantite(b.dataset.moins) - 1) }).eq("id", b.dataset.moins))));
  racine.querySelectorAll("[data-note]").forEach((inp) => inp.addEventListener("change", () =>
    agir(sb.from("character_items").update({ note: inp.value.trim() || null }).eq("id", inp.dataset.note))));

  racine.querySelectorAll("[data-valider]").forEach((b) => b.addEventListener("click", () =>
    agir(sb.from("character_items").update({ status: "valide" }).eq("id", b.dataset.valider))));
  // Refuser = un seul clic (l'objet libre est simplement retiré).
  racine.querySelectorAll("[data-refuser]").forEach((b) => b.addEventListener("click", () =>
    agir(sb.from("character_items").delete().eq("id", b.dataset.refuser))));
  racine.querySelectorAll("[data-retirer-objet]").forEach((b) => b.addEventListener("click", () =>
    confirmerEnDeuxTemps(b, () => agir(sb.from("character_items").delete().eq("id", b.dataset.retirerObjet)))));
}

// --- Panneau « catalogue » ---------------------------------------------

let panneau = null; // panneau ouvert (un seul à la fois)

export function fermerPanneau() {
  if (!panneau) return;
  panneau.element.remove();
  document.removeEventListener("keydown", panneau.clavier);
  document.body.classList.remove("panneau-ouvert");
  panneau.retourFocus?.focus?.();
  panneau = null;
}

// À appeler après un rechargement de l'inventaire (met à jour les « ✓ ×n »).
export function rafraichirPanneau() { panneau?.afficherResultats(); }

/**
 * Ouvre le panneau d'ajout.
 * options : { catalogue, getItems, characterId, estMeneur, recharger, texte, categorie,
 *             champsArme, etiquettesArmes } (les deux derniers : catalogueDuSysteme)
 */
export function ouvrirPanneau(options) {
  fermerPanneau();
  const { catalogue, getItems, characterId, estMeneur, recharger } = options;
  const categories = [...new Set(catalogue.map((o) => o.category))];
  const periodes = [...new Set(catalogue.map((o) => o.period).filter(Boolean))];
  const etatP = { texte: options.texte || "", categorie: options.categorie || "", periode: "", libreOuvert: false };
  const champsArme = options.champsArme || [];
  const modeArmes = (options.etiquettesArmes || []).includes(etatP.categorie);

  const el = document.createElement("div");
  el.className = "panneau-fond";
  el.innerHTML = `
  <div class="panneau" role="dialog" aria-modal="true" aria-labelledby="titre-panneau">
    <header class="panneau-tete">
      <h2 id="titre-panneau">${modeArmes ? "Ajouter une arme" : "Ajouter un objet"}</h2>
      <button type="button" class="petit" id="fermer-panneau" aria-label="Fermer">✕</button>
    </header>
    <div class="panneau-filtres">
      <input type="search" id="p-texte" placeholder="Rechercher (ex. lampe, rev, corde…)" autocomplete="off" aria-label="Rechercher" value="${esc(etatP.texte)}">
      <select id="p-categorie" aria-label="Catégorie">
        <option value="">Toutes les catégories</option>
        ${categories.map((c) => `<option ${c === etatP.categorie ? "selected" : ""}>${esc(c)}</option>`).join("")}
      </select>
      ${periodes.length ? `<select id="p-periode" aria-label="Période">
        <option value="">Toutes les périodes</option>
        ${periodes.map((p) => `<option>${esc(p)}</option>`).join("")}
      </select>` : ""}
    </div>
    <div class="panneau-corps">
      <ul class="resultats" id="p-resultats"></ul>
      <div id="p-libre"></div>
    </div>
    <p class="message" id="p-msg" hidden></p>
  </div>`;
  document.body.appendChild(el);
  document.body.classList.add("panneau-ouvert");

  const $ = (s) => el.querySelector(s);
  const zone = $("#p-msg");

  const dejaPossede = (idCatalogue) =>
    getItems().filter((it) => it.catalog_item_id === idCatalogue).reduce((n, it) => n + it.quantity, 0);

  function afficherResultats() {
    const res = rechercher(catalogue, etatP.texte, etatP);
    $("#p-resultats").innerHTML = res.length ? res.map((o) => {
      const n = dejaPossede(o.id);
      const st = champsArme.filter(([k]) => o.stats?.[k]).map(([k, t]) => `${t} ${esc(o.stats[k])}`).join(" · ");
      return `
      <li class="resultat">
        <div class="resultat-texte">
          <strong>${esc(o.name)}</strong>
          <small class="discret">${esc(o.category)}${o.period ? " · " + esc(o.period) : ""}${o.price ? " · " + esc(o.price) : ""}</small>
          ${st ? `<small class="resultat-stats">${st}</small>` : ""}
          ${o.description ? `<small class="resultat-desc">${esc(o.description)}</small>` : ""}
        </div>
        <span class="resultat-actions">
          ${n ? `<span class="badge vert" title="Déjà dans l'inventaire">✓ ×${n}</span>` : ""}
          <button type="button" class="principal bouton-plus" data-ajouter="${esc(o.id)}" aria-label="Ajouter ${esc(o.name)}">＋</button>
        </span>
      </li>`;
    }).join("") : `<li class="vide">Aucun objet du catalogue ne correspond.</li>`;

    // Proposition d'objet libre (toujours disponible, mise en avant si rien n'est trouvé).
    const nomLibre = etatP.texte.trim();
    $("#p-libre").innerHTML = etatP.libreOuvert ? formulaireLibre(nomLibre) : `
      <button type="button" class="${res.length ? "secondaire" : "principal"} bouton-libre" id="p-ouvrir-libre">
        ${nomLibre ? `Ajouter « ${esc(nomLibre)} » comme ${modeArmes ? "arme" : "objet"} libre` : `Ajouter un${modeArmes ? "e arme" : " objet"} libre (hors catalogue)`}
      </button>
      ${estMeneur ? "" : `<p class="aide">Un objet libre doit être validé par le meneur.</p>`}`;
    brancherResultats();
  }

  function formulaireLibre(nom) {
    return `
    <form id="p-form-libre" class="formulaire form-libre">
      <h3>${modeArmes ? "Arme libre" : "Objet libre"}</h3>
      <label>Nom <input name="nom" maxlength="100" required value="${esc(nom)}"></label>
      <label>Description <small>(facultatif)</small> <textarea name="description" rows="2"></textarea></label>
      <label>Quantité <input name="qte" type="number" min="1" max="9999" value="1" inputmode="numeric" class="champ-qte"></label>
      ${champsArme.length ? `<details ${modeArmes ? "open" : ""}><summary>${modeArmes ? "Caractéristiques de l'arme" : "C'est une arme ?"}</summary>
        <div class="grille-champs">${champsArme.map(([k, t]) =>
          `<label class="champ-fiche">${t}<input name="arme_${k}"></label>`).join("")}</div>
      </details>` : ""}
      ${estMeneur ? "" : `<p class="aide">Il apparaîtra grisé jusqu'à ce que le meneur le valide.</p>`}
      <div class="en-ligne">
        <button type="submit" class="principal">Ajouter</button>
        <button type="button" class="secondaire" id="p-annuler-libre">Annuler</button>
      </div>
    </form>`;
  }

  async function agir(promesse, succes) {
    const { error } = await promesse;
    if (error) return message(zone, traduireErreur(error));
    message(zone, succes, "succes");
    await recharger(); // recharge la fiche puis rafraîchit le panneau
  }

  function brancherResultats() {
    el.querySelectorAll("[data-ajouter]").forEach((b) => b.addEventListener("click", () => {
      const o = catalogue.find((x) => x.id === b.dataset.ajouter);
      const existant = getItems().find((it) => it.catalog_item_id === o.id && it.status === "valide");
      b.disabled = true;
      // Déjà possédé : on augmente la quantité plutôt que de créer une 2e ligne.
      agir(existant
        ? sb.from("character_items").update({ quantity: Math.min(9999, existant.quantity + 1) }).eq("id", existant.id)
        : sb.from("character_items").insert({ character_id: characterId, catalog_item_id: o.id, quantity: 1 }),
      `« ${o.name} » ajouté.`);
    }));
    $("#p-ouvrir-libre")?.addEventListener("click", () => {
      etatP.libreOuvert = true; afficherResultats();
      $("#p-form-libre input[name=nom]").focus();
    });
    $("#p-annuler-libre")?.addEventListener("click", () => { etatP.libreOuvert = false; afficherResultats(); });
    $("#p-form-libre")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const f = e.target;
      const stats = {};
      champsArme.forEach(([k]) => { const v = f["arme_" + k].value.trim(); if (v) stats[k] = v; });
      const nom = f.nom.value.trim();
      etatP.libreOuvert = false;
      agir(sb.from("character_items").insert({
        character_id: characterId, custom_name: nom,
        custom_description: f.description.value.trim() || null, custom_stats: stats,
        quantity: Math.max(1, +f.qte.value || 1),
      }), estMeneur ? `« ${nom} » ajouté.` : `« ${nom} » ajouté, en attente de validation du meneur.`);
    });
  }

  $("#p-texte").addEventListener("input", (e) => { etatP.texte = e.target.value; etatP.libreOuvert = false; afficherResultats(); });
  $("#p-categorie").addEventListener("change", (e) => { etatP.categorie = e.target.value; afficherResultats(); });
  $("#p-periode")?.addEventListener("change", (e) => { etatP.periode = e.target.value; afficherResultats(); });
  $("#fermer-panneau").addEventListener("click", fermerPanneau);
  el.addEventListener("click", (e) => { if (e.target === el) fermerPanneau(); });
  const clavier = (e) => { if (e.key === "Escape") fermerPanneau(); };
  document.addEventListener("keydown", clavier);

  panneau = { element: el, clavier, afficherResultats, retourFocus: document.activeElement };
  afficherResultats();
  const champ = $("#p-texte");
  champ.focus();
  champ.setSelectionRange(champ.value.length, champ.value.length);
}

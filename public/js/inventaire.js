// Inventaire d'une fiche : objets du catalogue + objets libres.
// Chaque action est enregistrée tout de suite (pas besoin du bouton « Enregistrer »).
import { sb } from "./supabase.js";
import { esc, message, traduireErreur, confirmerEnDeuxTemps } from "./ui.js";

export const CHAMPS_ARME = [
  ["competence", "Compétence"], ["degats", "Dégâts"], ["portee", "Portée"],
  ["attaques", "Att./round"], ["munitions", "Munitions"], ["panne", "Panne"],
];

export async function chargerInventaire(characterId) {
  const { data, error } = await sb.from("character_items")
    .select("id, catalog_item_id, custom_name, custom_description, custom_stats, quantity, note, status, created_at, objet:item_catalog(name, category, period, description, stats, price)")
    .eq("character_id", characterId).order("created_at");
  if (error) throw new Error(traduireErreur(error));
  return data;
}

export async function chargerCatalogue(systemId) {
  const { data, error } = await sb.from("item_catalog")
    .select("id, name, category, period, price").eq("system_id", systemId).eq("status", "valide")
    .order("category").order("name");
  if (error) throw new Error(traduireErreur(error));
  return data;
}

export const nomObjet = (it) => it.objet?.name || it.custom_name || "(objet retiré du catalogue)";
const statsObjet = (it) => (it.catalog_item_id ? it.objet?.stats : it.custom_stats) || {};

// Armes de l'inventaire, à afficher aussi dans le tableau des armes de la fiche.
export function armesInventaire(items) {
  return items.filter((it) => it.status === "valide" && statsObjet(it).degats)
    .map((it) => ({ nom: nomObjet(it) + (it.quantity > 1 ? ` (×${it.quantity})` : ""), ...statsObjet(it) }));
}

export function afficherInventaire(items, catalogue, { peutModifier, estMeneur }) {
  const ligne = (it) => {
    const attente = it.status === "en_attente";
    const st = statsObjet(it);
    const details = [it.objet?.category, it.objet?.price, st.degats ? `Dégâts ${st.degats}` : ""]
      .filter(Boolean).map(esc).join(" · ");
    const desc = it.objet?.description || it.custom_description;
    return `
    <li class="objet ${attente ? "en-attente" : ""}">
      <div class="objet-titre">
        <strong>${esc(nomObjet(it))}</strong>
        ${!it.catalog_item_id ? `<span class="badge gris">Objet libre</span>` : ""}
        ${attente ? `<span class="badge attente">En attente du meneur</span>` : ""}
        ${details ? `<small class="discret">${details}</small>` : ""}
        ${desc ? `<small class="objet-desc">${esc(desc)}</small>` : ""}
      </div>
      <div class="objet-actions">
        <label class="qte">Qté
          <input type="number" min="0" max="9999" inputmode="numeric" value="${it.quantity}" data-qte="${esc(it.id)}" ${peutModifier ? "" : "disabled"}></label>
        <input class="objet-note" placeholder="Note" maxlength="200" value="${esc(it.note || "")}" data-note="${esc(it.id)}" ${peutModifier ? "" : "disabled"} aria-label="Note">
        ${attente && estMeneur ? `
          <button type="button" class="petit principal" data-valider="${esc(it.id)}">Valider</button>
          <button type="button" class="petit danger-leger" data-refuser="${esc(it.id)}">Refuser</button>` : ""}
        ${peutModifier && !(attente && estMeneur) ? `<button type="button" class="petit retirer-ligne" data-retirer-objet="${esc(it.id)}" aria-label="Retirer">✕</button>` : ""}
      </div>
    </li>`;
  };

  return `
  <div id="inventaire">
    ${items.length ? `<ul class="inventaire">${items.map(ligne).join("")}</ul>`
      : `<p class="vide">Aucun objet pour l'instant.</p>`}
    ${peutModifier ? `
    <div class="ajouts-inventaire">
      <form id="f-objet-catalogue" class="ajout-objet">
        <h3>Ajouter depuis le catalogue</h3>
        <input name="objet" list="liste-catalogue" placeholder="Chercher un objet (ex. lampe, revolver…)" autocomplete="off" required aria-label="Objet du catalogue">
        <datalist id="liste-catalogue">${catalogue.map((o) =>
          `<option value="${esc(o.name)}">${esc(o.category)}${o.period ? " · " + esc(o.period) : ""}${o.price ? " · " + esc(o.price) : ""}</option>`).join("")}</datalist>
        <div class="en-ligne">
          <input name="qte" type="number" min="1" max="9999" value="1" inputmode="numeric" aria-label="Quantité" class="champ-qte">
          <input name="note" placeholder="Note (facultatif)" maxlength="200" aria-label="Note">
          <button type="submit" class="principal">Ajouter</button>
        </div>
        <p class="aide"><a href="#/catalogue">Parcourir le catalogue complet</a></p>
      </form>
      <details class="ajout-objet" id="bloc-objet-libre">
        <summary>Ajouter un objet libre</summary>
        <form id="f-objet-libre" class="formulaire">
          <label>Nom <input name="nom" maxlength="100" required></label>
          <label>Description <small>(facultatif)</small> <textarea name="description" rows="2"></textarea></label>
          <label>Quantité <input name="qte" type="number" min="1" max="9999" value="1" inputmode="numeric" class="champ-qte"></label>
          <details><summary>C'est une arme ?</summary>
            <div class="grille-champs">${CHAMPS_ARME.map(([k, t]) =>
              `<label class="champ-fiche">${t}<input name="arme_${k}"></label>`).join("")}</div>
          </details>
          ${estMeneur ? "" : `<p class="aide">Un objet libre doit être validé par le meneur avant d'être pris en compte.</p>`}
          <button type="submit" class="secondaire">Ajouter l'objet libre</button>
        </form>
      </details>
    </div>` : ""}
    <p class="message" id="msg-inventaire" hidden></p>
  </div>`;
}

export function brancherInventaire(racine, { characterId, catalogue, recharger }) {
  const zone = racine.querySelector("#msg-inventaire");
  const agir = async (promesse) => {
    const { error } = await promesse;
    if (error) { message(zone, traduireErreur(error)); return; }
    await recharger();
  };

  racine.querySelector("#f-objet-catalogue")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target;
    const saisie = f.objet.value.trim().toLowerCase();
    const objet = catalogue.find((o) => o.name.toLowerCase() === saisie);
    if (!objet) return message(zone, "Choisis un objet dans la liste proposée (ou ajoute un objet libre).");
    agir(sb.from("character_items").insert({
      character_id: characterId, catalog_item_id: objet.id,
      quantity: Math.max(1, +f.qte.value || 1), note: f.note.value.trim() || null,
    }));
  });

  racine.querySelector("#f-objet-libre")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target;
    const stats = {};
    CHAMPS_ARME.forEach(([k]) => { const v = f["arme_" + k].value.trim(); if (v) stats[k] = v; });
    agir(sb.from("character_items").insert({
      character_id: characterId, custom_name: f.nom.value.trim(),
      custom_description: f.description.value.trim() || null, custom_stats: stats,
      quantity: Math.max(1, +f.qte.value || 1),
    }));
  });

  racine.querySelectorAll("[data-qte]").forEach((inp) => inp.addEventListener("change", () => {
    const q = Math.max(0, Math.min(9999, Math.floor(+inp.value || 0)));
    agir(sb.from("character_items").update({ quantity: q }).eq("id", inp.dataset.qte));
  }));
  racine.querySelectorAll("[data-note]").forEach((inp) => inp.addEventListener("change", () =>
    agir(sb.from("character_items").update({ note: inp.value.trim() || null }).eq("id", inp.dataset.note))));

  racine.querySelectorAll("[data-valider]").forEach((b) => b.addEventListener("click", () =>
    agir(sb.from("character_items").update({ status: "valide" }).eq("id", b.dataset.valider))));
  // Refuser = un seul clic, comme demandé (l'objet libre est simplement retiré).
  racine.querySelectorAll("[data-refuser]").forEach((b) => b.addEventListener("click", () =>
    agir(sb.from("character_items").delete().eq("id", b.dataset.refuser))));
  racine.querySelectorAll("[data-retirer-objet]").forEach((b) => b.addEventListener("click", () =>
    confirmerEnDeuxTemps(b, () => agir(sb.from("character_items").delete().eq("id", b.dataset.retirerObjet)))));
}

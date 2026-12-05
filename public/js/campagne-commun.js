// Éléments partagés par les pages d'une campagne : chargement, rôle, onglets.
import { sb } from "./supabase.js";
import { etat } from "./state.js";
import { render, esc, traduireErreur } from "./ui.js";

export function verifier({ data, error }) {
  if (error) throw new Error(traduireErreur(error));
  return data;
}

// Charge la campagne et le rôle de la personne connectée.
// Renvoie null (et affiche un message) si la campagne est introuvable.
export async function chargerCampagne(id) {
  const moi = etat.profil;
  const c = verifier(await sb.from("campaigns")
    .select("id, name, system_id, show_reminders, game_systems(name, theme)").eq("id", id).maybeSingle());
  if (!c) {
    render(`<section class="carte"><h1>Campagne introuvable</h1>
      <p>Elle n'existe pas ou tu n'en fais pas partie.</p><p><a href="#/">Retour</a></p></section>`);
    return null;
  }
  document.body.dataset.theme = c.game_systems?.theme || "defaut";
  const membres = verifier(await sb.from("campaign_members")
    .select("user_id, role, profiles(username)").eq("campaign_id", id));
  const monRole = membres.find((m) => m.user_id === moi.id)?.role;
  return {
    c, membres, monRole,
    estMembre: !!monRole,
    gere: moi.is_admin || monRole === "meneur",   // peut écrire comptes rendus / PNJ
    estMeneur: monRole === "meneur",
    pseudo: (uid) => membres.find((m) => m.user_id === uid)?.profiles?.username,
  };
}

// Barre d'onglets en haut des pages d'une campagne.
// gere : afficher l'onglet « Écran » (meneur et admin).
export function ongletsCampagne(c, actif, gere = false) {
  const o = (cle, lien, texte) =>
    `<a href="${lien}" class="${cle === actif ? "actif" : ""}" ${cle === actif ? 'aria-current="page"' : ""}>${texte}</a>`;
  return `
  <div class="tete-campagne">
    <p class="fil"><a href="#/">← Mes campagnes</a></p>
    <h1>${esc(c.name)}</h1>
    <nav class="onglets-campagne" aria-label="Sections de la campagne">
      ${o("campagne", `#/campagne/${esc(c.id)}`, "Campagne")}
      ${o("journal", `#/campagne/${esc(c.id)}/journal`, "Journal")}
      ${o("pnj", `#/campagne/${esc(c.id)}/pnj`, "PNJ &amp; lieux")}
      ${o("regles", `#/campagne/${esc(c.id)}/regles`, "Règles")}
      ${o("des", `#/campagne/${esc(c.id)}/des`, "🎲 Dés")}
      ${gere ? o("ecran", `#/campagne/${esc(c.id)}/ecran`, "🛡 Écran") : ""}
    </nav>
  </div>`;
}

// Texte saisi librement : échappé, retours à la ligne conservés par le CSS.
export const texteLibre = (t) => `<div class="texte-tape">${esc(t || "")}</div>`;

export function dateLongue(iso) {
  if (!iso) return "";
  const [a, m, j] = iso.split("-").map(Number);
  return new Date(a, m - 1, j).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

export function initiales(nom) {
  const mots = String(nom || "?").replace(/^(Dr|Pr|M|Mme|Mlle|Sir|Lady)\.?\s+/i, "").split(/\s+/).filter(Boolean);
  return ((mots[0]?.[0] || "?") + (mots.length > 1 ? mots.at(-1)[0] : "")).toUpperCase();
}

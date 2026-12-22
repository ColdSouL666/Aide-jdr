// Éléments partagés par les pages d'une campagne : chargement, rôle, onglets.
import { sb } from "./supabase.js";
import { etat } from "./state.js";
import { render, choisirTheme, esc, traduireErreur } from "./ui.js";
import { SYSTEMES } from "./systemes/index.js";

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
  choisirTheme(c.game_systems?.theme, c.game_systems?.name);
  const membres = verifier(await sb.from("campaign_members")
    .select("user_id, role, profiles(username)").eq("campaign_id", id));
  const monRole = membres.find((m) => m.user_id === moi.id)?.role;
  await chargerFichesOnglet(id, moi.is_admin || monRole === "meneur");
  return {
    c, membres, monRole,
    estMembre: !!monRole,
    gere: moi.is_admin || monRole === "meneur",   // peut écrire comptes rendus / PNJ
    estMeneur: monRole === "meneur",
    pseudo: (uid) => membres.find((m) => m.user_id === uid)?.profiles?.username,
  };
}

// Fiches proposées par l'onglet « Ma fiche » / « Fiches » (V9) :
// les miennes (actives) pour un joueur, toutes les fiches actives pour le meneur.
let fichesOnglet = { campagneId: null, gere: false, liste: [] };

export async function chargerFichesOnglet(campagneId, gere) {
  let req = sb.from("characters")
    .select("id, name, owner_id, proprietaire:profiles!characters_owner_id_fkey(username)")
    .eq("campaign_id", campagneId).eq("status", "actif").order("name");
  if (!gere) req = req.eq("owner_id", etat.profil.id);
  const { data } = await req;
  fichesOnglet = { campagneId, gere, liste: data || [] };
}

// Ferme le menu des fiches quand on clique ailleurs.
document.addEventListener("click", (e) => {
  document.querySelectorAll("details.onglet-fiches[open]").forEach((d) => {
    if (!d.contains(e.target)) d.open = false;
  });
});

// Téléphone : la barre d'onglets défile de côté, donc le menu des fiches
// s'ouvre en pleine largeur juste sous la barre (sinon il serait coupé).
document.addEventListener("toggle", (e) => {
  const d = e.target;
  if (!d.matches?.("details.onglet-fiches") || !d.open) return;
  const nav = d.closest(".onglets-campagne");
  const menu = d.querySelector(".menu-fiches");
  if (!nav || !menu) return;
  menu.style.top = window.matchMedia("(max-width: 760px)").matches
    ? `${Math.round(nav.getBoundingClientRect().bottom)}px` : "";
}, true);

function ongletFiches(c, actif, ficheCourante) {
  if (fichesOnglet.campagneId !== c.id || !fichesOnglet.liste.length) return "";
  const liste = fichesOnglet.liste;
  const moi = etat.profil.id;
  const estActif = actif === "fiche";
  if (!fichesOnglet.gere && liste.length === 1) {
    return `<a href="#/fiche/${esc(liste[0].id)}" class="onglet-ma-fiche ${estActif ? "actif" : ""}" ${estActif ? 'aria-current="page"' : ""}>Ma fiche</a>`;
  }
  const titre = fichesOnglet.gere ? "Fiches" : "Mes fiches";
  const qui = (f) => !fichesOnglet.gere ? "" : ` <small>— ${f.owner_id === moi ? "à toi" : f.owner_id ? esc(f.proprietaire?.username || "?") : "non attribuée"}</small>`;
  return `<details class="onglet-fiches ${estActif ? "actif" : ""}">
      <summary>${titre} <span class="fleche">▾</span></summary>
      <div class="menu-fiches">${liste.map((f) =>
        `<a href="#/fiche/${esc(f.id)}" ${f.id === ficheCourante ? 'class="courante" aria-current="page"' : ""}>${esc(f.name)}${qui(f)}</a>`).join("")}</div>
    </details>`;
}

// Barre d'onglets en haut des pages d'une campagne.
// gere : afficher l'onglet « Écran » (meneur et admin).
// ficheCourante : id de la fiche affichée (page fiche).
export function ongletsCampagne(c, actif, gere = false, ficheCourante = null) {
  const o = (cle, lien, texte) =>
    `<a href="${lien}" class="${cle === actif ? "actif" : ""}" ${cle === actif ? 'aria-current="page"' : ""}>${texte}</a>`;
  return `
  <div class="tete-campagne">
    <h1><a href="#/" class="retour-campagnes" aria-label="Retour à Mes campagnes" title="Mes campagnes">‹</a><span class="titre-campagne">${esc(c.name)}</span></h1>
    <nav class="onglets-campagne" aria-label="Sections de la campagne">
      ${o("campagne", `#/campagne/${esc(c.id)}`, "Campagne")}
      ${SYSTEMES[c.system_id]?.CARTE ? o("carte", `#/campagne/${esc(c.id)}/carte`, "Carte") : ""}
      ${o("journal", `#/campagne/${esc(c.id)}/journal`, "Journal")}
      ${o("pnj", `#/campagne/${esc(c.id)}/pnj`, "PNJ &amp; lieux")}
      ${o("regles", `#/campagne/${esc(c.id)}/regles`, "Règles")}
      ${o("des", `#/campagne/${esc(c.id)}/des`, "Dés")}
      ${ongletFiches(c, actif, ficheCourante)}
      ${gere ? o("ecran", `#/campagne/${esc(c.id)}/ecran`, "Écran") : ""}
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

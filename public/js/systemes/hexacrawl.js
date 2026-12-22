// Système de jeu : HexaCrawl (V14), jeu d'exploration sur carte hexagonale
// imaginé par Chris. Règles validées le 21 déc. 2026 :
// - 3 caractéristiques (Corps, Esprit, Social) de rang 1 à 3 = nombre de d6 ;
// - seul le meilleur dé compte : 1 échec avec tracas, 2–3 échec,
//   4 réussite avec tracas, 5 réussite, 6 réussite critique ;
// - difficulté et talents : ±1 au meilleur dé (résultat gardé entre 1 et 6)
//   ou +1 dé ;
// - PV = 3 + 1d6 + rang de Corps (0 = mort) ; Santé mentale (SM) =
//   50 + 1d20 + 5 × rang d'Esprit, entre 0 et 100, gérée comme L'Appel de
//   Cthulhu (jet 1d100 ≤ SM, folie passagère et durable, 0 = folie) ;
// - le meneur donne des points qui achètent des talents ou des objets,
//   jamais des rangs ; objectifs personnels secrets.
// La carte viendra en V15. Voir systemes/index.js pour la liste de ce qu'un
// module peut fournir.
import { esc } from "../ui.js";
import { chargerRegles } from "../memos.js";

export const MOTS = { personnage: "Personnage", personnages: "personnages" };

export const STATS = [["CORPS", "Corps"], ["ESPRIT", "Esprit"], ["SOCIAL", "Social"]];
export const NOMS_CARACS = Object.fromEntries(STATS);
export const RANG_MAX = 3;
export const RANGS_A_REPARTIR = 3;  // en plus du rang 1 de départ : 3-2-1 ou 2-2-2
export const SEUIL = 4;             // meilleur dé à partir duquel c'est réussi

export const DESCRIPTIONS_CARACS = {
  CORPS: ["Force, endurance, adresse physique : grimper, courir, se battre.", "PV = 3 + 1d6 + rang de Corps. Combat et poursuite : Corps contre Corps."],
  ESPRIT: ["Savoir, sang-froid, perception : déchiffrer, fouiller, garder la tête froide.", "SM = 50 + 1d20 + 5 × rang d'Esprit. Défense contre le vol et l'intimidation."],
  SOCIAL: ["Parler, convaincre, marchander, mentir.", "Vol à la tire et intimidation : Social contre Esprit."],
};

// Talents et défauts de départ (fiche de règles « Talents et défauts » sinon).
export const TALENTS = [
  { nom: "Bagarreur", effet: "+1 dé au corps à corps." },
  { nom: "Pisteur", effet: "−1 au coût de déplacement en forêt et en montagne." },
  { nom: "Œil de lynx", effet: "Voit à 2 cases au lieu d'une." },
  { nom: "Nerfs d'acier", effet: "+10 aux jets de Santé mentale." },
  { nom: "Érudit", effet: "+1 dé pour déchiffrer un texte ou fouiller des ruines." },
  { nom: "Baratineur", effet: "Relance un dé pour marchander ou mentir." },
  { nom: "Médecin", effet: "Soigne 1 PV par tour sur une case (2 sur une réussite, 3 sur un critique)." },
];
export const DEFAUTS = [
  { nom: "Phobie", effet: "−1 au meilleur dé et −10 aux jets de SM face à sa peur." },
  { nom: "Boiteux", effet: "+1 au coût de déplacement, sauf sur les routes." },
  { nom: "Mauvaise réputation", effet: "−1 dé de Social avec les PNJ des villages." },
];

// Lanceur de dés : meilleur dé de 1 à 4 d6, et jet de Santé mentale.
export const DES = { jetParDefaut: "2d6kh1", prereglages: [
  { t: "1 dé", s: "rang 1 : meilleur dé, réussi sur 4+", expr: "1d6kh1", raison: "Jet", mode: "ge", seuil: SEUIL },
  { t: "2 dés", s: "rang 2 : meilleur dé, réussi sur 4+", expr: "2d6kh1", raison: "Jet", mode: "ge", seuil: SEUIL },
  { t: "3 dés", s: "rang 3 : meilleur dé, réussi sur 4+", expr: "3d6kh1", raison: "Jet", mode: "ge", seuil: SEUIL },
  { t: "Difficile", s: "2 dés, −1 au meilleur dé", expr: "2d6kh1 - 1", raison: "Jet difficile", mode: "ge", seuil: SEUIL },
  { t: "Santé mentale", s: "1d100, réussi si ≤ SM", expr: "1d100", raison: "Jet de Santé mentale", mode: "le" },
] };

// Catalogue : armes (dégâts du livre de règles) et objets, prix en points.
export const CATALOGUE = {
  etiquettes: ["Armes", "Objets", "Soins", "Documents", "Divers"],
  etiquetteParDefaut: "Objets",
  periodes: [],
  etiquettesArmes: ["Armes"],
  champsArme: [["degats", "Dégâts"], ["portee", "Portée"], ["special", "Spécial"]],
  exemplePrix: "ex. 3 points",
};

export function nouvelleFiche() {
  return {
    version: 1,
    identite: { metier: "", age: "", origine: "", description: "" },
    caracs: { CORPS: 1, ESPRIT: 1, SOCIAL: 1 },
    etat: { pv: null, pvMax: null, san: null, sanDepart: null, points: 0, folie_temp: false, folie_indef: false },
    talents: [],
    armes: [{ nom: "Poings", degats: "1", portee: "Contact", special: "" }],
    objectifs: [],
    sac: "",
    notes: "",
  };
}

export function completer(data) {
  const base = nouvelleFiche();
  const d = { ...base, ...(data || {}) };
  for (const k of ["identite", "caracs", "etat"]) d[k] = { ...base[k], ...(data?.[k] || {}) };
  for (const k of ["talents", "armes", "objectifs"]) if (!Array.isArray(d[k])) d[k] = base[k];
  return d;
}

// --- Calculs ----------------------------------------------------------

const n = (v) => (v === null || v === undefined || v === "" || isNaN(+v) ? null : Math.floor(+v));
export const rang = (d, k) => Math.min(RANG_MAX, Math.max(1, n(d.caracs[k]) ?? 1));
const sansAccent = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
const aTalent = (d, nom) => d.talents.some((t) => sansAccent(t.nom) === sansAccent(nom));
export const rangsRepartis = (d) => STATS.reduce((s, [k]) => s + rang(d, k) - 1, 0);
export const talentsPermis = (d) => 1 + d.talents.filter((t) => t.defaut).length;
const nbTalents = (d) => d.talents.filter((t) => !t.defaut).length;
const pvMax = (d) => n(d.etat.pvMax);
const bonusSm = (d) => (aTalent(d, "Nerfs d'acier") ? 10 : 0);

// Écriture d'un jet : « 2d6kh1 », « 2d6kh1 + 1 », « 3d6kh1 - 1 ».
export const exprRang = (nb, mod = 0) => `${Math.max(1, nb)}d6kh1${mod > 0 ? ` + ${mod}` : mod < 0 ? ` - ${-mod}` : ""}`;
const RE_JET = /^(\d+)d6kh1(?:\s*([+-])\s*(\d+))?$/;
function lireJet(expr) {
  const m = RE_JET.exec(String(expr || "").replaceAll("−", "-").trim().toLowerCase());
  return m ? { nb: +m[1], mod: m[2] ? (m[2] === "-" ? -m[3] : +m[3]) : 0 } : null;
}

// Niveau de réussite d'un jet « meilleur dé » (total = meilleur dé ± bonus),
// gardé entre 1 et 6.
export const NIVEAUX = ["Échec avec tracas", "Échec", "Échec", "Réussite avec tracas", "Réussite", "Réussite critique"];
export const niveauDe = (total) => NIVEAUX[Math.min(6, Math.max(1, total)) - 1];
export function niveauReussite(total, seuil, mode) {
  if (mode !== "ge" || seuil !== SEUIL) return null;
  return niveauDe(total).toLowerCase();
}
// Pour l'historique des jets : seulement les jets « meilleur dé ».
export function niveauJet(detail) {
  if (!detail || detail.threshold_mode !== "ge" || detail.threshold !== SEUIL || !lireJet(detail.expression)) return null;
  // « Réussite » et « Échec » sont déjà écrits par le verdict : on n'ajoute que les nuances.
  const niveau = niveauDe(detail.total);
  return niveau === "Réussite" || niveau === "Échec" ? null : niveau;
}

// --- Rappels de règles (fiches de règles HexaCrawl) ---------------------------
export const MEMOS = {
  caracs: { titre: "Jets et difficulté", passages: [{ slug: "jets-et-difficulte", titres: [null, "Difficulté", "Jet opposé"] }] },
  pv: { titre: "Points de vie", passages: [{ slug: "sante-et-folie", titres: ["Points de vie", "Récupération"] }] },
  san: { titre: "Santé mentale", passages: [{ slug: "sante-et-folie", titres: ["Le jet de Santé mentale", "Folie passagère", "Folie durable", "Folie définitive"] }] },
  creation: { titre: "Créer un personnage", passages: [{ slug: "creation", titres: [] }] },
  talents: { titre: "Talents et défauts", passages: [{ slug: "talents-et-defauts", titres: ["Talents", "Défauts", "Prix"] }] },
  armes: { titre: "Affrontements", passages: [{ slug: "affrontements", titres: [null, "Dégâts"] }] },
  objectifs: { titre: "Objectifs", passages: [{ slug: "objectifs", titres: [null, "Objectifs personnels"] }] },
};
const aide = (cle) => `<button type="button" class="memo-btn" data-memo="${cle}" title="Rappel de règle" aria-label="Rappel de règle : ${esc(MEMOS[cle].titre)}">?</button>`;

export const CLES_RAPPELS = ["pv", "san"];
export const suiviRappels = (data) => ({ sanDebut: data?.etat?.san, perteSan: 0 });

export function rappels(cle, avant, apres, d, suivi = {}) {
  const a = n(avant), b = n(apres);
  if (a === null || b === null || a === b) return [];
  const sortie = [];
  if (cle === "pv" && b === 0 && a > 0)
    sortie.push({ cle: "pv0", memo: MEMOS.pv, texte: "0 PV : le personnage meurt." });
  if (cle === "san" && b < a) {
    suivi.perteSan = (suivi.perteSan || 0) + a - b;
    const perte = a - b;
    if (b === 0) sortie.push({ cle: "san0", memo: MEMOS.san, texte: "0 SM : folie définitive, le personnage quitte la partie." });
    else if (perte >= 5) sortie.push({ cle: "san5", memo: MEMOS.san,
      texte: `Perte de ${perte} SM d'un coup : jet d'Esprit. Réussi, le personnage comprend trop bien… folie passagère pendant 1d6 tours.` });
    const debut = n(suivi.sanDebut);
    if (b > 0 && debut !== null && debut > 0 && (suivi.perteSan || 0) >= Math.ceil(debut / 5)) sortie.push({ cle: "sanm", memo: MEMOS.san,
      texte: `${suivi.perteSan} SM perdus depuis l'ouverture de la fiche (un cinquième ou plus) : si c'est la même manche, folie durable (un défaut en plus).` });
  }
  return sortie;
}

// --- Écran du meneur --------------------------------------------------------
export function resumeEcran(d) {
  const e = d.etat;
  return {
    sousTitre: d.identite.metier || "",
    jauges: [
      { cle: "pv", nom: "PV", valeur: n(e.pv), max: pvMax(d) },
      { cle: "san", nom: "SM", valeur: n(e.san), max: 100 },
      { cle: "points", nom: "Points", valeur: n(e.points) ?? 0, max: null },
    ],
    etats: [
      { cle: "folie_temp", nom: "Folie passagère", actif: !!e.folie_temp },
      { cle: "folie_indef", nom: "Folie durable", actif: !!e.folie_indef },
    ],
    competences: STATS.map(([k, nom]) => ({ nom, valeur: rang(d, k) })),
    derives: [d.talents.map((t) => t.nom + (t.defaut ? " (défaut)" : "")).join(", "),
      d.objectifs.length ? `${d.objectifs.filter((o) => o.atteint).length}/${d.objectifs.length} objectif${d.objectifs.length > 1 ? "s" : ""}` : ""].filter(Boolean).join(" · "),
  };
}

// --- Jets depuis la fiche ---------------------------------------------------
export function libelleJet(expr) {
  const j = lireJet(expr);
  if (!j) return null;
  const des = `${j.nb} dé${j.nb > 1 ? "s" : ""}, meilleur dé`;
  return j.mod > 0 ? `${des} +${j.mod} (facile)` : j.mod < 0 ? `${des} −${-j.mod} (difficile)` : des;
}
export const ASTUCE_JETS = "🎲 Clique sur une caractéristique pour lancer ses dés (normal, facile, difficile ou avec un dé de plus), sur 🎲 devant une arme, ou sur « Jet de Santé mentale ».";
export const AIDE_PALIERS = "Seul le meilleur dé compte : 1 échec avec tracas, 2–3 échec, 4 réussite avec tracas, 5 réussite, 6 critique.";
// Choix proposés dans l'info-bulle d'une caractéristique.
export function paliersJet(v, jet) {
  const base = lireJet(jet?.expr) || { nb: 1, mod: 0 };
  const nb = base.nb;
  return [
    { libelle: "🎲 Normal", suffixe: "", seuil: SEUIL, expr: exprRang(nb), affiche: `${nb}d6` },
    { libelle: "Facile", suffixe: " (facile)", seuil: SEUIL, expr: exprRang(nb, 1), affiche: "+1" },
    { libelle: "Difficile", suffixe: " (difficile)", seuil: SEUIL, expr: exprRang(nb, -1), affiche: "−1" },
    { libelle: "+1 dé", suffixe: " (+1 dé)", seuil: SEUIL, expr: exprRang(nb + 1), affiche: `${nb + 1}d6` },
  ];
}

// « 1d6 », « 1d3 », « 1 »… (dégâts fixes : pas de jet).
export function degatsEnJet(degats) {
  const t = String(degats || "").replaceAll("−", "-").toLowerCase().replace(/dégâts|degats|dgt/g, "").replace(/\s+/g, " ").trim();
  return /^[0-9d+\- ]+$/.test(t) && /\d*d\d+/.test(t) ? t.replace(/(^|[^0-9])d/g, "$11d") : null;
}
const auContact = (a) => /contact|poing|couteau|gourdin|baton|bâton|matraque|epee|épée|hache|dague|lame/.test(sansAccent(`${a.portee} ${a.nom}`));

function jetCarac(d, k, mod = 0, plusDes = 0) {
  const nb = rang(d, k) + plusDes;
  return { nom: NOMS_CARACS[k], expr: exprRang(nb, mod), seuil: SEUIL, mode: "ge", affiche: `${nb}d6` };
}

function jetSm(d) {
  const sm = n(d.etat.san);
  if (sm === null) return null;
  const b = bonusSm(d);
  return { nom: "Santé mentale" + (b ? " (Nerfs d'acier +10)" : ""), expr: "1d100", seuil: Math.min(100, sm + b), mode: "le",
    affiche: `${sm + b} %`,
    apresReussite: "Réussi : le personnage perd la plus petite valeur (ex. 0 sur 0/1d4).",
    apresEchec: "Raté : le personnage perd la plus grande valeur (ex. 1d4 sur 0/1d4). 5 SM ou plus d'un coup : jet d'Esprit pour la folie passagère." };
}

// Tirages de création : le résultat est reporté sur la fiche (à enregistrer).
function tiragePv(d) {
  const fixe = 3 + rang(d, "CORPS");
  return { nom: "Points de vie de départ", expr: `1d6 + ${fixe}`, seuil: null, tirage: true,
    remplir: ["etat.pv", "etat.pvMax"], explication: `3 + 1d6 + Corps ${rang(d, "CORPS")}` };
}
function tirageSm(d) {
  const fixe = 50 + 5 * rang(d, "ESPRIT");
  return { nom: "Santé mentale de départ", expr: `1d20 + ${fixe}`, seuil: null, tirage: true,
    remplir: ["etat.san", "etat.sanDepart"], max: 100, explication: `50 + 1d20 + 5 × Esprit ${rang(d, "ESPRIT")}` };
}

function jetArme(d, a) {
  const bagarre = auContact(a) && aTalent(d, "Bagarreur") ? 1 : 0;
  const j = jetCarac(d, "CORPS", 0, bagarre);
  const deg = degatsEnJet(a.degats);
  return { ...j, nom: a.nom || "Arme", competence: bagarre ? "Corps + Bagarreur" : "Corps", degats: deg,
    apresReussite: `Touché si le meilleur dé bat celui de la cible (jet opposé Corps contre Corps). Dégâts : ${deg ? deg.toUpperCase() : a.degats || "1"} ; critique = dégâts maximum.`,
    apresEchec: "Raté. Sur 1 : une complication en plus (arme enrayée, bruit, blessure légère…)." };
}

export function jetsFiche(data, armesInv = []) {
  const d = completer(data);
  const jets = STATS.map(([k]) => ({ cle: "carac:" + k, categorie: "Caractéristiques", favori: true, ...jetCarac(d, k) }));
  const sm = jetSm(d);
  if (sm) jets.push({ cle: "san", categorie: "État", favori: true, ...sm });
  [...d.armes, ...armesInv].forEach((a, i) => {
    if (a.nom) jets.push({ cle: "arme:" + i, categorie: "Armes", favori: i < 3, ...jetArme(d, a) });
  });
  return jets;
}

export function seuilsDemande() {
  return STATS.map(([k, nom]) => ({ cle: "carac:" + k, nom, categorie: "Caractéristiques" }));
}
export const LIBELLE_DEMANDE = "selon la fiche (rang)";
export const NOM_SEUIL_DEMANDE = "Caractéristique de la fiche";
export const AIDE_DEMANDE = "Chacun lance autant de dés que son rang. Écris « + 1 » (facile) ou « - 1 » (difficile) dans Jet pour changer le meilleur dé.";

export function valeurSeuil(data, cle) {
  return cle.startsWith("carac:") ? SEUIL : null;
}

// Jet propre à chaque personnage pour une demande du meneur (V14) : autant
// de dés que son rang. mod = bonus ou malus écrit par le meneur (facile +1…).
export function jetDemande(data, cle, mod = 0) {
  const d = completer(data);
  if (!cle.startsWith("carac:")) return null;
  return { expr: exprRang(rang(d, cle.slice(6)), mod), seuil: SEUIL, mode: "ge" };
}

export function jetDepuisFiche(data, cle, armesInv = []) {
  const d = completer(data);
  if (cle.startsWith("carac:")) return jetCarac(d, cle.slice(6));
  if (cle === "san") return jetSm(d);
  if (cle === "tirage-pv") return tiragePv(d);
  if (cle === "tirage-sm") return tirageSm(d);
  if (cle.startsWith("arme:")) {
    const a = [...d.armes, ...armesInv][+cle.slice(5)];
    return a ? jetArme(d, a) : null;
  }
  return null;
}

// --- Listes de la fiche de règles (talents, défauts, objectifs) -------------
// La fiche de règles peut être modifiée par l'admin : ses lignes
// « - **Nom** : effet » remplacent les listes de départ.
function lireListe(body, titre) {
  const lignes = String(body || "").replace(/\r/g, "").split("\n");
  const debut = lignes.findIndex((l) => sansAccent(l).startsWith("## " + sansAccent(titre)));
  if (debut < 0) return [];
  const sortie = [];
  for (const l of lignes.slice(debut + 1)) {
    if (l.startsWith("## ")) break;
    if (l.startsWith("- ")) sortie.push(l.slice(2).trim());
  }
  return sortie;
}
const lireTalent = (ligne) => {
  const m = /^\*\*(.+?)\*\*\s*[:：]?\s*(.*)$/.exec(ligne);
  return m ? { nom: m[1].trim(), effet: m[2].trim() } : { nom: ligne.split(":")[0].trim(), effet: ligne.split(":").slice(1).join(":").trim() };
};
export async function listesRegles(systemId = "hexacrawl") {
  try {
    const fiches = await chargerRegles(systemId);
    const t = fiches.find((f) => f.slug === "talents-et-defauts");
    const o = fiches.find((f) => f.slug === "objectifs");
    const talents = lireListe(t?.body, "Talents").map(lireTalent).filter((x) => x.nom);
    const defauts = lireListe(t?.body, "Défauts").map(lireTalent).filter((x) => x.nom);
    const objectifs = lireListe(o?.body, "Table aléatoire").map((l) => l.replace(/^\*\*\d+\.?\*\*\s*/, "").trim()).filter(Boolean);
    return { talents: talents.length ? talents : TALENTS, defauts: defauts.length ? defauts : DEFAUTS, objectifs };
  } catch {
    return { talents: TALENTS, defauts: DEFAUTS, objectifs: [] };
  }
}
const pointsObjectif = (texte) => n(/\((\d+)\s*points?\)/i.exec(texte)?.[1]);

// --- Affichage --------------------------------------------------------

const attrs = (path, ed) => `data-path="${path}" ${ed ? "" : "disabled"}`;
const champ = (path, val, ed, extra = "") => `<input ${attrs(path, ed)} value="${esc(val ?? "")}" ${extra}>`;
const nombre = (path, val, ed, extra = "") =>
  `<input type="number" inputmode="numeric" min="0" max="999" ${attrs(path, ed)} value="${esc(val ?? "")}" ${extra}>`;
const zoneTexte = (path, val, ed, lignes = 3, extra = "") => `<textarea rows="${lignes}" ${attrs(path, ed)} ${extra}>${esc(val ?? "")}</textarea>`;

function blocIdentite(d, ed) {
  const i = d.identite;
  return `
  <section class="bloc bloc-identite">
    <h2>Identité ${aide("creation")}</h2>
    <div class="grille-champs">
      <label class="champ-fiche">Métier ${champ("identite.metier", i.metier, ed, 'placeholder="ex. journaliste"')}</label>
      <label class="champ-fiche">Âge ${champ("identite.age", i.age, ed)}</label>
      <label class="champ-fiche">Origine ${champ("identite.origine", i.origine, ed, 'placeholder="ex. Arkham"')}</label>
    </div>
    <label class="champ-fiche">Description ${zoneTexte("identite.description", i.description, ed, 2, 'placeholder="Allure, signe particulier…"')}</label>
  </section>`;
}

const pastillesDes = (nb) => `<span class="des-rang" aria-hidden="true">${Array.from({ length: nb }, () => "<i></i>").join("")}</span>`;

function blocCaracs(d, ed) {
  const reparti = rangsRepartis(d);
  const etat = reparti === RANGS_A_REPARTIR ? `<span class="ok-hx">✓ ${reparti} / ${RANGS_A_REPARTIR} rangs répartis</span>`
    : `<span class="attention-hx">${reparti} / ${RANGS_A_REPARTIR} rangs répartis</span>`;
  return `
  <section class="bloc bloc-caracs">
    <h2>Caractéristiques ${aide("caracs")}</h2>
    <div class="caracs caracs-hx">${STATS.map(([k, nom]) => `
      <div class="carac carac-hx">
        <button type="button" class="carac-nom carac-info" data-carac="${k}" aria-label="${nom} : description et jet">${nom}</button>
        <select ${attrs("caracs." + k, ed)} class="rang-hx" aria-label="Rang de ${nom}">
          ${[1, 2, 3].map((r) => `<option value="${r}" ${r === rang(d, k) ? "selected" : ""}>${r}</option>`).join("")}</select>
        <span class="carac-div">${pastillesDes(rang(d, k))}</span>
      </div>`).join("")}
    </div>
    <p class="aide" data-calc="rangs">${etat} · chaque rang = 1 dé, seul le meilleur compte.</p>
  </section>`;
}

function blocEtat(d, ed, jets) {
  const e = d.etat;
  const sansPv = n(e.pv) === null, sansSm = n(e.san) === null;
  return `
  <section class="bloc bloc-etat">
    <h2>État ${aide("san")}</h2>
    <div class="jauges">
      <div class="jauge">
        <span class="jauge-nom">Points de vie</span>
        <span class="jauge-valeurs">${nombre("etat.pv", e.pv, ed, 'aria-label="PV actuels"')}
          <span class="jauge-max">/ ${nombre("etat.pvMax", e.pvMax, ed, 'class="max-hx" aria-label="PV maximum"')}</span></span>
      </div>
      <div class="jauge">
        <span class="jauge-nom">Santé mentale</span>
        <span class="jauge-valeurs">${nombre("etat.san", e.san, ed, 'max="100" aria-label="Santé mentale"')}<span class="jauge-max petit-texte">/ 100</span></span>
      </div>
      <div class="jauge">
        <span class="jauge-nom">Points</span>
        <span class="jauge-valeurs">${nombre("etat.points", e.points, ed, 'aria-label="Points à dépenser"')}</span>
      </div>
      <div class="jauge">
        <span class="jauge-nom">SM de départ</span>
        <span class="jauge-valeurs">${nombre("etat.sanDepart", e.sanDepart, ed, 'max="100" aria-label="Santé mentale de départ"')}</span>
      </div>
    </div>
    ${jets && (sansPv || sansSm) ? `<div class="tirages-hx">
      ${sansPv ? `<button type="button" class="principal petit" data-jet="tirage-pv" title="3 + 1d6 + rang de Corps">🎲 Tirer les PV</button>` : ""}
      ${sansSm ? `<button type="button" class="principal petit" data-jet="tirage-sm" title="50 + 1d20 + 5 × rang d'Esprit">🎲 Tirer la Santé mentale</button>` : ""}
    </div>` : ""}
    <p class="aide">PV = 3 + 1d6 + Corps ; 0 PV = mort. SM = 50 + 1d20 + 5 × Esprit ; 0 SM = folie. Les points du meneur achètent talents et objets, jamais de rangs.</p>
    ${jets && !sansSm ? `<button type="button" class="secondaire bouton-sm-hx" data-jet="san" title="1d100 : réussi si inférieur ou égal à la Santé mentale">😱 Jet de Santé mentale</button>` : ""}
    <div class="etats">
      <label class="case"><input type="checkbox" ${attrs("etat.folie_temp", ed)} ${e.folie_temp ? "checked" : ""}> Folie passagère</label>
      <label class="case"><input type="checkbox" ${attrs("etat.folie_indef", ed)} ${e.folie_indef ? "checked" : ""}> Folie durable</label>
    </div>
  </section>`;
}

function blocTalents(d, ed) {
  const permis = talentsPermis(d), pris = nbTalents(d);
  const ligne = (t, i) => `
    <li class="talent-hx ${t.defaut ? "defaut-hx" : ""}">
      <span class="badge-hx">${t.defaut ? "Défaut" : "Talent"}</span>
      ${ed ? `<input ${attrs(`talents.${i}.nom`, ed)} value="${esc(t.nom)}" aria-label="Nom" class="nom-talent-hx">
        <input ${attrs(`talents.${i}.effet`, ed)} value="${esc(t.effet)}" aria-label="Effet" placeholder="Effet">`
        : `<strong>${esc(t.nom)}</strong><span class="effet-hx">${esc(t.effet)}</span>`}
      ${ed ? `<button type="button" class="petit retirer-ligne" data-retirer-talent="${i}" aria-label="Retirer">✕</button>` : ""}
    </li>`;
  return `
  <section class="bloc bloc-talents">
    <h2>Talents et défauts ${aide("talents")}</h2>
    <p class="aide">Au départ : 1 talent, +1 talent par défaut pris (${pris} / ${permis}). Ensuite, un talent s'achète avec les points du meneur.</p>
    ${d.talents.length ? `<ul class="talents-hx">${d.talents.map(ligne).join("")}</ul>` : `<p class="vide">Aucun talent pour l'instant.</p>`}
    ${ed ? `<div class="en-ligne ajout-talent-hx">
      <select id="choix-talent" aria-label="Talent ou défaut à ajouter"><option value="">Ajouter un talent ou un défaut…</option></select>
      <button type="button" class="secondaire" id="ajout-talent">+ Ajouter</button></div>` : ""}
  </section>`;
}

function blocArmes(d, ed, armesInv = [], jets = false) {
  const de = (i) => jets ? `<td class="cellule-jet"><button type="button" class="de-ligne" data-jet="arme:${i}" title="Attaque (Corps) puis dégâts" aria-label="Lancer cette arme">🎲</button></td>` : "";
  const cols = [["nom", "Arme"], ["degats", "Dégâts"], ["portee", "Portée"], ["special", "Spécial"]];
  return `
  <section class="bloc bloc-armes">
    <h2>Armes ${aide("armes")}</h2>
    <div class="tableau-defilant"><table class="table-armes">
      <thead><tr>${jets ? "<th></th>" : ""}${cols.map(([, t]) => `<th>${t}</th>`).join("")}${ed ? "<th></th>" : ""}</tr></thead>
      <tbody>${d.armes.map((a, i) => `<tr>${de(i)}${cols.map(([k, t]) =>
        `<td data-label="${t}">${champ(`armes.${i}.${k}`, a[k], ed, `aria-label="${t}"`)}</td>`).join("")}
        ${ed ? `<td><button type="button" class="petit retirer-ligne" data-retirer-arme="${i}" aria-label="Retirer l'arme">✕</button></td>` : ""}</tr>`).join("")}
      ${armesInv.map((a, j) => `<tr class="arme-inventaire">${de(d.armes.length + j)}${cols.map(([k, t]) =>
        `<td data-label="${t}"><span class="valeur-fixe">${esc(a[k] ?? "")}</span>${k === "nom" ? ` <small class="discret">(inventaire)</small>` : ""}</td>`).join("")}
        ${ed ? "<td></td>" : ""}</tr>`).join("")}
      </tbody>
    </table></div>
    ${ed ? `<div class="en-ligne">
      <button type="button" class="principal" id="ajout-arme">+ Ajouter une arme</button>
      <button type="button" class="secondaire petit" id="ajout-ligne-arme">+ Ligne manuelle</button>
    </div>` : ""}
    <p class="aide">Attaque : Corps contre Corps, le meilleur dé gagne. Poings 1, couteau 1d3, gourdin 1d4, revolver 1d6, fusil 1d8 ; critique = dégâts maximum.</p>
  </section>`;
}

function blocObjectifs(d, ed) {
  const total = d.objectifs.reduce((s, o) => s + (o.atteint ? n(o.points) || 0 : 0), 0);
  const ligne = (o, i) => `
    <li class="objectif-hx ${o.atteint ? "atteint" : ""}">
      <label class="case" title="Atteint"><input type="checkbox" ${attrs(`objectifs.${i}.atteint`, ed)} ${o.atteint ? "checked" : ""} aria-label="Objectif atteint"></label>
      ${champ(`objectifs.${i}.texte`, o.texte, ed, 'aria-label="Objectif" placeholder="Objectif"')}
      <span class="points-hx">${nombre(`objectifs.${i}.points`, o.points, ed, 'aria-label="Points"')}<small>pts</small></span>
      ${ed ? `<button type="button" class="petit retirer-ligne" data-retirer-objectif="${i}" aria-label="Retirer">✕</button>` : ""}
    </li>`;
  return `
  <section class="bloc bloc-objectifs">
    <h2>🎯 Objectifs personnels ${aide("objectifs")}</h2>
    <p class="aide">Secrets : laisse la fiche non publique pour que les autres joueurs ne les voient pas. Points des objectifs atteints : <strong data-calc="points-objectifs">${total}</strong>.</p>
    ${d.objectifs.length ? `<ul class="objectifs-hx">${d.objectifs.map(ligne).join("")}</ul>` : `<p class="vide">Aucun objectif pour l'instant.</p>`}
    ${ed ? `<div class="en-ligne">
      <button type="button" class="secondaire" id="ajout-objectif">+ Écrire un objectif</button>
      <button type="button" class="secondaire" id="tirer-objectif">🎲 Tirer un objectif</button></div>
      <p class="message" id="msg-objectif" hidden></p>` : ""}
  </section>`;
}

function blocSac(d, ed, inventaireHtml) {
  return `
  <section class="bloc bloc-inventaire">
    <h2>Sac</h2>
    ${inventaireHtml ?? ""}
    <label class="champ-fiche">Autres objets ${zoneTexte("sac", d.sac, ed, 3, 'placeholder="Objet de départ lié au métier, trouvailles…"')}</label>
  </section>`;
}

export function afficher(d, ed, extra = {}) {
  const jets = !!extra.jets;
  return `
  <div class="fiche-cthulhu fiche-hexacrawl">
    <div class="fiche-haut">
      ${blocIdentite(d, ed)}
      ${blocCaracs(d, ed)}
      ${blocEtat(d, ed, jets)}
    </div>
    ${blocTalents(d, ed)}
    ${blocObjectifs(d, ed)}
    ${blocArmes(d, ed, extra.armesInventaire, jets)}
    ${blocSac(d, ed, extra.inventaireHtml)}
    <section class="bloc bloc-notes"><h2>Notes</h2>${zoneTexte("notes", d.notes, ed, 5)}</section>
  </div>`;
}

export function rafraichirCalculs(racine, d) {
  const reparti = rangsRepartis(d);
  const el = racine.querySelector("[data-calc='rangs']");
  if (el) el.innerHTML = (reparti === RANGS_A_REPARTIR ? `<span class="ok-hx">✓ ${reparti} / ${RANGS_A_REPARTIR} rangs répartis</span>`
    : `<span class="attention-hx">${reparti} / ${RANGS_A_REPARTIR} rangs répartis</span>`) + " · chaque rang = 1 dé, seul le meilleur compte.";
  racine.querySelectorAll(".carac-hx").forEach((c) => {
    const k = c.querySelector("[data-carac]")?.dataset.carac;
    const div = c.querySelector(".carac-div");
    if (k && div) div.innerHTML = pastillesDes(rang(d, k));
  });
  const pts = racine.querySelector("[data-calc='points-objectifs']");
  if (pts) pts.textContent = d.objectifs.reduce((s, o) => s + (o.atteint ? n(o.points) || 0 : 0), 0);
}

export function brancherActions(racine, d, reafficher) {
  // Les rangs sont des nombres (le select renvoie du texte).
  racine.querySelectorAll("select.rang-hx").forEach((s) => s.addEventListener("change", () => {
    const k = s.dataset.path.split(".")[1];
    d.caracs[k] = +s.value;
  }));
  racine.querySelectorAll('[data-path^="objectifs."][type="checkbox"]').forEach((c) => c.addEventListener("change", () => reafficher()));

  const choix = racine.querySelector("#choix-talent");
  let listes = { talents: TALENTS, defauts: DEFAUTS, objectifs: [] };
  const remplirChoix = () => {
    if (!choix) return;
    const pris = new Set(d.talents.map((t) => sansAccent(t.nom)));
    const opt = (t, type, i) => `<option value="${type}:${i}" ${pris.has(sansAccent(t.nom)) ? "disabled" : ""}>${esc(t.nom)} — ${esc(t.effet)}</option>`;
    choix.innerHTML = `<option value="">Ajouter un talent ou un défaut…</option>
      <optgroup label="Talents">${listes.talents.map((t, i) => opt(t, "t", i)).join("")}</optgroup>
      <optgroup label="Défauts">${listes.defauts.map((t, i) => opt(t, "d", i)).join("")}</optgroup>
      <option value="autre-t">Autre talent (à écrire)…</option><option value="autre-d">Autre défaut (à écrire)…</option>`;
  };
  remplirChoix();
  const chargement = listesRegles().then((l) => { listes = l; remplirChoix(); return l; });

  racine.querySelector("#ajout-talent")?.addEventListener("click", () => {
    const v = choix.value;
    if (!v) return choix.focus();
    if (v.startsWith("autre-")) d.talents.push({ nom: v === "autre-d" ? "Nouveau défaut" : "Nouveau talent", effet: "", defaut: v === "autre-d" });
    else {
      const [type, i] = v.split(":");
      const t = (type === "d" ? listes.defauts : listes.talents)[+i];
      if (t) d.talents.push({ nom: t.nom, effet: t.effet, defaut: type === "d" });
    }
    reafficher();
  });
  racine.querySelectorAll("[data-retirer-talent]").forEach((b) => b.addEventListener("click", () => {
    d.talents.splice(+b.dataset.retirerTalent, 1); reafficher();
  }));

  racine.querySelector("#ajout-objectif")?.addEventListener("click", () => {
    d.objectifs.push({ texte: "", points: null, atteint: false }); reafficher();
  });
  racine.querySelector("#tirer-objectif")?.addEventListener("click", async () => {
    const { objectifs } = await chargement;
    const zone = racine.querySelector("#msg-objectif");
    const deja = new Set(d.objectifs.map((o) => sansAccent(o.texte)));
    const libres = objectifs.map((t, i) => [t, i]).filter(([t]) => !deja.has(sansAccent(t.replace(/\s*\(\d+\s*points?\)\s*\.?$/i, ""))));
    if (!libres.length) {
      if (zone) { zone.hidden = false; zone.textContent = "La table d'objectifs est vide ou déjà toute tirée (fiche de règles « But de la partie et objectifs »)."; }
      return;
    }
    const tirage = new Uint32Array(1);
    crypto.getRandomValues(tirage);
    const [texte, i] = libres[tirage[0] % libres.length];
    d.objectifs.push({ texte: texte.replace(/\s*\(\d+\s*points?\)\s*\.?$/i, "."), points: pointsObjectif(texte), atteint: false, tire: i + 1 });
    reafficher();
  });
  racine.querySelectorAll("[data-retirer-objectif]").forEach((b) => b.addEventListener("click", () => {
    d.objectifs.splice(+b.dataset.retirerObjectif, 1); reafficher();
  }));

  racine.querySelector("#ajout-ligne-arme")?.addEventListener("click", () => {
    d.armes.push({ nom: "", degats: "", portee: "", special: "" }); reafficher();
  });
  racine.querySelectorAll("[data-retirer-arme]").forEach((b) => b.addEventListener("click", () => {
    d.armes.splice(+b.dataset.retirerArme, 1); reafficher();
  }));
}

// Exemple affiché sur la page d'import des PNJ et lieux.
export const EXEMPLE_IMPORT_PNJ = `# Lieu : Moulin de Kingsport
Sous-titre : Case C4, au bord de la rivière
Visible : oui
La roue tourne encore, mais plus personne n'y travaille.
Secret : Le meunier cache un passage vers la crypte sous la meule.

# PNJ : Le vieux Whateley
Sous-titre : Fermier des collines
Statut : Vivant
Visible : non
Méfiant, il ne parle qu'à ceux qui lui apportent du whisky.`;

// --- Carte hexagonale (V15) ------------------------------------------------
// Le système a une page Carte (pages-carte.js). Types de cases proposés à la
// création de la première carte d'une campagne (modifiables ensuite).
export const CARTE = {
  terrainsDepart: [
    { name: "Plaine", cost: 1, color: "#c9b77a" }, { name: "Route", cost: 1, color: "#a98a5a" },
    { name: "Forêt", cost: 2, color: "#4f6b3a" }, { name: "Collines", cost: 2, color: "#9c8452" },
    { name: "Marais", cost: 3, color: "#5d6f4e" }, { name: "Montagne", cost: 3, color: "#7d756b" },
    { name: "Village", cost: 1, color: "#d9c79c" }, { name: "Plage", cost: 1, color: "#e3d1a0" },
    { name: "Rivière", cost: null, color: "#5f8fa8" }, { name: "Océan", cost: null, color: "#2c5f7c" },
  ],
};

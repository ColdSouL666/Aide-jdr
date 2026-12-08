// Système de jeu : L'Appel de Cthulhu V7.
// Ce module décrit la forme d'une fiche (données par défaut), calcule les
// valeurs dérivées et affiche la fiche. Depuis la V12, il porte aussi tout ce
// qui était propre à Cthulhu ailleurs dans le site : profils de PNJ, jets de
// pourcentage, étiquettes du catalogue, consignes de l'IA, vocabulaire.
// Voir systemes/index.js pour la liste de ce qu'un module peut fournir.
import { esc } from "../ui.js";
import { niveauReussite } from "./cthulhu7-profil-pnj.js";

// Profils de jeu des PNJ (V8) : lecture du texte, affichage, PV / PM suivis.
export * as profilPnj from "./cthulhu7-profil-pnj.js";
export { niveauReussite };

// Vocabulaire : les personnages joueurs sont des investigateurs.
export const MOTS = { personnage: "Investigateur", personnages: "investigateurs" };

// Lanceur de dés (V11) : 1d100 proposé, et le préréglage « Jet Cthulhu ».
export const DES = { jetParDefaut: "1d100", prereglages: [
  { t: "Jet Cthulhu", s: "1d100 ≤ compétence", expr: "1d100", raison: "Compétence", mode: "le" }] };

// Catalogue d'objets : étiquettes proposées, périodes et champs d'une arme.
export const CATALOGUE = {
  etiquettes: ["Armes", "Équipement", "Documents", "Vie courante", "Médical", "Divers"],
  etiquetteParDefaut: "Équipement",
  periodes: ["Années 1920", "Victorien", "Moderne"],
  etiquettesArmes: ["Armes"],
  champsArme: [
    ["competence", "Compétence"], ["degats", "Dégâts"], ["portee", "Portée"],
    ["attaques", "Att./round"], ["munitions", "Munitions"], ["panne", "Panne"],
  ],
  exemplePrix: "ex. ~5 $",
};

// Jets depuis la fiche (V9) : astuce sous l'en-tête, et paliers proposés dans
// l'info-bulle d'une caractéristique (Normal, Difficile = ½, Extrême = ⅕).
export const ASTUCE_JETS = "🎲 Clique sur le nom d'une compétence, sur SAN, sur Chance ou sur 🎲 devant une arme pour lancer le jet sans quitter la fiche. Clique sur une caractéristique (FOR, DEX…) pour sa description.";
export const AIDE_PALIERS = "Les deux petits nombres : seuil <em>Difficile</em> (moitié) et <em>Extrême</em> (cinquième).";
export function paliersJet(v) {
  return [
    { libelle: "🎲 Normal", suffixe: "", seuil: v },
    { libelle: "Difficile", suffixe: " (difficile)", seuil: Math.floor(v / 2) },
    { libelle: "Extrême", suffixe: " (extrême)", seuil: Math.floor(v / 5) },
  ];
}

export const CARACS = [
  ["FOR", "Force"], ["CON", "Constitution"], ["TAI", "Taille"], ["DEX", "Dextérité"],
  ["APP", "Apparence"], ["INT", "Intelligence"], ["POU", "Pouvoir"], ["EDU", "Éducation"],
];

// Info-bulles des caractéristiques (V9) : [ce qu'elle mesure, à quoi elle sert].
export const DESCRIPTIONS_CARACS = {
  FOR: ["Puissance musculaire : soulever, pousser, tenir bon, enfoncer une porte.", "Sert à l'Impact et à la Carrure (avec TAI)."],
  CON: ["Santé, endurance et résistance : maladies, poisons, efforts prolongés.", "Sert aux points de vie (avec TAI)."],
  TAI: ["Corpulence : la taille et le poids réunis.", "Sert aux points de vie, à l'Impact, à la Carrure et au Mouvement."],
  DEX: ["Agilité, adresse et vivacité des réflexes.", "Esquive de base = DEX / 2. Décide qui agit en premier en combat."],
  APP: ["Charme physique et présence : la première impression laissée.", "Aide dans les relations sociales (Charme, Baratin…)."],
  INT: ["Raisonnement, mémoire et intuition.", "Jet d'Idée quand l'enquête piétine."],
  POU: ["Force de volonté et aptitude à la magie.", "SAN de départ = POU ; points de magie = POU / 5."],
  EDU: ["Connaissances acquises par l'étude et l'expérience.", "Jet de Savoir ; base de la Langue maternelle."],
  Chance: ["La bonne fortune du personnage.", "Jet de Chance quand seul le hasard décide."],
};
export const NOMS_CARACS = Object.fromEntries([...CARACS, ["Chance", "Chance"]]);

// Compétences de base. « base » peut dépendre d'une caractéristique.
// « spec » = la compétence demande une spécialité (ex. Science : Chimie).
const COMPETENCES = [
  ["anthropologie", "Anthropologie", 1],
  ["archeologie", "Archéologie", 1],
  ["arts1", "Art / Artisanat", 5, true],
  ["arts2", "Art / Artisanat", 5, true],
  ["baratin", "Baratin", 5],
  ["bibliotheque", "Bibliothèque", 20],
  ["charme", "Charme", 15],
  ["corps", "Combat rapproché (Corps à corps)", 25],
  ["comptabilite", "Comptabilité", 5],
  ["conduite", "Conduite automobile", 20],
  ["engins", "Conduite d'engins lourds", 1],
  ["credit", "Crédit", 0],
  ["crochetage", "Crochetage", 1],
  ["deguisement", "Déguisement", 5],
  ["discretion", "Discrétion", 20],
  ["droit", "Droit", 5],
  ["ecouter", "Écouter", 20],
  ["electricite", "Électricité", 10],
  ["equitation", "Équitation", 5],
  ["escamotage", "Escamotage", 10],
  ["esquive", "Esquive", "DEX/2"],
  ["evaluation", "Évaluation", 5],
  ["poing", "Armes à feu (Arme de poing)", 20],
  ["fusil", "Armes à feu (Fusil / Fusil de chasse)", 25],
  ["grimper", "Grimper", 20],
  ["histoire", "Histoire", 5],
  ["intimidation", "Intimidation", 15],
  ["lancer", "Lancer", 20],
  ["langue_mat", "Langue maternelle", "EDU", true],
  ["langue1", "Langue étrangère", 1, true],
  ["mecanique", "Mécanique", 10],
  ["medecine", "Médecine", 1],
  ["monde_naturel", "Monde naturel", 10],
  ["mythe", "Mythe de Cthulhu", 0],
  ["nager", "Nager", 20],
  ["navigation", "Navigation", 10],
  ["occultisme", "Occultisme", 5],
  ["persuasion", "Persuasion", 10],
  ["pilotage", "Pilotage", 1, true],
  ["pister", "Pister", 10],
  ["premiers_soins", "Premiers soins", 30],
  ["psychanalyse", "Psychanalyse", 1],
  ["psychologie", "Psychologie", 10],
  ["sauter", "Sauter", 20],
  ["science1", "Science", 1, true],
  ["science2", "Science", 1, true],
  ["survie", "Survie", 10, true],
  ["toc", "Trouver objet caché", 25],
];

const HISTOIRE = [
  ["description", "Description personnelle"],
  ["ideologie", "Idéologie / croyances"],
  ["personnes", "Personnes importantes"],
  ["lieux", "Lieux significatifs"],
  ["biens", "Biens précieux"],
  ["traits", "Traits"],
  ["blessures", "Blessures et cicatrices"],
  ["phobies", "Phobies et manies"],
  ["grimoires", "Ouvrages occultes, sorts et artefacts"],
  ["rencontres", "Rencontres avec des entités étranges"],
];

const ETATS = [
  ["blessure_grave", "Blessure grave"], ["mourant", "Mourant"], ["inconscient", "Inconscient"],
  ["folie_temp", "Folie temporaire"], ["folie_indef", "Folie durable"],
];

export function nouvelleFiche() {
  return {
    version: 1,
    identite: { occupation: "", age: "", sexe: "", residence: "", naissance: "", epoque: "Années 1920" },
    carac: { FOR: null, CON: null, TAI: null, DEX: null, APP: null, INT: null, POU: null, EDU: null, Chance: null },
    etat: { pv: null, pm: null, san: null, chance: null },
    competences: COMPETENCES.map(([id, nom, base, spec]) =>
      ({ id, nom, base, spec: spec ? "" : null, valeur: null, coche: false })),
    armes: [{ nom: "Mains nues", competence: "Corps à corps", degats: "1D3 + Impact", portee: "—", attaques: "1", munitions: "", panne: "" }],
    histoire: Object.fromEntries(HISTOIRE.map(([k]) => [k, ""])),
    equipement: "",
    argent: { niveau_de_vie: "", especes: "", capital: "" },
    notes: "",
  };
}

// --- Calculs ----------------------------------------------------------

const n = (v) => (v === null || v === undefined || v === "" || isNaN(+v) ? null : Math.floor(+v));
const moitie = (v) => (n(v) === null ? "" : Math.floor(n(v) / 2));
const cinquieme = (v) => (n(v) === null ? "" : Math.floor(n(v) / 5));

export function baseCompetence(c, carac) {
  if (c.base === "DEX/2") return n(carac.DEX) === null ? 0 : Math.floor(n(carac.DEX) / 2);
  if (c.base === "EDU") return n(carac.EDU) ?? 0;
  return n(c.base) ?? 0;
}
const valeurCompetence = (c, carac) => n(c.valeur) ?? baseCompetence(c, carac);

function impactCarrure(total) {
  if (total === null) return ["", ""];
  if (total <= 64) return ["−2", "−2"];
  if (total <= 84) return ["−1", "−1"];
  if (total <= 124) return ["0", "0"];
  if (total <= 164) return ["+1D4", "1"];
  if (total <= 204) return ["+1D6", "2"];
  const paliers = Math.floor((total - 205) / 80); // 205–284 : +2D6, puis +1D6 tous les 80 points
  return [`+${2 + paliers}D6`, String(3 + paliers)];
}

function mouvement(c, age) {
  const [dex, forc, tai] = [n(c.DEX), n(c.FOR), n(c.TAI)];
  if (dex === null || forc === null || tai === null) return "";
  let mov = dex < tai && forc < tai ? 7 : dex > tai && forc > tai ? 9 : 8;
  const a = n(age);
  if (a !== null && a >= 40) mov -= Math.min(5, Math.floor((a - 30) / 10));
  return mov;
}

export function calculer(d) {
  const c = d.carac;
  const mythe = valeurCompetence(d.competences.find((x) => x.id === "mythe") || { base: 0 }, c);
  const forTai = n(c.FOR) !== null && n(c.TAI) !== null ? n(c.FOR) + n(c.TAI) : null;
  const [impact, carrure] = impactCarrure(forTai);
  return {
    pvMax: n(c.CON) !== null && n(c.TAI) !== null ? Math.floor((n(c.CON) + n(c.TAI)) / 10) : "",
    pmMax: cinquieme(c.POU),
    sanDepart: n(c.POU) ?? "",
    sanMax: 99 - mythe,
    mov: mouvement(c, d.identite.age),
    impact, carrure,
  };
}

// --- Mémos de règles (V6) ----------------------------------------------
// Pour chaque partie de la fiche : les passages des fiches de règles à
// montrer (slug de la fiche, titres « ## » ; null = introduction).
export const MEMOS = {
  caracs: { titre: "Caractéristiques et jets", passages: [{ slug: "jets-et-difficulte", titres: [null, "Qui fixe"] }] },
  pv: { titre: "Points de vie et blessures", passages: [{ slug: "blessures-et-soins", titres: [null, "Blessure grave", "Tomber à 0", "Soigner"] }] },
  san: { titre: "Santé mentale", passages: [{ slug: "sante-mentale-et-folie", titres: ["Le jet de Santé", "Folie temporaire", "Folie durable"] }] },
  chance: { titre: "Chance", passages: [{ slug: "chance", titres: [] }] },
  etats: { titre: "Blessures et folie", passages: [
    { slug: "blessures-et-soins", titres: ["Blessure grave", "Tomber à 0"] },
    { slug: "sante-mentale-et-folie", titres: ["Folie temporaire", "Folie durable", "L'accès de folie"] }] },
  competences: { titre: "Jets de compétence", passages: [
    { slug: "jets-et-difficulte", titres: [null, "Dés bonus", "Forcer un jet", "Jet opposé"] },
    { slug: "experience", titres: ["La phase d'expérience"] }] },
  armes: { titre: "Combat", passages: [{ slug: "initiative-et-combat", titres: [null, "Un round", "Dégâts", "Armes à feu"] }] },
};
const aide = (cle) => `<button type="button" class="memo-btn" data-memo="${cle}" title="Rappel de règle" aria-label="Rappel de règle : ${esc(MEMOS[cle].titre)}">?</button>`;

// Valeurs d'état qui déclenchent des rappels, et suivi tenu depuis l'ouverture
// de la page (V12 : sortis de pages-fiche.js et pages-ecran.js).
export const CLES_RAPPELS = ["pv", "san", "chance"];
export const suiviRappels = (data) => ({ sanDebut: data?.etat?.san, perteSan: 0 });

// Rappels automatiques quand une valeur d'état change.
// avant / apres : valeurs de d.etat ; suivi : { sanDebut, perteSan } (depuis l'ouverture),
// mis à jour ici.
export function rappels(cle, avant, apres, d, suivi = {}) {
  const a = n(avant), b = n(apres);
  if (a === null || b === null || a === b) return [];
  if (cle === "san" && b < a) suivi.perteSan = (suivi.perteSan || 0) + a - b;
  const calc = calculer(d);
  const sortie = [];
  if (cle === "pv" && b < a) {
    const perte = a - b;
    const seuil = calc.pvMax === "" ? null : Math.ceil(calc.pvMax / 2);
    if (b === 0) sortie.push({ cle: "pv0", memo: MEMOS.pv,
      texte: "0 point de vie : le personnage tombe. Avec une blessure grave, il est mourant (jet de CON chaque round)." });
    else if (seuil !== null && perte >= seuil) sortie.push({ cle: "bg", memo: MEMOS.pv,
      texte: `Perte de ${perte} PV en une fois (moitié des PV max ou plus) : c'est une blessure grave. Jet de CON pour ne pas s'évanouir.` });
  }
  if (cle === "san" && b < a) {
    const perte = a - b;
    if (perte >= 5) sortie.push({ cle: "san5", memo: MEMOS.san,
      texte: `Perte de ${perte} SAN d'un coup : jet d'INT. Réussi, le personnage comprend trop bien… folie temporaire.` });
    const debut = n(suivi.sanDebut);
    if (debut !== null && debut > 0 && (suivi.perteSan || 0) >= Math.ceil(debut / 5)) sortie.push({ cle: "sanj", memo: MEMOS.san,
      texte: `${suivi.perteSan} SAN perdus depuis l'ouverture de la fiche (un cinquième ou plus) : si c'est la même journée de jeu, folie durable.` });
  }
  if (cle === "chance" && b < a) sortie.push({ cle: "chance", memo: MEMOS.chance,
    texte: `${a - b} point${a - b > 1 ? "s" : ""} de Chance dépensé${a - b > 1 ? "s" : ""} : la Chance ne remonte qu'à la phase d'expérience.` });
  return sortie;
}

// --- Écran du meneur (V6) ---------------------------------------------
const COMPETENCES_ECRAN = ["toc", "ecouter", "psychologie", "esquive", "bibliotheque", "discretion", "persuasion", "premiers_soins"];
const COURT = { toc: "TOC", ecouter: "Écouter", psychologie: "Psycho.", esquive: "Esquive", bibliotheque: "Biblio.",
  discretion: "Discrétion", persuasion: "Persuasion", premiers_soins: "Premiers soins" };
// Résumé d'une fiche pour l'écran du meneur.
export function resumeEcran(d) {
  const calc = calculer(d);
  const e = d.etat;
  const comp = (id) => d.competences.find((c) => c.id === id);
  return {
    sousTitre: [d.identite.occupation, n(d.identite.age) !== null ? `${n(d.identite.age)} ans` : ""].filter(Boolean).join(", "),
    jauges: [
      { cle: "pv", nom: "PV", valeur: n(e.pv), max: calc.pvMax === "" ? null : calc.pvMax, memo: "pv" },
      { cle: "pm", nom: "PM", valeur: n(e.pm), max: calc.pmMax === "" ? null : calc.pmMax },
      { cle: "san", nom: "SAN", valeur: n(e.san), max: calc.sanMax, memo: "san" },
      { cle: "chance", nom: "Chance", valeur: n(e.chance), max: null, memo: "chance" },
    ],
    etats: ETATS.map(([cle, nom]) => ({ cle, nom, actif: !!e[cle] })),
    competences: [
      ...COMPETENCES_ECRAN.map((id) => comp(id)).filter(Boolean)
        .map((c) => ({ nom: COURT[c.id] || c.nom, valeur: valeurCompetence(c, d.carac) })),
      { nom: "Mythe", valeur: valeurCompetence(comp("mythe") || { base: 0 }, d.carac) },
    ],
    derives: `Mvt ${calc.mov || "?"} · Impact ${calc.impact || "?"} · Carrure ${calc.carrure || "?"}`,
  };
}

// --- Lanceur de dés (V7) -----------------------------------------------
// Jets proposés depuis la fiche : compétences, caractéristiques, SAN, Chance
// (1D100, réussite si ≤ valeur) et dégâts des armes.
// Chaque jet : { cle, nom, categorie, expr, seuil (null = pas de seuil), favori }.
const nomCompetence = (c) => c.spec ? `${c.nom} (${c.spec})` : c.nom;

// « 1D3 + Impact » → « 1d3 + 1d4 » selon l'impact du personnage.
export function degatsEnJet(degats, impact) {
  let t = String(degats || "").replaceAll("−", "-").replace(/\s+/g, " ").trim();
  if (!t) return null;
  const imp = String(impact || "").replaceAll("−", "-").replace(/\s+/g, "");
  t = t.replace(/\s*([+-]?)\s*(impact|imp\.?|bd)(?![a-z])/gi, () =>
    !imp || imp === "0" ? "" : imp.startsWith("-") ? ` - ${imp.slice(1)}` : ` + ${imp.replace(/^\+/, "")}`);
  t = t.replace(/^\s*\+\s*/, "").toLowerCase();
  return /^[0-9d+\- ]+$/.test(t) && /d/.test(t) ? t : null;
}

export function jetsFiche(data, armesInv = []) {
  const d = completer(data);
  const calc = calculer(d);
  const jets = [];
  const ameliorees = [];
  for (const c of d.competences) {
    const v = valeurCompetence(c, d.carac);
    const j = { cle: "comp:" + c.id, nom: nomCompetence(c), categorie: "Compétences", expr: "1d100", seuil: v };
    jets.push(j);
    if (n(c.valeur) !== null && n(c.valeur) > baseCompetence(c, d.carac)) ameliorees.push(j);
  }
  jets.sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  ameliorees.sort((a, b) => b.seuil - a.seuil).slice(0, 6).forEach((j) => { j.favori = true; });
  for (const [k, nom] of CARACS) {
    if (n(d.carac[k]) !== null) jets.push({ cle: "carac:" + k, nom, categorie: "Caractéristiques", expr: "1d100", seuil: n(d.carac[k]) });
  }
  if (n(d.etat.san) !== null) jets.push({ cle: "san", nom: "Santé mentale", categorie: "État", expr: "1d100", seuil: n(d.etat.san), favori: true });
  if (n(d.etat.chance) !== null) jets.push({ cle: "chance", nom: "Chance", categorie: "État", expr: "1d100", seuil: n(d.etat.chance), favori: true });
  const armes = [...d.armes, ...armesInv];
  armes.forEach((a, i) => {
    const expr = degatsEnJet(a.degats, calc.impact);
    if (a.nom && expr) jets.push({ cle: "arme:" + i, nom: `Dégâts — ${a.nom}`, categorie: "Dégâts", expr, seuil: null, favori: i < 4 });
  });
  return jets;
}

// Seuils proposés au meneur pour une demande de jet (même clé que jetsFiche).
export function seuilsDemande() {
  return [
    ...COMPETENCES.map(([id, nom]) => ({ cle: "comp:" + id, nom, categorie: "Compétences" }))
      .filter((x, i, t) => t.findIndex((y) => y.nom === x.nom) === i)
      .sort((a, b) => a.nom.localeCompare(b.nom, "fr")),
    ...CARACS.map(([k, nom]) => ({ cle: "carac:" + k, nom, categorie: "Caractéristiques" })),
    { cle: "san", nom: "Santé mentale", categorie: "État" }, { cle: "chance", nom: "Chance", categorie: "État" },
  ];
}

// Valeur d'un seuil sur une fiche (null si inconnue). Pour Art / Science…,
// prend la meilleure spécialité.
export function valeurSeuil(data, cle) {
  const d = completer(data);
  if (cle.startsWith("comp:")) {
    const id = cle.slice(5);
    const nom = COMPETENCES.find(([x]) => x === id)?.[1];
    const lignes = d.competences.filter((c) => c.id === id || (nom && c.nom === nom));
    if (!lignes.length) return null;
    return Math.max(...lignes.map((c) => valeurCompetence(c, d.carac)));
  }
  if (cle.startsWith("carac:")) return n(d.carac[cle.slice(6)]);
  if (cle === "san" || cle === "chance") return n(d.etat[cle]);
  return null;
}

// Jet lancé depuis la fiche (V9) : cle = comp:<id> | carac:<k> | san | chance | arme:<i>.
// Renvoie { nom, expr, seuil, degats } ; pour une arme, seuil = compétence d'attaque
// (null si on ne la trouve pas) et degats = jet de dégâts.
const sansAccent = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
function competenceArme(d, texte) {
  const t = sansAccent(texte);
  if (!t) return null;
  const lignes = d.competences.map((c) => ({ c, nom: sansAccent(nomCompetence(c)) }));
  let l = lignes.find((x) => x.nom === t) || lignes.find((x) => x.nom.includes(t)) || lignes.find((x) => t.includes(x.nom));
  if (!l) {
    const id = /poing|pistolet|revolver/.test(t) ? "poing" : /fusil|carabine/.test(t) ? "fusil"
      : /corps|rapproche|mains nues|couteau|poing americain/.test(t) ? "corps" : /lancer/.test(t) ? "lancer" : null;
    l = id && lignes.find((x) => x.c.id === id);
  }
  return l ? { nom: nomCompetence(l.c), v: valeurCompetence(l.c, d.carac) } : null;
}

export function jetDepuisFiche(data, cle, armesInv = []) {
  const d = completer(data);
  if (cle.startsWith("comp:")) {
    const c = d.competences.find((x) => x.id === cle.slice(5));
    return c ? { nom: nomCompetence(c) || "Compétence", expr: "1d100", seuil: valeurCompetence(c, d.carac) } : null;
  }
  if (cle.startsWith("carac:")) {
    const k = cle.slice(6), v = n(d.carac[k]);
    return v === null ? null : { nom: NOMS_CARACS[k] || k, expr: "1d100", seuil: v };
  }
  if (cle === "san" || cle === "chance") {
    const v = n(d.etat[cle]);
    return v === null ? null : { nom: cle === "san" ? "Santé mentale" : "Chance", expr: "1d100", seuil: v };
  }
  if (cle.startsWith("arme:")) {
    const a = [...d.armes, ...armesInv][+cle.slice(5)];
    if (!a) return null;
    const comp = competenceArme(d, a.competence);
    return { nom: a.nom || "Arme", expr: "1d100", seuil: comp?.v ?? null, competence: comp?.nom,
      degats: degatsEnJet(a.degats, calculer(d).impact) };
  }
  return null;
}

// --- Affichage --------------------------------------------------------

const attrs = (path, ed) => `data-path="${path}" ${ed ? "" : "disabled"}`;
const champ = (path, val, ed, extra = "") =>
  `<input ${attrs(path, ed)} value="${esc(val ?? "")}" ${extra}>`;
const nombre = (path, val, ed, extra = "") =>
  `<input type="number" inputmode="numeric" min="0" max="999" ${attrs(path, ed)} value="${esc(val ?? "")}" ${extra}>`;
const zoneTexte = (path, val, ed, lignes = 3) =>
  `<textarea rows="${lignes}" ${attrs(path, ed)}>${esc(val ?? "")}</textarea>`;

function blocIdentite(d, ed) {
  const i = d.identite;
  const ligne = (k, label, html) => `<label class="champ-fiche">${label}${html}</label>`;
  return `
  <section class="bloc bloc-identite">
    <h2>Identité</h2>
    <div class="grille-champs">
      ${ligne("occupation", "Occupation", champ("identite.occupation", i.occupation, ed))}
      ${ligne("age", "Âge", nombre("identite.age", i.age, ed))}
      ${ligne("sexe", "Sexe", champ("identite.sexe", i.sexe, ed))}
      ${ligne("epoque", "Époque", champ("identite.epoque", i.epoque, ed))}
      ${ligne("residence", "Résidence", champ("identite.residence", i.residence, ed))}
      ${ligne("naissance", "Lieu de naissance", champ("identite.naissance", i.naissance, ed))}
    </div>
  </section>`;
}

function blocCaracs(d, ed) {
  const c = d.carac;
  const carte = (cle, nom) => `
    <div class="carac">
      <button type="button" class="carac-nom carac-info" data-carac="${cle}" aria-label="${nom} : description et jet" data-titre="${nom}">${cle === "EDU" ? "ÉDU" : cle}</button>
      ${nombre("carac." + cle, c[cle], ed, `aria-label="${nom}"`)}
      <span class="carac-div" title="Difficile (moitié) · Extrême (cinquième)"><span data-calc="demi:${cle}">${moitie(c[cle])}</span><span data-calc="cinq:${cle}">${cinquieme(c[cle])}</span></span>
    </div>`;
  return `
  <section class="bloc bloc-caracs">
    <h2>Caractéristiques ${aide("caracs")}</h2>
    <div class="caracs">${CARACS.map(([k, nom]) => carte(k, nom)).join("")}${carte("Chance", "Chance")}</div>
  </section>`;
}

function blocEtat(d, ed, jets = false) {
  const calc = calculer(d);
  const e = d.etat;
  const lance = (cle, nom) => jets && cle !== "pv" && cle !== "pm"
    ? `<span class="lancable" data-jet="${cle}" role="button" tabindex="0" title="Lancer ${nom}">${nom}</span>` : nom;
  const jauge = (cle, nom, max, memo) => `
    <div class="jauge">
      <span class="jauge-nom">${lance(cle, nom)}${memo ? " " + aide(memo) : ""}</span>
      <span class="jauge-valeurs">${nombre("etat." + cle, e[cle], ed, `aria-label="${nom} actuels"`)}
        <span class="jauge-max">/ <span data-calc="${max}">${calc[max] ?? ""}</span></span></span>
    </div>`;
  return `
  <section class="bloc bloc-etat">
    <h2>État ${aide("etats")}</h2>
    <div class="jauges">
      ${jauge("pv", "Points de vie", "pvMax", "pv")}
      ${jauge("pm", "Points de magie", "pmMax")}
      ${jauge("san", "Santé mentale", "sanMax", "san")}
      <div class="jauge"><span class="jauge-nom">${lance("chance", "Chance")} ${aide("chance")}</span>
        <span class="jauge-valeurs">${nombre("etat.chance", e.chance, ed, 'aria-label="Chance actuelle"')}</span></div>
    </div>
    <dl class="derives">
      <div><dt>SAN de départ</dt><dd data-calc="sanDepart">${calc.sanDepart}</dd></div>
      <div><dt>Mouvement</dt><dd data-calc="mov">${calc.mov}</dd></div>
      <div><dt>Impact</dt><dd data-calc="impact">${calc.impact}</dd></div>
      <div><dt>Carrure</dt><dd data-calc="carrure">${calc.carrure}</dd></div>
    </dl>
    <div class="etats">${ETATS.map(([k, nom]) => `
      <label class="case"><input type="checkbox" ${attrs("etat." + k, ed)} ${e[k] ? "checked" : ""}> ${nom}</label>`).join("")}
    </div>
  </section>`;
}

function blocCompetences(d, ed, jets = false) {
  const ligne = (c, i) => {
    const v = valeurCompetence(c, d.carac);
    const perso = !COMPETENCES.some(([id]) => id === c.id);
    return `
    <li class="competence ${n(c.valeur) !== null && n(c.valeur) > baseCompetence(c, d.carac) ? "amelioree" : ""}">
      <input type="checkbox" class="coche" title="Cochée pour la phase d'expérience" aria-label="Cocher ${esc(c.nom)}" ${attrs(`competences.${i}.coche`, ed)} ${c.coche ? "checked" : ""}>
      <span class="competence-nom" ${jets && c.nom ? `data-jet="comp:${esc(c.id)}" role="button" tabindex="0" title="Lancer ${esc(c.nom)}"` : ""}>
        ${perso && ed ? champ(`competences.${i}.nom`, c.nom, ed, 'class="nom-perso" placeholder="Nom de la compétence"') : esc(c.nom)}
        ${c.spec !== null ? champ(`competences.${i}.spec`, c.spec, ed, 'class="spec" placeholder="spécialité"') : ""}
        <small class="base">(<span data-calc="base:${i}">${baseCompetence(c, d.carac)}</span>%)</small>
      </span>
      ${nombre(`competences.${i}.valeur`, c.valeur, ed, `class="valeur" placeholder="${baseCompetence(c, d.carac)}" aria-label="Valeur ${esc(c.nom)}"`)}
      <span class="competence-div" title="Normale ${v} · Difficile ${Math.floor(v / 2)} · Extrême ${Math.floor(v / 5)}"><span data-calc="cdemi:${i}">${Math.floor(v / 2)}</span><span data-calc="ccinq:${i}">${Math.floor(v / 5)}</span></span>
      ${perso && ed ? `<button type="button" class="petit retirer-ligne" data-retirer-competence="${i}" aria-label="Retirer">✕</button>` : ""}
    </li>`;
  };
  const ordre = d.competences.map((c, i) => [c, i])
    .sort((a, b) => a[0].nom.localeCompare(b[0].nom, "fr"));
  return `
  <section class="bloc bloc-competences">
    <h2>Compétences ${aide("competences")}</h2>
    <p class="aide">Indique la valeur totale de chaque compétence. Vide = valeur de base. ☐ = cochée en cours de partie (phase d'expérience).</p>
    <ul class="competences">${ordre.map(([c, i]) => ligne(c, i)).join("")}</ul>
    ${ed ? `<button type="button" class="secondaire" id="ajout-competence">+ Ajouter une compétence</button>` : ""}
  </section>`;
}

function blocArmes(d, ed, armesInv = [], jets = false) {
  const de = (i) => jets ? `<td class="cellule-jet"><button type="button" class="de-ligne" data-jet="arme:${i}" title="Lancer l'attaque puis les dégâts" aria-label="Lancer cette arme">🎲</button></td>` : "";
  const cols = [["nom", "Arme"], ["competence", "Compétence"], ["degats", "Dégâts"], ["portee", "Portée"],
    ["attaques", "Att./round"], ["munitions", "Munitions"], ["panne", "Panne"]];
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
      <button type="button" class="secondaire petit" id="ajout-ligne-arme" title="Ligne saisie à la main, hors inventaire (ex. mains nues)">+ Ligne manuelle</button>
    </div>` : ""}
    ${armesInv.length ? `<p class="aide">Les armes marquées « inventaire » se gèrent dans la section Équipement.</p>` : ""}
  </section>`;
}

function blocHistoire(d, ed) {
  return `
  <section class="bloc bloc-histoire">
    <h2>Histoire</h2>
    <div class="grille-histoire">${HISTOIRE.map(([k, nom]) => `
      <label class="champ-fiche">${nom}${zoneTexte("histoire." + k, d.histoire[k], ed, k === "description" ? 4 : 2)}</label>`).join("")}
    </div>
  </section>`;
}

export const NIVEAUX_DE_VIE = ["Sans le sou", "Pauvre", "Modeste", "Aisé", "Riche", "Très riche"];

function blocInventaire(d, ed, inventaireHtml) {
  const a = d.argent;
  const niveaux = NIVEAUX_DE_VIE.includes(a.niveau_de_vie) || !a.niveau_de_vie
    ? NIVEAUX_DE_VIE : [a.niveau_de_vie, ...NIVEAUX_DE_VIE];
  return `
  <section class="bloc bloc-inventaire">
    <h2>Équipement et possessions</h2>
    ${inventaireHtml ?? ""}
    <label class="champ-fiche">Autres notes d'équipement ${zoneTexte("equipement", d.equipement, ed, 3)}</label>
    <h3>Argent et biens</h3>
    <div class="grille-champs">
      <label class="champ-fiche">Niveau de vie
        <select ${attrs("argent.niveau_de_vie", ed)}>
          <option value="">—</option>
          ${niveaux.map((nv) => `<option ${nv === a.niveau_de_vie ? "selected" : ""}>${esc(nv)}</option>`).join("")}
        </select></label>
      <label class="champ-fiche">Argent sur soi ${champ("argent.especes", a.especes, ed, 'placeholder="ex. une vingtaine de dollars"')}</label>
      <label class="champ-fiche">Biens et capital ${champ("argent.capital", a.capital, ed, 'placeholder="ex. maison à Arkham, compte en banque"')}</label>
    </div>
  </section>`;
}

function blocNotes(d, ed) {
  return `
  <section class="bloc bloc-notes">
    <h2>Notes</h2>
    ${zoneTexte("notes", d.notes, ed, 5)}
  </section>`;
}

// Fusionne une fiche enregistrée avec le modèle par défaut (champs ajoutés plus tard).
export function completer(data) {
  const base = nouvelleFiche();
  const d = { ...base, ...(data || {}) };
  for (const k of ["identite", "carac", "etat", "histoire", "argent"]) d[k] = { ...base[k], ...(data?.[k] || {}) };
  if (!Array.isArray(d.competences)) d.competences = base.competences;
  if (!Array.isArray(d.armes)) d.armes = base.armes;
  return d;
}

// extra : { inventaireHtml, armesInventaire } fournis par la page fiche.
// Ordre : identité, caractéristiques et état côte à côte ; compétences sur
// deux colonnes ; armes et équipement ; enfin histoire et notes.
// extra.jets : rendre les compétences, SAN, Chance et armes cliquables pour lancer (V9).
export function afficher(d, ed, extra = {}) {
  const jets = !!extra.jets;
  return `
  <div class="fiche-cthulhu">
    <div class="fiche-haut">
      ${blocIdentite(d, ed)}
      ${blocCaracs(d, ed)}
      ${blocEtat(d, ed, jets)}
    </div>
    ${blocCompetences(d, ed, jets)}
    ${blocArmes(d, ed, extra.armesInventaire, jets)}
    ${blocInventaire(d, ed, extra.inventaireHtml)}
    ${blocHistoire(d, ed)}
    ${blocNotes(d, ed)}
  </div>`;
}

// Met à jour les nombres calculés sans tout réafficher (pendant la saisie).
export function rafraichirCalculs(racine, d) {
  const calc = calculer(d);
  racine.querySelectorAll("[data-calc]").forEach((el) => {
    const [type, cle] = el.dataset.calc.split(":");
    let v;
    if (type === "demi") v = moitie(d.carac[cle]);
    else if (type === "cinq") v = cinquieme(d.carac[cle]);
    else if (type === "base") v = baseCompetence(d.competences[cle], d.carac);
    else if (type === "cdemi") v = Math.floor(valeurCompetence(d.competences[cle], d.carac) / 2);
    else if (type === "ccinq") v = Math.floor(valeurCompetence(d.competences[cle], d.carac) / 5);
    else v = calc[type];
    el.textContent = v ?? "";
  });
  racine.querySelectorAll("input.valeur").forEach((inp) => {
    const i = inp.dataset.path.split(".")[1];
    inp.placeholder = baseCompetence(d.competences[i], d.carac);
  });
}

// Actions propres à ce système (ajout / retrait de lignes).
export function brancherActions(racine, d, reafficher) {
  racine.querySelector("#ajout-competence")?.addEventListener("click", () => {
    d.competences.push({ id: "perso_" + Date.now(), nom: "", base: 1, spec: null, valeur: null, coche: false });
    reafficher();
  });
  racine.querySelector("#ajout-ligne-arme")?.addEventListener("click", () => {
    d.armes.push({ nom: "", competence: "", degats: "", portee: "", attaques: "1", munitions: "", panne: "" });
    reafficher();
  });
  racine.querySelectorAll("[data-retirer-competence]").forEach((b) => b.addEventListener("click", () => {
    d.competences.splice(+b.dataset.retirerCompetence, 1); reafficher();
  }));
  racine.querySelectorAll("[data-retirer-arme]").forEach((b) => b.addEventListener("click", () => {
    d.armes.splice(+b.dataset.retirerArme, 1); reafficher();
  }));
}

// --- Création par IA (V5) ----------------------------------------------
// L'IA ne fait que proposer : tout est vérifié et corrigé ici avant affichage.

const PLAGES = {
  FOR: [15, 90], CON: [15, 90], DEX: [15, 90], APP: [15, 90], POU: [15, 90], Chance: [15, 90],
  TAI: [40, 90], INT: [40, 90], EDU: [40, 90],
};
const CLES_HISTOIRE = ["description", "ideologie", "personnes", "lieux", "biens", "traits"];
const texteCourt = (v, max) => String(v ?? "").replace(/\s+\n/g, "\n").trim().slice(0, max);

// --- Création par l'IA (V5, V6) -------------------------------------------
// Consignes envoyées à la fonction serveur « generer-fiche » (V12 : sorties de
// supabase/functions/generer-fiche pour que chaque système ait les siennes).
export const EXEMPLE_IA = "ex. Professeur d'archéologie de 55 ans à Arkham, sceptique, ancien militaire, un peu alcoolique";
export const EXEMPLE_IA_PNJ = "ex. Petit port de pêche du Massachusetts en 1925 : un culte local, le maire complice, une vieille église et le phare abandonné.";

export const CONSIGNES_IA = `Tu crées des personnages (investigateurs) pour le jeu de rôle L'Appel de Cthulhu, 7e édition, années 1920 sauf indication contraire.
Réponds UNIQUEMENT avec un objet JSON valide, sans texte autour, de cette forme :
{
  "nom": "Prénom Nom",
  "identite": { "occupation": "", "age": 35, "sexe": "", "residence": "", "naissance": "" },
  "carac": { "FOR": 50, "CON": 50, "TAI": 50, "DEX": 50, "APP": 50, "INT": 50, "POU": 50, "EDU": 50, "Chance": 50 },
  "competences": [ { "id": "bibliotheque", "valeur": 60, "spec": "" } ],
  "objets": [ { "numero": 1, "quantite": 1 } ],
  "argent": { "niveau_de_vie": "Modeste", "especes": "", "capital": "" },
  "histoire": { "description": "", "ideologie": "", "personnes": "", "lieux": "", "biens": "", "traits": "" }
}
Règles de création à respecter :
- FOR, CON, DEX, APP, POU et Chance entre 15 et 90 ; TAI, INT et EDU entre 40 et 90 ; plutôt des multiples de 5.
- Compétences : utilise uniquement les identifiants de la liste fournie. Ne donne que les compétences améliorées (au-dessus de la base), entre 8 et 14 compétences, aucune au-delà de 80.
- Points à répartir : environ EDU × 4 pour les compétences de l'occupation, plus INT × 2 pour les autres.
- "Mythe de Cthulhu" reste à 0. "Crédit" cohérent avec l'occupation.
- "spec" seulement pour les compétences qui demandent une spécialité (ex. Science : Chimie).
- Objets : uniquement des numéros de la liste du catalogue fournie, 3 à 8 objets utiles et cohérents.
- niveau_de_vie parmi : Sans le sou, Pauvre, Modeste, Aisé, Riche, Très riche.
- Textes en français, courts (2 à 4 phrases pour la description, une phrase pour les autres).`;

// Mode « pnj » (V6) : PNJ et lieux d'un scénario, relus avant import.
export const CONSIGNES_IA_PNJ = `Tu aides le meneur d'une partie de L'Appel de Cthulhu (7e édition, années 1920 sauf indication contraire) à préparer un scénario.
Propose des PNJ (personnages non joueurs) et des lieux à partir de sa demande.
Réponds UNIQUEMENT avec un objet JSON valide, sans texte autour, de cette forme :
{
  "cartes": [
    { "type": "lieu", "nom": "", "sous_titre": "ville ou adresse", "statut": "À explorer", "description": "", "secret": "" },
    { "type": "pnj", "nom": "", "sous_titre": "rôle ou profession", "statut": "Vivant", "lieu": "nom d'un lieu", "description": "", "secret": "" }
  ]
}
Règles :
- 3 à 12 fiches au total, sauf si la demande précise un nombre (15 au plus).
- "description" : ce que les investigateurs peuvent apprendre ou voir, 1 à 3 phrases, sans rien dévoiler du mystère.
- "secret" : ce que seul le meneur doit savoir (motivations, liens avec le mythe, indices), 1 à 3 phrases.
- "lieu" d'un PNJ : le nom exact d'un lieu de ta liste ou d'un lieu déjà présent dans la campagne, sinon laisse vide.
- Ne recrée pas une fiche déjà présente dans la campagne.
- Noms et textes en français, cohérents avec l'époque.`;

// Exemple affiché sur la page d'import des PNJ et lieux.
export const EXEMPLE_IMPORT_PNJ = `# Lieu : Bibliothèque Orne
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

// Parties de l'aperçu d'une fiche proposée par l'IA : meta (sous le nom),
// haut (avant l'équipement), bas (après).
export function apercuIA(d) {
  const comps = d.competences.filter((x) => x.valeur != null).sort((a, b) => b.valeur - a.valeur);
  const carac = ["FOR", "CON", "TAI", "DEX", "APP", "INT", "POU", "EDU", "Chance"];
  return {
    meta: `<p class="meta"><span>${esc(d.identite.occupation || "Occupation ?")}</span><span>${esc(d.identite.age)} ans</span>
        ${d.identite.residence ? `<span>${esc(d.identite.residence)}</span>` : ""}</p>`,
    haut: `<h3>Caractéristiques</h3>
      <div class="caracs-ia">${carac.map((k) => `<span><small>${k === "EDU" ? "ÉDU" : k}</small>${esc(d.carac[k])}</span>`).join("")}</div>
      <p class="discret">PV ${esc(d.etat.pv)} · PM ${esc(d.etat.pm)} · SAN ${esc(d.etat.san)}</p>
      <h3>Compétences améliorées (${comps.length})</h3>
      <ul class="liste-ia">${comps.map((x) => `<li>${esc(x.nom)}${x.spec ? ` (${esc(x.spec)})` : ""} <strong>${esc(x.valeur)} %</strong></li>`).join("")}</ul>`,
    bas: `${d.argent.niveau_de_vie ? `<p>Niveau de vie : ${esc(d.argent.niveau_de_vie)}</p>` : ""}
      ${d.histoire.description ? `<h3>Description</h3><p>${esc(d.histoire.description)}</p>` : ""}
      ${["ideologie", "traits", "personnes"].filter((k) => d.histoire[k]).map((k) =>
        `<p><small class="discret">${{ ideologie: "Idéologie", traits: "Traits", personnes: "Personnes importantes" }[k]} :</small> ${esc(d.histoire[k])}</p>`).join("")}`,
  };
}

// Liste envoyée à l'IA : compétences (identifiant, nom, base) et catalogue numéroté.
export function contexteIA(catalogue) {
  const comp = COMPETENCES.map(([id, nom, base, spec]) =>
    `${id} : ${nom}${spec ? " (avec spécialité)" : ""}, base ${base === "DEX/2" ? "DEX/2" : base === "EDU" ? "EDU" : base + " %"}`);
  const cat = catalogue.map((o, i) => `${i + 1}. ${o.name} (${o.category || "Divers"})`);
  return `Compétences disponibles (identifiant : nom, base) :\n${comp.join("\n")}\n\nCatalogue d'objets (numéro. nom) :\n${cat.join("\n")}`;
}

// Transforme la proposition de l'IA en fiche valide.
// Renvoie { nom, data, objets: [{ item, quantite }], corrections: [], avertissements: [] }.
export function depuisIA(p, catalogue) {
  const corrections = [];
  const avertissements = [];
  if (!p || typeof p !== "object") throw new Error("Proposition vide.");
  const d = nouvelleFiche();

  // Identité
  const i = p.identite || {};
  d.identite.occupation = texteCourt(i.occupation, 80);
  d.identite.sexe = texteCourt(i.sexe, 30);
  d.identite.residence = texteCourt(i.residence, 80);
  d.identite.naissance = texteCourt(i.naissance, 80);
  let age = n(i.age);
  if (age === null) { age = 30; corrections.push("Âge absent : 30 ans par défaut."); }
  else if (age < 15 || age > 90) { const a = Math.min(90, Math.max(15, age)); corrections.push(`Âge ramené de ${age} à ${a} ans.`); age = a; }
  d.identite.age = age;

  // Caractéristiques
  for (const [cle, [mini, maxi]] of Object.entries(PLAGES)) {
    const v = n(p.carac?.[cle]);
    const nomC = cle === "EDU" ? "ÉDU" : cle;
    if (v === null) { d.carac[cle] = 50; corrections.push(`${nomC} absente : 50 par défaut.`); continue; }
    const c = Math.min(maxi, Math.max(mini, v));
    if (c !== v) corrections.push(`${nomC} ramenée de ${v} à ${c} (création : ${mini} à ${maxi}).`);
    d.carac[cle] = c;
  }

  // Compétences
  const parId = new Map(d.competences.map((c) => [c.id, c]));
  const inconnues = [];
  for (const x of Array.isArray(p.competences) ? p.competences : []) {
    const c = parId.get(String(x?.id || ""));
    if (!c) { if (x?.id) inconnues.push(String(x.id).slice(0, 30)); continue; }
    let v = n(x.valeur);
    if (v === null) continue;
    const base = baseCompetence(c, d.carac);
    if (c.id === "mythe" && v !== 0) { corrections.push(`Mythe de Cthulhu remis à 0 (proposé : ${v}).`); v = 0; }
    if (v > 90) { corrections.push(`${c.nom} ramenée de ${v} à 90 %.`); v = 90; }
    if (v < base) { corrections.push(`${c.nom} remontée à sa base (${base} %).`); v = base; }
    c.valeur = v > base || c.id === "credit" ? v : null;
    if (c.spec !== null && x.spec) c.spec = texteCourt(x.spec, 40);
  }
  if (inconnues.length) corrections.push(`Compétences inconnues ignorées : ${inconnues.join(", ")}.`);

  // Points dépensés comparés au budget habituel (EDU × 4 + INT × 2).
  const depense = d.competences.reduce((t, c) => t + (n(c.valeur) === null ? 0 : Math.max(0, n(c.valeur) - baseCompetence(c, d.carac))), 0);
  const budget = d.carac.EDU * 4 + d.carac.INT * 2;
  if (depense > budget * 1.1) avertissements.push(`L'IA a réparti ${depense} points de compétence pour un budget habituel d'environ ${budget} (ÉDU × 4 + INT × 2). À ajuster si tu veux coller aux règles.`);

  // État de départ
  const calc = calculer(d);
  d.etat.pv = calc.pvMax === "" ? null : calc.pvMax;
  d.etat.pm = calc.pmMax === "" ? null : calc.pmMax;
  d.etat.san = d.carac.POU;
  d.etat.chance = d.carac.Chance;

  // Argent et histoire
  const a = p.argent || {};
  d.argent.niveau_de_vie = NIVEAUX_DE_VIE.includes(a.niveau_de_vie) ? a.niveau_de_vie : "";
  if (a.niveau_de_vie && !d.argent.niveau_de_vie) corrections.push(`Niveau de vie « ${texteCourt(a.niveau_de_vie, 30)} » inconnu : laissé vide.`);
  d.argent.especes = texteCourt(a.especes, 100);
  d.argent.capital = texteCourt(a.capital, 200);
  for (const k of CLES_HISTOIRE) d.histoire[k] = texteCourt(p.histoire?.[k], k === "description" ? 1500 : 500);

  // Objets : uniquement des numéros du catalogue envoyé.
  const objets = [];
  const vus = new Set();
  let ignores = 0;
  for (const o of Array.isArray(p.objets) ? p.objets.slice(0, 20) : []) {
    const num = n(o?.numero);
    const item = num !== null && num >= 1 ? catalogue.at(num - 1) : undefined;
    if (!item || vus.has(item.id)) { ignores++; continue; }
    vus.add(item.id);
    objets.push({ item, quantite: Math.min(10, Math.max(1, n(o.quantite) ?? 1)) });
  }
  if (ignores) corrections.push(`${ignores} objet${ignores > 1 ? "s" : ""} hors catalogue ou en double ignoré${ignores > 1 ? "s" : ""}.`);

  let nom = texteCourt(p.nom, 100);
  if (!nom) { nom = "Investigateur sans nom"; corrections.push("Nom absent : à renseigner."); }
  return { nom, data: d, objets, corrections, avertissements };
}

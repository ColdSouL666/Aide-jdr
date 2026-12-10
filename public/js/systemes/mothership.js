// Système de jeu : Mothership (V11), fiche et PNJ en V13 selon le livre de
// Chris, le « Mothership Instruction Manual » (2018) : 4 caractéristiques,
// 4 sauvegardes (dont Armure), Santé max = 2 × Force, Stress et Résolution,
// jets en d% de 0 à 99 (double = critique), panique en 2d10, dégâts en d10.
// Les tables du livre (panique, réveil…) ne sont pas recopiées.
// Voir systemes/index.js pour la liste de ce qu'un module peut fournir.
import { esc } from "../ui.js";
import { niveauReussite } from "./mothership-profil-pnj.js";

// Profils des PNJ et mercenaires (Combat, Instinct, Coups, Loyauté).
export * as profilPnj from "./mothership-profil-pnj.js";
export { niveauReussite };

export const MOTS = { personnage: "Personnage", personnages: "personnages" };

// Lanceur de dés : d% du livre (0 à 99), avantage, désavantage, panique.
export const DES = { jetParDefaut: "1d100 - 1", prereglages: [
  { t: "d% (0–99)", s: "1d100 - 1, réussi si ≤ valeur", expr: "1d100 - 1", raison: "Jet", mode: "le" },
  { t: "d% [+]", s: "avantage : le meilleur de deux", expr: "2d100kl1 - 1", raison: "Jet avec avantage", mode: "le" },
  { t: "d% [−]", s: "désavantage : le pire de deux", expr: "2d100kh1 - 1", raison: "Jet avec désavantage", mode: "le" },
  { t: "Panique", s: "2d10, réussi si plus grand que le Stress", expr: "2d10", raison: "Jet de panique", mode: "ge" },
] };

// Catalogue : étiquettes proposées (libres), pas de période, champs d'une arme.
export const CATALOGUE = {
  etiquettes: ["Armes", "Armes lourdes", "Armures", "Équipement", "Médical", "Outils", "Véhicules", "Divers"],
  etiquetteParDefaut: "Équipement",
  periodes: [],
  etiquettesArmes: ["Armes", "Armes lourdes"],
  champsArme: [
    ["competence", "Compétence"], ["degats", "Dégâts"], ["portee", "Portée"],
    ["munitions", "Munitions"], ["special", "Spécial"],
  ],
  exemplePrix: "ex. 1 200 cr",
};

// --- Caractéristiques, sauvegardes, compétences ---------------------------
// Règles du « Mothership Instruction Manual » (2018) : 4 caractéristiques
// (6d10 chacune), 4 sauvegardes données par la classe, Santé max = 2 × Force,
// Stress (départ 2), Résolution (départ 0, 5 au plus).

export const STATS = [["FOR", "Force"], ["VIT", "Vitesse"], ["INT", "Intellect"], ["COM", "Combat"]];
export const SAUVEGARDES = [["SAN", "Santé mentale"], ["PEU", "Peur"], ["COR", "Corps"], ["ARM", "Armure"]];
export const NOMS_CARACS = Object.fromEntries([...STATS, ...SAUVEGARDES]);

export const DESCRIPTIONS_CARACS = {
  FOR: ["Puissance physique : soulever, pousser, frapper fort.", "Santé maximum = 2 × Force. Lutte : Force contre Force."],
  VIT: ["Rapidité d'action et de réaction sous pression.", "Jet de Vitesse au début de chaque round : réussi, on agit avant les ennemis."],
  INT: ["Connaissances et expérience.", "Réparer, pirater, soigner, comprendre ce qu'on voit."],
  COM: ["Aptitude au combat.", "Attaquer : jet de Combat (+ Armes à feu ou Combat rapproché) contre la sauvegarde d'Armure de la cible."],
  SAN: ["Expliquer l'inexplicable, garder la logique face au chaos, repérer les illusions.", "Sauvegarde ratée : du Stress. Raté critique : jet de panique."],
  PEU: ["Encaisser le choc, la surprise, la solitude, toute vague d'émotion.", "Sauvegarde ratée : du Stress. Surprise : Peur ratée = pas d'action ce round."],
  COR: ["Réflexes, faim, maladies, infections.", "À 0 de Santé : jet de Corps, raté = mort. Repos : guérit de l'écart avec le jet."],
  ARM: ["Résister aux dégâts en combat : balles, griffes, crocs…", "S'oppose au jet de Combat de l'attaquant. À couvert : avantage contre les tirs."],
};

export const NIVEAUX = { forme: ["Formé", 10], expert: ["Expert", 15], maitre: ["Maître", 20] };

// [id, nom, niveau, caractéristique par défaut, compétence qui y donne accès]
export const COMPETENCES = [
  ["linguistique", "Linguistique", "forme", "INT"], ["biologie", "Biologie", "forme", "INT"],
  ["premiers_soins", "Premiers soins", "forme", "INT"], ["hydroponie", "Hydroponie", "forme", "INT"],
  ["geologie", "Géologie", "forme", "INT"], ["gravite_zero", "Gravité zéro", "forme", "VIT"],
  ["recuperation", "Récupération", "forme", "INT"], ["machinerie_lourde", "Machinerie lourde", "forme", "FOR"],
  ["informatique", "Informatique", "forme", "INT"], ["reparation", "Réparation mécanique", "forme", "INT"],
  ["conduite", "Conduite", "forme", "VIT"], ["pilotage", "Pilotage", "forme", "VIT"],
  ["mathematiques", "Mathématiques", "forme", "INT"], ["art", "Art", "forme", "INT"],
  ["archeologie", "Archéologie", "forme", "INT"], ["theologie", "Théologie", "forme", "INT"],
  ["entrainement_militaire", "Entraînement militaire", "forme", "COM"], ["debrouille", "Débrouille des confins", "forme", "INT"],
  ["athletisme", "Athlétisme", "forme", "FOR"], ["chimie", "Chimie", "forme", "INT"],
  ["psychologie", "Psychologie", "expert", "INT", "linguistique"], ["genetique", "Génétique", "expert", "INT", "biologie"],
  ["pathologie", "Pathologie", "expert", "INT", "premiers_soins"], ["botanique", "Botanique", "expert", "INT", "hydroponie"],
  ["planetologie", "Planétologie", "expert", "INT", "geologie"], ["minage", "Minage d'astéroïdes", "expert", "FOR", "gravite_zero"],
  ["bricolage", "Bricolage de fortune", "expert", "INT", "recuperation"], ["ingenierie", "Ingénierie", "expert", "INT", "machinerie_lourde"],
  ["piratage", "Piratage", "expert", "INT", "informatique"], ["specialisation_vehicule", "Spécialisation : véhicule", "expert", "VIT", "reparation"],
  ["astrogation", "Astrogation", "expert", "INT", "pilotage"], ["physique", "Physique", "expert", "INT", "mathematiques"],
  ["mysticisme", "Mysticisme", "expert", "INT", "archeologie"], ["tactique", "Tactique", "expert", "INT", "theologie"],
  ["artillerie", "Artillerie de bord", "expert", "COM", "entrainement_militaire"], ["armes_feu", "Armes à feu", "expert", "COM", "debrouille"],
  ["corps_a_corps", "Combat rapproché", "expert", "COM", "athletisme"], ["explosifs", "Explosifs", "expert", "INT", "chimie"],
  ["sophontologie", "Sophontologie", "maitre", "INT", "psychologie"], ["xenobiologie", "Xénobiologie", "maitre", "INT", "genetique"],
  ["chirurgie", "Chirurgie", "maitre", "INT", "pathologie"], ["cybernetique", "Cybernétique", "maitre", "INT", "bricolage"],
  ["robotique", "Robotique", "maitre", "INT", "ingenierie"], ["ia", "Intelligence artificielle", "maitre", "INT", "piratage"],
  ["commandement", "Commandement", "maitre", "INT", "specialisation_vehicule"], ["hyperespace", "Hyperespace", "maitre", "INT", "astrogation"],
  ["xenoesoterisme", "Xéno-ésotérisme", "maitre", "INT", "mysticisme"], ["specialisation_arme", "Spécialisation : arme", "maitre", "COM", "armes_feu"],
];

// Classes : sauvegardes de départ et règle de Stress et de panique (résumées).
export const CLASSES = {
  Routier: { sauvegardes: { SAN: 30, PEU: 35, COR: 30, ARM: 35 }, bonus: "+5 Force et +5 Vitesse",
    regle: "Une fois par séance, peut relancer un jet sur la table des effets de panique." },
  "Androïde": { sauvegardes: { SAN: 20, PEU: 85, COR: 40, ARM: 25 }, bonus: "+5",
    regle: "Les sauvegardes de Peur faites en présence d'un androïde ont un désavantage." },
  Scientifique: { sauvegardes: { SAN: 40, PEU: 25, COR: 25, ARM: 30 }, bonus: "+10",
    regle: "Quand il rate une sauvegarde de Santé mentale, chaque allié proche gagne 1 Stress." },
  Marine: { sauvegardes: { SAN: 25, PEU: 30, COR: 35, ARM: 40 }, bonus: "+5 / +5 quand un marine allié est proche",
    regle: "Quand il panique, chaque allié proche fait une sauvegarde de Peur." },
};

export function nouvelleFiche() {
  return {
    version: 2,
    identite: { classe: "", niveau: 0, rang: "", pronoms: "", bibelot: "", ecusson: "" },
    stats: { FOR: null, VIT: null, INT: null, COM: null },
    sauvegardes: { SAN: null, PEU: null, COR: null, ARM: null },
    etat: { sante: null, santeMax: null, stress: 2, resolution: 0, panique: false },
    competences: [],
    armes: [{ nom: "Mains nues", competence: "Combat rapproché", degats: "", portee: "Contact", munitions: "", special: "" }],
    conditions: "",
    equipement: "",
    credits: "",
    xp: "",
    notes: "",
  };
}

export function completer(data) {
  const base = nouvelleFiche();
  const d = { ...base, ...(data || {}) };
  for (const k of ["identite", "stats", "sauvegardes", "etat"]) d[k] = { ...base[k], ...(data?.[k] || {}) };
  if (!Array.isArray(d.competences)) d.competences = [];
  if (!Array.isArray(d.armes)) d.armes = base.armes;
  return d;
}

// --- Calculs ----------------------------------------------------------

const n = (v) => (v === null || v === undefined || v === "" || isNaN(+v) ? null : Math.floor(+v));
const bonus = (c) => NIVEAUX[c.niveau]?.[1] ?? 0;
const valeurCarac = (d, k) => n(d.stats[k] ?? d.sauvegardes[k]);
const nomCompetence = (c) => c.nom || COMPETENCES.find(([id]) => id === c.id)?.[1] || "Compétence";
const totalCompetence = (d, c) => { const v = valeurCarac(d, c.carac); return v === null ? null : v + bonus(c); };
export const santeMaxCalculee = (d) => (n(d.stats.FOR) === null ? null : 2 * n(d.stats.FOR));
const santeMax = (d) => n(d.etat.santeMax) ?? santeMaxCalculee(d);

// --- Rappels (pas de fiche de règles Mothership : texte seul) ------------
export const CLES_RAPPELS = ["sante", "stress"];
export const suiviRappels = () => ({});

export function rappels(cle, avant, apres, d) {
  const a = n(avant), b = n(apres);
  if (a === null || b === null || a === b) return [];
  const sortie = [];
  const max = santeMax(d);
  if (cle === "sante" && b < a && max && a - b > max / 2)
    sortie.push({ cle: "moitie", texte: `${a - b} de Santé perdus d'un coup (plus de la moitié du maximum) : jet de panique.` });
  if (cle === "sante" && b === 0 && a > 0)
    sortie.push({ cle: "sante0", texte: "Santé à 0 : sauvegarde de Corps. Ratée, le personnage meurt. Réussie, il s'évanouit (le meneur tire en secret quand il se réveille)." });
  return sortie;
}

// --- Écran du meneur --------------------------------------------------------
export function resumeEcran(d) {
  const e = d.etat;
  return {
    sousTitre: [d.identite.classe, d.identite.rang, n(d.identite.niveau) ? `niveau ${n(d.identite.niveau)}` : ""].filter(Boolean).join(", "),
    jauges: [
      { cle: "sante", nom: "Santé", valeur: n(e.sante), max: santeMax(d) },
      { cle: "stress", nom: "Stress", valeur: n(e.stress), max: null },
      { cle: "resolution", nom: "Résolution", valeur: n(e.resolution), max: 5 },
    ],
    etats: [{ cle: "panique", nom: "En panique", actif: !!e.panique }],
    competences: [...STATS, ...SAUVEGARDES].map(([k, nom]) => ({ nom, valeur: valeurCarac(d, k) ?? "?" })),
    derives: [CLASSES[d.identite.classe]?.regle, d.competences.length ? `${d.competences.length} compétence${d.competences.length > 1 ? "s" : ""}` : ""].filter(Boolean).join(" · "),
  };
}

// --- Jets depuis la fiche ---------------------------------------------------
// d% du livre (0 à 99) : « 1d100 - 1 », réussi si ≤ valeur. Avantage : le
// meilleur (le plus bas) de deux ; désavantage : le pire.
export const D100 = "1d100 - 1", D100_AV = "2d100kl1 - 1", D100_DESAV = "2d100kh1 - 1";
// Comment afficher l'écriture d'un jet dans l'encart (jets-fiche.js).
export const libelleJet = (expr) => ({ [D100]: "d% (0–99)", [D100_AV]: "d% [+] (meilleur de deux)", [D100_DESAV]: "d% [−] (pire de deux)" })[expr] || null;
export const ASTUCE_JETS = "🎲 Clique sur une caractéristique ou une sauvegarde pour lancer (avec avantage ou désavantage si besoin), sur une compétence pour lancer caractéristique + bonus, sur 🎲 devant une arme, ou sur « Jet de panique ».";
export const AIDE_PALIERS = "d% de 0 à 99 : réussite si le résultat est inférieur ou égal à la valeur. Un double (00, 11… 99) est un critique ; 00 réussit toujours, 99 rate toujours.";
export function paliersJet(v) {
  return [
    { libelle: "🎲 Normal", suffixe: "", seuil: v },
    { libelle: "Avantage [+]", suffixe: " [+]", seuil: v, expr: D100_AV },
    { libelle: "Désavantage [−]", suffixe: " [−]", seuil: v, expr: D100_DESAV },
  ];
}

const sansAccent = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
const ARMES_COMP = ["corps_a_corps", "armes_feu", "specialisation_arme", "entrainement_militaire"];
function competenceArme(d, texte) {
  const t = sansAccent(texte);
  const id = /corps|rapproche|contact|melee|mains nues|couteau|lame|matraque|machette|vibechete|pied-de-biche/.test(t) ? "corps_a_corps"
    : /feu|tir|fusil|pistolet|revolver|mitraillette|arme|laser|clou|grenade/.test(t) ? "armes_feu" : null;
  if (!id) return null;
  const pris = d.competences.filter((c) => c.id === id || (c.id === "specialisation_arme" && t && sansAccent(c.nom || "").includes(t)));
  return pris.sort((a, b) => bonus(b) - bonus(a))[0] || null;
}
export function degatsEnJet(degats) {
  const t = String(degats || "").replaceAll("−", "-").toLowerCase().replace(/\*|\[[+-]\]|dgt|dmg|dégâts|degats/g, "").replace(/\s+/g, " ").trim();
  return /^[0-9d+\- ]+$/.test(t) && /\d*d\d+/.test(t) ? t.replace(/(^|[^0-9])d/g, "$11d") : null;
}

const SAUVE = new Set(SAUVEGARDES.map(([k]) => k));
function jetPanique(d) {
  const s = n(d.etat.stress);
  if (s === null) return null;
  const mod = s - (n(d.etat.resolution) || 0);
  return { nom: "Jet de panique", expr: "2d10", seuil: s + 1, mode: "ge",
    apresReussite: "Pas de panique : −1 Stress.",
    apresEchec: `Panique ! Lance l'effet (2d10 + Stress ${s} − Résolution ${n(d.etat.resolution) || 0}) et regarde la table de panique du livre.${CLASSES[d.identite.classe] ? " " + CLASSES[d.identite.classe].regle : ""}`,
    suite: { libelle: "😱 Effet de panique", expr: `2d10${mod > 0 ? ` + ${mod}` : mod < 0 ? ` - ${-mod}` : ""}`, quand: "echec" } };
}

export function jetsFiche(data, armesInv = []) {
  const d = completer(data);
  const jets = [];
  for (const [k, nom] of STATS) if (valeurCarac(d, k) !== null) jets.push({ cle: "carac:" + k, nom, categorie: "Caractéristiques", expr: D100, seuil: valeurCarac(d, k), favori: true });
  for (const [k, nom] of SAUVEGARDES) if (valeurCarac(d, k) !== null) jets.push({ cle: "carac:" + k, nom, categorie: "Sauvegardes", expr: D100, seuil: valeurCarac(d, k), favori: true });
  d.competences.forEach((c, i) => {
    const v = totalCompetence(d, c);
    if (v !== null) jets.push({ cle: "comp:" + i, nom: `${NOMS_CARACS[c.carac]} + ${nomCompetence(c)}`, categorie: "Compétences", expr: D100, seuil: v });
  });
  const p = jetPanique(d);
  if (p) jets.push({ cle: "panique", nom: p.nom, categorie: "État", expr: p.expr, seuil: p.seuil, mode: "ge", favori: true });
  [...d.armes, ...armesInv].forEach((a, i) => {
    const expr = degatsEnJet(a.degats);
    if (a.nom && expr) jets.push({ cle: "arme:" + i, nom: `Dégâts — ${a.nom}`, categorie: "Dégâts", expr, seuil: null, favori: i < 4 });
  });
  return jets;
}

export function seuilsDemande() {
  return [
    ...STATS.map(([k, nom]) => ({ cle: "carac:" + k, nom, categorie: "Caractéristiques" })),
    ...SAUVEGARDES.map(([k, nom]) => ({ cle: "carac:" + k, nom, categorie: "Sauvegardes" })),
  ];
}

export function valeurSeuil(data, cle) {
  const d = completer(data);
  if (cle.startsWith("carac:")) return valeurCarac(d, cle.slice(6));
  return null;
}

export function jetDepuisFiche(data, cle, armesInv = []) {
  const d = completer(data);
  if (cle.startsWith("carac:")) {
    const k = cle.slice(6), v = valeurCarac(d, k);
    return v === null ? null : { nom: NOMS_CARACS[k] || k, expr: D100, seuil: v,
      apresEchec: SAUVE.has(k) ? "Sauvegarde ratée : le personnage gagne du Stress (1, ou 1d10 selon le meneur). Raté critique : jet de panique." : "" };
  }
  if (cle.startsWith("comp:")) {
    const c = d.competences[+cle.slice(5)];
    if (!c) return null;
    return { nom: `${NOMS_CARACS[c.carac] || "?"} + ${nomCompetence(c)} (+${bonus(c)})`, expr: D100, seuil: totalCompetence(d, c) };
  }
  if (cle === "panique") return jetPanique(d);
  if (cle.startsWith("arme:")) {
    const a = [...d.armes, ...armesInv][+cle.slice(5)];
    if (!a) return null;
    const comp = competenceArme(d, a.competence || a.nom);
    const combat = valeurCarac(d, "COM");
    return { nom: a.nom || "Arme", expr: D100, seuil: combat === null ? null : combat + (comp ? bonus(comp) : 0),
      competence: comp ? `Combat + ${nomCompetence(comp)}` : "Combat", degats: degatsEnJet(a.degats),
      apresReussite: "Touché si le résultat bat la sauvegarde d'Armure de la cible (jet opposé)." };
  }
  return null;
}

// --- Affichage --------------------------------------------------------

const attrs = (path, ed) => `data-path="${path}" ${ed ? "" : "disabled"}`;
const champ = (path, val, ed, extra = "") => `<input ${attrs(path, ed)} value="${esc(val ?? "")}" ${extra}>`;
const nombre = (path, val, ed, extra = "") =>
  `<input type="number" inputmode="numeric" min="0" max="999" ${attrs(path, ed)} value="${esc(val ?? "")}" ${extra}>`;
const zoneTexte = (path, val, ed, lignes = 3, extra = "") => `<textarea rows="${lignes}" ${attrs(path, ed)} ${extra}>${esc(val ?? "")}</textarea>`;

function blocIdentite(d, ed) {
  const i = d.identite;
  const noms = Object.keys(CLASSES);
  const classes = noms.includes(i.classe) || !i.classe ? noms : [i.classe, ...noms];
  const cl = CLASSES[i.classe];
  return `
  <section class="bloc bloc-identite">
    <h2>Identité</h2>
    <div class="grille-champs">
      <label class="champ-fiche">Classe
        <select ${attrs("identite.classe", ed)}><option value="">—</option>
          ${classes.map((c) => `<option ${c === i.classe ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
      <label class="champ-fiche">Niveau ${nombre("identite.niveau", i.niveau, ed)}</label>
      <label class="champ-fiche">Rang / titre ${champ("identite.rang", i.rang, ed, 'placeholder="ex. mécanicienne"')}</label>
      <label class="champ-fiche">Pronoms ${champ("identite.pronoms", i.pronoms, ed)}</label>
      <label class="champ-fiche">Bibelot ${champ("identite.bibelot", i.bibelot, ed)}</label>
      <label class="champ-fiche">Écusson ${champ("identite.ecusson", i.ecusson, ed)}</label>
    </div>
    ${cl ? `<p class="aide regle-classe"><strong>${esc(i.classe)}</strong> · ${esc(cl.regle)}</p>` : ""}
    ${ed && cl && Object.values(d.sauvegardes).every((v) => n(v) === null) ? `<button type="button" class="secondaire petit" id="sauvegardes-classe">Remplir les sauvegardes de départ (${esc(i.classe)})</button>` : ""}
  </section>`;
}

function carteCarac(d, groupe, k, nom, ed) {
  return `
    <div class="carac carac-ms">
      <button type="button" class="carac-nom carac-info" data-carac="${k}" aria-label="${nom} : description et jet">${nom}</button>
      ${nombre(`${groupe}.${k}`, d[groupe][k], ed, `aria-label="${nom}"`)}
    </div>`;
}

function blocCaracs(d, ed) {
  return `
  <section class="bloc bloc-caracs">
    <h2>Caractéristiques</h2>
    <div class="caracs caracs-ms">${STATS.map(([k, nom]) => carteCarac(d, "stats", k, nom, ed)).join("")}</div>
    <h2 class="sous-bloc">Sauvegardes</h2>
    <div class="caracs caracs-ms sauvegardes-ms">${SAUVEGARDES.map(([k, nom]) => carteCarac(d, "sauvegardes", k, nom, ed)).join("")}</div>
  </section>`;
}

function blocEtat(d, ed, jets) {
  const e = d.etat;
  const calc = santeMaxCalculee(d);
  return `
  <section class="bloc bloc-etat">
    <h2>État</h2>
    <div class="jauges">
      <div class="jauge">
        <span class="jauge-nom">Santé</span>
        <span class="jauge-valeurs">${nombre("etat.sante", e.sante, ed, 'aria-label="Santé actuelle"')}
          <span class="jauge-max">/ ${nombre("etat.santeMax", e.santeMax, ed, `class="max-ms" aria-label="Santé maximum" placeholder="${calc ?? ""}" title="2 × Force${calc ? " = " + calc : ""}"`)}</span></span>
      </div>
      <div class="jauge"><span class="jauge-nom">Stress</span>
        <span class="jauge-valeurs">${nombre("etat.stress", e.stress, ed, 'aria-label="Stress"')}</span></div>
      <div class="jauge"><span class="jauge-nom">Résolution</span>
        <span class="jauge-valeurs">${nombre("etat.resolution", e.resolution, ed, 'max="5" aria-label="Résolution"')}<span class="jauge-max petit-texte">/ 5</span></span></div>
    </div>
    <p class="aide">Santé max = 2 × Force (<span data-calc="santeMax">${calc ?? "?"}</span>) si la case est vide.</p>
    ${jets ? `<button type="button" class="secondaire bouton-panique" data-jet="panique" title="2d10 : pas de panique si le résultat est plus grand que le Stress">😱 Jet de panique</button>` : ""}
    <div class="etats"><label class="case"><input type="checkbox" ${attrs("etat.panique", ed)} ${e.panique ? "checked" : ""}> En panique</label></div>
    <label class="champ-fiche">Conditions, phobies ${zoneTexte("conditions", d.conditions, ed, 2, 'placeholder="ex. bras cassé, peur du noir"')}</label>
  </section>`;
}

function blocCompetences(d, ed, jets) {
  const pris = new Set(d.competences.map((c) => c.id));
  const nomDe = (id) => COMPETENCES.find(([x]) => x === id)?.[1];
  const ligne = (c, i) => {
    const v = totalCompetence(d, c);
    const [niv, b] = NIVEAUX[c.niveau] || ["?", 0];
    return `
    <li class="competence competence-ms niveau-${esc(c.niveau)}">
      <span class="badge-niveau" title="${niv} : +${b}">${niv[0]}</span>
      <span class="competence-nom" ${jets ? `data-jet="comp:${i}" role="button" tabindex="0" title="Lancer ${esc(NOMS_CARACS[c.carac] || "")} + ${esc(nomCompetence(c))}"` : ""}>
        ${esc(nomCompetence(c))} <small class="base">+${b}</small></span>
      ${ed ? `<select ${attrs(`competences.${i}.carac`, ed)} class="carac-comp" aria-label="Caractéristique utilisée">
          ${[...STATS, ...SAUVEGARDES].map(([k, nom]) => `<option value="${k}" ${k === c.carac ? "selected" : ""}>${nom}</option>`).join("")}</select>`
        : `<small class="discret">${esc(NOMS_CARACS[c.carac] || "")}</small>`}
      <strong class="total-comp" data-calc="comp:${i}">${v ?? "–"}</strong>
      ${ed ? `<button type="button" class="petit retirer-ligne" data-retirer-competence="${i}" aria-label="Retirer">✕</button>` : ""}
    </li>`;
  };
  const choix = Object.entries(NIVEAUX).map(([niv, [nom, b]]) => `<optgroup label="${nom} (+${b})">${COMPETENCES
    .filter(([id, , nv]) => nv === niv && !pris.has(id))
    .map(([id, nomC, , , pre]) => `<option value="${id}">${esc(nomC)}${pre && !pris.has(pre) ? ` (demande ${esc(nomDe(pre))})` : ""}</option>`).join("")}</optgroup>`).join("");
  const ordre = d.competences.map((c, i) => [c, i]).sort((a, b) => bonus(b[0]) - bonus(a[0]) || nomCompetence(a[0]).localeCompare(nomCompetence(b[0]), "fr"));
  return `
  <section class="bloc bloc-competences">
    <h2>Compétences</h2>
    <p class="aide">F = Formé (+10, 1 point), E = Expert (+15, 2 points), M = Maître (+20, 3 points). Une compétence Expert ou Maître demande d'abord celle qui y mène. Le total ajoute le bonus à la caractéristique choisie.</p>
    ${d.competences.length ? `<ul class="competences competences-ms">${ordre.map(([c, i]) => ligne(c, i)).join("")}</ul>` : `<p class="vide">Aucune compétence pour l'instant.</p>`}
    ${ed ? `<div class="en-ligne ajout-competence-ms">
      <select id="choix-competence" aria-label="Compétence à ajouter"><option value="">Ajouter une compétence…</option>${choix}
        <option value="autre">Autre (à nommer)…</option></select>
      <select id="choix-niveau" aria-label="Niveau" hidden>${Object.entries(NIVEAUX).map(([k, [nom, b]]) => `<option value="${k}">${nom} (+${b})</option>`).join("")}</select>
      <input id="nom-competence" placeholder="Nom de la compétence" maxlength="60" hidden>
      <button type="button" class="secondaire" id="ajout-competence">+ Ajouter</button></div>` : ""}
  </section>`;
}

function blocArmes(d, ed, armesInv = [], jets = false) {
  const de = (i) => jets ? `<td class="cellule-jet"><button type="button" class="de-ligne" data-jet="arme:${i}" title="Lancer l'attaque (Combat) puis les dégâts" aria-label="Lancer cette arme">🎲</button></td>` : "";
  const cols = [["nom", "Arme"], ["competence", "Compétence"], ["degats", "Dégâts"], ["portee", "Portée"], ["munitions", "Munitions"], ["special", "Spécial"]];
  return `
  <section class="bloc bloc-armes">
    <h2>Armes</h2>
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
    <p class="aide">Attaque : jet de Combat (+ Armes à feu ou Combat rapproché) opposé à la sauvegarde d'Armure de la cible. Portée moyenne : −10 en Combat ; longue portée : désavantage.</p>
  </section>`;
}

function blocEquipement(d, ed, inventaireHtml) {
  return `
  <section class="bloc bloc-inventaire">
    <h2>Équipement</h2>
    ${inventaireHtml ?? ""}
    <label class="champ-fiche">Autres notes d'équipement ${zoneTexte("equipement", d.equipement, ed, 3, 'placeholder="Équipement de départ, armure (et son bonus de sauvegarde)…"')}</label>
    <div class="grille-champs">
      <label class="champ-fiche">Crédits ${champ("credits", d.credits, ed, 'placeholder="départ : 5d10 × 10"')}</label>
      <label class="champ-fiche">Expérience (XP) ${champ("xp", d.xp, ed)}</label>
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

export function afficher(d, ed, extra = {}) {
  const jets = !!extra.jets;
  return `
  <div class="fiche-cthulhu fiche-mothership">
    <div class="fiche-haut">
      ${blocIdentite(d, ed)}
      ${blocCaracs(d, ed)}
      ${blocEtat(d, ed, jets)}
    </div>
    ${blocCompetences(d, ed, jets)}
    ${blocArmes(d, ed, extra.armesInventaire, jets)}
    ${blocEquipement(d, ed, extra.inventaireHtml)}
    ${blocNotes(d, ed)}
  </div>`;
}

export function rafraichirCalculs(racine, d) {
  racine.querySelectorAll("[data-calc^='comp:']").forEach((el) => {
    const c = d.competences[+el.dataset.calc.slice(5)];
    el.textContent = c ? totalCompetence(d, c) ?? "–" : "";
  });
  const calc = santeMaxCalculee(d);
  racine.querySelectorAll("[data-calc='santeMax']").forEach((el) => { el.textContent = calc ?? "?"; });
  const max = racine.querySelector('[data-path="etat.santeMax"]');
  if (max) max.placeholder = calc ?? "";
}

export function brancherActions(racine, d, reafficher) {
  const choix = racine.querySelector("#choix-competence");
  const niveau = racine.querySelector("#choix-niveau");
  const nom = racine.querySelector("#nom-competence");
  choix?.addEventListener("change", () => { const autre = choix.value === "autre"; niveau.hidden = !autre; nom.hidden = !autre; if (autre) nom.focus(); });
  racine.querySelector("#ajout-competence")?.addEventListener("click", () => {
    if (!choix.value) return choix.focus();
    if (choix.value === "autre") {
      if (!nom.value.trim()) return nom.focus();
      d.competences.push({ id: "perso_" + Date.now(), nom: nom.value.trim().slice(0, 60), niveau: niveau.value, carac: "INT" });
    } else {
      const [id, , niv, carac] = COMPETENCES.find(([x]) => x === choix.value);
      d.competences.push({ id, niveau: niv, carac });
    }
    reafficher();
  });
  racine.querySelector("#sauvegardes-classe")?.addEventListener("click", () => {
    Object.assign(d.sauvegardes, CLASSES[d.identite.classe]?.sauvegardes || {});
    reafficher();
  });
  racine.querySelectorAll('[data-path="identite.classe"]').forEach((s) => s.addEventListener("change", () => reafficher()));
  racine.querySelectorAll("select.carac-comp").forEach((s) => s.addEventListener("change", () => reafficher()));
  racine.querySelector("#ajout-ligne-arme")?.addEventListener("click", () => {
    d.armes.push({ nom: "", competence: "", degats: "", portee: "", munitions: "", special: "" });
    reafficher();
  });
  racine.querySelectorAll("[data-retirer-competence]").forEach((b) => b.addEventListener("click", () => {
    d.competences.splice(+b.dataset.retirerCompetence, 1); reafficher();
  }));
  racine.querySelectorAll("[data-retirer-arme]").forEach((b) => b.addEventListener("click", () => {
    d.armes.splice(+b.dataset.retirerArme, 1); reafficher();
  }));
}

// Exemple affiché sur la page d'import des PNJ et lieux.
export const EXEMPLE_IMPORT_PNJ = `# Lieu : Pont C du Kestrel-9
Sous-titre : Quartiers de l'équipage
Visible : oui
Coursive plongée dans le noir, gravité coupée.
Secret : Le nid est derrière la cloison de la cantine.

# PNJ : Rôdeur des conduits
Sous-titre : Créature inconnue
Statut : Vivant
Visible : non
Profil :
Combat 50   Instinct 40   Coups 3
Attaques
- Griffes 2d10
Peur : sauvegarde de Peur à la première rencontre`;

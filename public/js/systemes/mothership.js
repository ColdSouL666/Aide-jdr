// Système de jeu : Mothership, 1re édition (V11, fiche et créatures en V13).
// Ce module décrit la fiche de personnage (4 caractéristiques, 3 sauvegardes,
// Santé, Blessures, Stress, compétences à 3 niveaux), les jets depuis la fiche
// (1D100 sous la valeur, avantage / désavantage, critiques sur un double, jet
// de panique 1D20), l'écran du meneur, le catalogue et les profils de
// créatures des PNJ. Les règles elles-mêmes restent dans les livres : le site
// ne recopie aucune table (panique, blessures…).
// Voir systemes/index.js pour la liste de ce qu'un module peut fournir.
import { esc } from "../ui.js";
import { niveauReussite } from "./mothership-profil-pnj.js";

// Profils de créatures et de PNJ (V13).
export * as profilPnj from "./mothership-profil-pnj.js";
export { niveauReussite };

export const MOTS = { personnage: "Personnage", personnages: "personnages" };

// Lanceur de dés : 1D100 proposé, avantage, désavantage et panique en préréglages.
// Les dés du site vont de 1 à 100 : « 1D100 ≤ valeur » donne exactement les
// mêmes chances que le 0–99 « sous la valeur » du livre (le 100 compte comme 00).
export const DES = { jetParDefaut: "1d100", prereglages: [
  { t: "Jet [+]", s: "avantage : le meilleur de 2d100", expr: "2d100kl1", raison: "Jet avec avantage", mode: "le" },
  { t: "Jet [−]", s: "désavantage : le pire de 2d100", expr: "2d100kh1", raison: "Jet avec désavantage", mode: "le" },
  { t: "Panique", s: "1d20, réussi si plus grand que le Stress", expr: "1d20", raison: "Jet de panique", mode: "ge" },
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

export const STATS = [["FOR", "Force"], ["VIT", "Vitesse"], ["INT", "Intellect"], ["COM", "Combat"]];
export const SAUVEGARDES = [["SAN", "Santé mentale"], ["PEU", "Peur"], ["COR", "Corps"]];
export const NOMS_CARACS = Object.fromEntries([...STATS, ...SAUVEGARDES]);

export const DESCRIPTIONS_CARACS = {
  FOR: ["Puissance physique : soulever, pousser, frapper, tenir bon.", "Jet de Force : défoncer une porte, porter un blessé, résister à une prise."],
  VIT: ["Rapidité et réflexes.", "Jet de Vitesse : fuir, réagir le premier, piloter dans l'urgence."],
  INT: ["Connaissances, raisonnement, sang-froid technique.", "Jet d'Intellect : réparer, pirater, soigner, comprendre ce qu'on voit."],
  COM: ["Aptitude au combat, armé ou non.", "Jet de Combat pour toucher, avec le bonus d'Armes à feu ou de Combat au corps à corps."],
  SAN: ["Garder les idées claires face à l'incompréhensible.", "Sauvegarde ratée : +1 Stress."],
  PEU: ["Résister à la peur, au choc, à la panique qui gagne.", "Sauvegarde ratée : +1 Stress."],
  COR: ["Résister aux maladies, poisons, au froid du vide, à l'épuisement.", "Sauvegarde ratée : +1 Stress."],
};

export const NIVEAUX = { forme: ["Formé", 10], expert: ["Expert", 15], maitre: ["Maître", 20] };

// [id, nom, niveau, caractéristique utilisée par défaut]
export const COMPETENCES = [
  ["linguistique", "Linguistique", "forme", "INT"], ["zoologie", "Zoologie", "forme", "INT"],
  ["botanique", "Botanique", "forme", "INT"], ["geologie", "Géologie", "forme", "INT"],
  ["equipement_industriel", "Équipement industriel", "forme", "FOR"], ["bricolage", "Bricolage de fortune", "forme", "INT"],
  ["chimie", "Chimie", "forme", "INT"], ["informatique", "Informatique", "forme", "INT"],
  ["gravite_zero", "Gravité zéro", "forme", "VIT"], ["mathematiques", "Mathématiques", "forme", "INT"],
  ["art", "Art", "forme", "INT"], ["archeologie", "Archéologie", "forme", "INT"],
  ["theologie", "Théologie", "forme", "INT"], ["entrainement_militaire", "Entraînement militaire", "forme", "COM"],
  ["debrouille", "Débrouille des confins", "forme", "INT"], ["athletisme", "Athlétisme", "forme", "FOR"],
  ["psychologie", "Psychologie", "expert", "INT"], ["pathologie", "Pathologie", "expert", "INT"],
  ["medecine_terrain", "Médecine de terrain", "expert", "INT"], ["ecologie", "Écologie", "expert", "INT"],
  ["minage", "Minage d'astéroïdes", "expert", "FOR"], ["reparation", "Réparation mécanique", "expert", "INT"],
  ["explosifs", "Explosifs", "expert", "INT"], ["pharmacologie", "Pharmacologie", "expert", "INT"],
  ["piratage", "Piratage", "expert", "INT"], ["pilotage", "Pilotage", "expert", "VIT"],
  ["physique", "Physique", "expert", "INT"], ["mysticisme", "Mysticisme", "expert", "INT"],
  ["survie", "Survie en milieu hostile", "expert", "INT"], ["armes_feu", "Armes à feu", "expert", "COM"],
  ["corps_a_corps", "Combat au corps à corps", "expert", "COM"],
  ["sophontologie", "Sophontologie", "maitre", "INT"], ["exobiologie", "Exobiologie", "maitre", "INT"],
  ["chirurgie", "Chirurgie", "maitre", "INT"], ["planetologie", "Planétologie", "maitre", "INT"],
  ["robotique", "Robotique", "maitre", "INT"], ["ingenierie", "Ingénierie", "maitre", "INT"],
  ["cybernetique", "Cybernétique", "maitre", "INT"], ["ia", "Intelligence artificielle", "maitre", "INT"],
  ["hyperespace", "Hyperespace", "maitre", "INT"], ["xenoesoterisme", "Xéno-ésotérisme", "maitre", "INT"],
  ["commandement", "Commandement", "maitre", "INT"],
];

export const CLASSES = ["Marine", "Androïde", "Scientifique", "Routier"];

export function nouvelleFiche() {
  return {
    version: 1,
    identite: { classe: "", poste: "", pronoms: "", bibelot: "", ecusson: "" },
    stats: { FOR: null, VIT: null, INT: null, COM: null },
    sauvegardes: { SAN: null, PEU: null, COR: null },
    etat: { sante: null, santeMax: null, blessures: 0, blessuresMax: 2, stress: 2, stressMin: 2, armure: 0, panique: false },
    competences: [],
    armes: [{ nom: "Mains nues", competence: "Combat au corps à corps", degats: "", portee: "Contact", munitions: "", special: "" }],
    trauma: "",
    conditions: "",
    equipement: "",
    credits: "",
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

// --- Rappels (pas de fiche de règles Mothership : texte seul) ------------
export const CLES_RAPPELS = ["sante", "blessures", "stress"];
export const suiviRappels = () => ({});

export function rappels(cle, avant, apres, d) {
  const a = n(avant), b = n(apres);
  if (a === null || b === null || a === b) return [];
  const e = d.etat;
  if (cle === "sante" && b === 0 && a > 0)
    return [{ cle: "sante0", texte: "Santé à 0 : le personnage subit une Blessure (+1 sur Blessures) et sa Santé repart à son maximum." }];
  if (cle === "blessures" && b > a && n(e.blessuresMax) !== null && b >= n(e.blessuresMax))
    return [{ cle: "bmax", texte: "Blessures au maximum : le personnage est mourant. C'est au meneur de dire ce qu'il advient de lui." }];
  if (cle === "stress" && b > a && b >= 20)
    return [{ cle: "stress20", texte: "Stress à 20 ou plus : il ne monte plus, mais chaque gain de Stress fait perdre un point dans une sauvegarde ou une caractéristique." }];
  return [];
}

// --- Écran du meneur --------------------------------------------------------
export function resumeEcran(d) {
  const e = d.etat;
  return {
    sousTitre: [d.identite.classe, d.identite.poste].filter(Boolean).join(", "),
    jauges: [
      { cle: "sante", nom: "Santé", valeur: n(e.sante), max: n(e.santeMax) },
      { cle: "blessures", nom: "Blessures", valeur: n(e.blessures), max: n(e.blessuresMax) },
      { cle: "stress", nom: "Stress", valeur: n(e.stress), max: null },
    ],
    etats: [{ cle: "panique", nom: "En panique", actif: !!e.panique }],
    competences: [...STATS, ...SAUVEGARDES].map(([k, nom]) => ({ nom, valeur: valeurCarac(d, k) ?? "?" })),
    derives: `Armure ${n(e.armure) ?? 0} · Stress minimum ${n(e.stressMin) ?? 2}${d.competences.length ? ` · ${d.competences.length} compétence${d.competences.length > 1 ? "s" : ""}` : ""}`,
  };
}

// --- Jets depuis la fiche ---------------------------------------------------
export const ASTUCE_JETS = "🎲 Clique sur une caractéristique ou une sauvegarde pour lancer (avec avantage ou désavantage si besoin), sur une compétence pour lancer caractéristique + bonus, sur 🎲 devant une arme, ou sur « Jet de panique ».";
export const AIDE_PALIERS = "Réussite si le dé est sous la valeur (1D100 ≤ valeur). Un double (11, 22… 00) est un critique.";
export function paliersJet(v) {
  return [
    { libelle: "🎲 Normal", suffixe: "", seuil: v },
    { libelle: "Avantage [+]", suffixe: " [+]", seuil: v, expr: "2d100kl1" },
    { libelle: "Désavantage [−]", suffixe: " [−]", seuil: v, expr: "2d100kh1" },
  ];
}

const sansAccent = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
function competenceArme(d, texte) {
  const t = sansAccent(texte);
  const id = /corps|contact|melee|mains nues|couteau|lame|matraque/.test(t) ? "corps_a_corps"
    : /feu|tir|fusil|pistolet|arme|laser|clou/.test(t) ? "armes_feu" : null;
  return id ? d.competences.find((c) => c.id === id) || { id, absente: true, nom: COMPETENCES.find(([x]) => x === id)[1] } : null;
}
export function degatsEnJet(degats) {
  const t = String(degats || "").replaceAll("−", "-").toLowerCase().replace(/\[[+-]\]|dgt|dmg|dégâts|degats/g, "").replace(/\s+/g, " ").trim();
  return /^[0-9d+\- ]+$/.test(t) && /\d+d\d+|d\d+/.test(t) ? t.replace(/(^|[^0-9])d/g, "$11d") : null;
}

export function jetsFiche(data, armesInv = []) {
  const d = completer(data);
  const jets = [];
  for (const [k, nom] of STATS) if (valeurCarac(d, k) !== null) jets.push({ cle: "carac:" + k, nom, categorie: "Caractéristiques", expr: "1d100", seuil: valeurCarac(d, k), favori: true });
  for (const [k, nom] of SAUVEGARDES) if (valeurCarac(d, k) !== null) jets.push({ cle: "carac:" + k, nom, categorie: "Sauvegardes", expr: "1d100", seuil: valeurCarac(d, k), favori: true });
  d.competences.forEach((c, i) => {
    const v = totalCompetence(d, c);
    if (v !== null) jets.push({ cle: "comp:" + i, nom: `${NOMS_CARACS[c.carac]} + ${nomCompetence(c)}`, categorie: "Compétences", expr: "1d100", seuil: v });
  });
  if (n(d.etat.stress) !== null) jets.push({ cle: "panique", nom: "Jet de panique", categorie: "État", expr: "1d20", seuil: n(d.etat.stress) + 1, mode: "ge", favori: true });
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

const SAUVE = new Set(SAUVEGARDES.map(([k]) => k));
export function jetDepuisFiche(data, cle, armesInv = []) {
  const d = completer(data);
  if (cle.startsWith("carac:")) {
    const k = cle.slice(6), v = valeurCarac(d, k);
    return v === null ? null : { nom: NOMS_CARACS[k] || k, expr: "1d100", seuil: v,
      apresEchec: SAUVE.has(k) ? "Sauvegarde ratée : +1 Stress." : "" };
  }
  if (cle.startsWith("comp:")) {
    const c = d.competences[+cle.slice(5)];
    if (!c) return null;
    return { nom: `${NOMS_CARACS[c.carac] || "?"} + ${nomCompetence(c)} (+${bonus(c)})`, expr: "1d100", seuil: totalCompetence(d, c) };
  }
  if (cle === "panique") {
    const s = n(d.etat.stress);
    return s === null ? null : { nom: "Jet de panique", expr: "1d20", seuil: s + 1, mode: "ge",
      apresEchec: "Panique ! Le meneur consulte la table de panique du livre." };
  }
  if (cle.startsWith("arme:")) {
    const a = [...d.armes, ...armesInv][+cle.slice(5)];
    if (!a) return null;
    const comp = competenceArme(d, a.competence || a.nom);
    const combat = valeurCarac(d, "COM");
    const v = combat === null ? null : combat + (comp && !comp.absente ? bonus(comp) : 0);
    return { nom: a.nom || "Arme", expr: "1d100", seuil: v,
      competence: comp && !comp.absente ? `Combat + ${nomCompetence(comp)}` : "Combat", degats: degatsEnJet(a.degats) };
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
  const classes = CLASSES.includes(i.classe) || !i.classe ? CLASSES : [i.classe, ...CLASSES];
  return `
  <section class="bloc bloc-identite">
    <h2>Identité</h2>
    <div class="grille-champs">
      <label class="champ-fiche">Classe
        <select ${attrs("identite.classe", ed)}><option value="">—</option>
          ${classes.map((c) => `<option ${c === i.classe ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
      <label class="champ-fiche">Poste / rang ${champ("identite.poste", i.poste, ed, 'placeholder="ex. mécanicienne"')}</label>
      <label class="champ-fiche">Pronoms ${champ("identite.pronoms", i.pronoms, ed)}</label>
      <label class="champ-fiche">Bibelot ${champ("identite.bibelot", i.bibelot, ed)}</label>
      <label class="champ-fiche">Écusson ${champ("identite.ecusson", i.ecusson, ed)}</label>
    </div>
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
  const jauge = (nom, cle, cleMax, libMax) => `
    <div class="jauge">
      <span class="jauge-nom">${nom}</span>
      <span class="jauge-valeurs">${nombre("etat." + cle, e[cle], ed, `aria-label="${nom} actuelle"`)}
        ${cleMax ? `<span class="jauge-max">/ ${nombre("etat." + cleMax, e[cleMax], ed, `class="max-ms" aria-label="${libMax}"`)}</span>` : ""}</span>
    </div>`;
  return `
  <section class="bloc bloc-etat">
    <h2>État</h2>
    <div class="jauges">
      ${jauge("Santé", "sante", "santeMax", "Santé maximum")}
      ${jauge("Blessures", "blessures", "blessuresMax", "Blessures maximum")}
      <div class="jauge jauge-stress">
        <span class="jauge-nom">Stress</span>
        <span class="jauge-valeurs">${nombre("etat.stress", e.stress, ed, 'aria-label="Stress actuel"')}
          <span class="jauge-max petit-texte">min ${nombre("etat.stressMin", e.stressMin, ed, 'class="max-ms" aria-label="Stress minimum"')}</span></span>
      </div>
      ${jauge("Armure", "armure", null)}
    </div>
    ${jets ? `<button type="button" class="secondaire bouton-panique" data-jet="panique" title="1D20 : réussi si le résultat est plus grand que le Stress">😱 Jet de panique</button>` : ""}
    <div class="etats"><label class="case"><input type="checkbox" ${attrs("etat.panique", ed)} ${e.panique ? "checked" : ""}> En panique</label></div>
    <label class="champ-fiche">Conditions en cours ${zoneTexte("conditions", d.conditions, ed, 2, 'placeholder="ex. bras cassé, terrifiée"')}</label>
  </section>`;
}

function blocCompetences(d, ed, jets) {
  const pris = new Set(d.competences.map((c) => c.id));
  const ligne = (c, i) => {
    const v = totalCompetence(d, c);
    const [niv, b] = NIVEAUX[c.niveau] || ["?", 0];
    return `
    <li class="competence competence-ms niveau-${esc(c.niveau)}">
      <span class="badge-niveau" title="${niv} : +${b}">${niv[0]}</span>
      <span class="competence-nom" ${jets ? `data-jet="comp:${i}" role="button" tabindex="0" title="Lancer ${esc(NOMS_CARACS[c.carac] || "")} + ${esc(nomCompetence(c))}"` : ""}>
        ${esc(nomCompetence(c))} <small class="base">+${b}</small></span>
      ${ed ? `<select ${attrs(`competences.${i}.carac`, ed)} class="carac-comp" aria-label="Caractéristique utilisée">
          ${STATS.map(([k, nom]) => `<option value="${k}" ${k === c.carac ? "selected" : ""}>${nom}</option>`).join("")}</select>`
        : `<small class="discret">${esc(NOMS_CARACS[c.carac] || "")}</small>`}
      <strong class="total-comp" data-calc="comp:${i}">${v ?? "–"}</strong>
      ${ed ? `<button type="button" class="petit retirer-ligne" data-retirer-competence="${i}" aria-label="Retirer">✕</button>` : ""}
    </li>`;
  };
  const choix = Object.entries(NIVEAUX).map(([niv, [nom, b]]) => `<optgroup label="${nom} (+${b})">${COMPETENCES
    .filter(([id, , nv]) => nv === niv && !pris.has(id)).map(([id, nomC]) => `<option value="${id}">${esc(nomC)}</option>`).join("")}</optgroup>`).join("");
  const ordre = d.competences.map((c, i) => [c, i]).sort((a, b) => bonus(b[0]) - bonus(a[0]) || nomCompetence(a[0]).localeCompare(nomCompetence(b[0]), "fr"));
  return `
  <section class="bloc bloc-competences">
    <h2>Compétences</h2>
    <p class="aide">F = Formé (+10), E = Expert (+15), M = Maître (+20). Le total ajoute le bonus à la caractéristique choisie.</p>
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
    <p class="aide">Attaque : jet de Combat, plus le bonus d'Armes à feu ou de Combat au corps à corps si le personnage a la compétence.</p>
  </section>`;
}

function blocEquipement(d, ed, inventaireHtml) {
  return `
  <section class="bloc bloc-inventaire">
    <h2>Équipement</h2>
    ${inventaireHtml ?? ""}
    <label class="champ-fiche">Autres notes d'équipement ${zoneTexte("equipement", d.equipement, ed, 3)}</label>
    <div class="grille-champs"><label class="champ-fiche">Crédits ${champ("credits", d.credits, ed, 'placeholder="ex. 2 500 cr"')}</label></div>
  </section>`;
}

function blocNotes(d, ed) {
  return `
  <section class="bloc bloc-notes">
    <h2>Réaction au traumatisme et notes</h2>
    <label class="champ-fiche">Réaction au traumatisme (classe) ${zoneTexte("trauma", d.trauma, ed, 2, 'placeholder="Recopie celle de ta classe"')}</label>
    <label class="champ-fiche">Notes ${zoneTexte("notes", d.notes, ed, 5)}</label>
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
Combat 50   Instinct 40   Santé 20   Blessures 2
Armure 5
Attaques
- Griffes 2d10
Peur : jet de Peur à la première rencontre`;

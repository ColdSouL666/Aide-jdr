// Système de jeu : L'Appel de Cthulhu V7.
// Ce module décrit la forme d'une fiche (données par défaut), calcule les
// valeurs dérivées et affiche la fiche. Un autre système aura son propre module
// avec les mêmes fonctions : nouvelleFiche(), afficher(), calculer().
import { esc } from "../ui.js";

export const CARACS = [
  ["FOR", "Force"], ["CON", "Constitution"], ["TAI", "Taille"], ["DEX", "Dextérité"],
  ["APP", "Apparence"], ["INT", "Intelligence"], ["POU", "Pouvoir"], ["EDU", "Éducation"],
];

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
    <div class="carac" title="${nom}">
      <span class="carac-nom">${cle === "EDU" ? "ÉDU" : cle}</span>
      ${nombre("carac." + cle, c[cle], ed, `aria-label="${nom}"`)}
      <span class="carac-div"><span data-calc="demi:${cle}">${moitie(c[cle])}</span><span data-calc="cinq:${cle}">${cinquieme(c[cle])}</span></span>
    </div>`;
  return `
  <section class="bloc bloc-caracs">
    <h2>Caractéristiques</h2>
    <div class="caracs">${CARACS.map(([k, nom]) => carte(k, nom)).join("")}${carte("Chance", "Chance")}</div>
  </section>`;
}

function blocEtat(d, ed) {
  const calc = calculer(d);
  const e = d.etat;
  const jauge = (cle, nom, max) => `
    <div class="jauge">
      <span class="jauge-nom">${nom}</span>
      <span class="jauge-valeurs">${nombre("etat." + cle, e[cle], ed, `aria-label="${nom} actuels"`)}
        <span class="jauge-max">/ <span data-calc="${max}">${calc[max] ?? ""}</span></span></span>
    </div>`;
  return `
  <section class="bloc bloc-etat">
    <h2>État</h2>
    <div class="jauges">
      ${jauge("pv", "Points de vie", "pvMax")}
      ${jauge("pm", "Points de magie", "pmMax")}
      ${jauge("san", "Santé mentale", "sanMax")}
      <div class="jauge"><span class="jauge-nom">Chance</span>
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

function blocCompetences(d, ed) {
  const ligne = (c, i) => {
    const v = valeurCompetence(c, d.carac);
    const perso = !COMPETENCES.some(([id]) => id === c.id);
    return `
    <li class="competence ${n(c.valeur) !== null && n(c.valeur) > baseCompetence(c, d.carac) ? "amelioree" : ""}">
      <input type="checkbox" class="coche" title="Cochée pour la phase d'expérience" aria-label="Cocher ${esc(c.nom)}" ${attrs(`competences.${i}.coche`, ed)} ${c.coche ? "checked" : ""}>
      <span class="competence-nom">
        ${perso && ed ? champ(`competences.${i}.nom`, c.nom, ed, 'class="nom-perso" placeholder="Nom de la compétence"') : esc(c.nom)}
        ${c.spec !== null ? champ(`competences.${i}.spec`, c.spec, ed, 'class="spec" placeholder="spécialité"') : ""}
        <small class="base">(<span data-calc="base:${i}">${baseCompetence(c, d.carac)}</span>%)</small>
      </span>
      ${nombre(`competences.${i}.valeur`, c.valeur, ed, `class="valeur" placeholder="${baseCompetence(c, d.carac)}" aria-label="Valeur ${esc(c.nom)}"`)}
      <span class="competence-div"><span data-calc="cdemi:${i}">${Math.floor(v / 2)}</span><span data-calc="ccinq:${i}">${Math.floor(v / 5)}</span></span>
      ${perso && ed ? `<button type="button" class="petit retirer-ligne" data-retirer-competence="${i}" aria-label="Retirer">✕</button>` : ""}
    </li>`;
  };
  const ordre = d.competences.map((c, i) => [c, i])
    .sort((a, b) => a[0].nom.localeCompare(b[0].nom, "fr"));
  return `
  <section class="bloc bloc-competences">
    <h2>Compétences</h2>
    <p class="aide">Indique la valeur totale de chaque compétence. Vide = valeur de base. ☐ = cochée en cours de partie (phase d'expérience).</p>
    <ul class="competences">${ordre.map(([c, i]) => ligne(c, i)).join("")}</ul>
    ${ed ? `<button type="button" class="secondaire" id="ajout-competence">+ Ajouter une compétence</button>` : ""}
  </section>`;
}

function blocArmes(d, ed, armesInv = []) {
  const cols = [["nom", "Arme"], ["competence", "Compétence"], ["degats", "Dégâts"], ["portee", "Portée"],
    ["attaques", "Att./round"], ["munitions", "Munitions"], ["panne", "Panne"]];
  return `
  <section class="bloc bloc-armes">
    <h2>Armes</h2>
    <div class="tableau-defilant"><table class="table-armes">
      <thead><tr>${cols.map(([, t]) => `<th>${t}</th>`).join("")}${ed ? "<th></th>" : ""}</tr></thead>
      <tbody>${d.armes.map((a, i) => `<tr>${cols.map(([k, t]) =>
        `<td data-label="${t}">${champ(`armes.${i}.${k}`, a[k], ed, `aria-label="${t}"`)}</td>`).join("")}
        ${ed ? `<td><button type="button" class="petit retirer-ligne" data-retirer-arme="${i}" aria-label="Retirer l'arme">✕</button></td>` : ""}</tr>`).join("")}
      ${armesInv.map((a) => `<tr class="arme-inventaire">${cols.map(([k, t]) =>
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
export function afficher(d, ed, extra = {}) {
  return `
  <div class="fiche-cthulhu">
    <div class="fiche-haut">
      ${blocIdentite(d, ed)}
      ${blocCaracs(d, ed)}
      ${blocEtat(d, ed)}
    </div>
    ${blocCompetences(d, ed)}
    ${blocArmes(d, ed, extra.armesInventaire)}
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

// Lanceur de dés (V7) : écriture des jets et affichage des dés.
// Les dés eux-mêmes sont lancés par la base (fonction roll_dice), pour que
// personne ne puisse inventer son résultat. Ce module sert à composer le jet,
// à lire l'écriture tapée (« 3d6 + 2d10kh1 - 1d4 + 2 ») et à dessiner le résultat.
import { esc } from "./ui.js";

// Dés proposés en lancer rapide, et tous les dés acceptés.
export const TYPES_RAPIDES = [4, 6, 8, 10, 12, 20, 100];
export const TYPES = [2, 3, 4, 6, 8, 10, 12, 20, 100];
export const MAX_GROUPES = 10;
export const MAX_DES = 100;

// Un groupe : { n: nombre de dés, f: faces, garde: "tout" | "haut" | "bas", k: combien en garder, signe: 1 | -1 }
export function texteGroupe(g) {
  const base = `${g.n}d${g.f}`;
  if (g.garde === "tout" || g.k >= g.n) return base;
  return base + (g.garde === "haut" ? "kh" : "kl") + g.k;
}

export function expressionDe(groupes, modif) {
  let s = "";
  groupes.forEach((g, i) => {
    const neg = g.signe === -1;
    s += i === 0 ? (neg ? "-" : "") : (neg ? " - " : " + ");
    s += texteGroupe(g);
  });
  if (modif) s += (s ? (modif > 0 ? " + " : " - ") : (modif > 0 ? "" : "-")) + Math.abs(modif);
  return s;
}

export function libelleGarde(g) {
  if (g.garde === "tout" || g.k >= g.n) return "tous gardés";
  return g.garde === "haut" ? `garder ${g.k === 1 ? "le plus haut" : `les ${g.k} plus hauts`}`
                            : `garder ${g.k === 1 ? "le plus bas" : `les ${g.k} plus bas`}`;
}

// Lit une écriture : 3d6 + 2d10kh1 - 1d4 + 3. d% = d100, gh / gb = kh / kl.
// Renvoie { groupes, modif } ou { erreur }.
export function lire(texte) {
  const t = String(texte || "").toLowerCase().replace(/\s+/g, "").replaceAll("−", "-")
    .replace(/d%/g, "d100").replace(/gh/g, "kh").replace(/gb/g, "kl");
  if (!t) return { erreur: "Le jet est vide." };
  const morceaux = t.match(/[+-]?[^+-]+/g);
  if (!morceaux || morceaux.join("") !== t) return { erreur: "Je n'ai pas compris l'écriture." };
  const groupes = [];
  let modif = 0;
  let total = 0;
  for (const m of morceaux) {
    const signe = m[0] === "-" ? -1 : 1;
    const corps = m.replace(/^[+-]/, "");
    let r;
    if ((r = corps.match(/^(\d*)d(\d+)(?:(kh|kl)(\d+))?$/))) {
      const n = +(r[1] || 1), f = +r[2];
      if (!TYPES.includes(f)) return { erreur: `Le dé d${f} n'existe pas ici (${TYPES.map((x) => "d" + x).join(", ")}).` };
      if (n < 1 || n > 50) return { erreur: "Entre 1 et 50 dés par groupe." };
      const k = r[4] ? +r[4] : n;
      if (r[3] && (k < 1 || k > n)) return { erreur: `On ne peut pas garder ${k} dé${k > 1 ? "s" : ""} sur ${n}.` };
      total += n;
      groupes.push({ n, f, garde: r[3] && k < n ? (r[3] === "kh" ? "haut" : "bas") : "tout", k: r[3] ? k : Math.max(1, n - 1), signe });
    } else if (/^\d+$/.test(corps)) modif += signe * +corps;
    else return { erreur: `« ${corps} » n'est pas compris.` };
  }
  if (!groupes.length) return { erreur: "Il faut au moins un dé." };
  if (groupes.length > MAX_GROUPES) return { erreur: `${MAX_GROUPES} groupes de dés au plus.` };
  if (total > MAX_DES) return { erreur: `${MAX_DES} dés au plus par jet.` };
  if (Math.abs(modif) > 999) return { erreur: "Le modificateur doit rester entre −999 et 999." };
  return { groupes, modif };
}

// Ce que la base attend.
export const pourLaBase = (groupes) =>
  groupes.map((g) => ({ n: g.n, f: g.f, garde: g.garde === "tout" || g.k >= g.n ? "tout" : g.garde, k: g.k, signe: g.signe === -1 ? -1 : 1 }));

export const signeSeuil = (mode) => (mode === "ge" ? "≥" : "≤");
export const nombreSigne = (v) => (v > 0 ? "+" : "−") + Math.abs(v);

// --- Dessin --------------------------------------------------------------

// Couleurs purement visuelles (aucune notion de critique) :
// encre bleue = face la plus haute du dé, ocre = 1, noir = autre, beige barré = écarté.
export function htmlDe(v, f, garde, anim = false) {
  const cls = ["de", "f-d" + f];
  if (!garde) cls.push("ecarte"); else if (v === f) cls.push("maxi"); else if (v === 1) cls.push("mini");
  if (anim) cls.push("roule");
  return `<span class="cellule-de"><span class="${cls.join(" ")}" title="d${f} : ${v}${garde ? "" : " (écarté)"}">${v}</span><small>d${f}</small></span>`;
}

export const LEGENDE = `<div class="legende">
  <span><i class="l-maxi"></i>valeur la plus haute du dé</span><span><i class="l-mini"></i>valeur la plus basse (1)</span>
  <span><i class="l-autre"></i>autre valeur</span><span><i class="l-ecarte"></i>dé écarté (non gardé)</span></div>`;

export function htmlVerdict(succes) {
  if (succes === null || succes === undefined) return "";
  return succes ? `<span class="verdict ok">Réussite</span>` : `<span class="verdict ko">Échec</span>`;
}

// Grand résultat sous le bouton « Lancer ». j = détail renvoyé par la base.
export function htmlResultat(j, { titre, anim = true } = {}) {
  const groupes = j.groups || [];
  return `<div class="resultat-jet" aria-live="polite">
    <div class="tete"><strong>${esc(titre || j.label || "Jet libre")}</strong>
      <span>${esc(j.expression)}${j.threshold_mode ? ` · réussite si ${signeSeuil(j.threshold_mode)} ${j.threshold}` : ""}</span></div>
    ${groupes.map((g) => `<div class="ligne-groupe">
        <span class="etiquette">${g.signe === -1 ? "− " : ""}${g.n}d${g.f}<em>${libelleGarde(g)}</em></span>
        <span class="des">${g.des.map((d) => htmlDe(d.v, g.f, d.g, anim)).join("")}</span>
        <span class="sous-total">${g.signe === -1 ? "−" : ""}${Math.abs(g.somme)}</span></div>`).join("")}
    ${j.modifier ? `<div class="ligne-groupe"><span class="etiquette">Modificateur</span><span></span><span class="sous-total">${nombreSigne(j.modifier)}</span></div>` : ""}
    <div class="total-jet">${htmlVerdict(j.success)}<span>Total</span><span class="valeur">${j.total}</span></div>
    ${LEGENDE}
  </div>`;
}

// Petits dés d'une ligne de l'historique.
export function htmlPetitsDes(j) {
  return `<span class="petit-de">${(j.groups || []).map((g) =>
    (g.signe === -1 ? `<span class="signe">−</span>` : "") + g.des.map((d) => htmlDe(d.v, g.f, d.g)).join(""))
    .join(`<span class="signe">+</span>`).replace(`<span class="signe">+</span><span class="signe">−</span>`, `<span class="signe">−</span>`)}${
    j.modifier ? ` <span class="signe">${nombreSigne(j.modifier)}</span>` : ""}</span>`;
}

export const PREREGLAGES = [
  { t: "Avantage", s: "2d20, garder le plus haut", expr: "2d20kh1", raison: "Avantage" },
  { t: "Désavantage", s: "2d20, garder le plus bas", expr: "2d20kl1", raison: "Désavantage" },
  { t: "Caractéristique", s: "4d6, garder les 3 plus hauts", expr: "4d6kh3", raison: "Tirage de caractéristique" },
  { t: "Garder & lancer", s: "6d10, garder les 3 plus hauts", expr: "6d10kh3", raison: "Réserve de dés" },
  { t: "Le pire de 3", s: "3d6, garder le plus bas", expr: "3d6kl1", raison: "Le pire de trois" },
  { t: "Mélange", s: "3d6 + 2d10 + 1d4 + 2", expr: "3d6 + 2d10 + 1d4 + 2", raison: "Dégâts combinés" },
];

// Ce qui dépend du système de jeu dans le lanceur (V11) : jet proposé à
// l'ouverture et préréglages en plus des génériques ci-dessus.
// Un système absent de cette liste reçoit les valeurs par défaut.
const DES_PAR_SYSTEME = {
  cthulhu7: { jetParDefaut: "1d100", prereglages: [
    { t: "Jet Cthulhu", s: "1d100 ≤ compétence", expr: "1d100", raison: "Compétence", mode: "le" }] },
  mothership: { jetParDefaut: "1d100", prereglages: [] },
};
export function desDuSysteme(systemId) {
  const s = DES_PAR_SYSTEME[systemId] || {};
  return { jetParDefaut: s.jetParDefaut || "1d20", prereglages: [...PREREGLAGES, ...(s.prereglages || [])] };
}

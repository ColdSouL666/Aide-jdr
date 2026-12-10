// Profil de jeu d'un PNJ, d'un mercenaire ou d'une créature pour Mothership
// (V13), d'après le « Mothership Instruction Manual » (2018) : les PNJ n'ont
// que Combat (qui sert aussi de sauvegarde d'Armure), Instinct (tout le
// reste), Coups (nombre de touches avant de mourir) et Loyauté. Pour une
// grosse créature, on peut suivre une Santé à la place des Coups.
//
//   Exemplaires : 3                       (facultatif : groupe ; ou des noms)
//   Combat 30   Instinct 25   Coups 2   Loyauté 40
//   Santé 60                              (facultatif : remplace les Coups)
//   Attaques
//   - Fusil à pompe 2d10
//   - Griffes 3d10 (agrippe la cible)
//   Compétences : Entraînement militaire, Commandement
//   Peur : sauvegarde de Peur à la première rencontre
//   Spécial :
//   Texte libre, sur plusieurs lignes.
import { esc } from "../ui.js";

export const MAX_EXEMPLAIRES = 30;
const VALEURS = ["Combat", "Instinct", "Loyauté"];

export const MODELE_PROFIL = `Combat 25   Instinct 25   Coups 2   Loyauté 40
Attaques
- Pistolet 1d10`;

export const DESCRIPTION = "Combat, Instinct, Loyauté, attaques, Coups (ou Santé) suivis en direct.";
export const AIDE_JETS = "Clique sur Combat, Instinct ou Loyauté pour lancer le d% (0 à 99, réussi si ≤ valeur, double = critique), sur une attaque pour le jet de Combat puis les dégâts. Combat sert aussi de sauvegarde d'Armure. Les jets vont dans le fil de la table (onglet Dés).";
export const SUIVI_ENREGISTRE = "Suivi enregistré ✓";
export const SUIVI_NON_ENREGISTRE = "Suivi non enregistré : ";
export const AIDE_FORMAT = `Exemplaires : 3                        ← facultatif : groupe (ou des noms séparés par des virgules)
Combat 30   Instinct 25   Coups 2   Loyauté 40
Santé 60                                ← facultatif : une Santé suivie à la place des Coups
Attaques
- Fusil à pompe 2d10                    ← une ligne par attaque : nom puis dégâts
- Griffes 3d10 (agrippe la cible)
Compétences : Entraînement militaire, Commandement
Peur : sauvegarde de Peur à la première rencontre
Spécial :
Texte libre, sur plusieurs lignes si besoin.`;

// d% du livre : 0 à 99, réussi si ≤ valeur.
export const jetValeur = (v) => ({ expr: "1d100 - 1", mode: "le", seuil: v, sous: `d% (0–99), réussite si ≤ ${v}` });

// Double (00, 11… 99) = critique ; 00 réussit toujours, 99 rate toujours.
// Pas de critique pour un jet « ≥ » (panique en 2d10).
export function niveauReussite(total, v, mode = "le") {
  if (mode !== "le" || v == null || total < 0 || total > 99 || total % 11 !== 0) return null;
  if (total === 0) return "réussite critique (00)";
  if (total === 99) return "échec critique (99)";
  return total <= v ? "réussite critique (double)" : "échec critique (double)";
}

const RE_VAL = /(?<!\p{L})(Combat|Instinct|Loyaut[ée]|Sant[ée]|Coups|Hits|Touches)\s*:?\s*(\d+)/giu;
const SECTIONS_LIBRES = [
  [/^comp[ée]tences?$/i, "competences"], [/^peur$/i, "peur"], [/^(?:sp[ée]cial|pouvoirs?|notes?)$/i, "special"],
  [/^vitesse$/i, "vitesse"]];
const RE_DES = /(\d*)[dD](\d+)(\s*[+\-−]\s*\d+)?/;

function nomValeur(m) {
  const k = m.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  return { combat: "Combat", instinct: "Instinct", loyaute: "Loyauté", sante: "Santé", coups: "Coups", hits: "Coups", touches: "Coups" }[k];
}

export function lireProfil(texte) {
  const p = { caracs: {}, attaques: [], exemplaires: null, textes: {}, avert: [], protection: 0 };
  let section = null;
  for (const brut of String(texte || "").replace(/\r/g, "").split("\n")) {
    const l = brut.trim().replace(/^·\s?/, "");
    if (!l) continue;
    let m;
    if ((m = l.match(/^exemplaires?\s*:\s*(.+)$/i))) {
      const v = m[1].trim();
      p.exemplaires = /^\d+$/.test(v)
        ? Array.from({ length: Math.max(1, Math.min(+v, MAX_EXEMPLAIRES)) }, () => "")
        : v.split(/\s*[,;]\s*/).filter(Boolean).slice(0, MAX_EXEMPLAIRES).map((x) => x.slice(0, 60));
      section = null; continue;
    }
    if (/^attaques?\s*:?$/i.test(l)) { section = "attaques"; continue; }
    const cle = l.match(/^([^:]+?)\s*:\s*(.*)$/);
    const libre = cle && SECTIONS_LIBRES.find(([re]) => re.test(cle[1].trim()));
    if (libre) {
      p.textes[libre[1]] = (p.textes[libre[1]] ? p.textes[libre[1]] + "\n" : "") + cle[2];
      section = libre[1]; continue;
    }
    const vals = [...l.matchAll(RE_VAL)];
    if (!/^[-•*]/.test(l) && vals.length && (vals.length >= 2 || section !== "attaques")) {
      for (const v of vals) p.caracs[nomValeur(v[1])] = +v[2];
      section = null; continue;
    }
    if (section === "attaques" || /^[-•*]/.test(l)) {
      const a = lireAttaque(l.replace(/^[-•*]\s*/, ""));
      if (a) { p.attaques.push(a); section = "attaques"; continue; }
    }
    if (section && section in p.textes) { p.textes[section] += (p.textes[section] ? "\n" : "") + l; continue; }
    p.avert.push(l);
  }
  if (p.avert.length) p.textes.special = [p.textes.special, ...p.avert].filter(Boolean).join("\n");
  for (const a of p.attaques) a.v = p.caracs.Combat ?? null;
  return p;
}

function lireAttaque(l) {
  const m = l.match(RE_DES);
  if (!m) return { nom: l.slice(0, 80), des: "", note: "", effet: false };
  const nom = l.slice(0, m.index).replace(/[\s,:–—-]+$/, "").trim() || "Attaque";
  const des = `${m[1] || 1}d${m[2]}${m[3] ? m[3].replace(/\s+/g, "").replace("−", "-") : ""}`.toUpperCase();
  const note = l.slice(m.index + m[0].length).replace(/^\s*(?:dgt|dmg|dégâts|degats)?\s*/i, "").trim().replace(/^\((.*)\)$/, "$1");
  return { nom: nom.slice(0, 80), des, note: note.slice(0, 120), effet: false };
}

export const estGroupe = (pr) => !!pr?.exemplaires;
const enSante = (pr) => pr.caracs["Santé"] != null;

export function resumeProfil(pr) {
  const c = pr.caracs;
  return [
    VALEURS.filter((k) => c[k] != null).map((k) => `${k} ${c[k]}`).join(", ") || "sans Combat ni Instinct",
    enSante(pr) ? `Santé ${c["Santé"]}` : `${c.Coups ?? 1} coup${(c.Coups ?? 1) > 1 ? "s" : ""}`,
    `${pr.attaques.length} attaque${pr.attaques.length > 1 ? "s" : ""}`,
    ...(pr.exemplaires ? [`groupe de ${pr.exemplaires.length}`] : []),
  ].join(" · ");
}

// --- Suivi en jeu : Coups restants (ou Santé) dans pv / max ---------------
const maximum = (pr) => (enSante(pr) ? pr.caracs["Santé"] : Math.max(1, pr.caracs.Coups || 1));

export function suiviInitial(pr) {
  const max = maximum(pr);
  if (!pr.exemplaires) return [{ nom: "", pv: max, max, grave: false }];
  return pr.exemplaires.map((n, i) => ({ nom: n || `Exemplaire ${i + 1}`, pv: max, max, grave: false }));
}

export function fusionnerSuivi(ancien, pr) {
  const neuf = suiviInitial(pr);
  const avant = Array.isArray(ancien) ? ancien : [];
  return neuf.map((e, i) => {
    const a = avant[i];
    if (!a) return e;
    const perdu = Math.max(0, (+a.max || 0) - (+a.pv || 0));
    return { ...e, pv: Math.max(0, e.max - perdu) };
  });
}

export function suiviValide(tracking, pr) {
  const t = Array.isArray(tracking) ? tracking.filter((x) => x && typeof x === "object") : [];
  if (!t.length) return suiviInitial(pr);
  if (!pr.exemplaires) return fusionnerSuivi(t.slice(0, 1), pr);
  const base = fusionnerSuivi(t, pr);
  const max = maximum(pr);
  for (let i = base.length; i < Math.min(t.length, MAX_EXEMPLAIRES); i++) {
    base.push({ nom: String(t[i].nom || `Exemplaire ${i + 1}`).slice(0, 60), pv: Math.max(0, Math.min(max, +t[i].pv || 0)), max, grave: false });
  }
  return base;
}

export function ajusterSuivi(e, cle, pas) { e.pv = Math.max(0, Math.min(e.max, (+e.pv || 0) + pas)); }

export function nouvelExemplaire(pr, suivi) {
  const max = maximum(pr);
  return { nom: `Exemplaire ${suivi.length + 1}`, pv: max, max, grave: false };
}

export function soigner(suivi) { suivi.forEach((s) => { s.pv = s.max; }); }

// Santé : les dégâts sont retirés tels quels (l'armure est une sauvegarde).
export function blesser(e, degats) {
  const d = Math.max(0, Math.trunc(degats));
  e.pv = Math.max(0, e.pv - d);
  return d;
}

// --- Affichage -------------------------------------------------------------

function jauge(e, i, sante) {
  const pct = e.max ? Math.max(0, Math.min(100, (e.pv / e.max) * 100)) : 0;
  const hors = e.pv <= 0;
  const libelle = e.nom || (sante ? "Santé" : "Coups restants");
  const badge = hors ? `<span class="badge etat-hors">${sante ? "À 0 de Santé" : "Mort"}</span>`
    : e.pv < e.max ? `<span class="badge etat-blesse">Touché</span>` : "";
  return `<div class="jauge-pnj jauge-ms${hors ? " hors" : ""}">
    <div><div class="j-tete"><span class="j-nom">${esc(libelle)} ${badge}</span>
      <span class="j-val">${sante ? "Santé" : "Coups"} <b>${e.pv}</b> / ${e.max}</span></div>
      <div class="barre-pv ${pct <= 25 ? "bas" : pct <= 50 ? "moyen" : ""}"><i style="width:${pct}%"></i></div></div>
    <div class="j-boutons">
      ${sante ? `<button type="button" class="secondaire" data-suivi="${i}" data-cle="pv" data-pas="-1" aria-label="${esc(libelle)} : moins 1">−</button>
        <button type="button" class="secondaire" data-suivi="${i}" data-cle="pv" data-pas="1" aria-label="${esc(libelle)} : plus 1">+</button>
        <input type="number" min="0" max="999" inputmode="numeric" placeholder="dég." data-blessure="${i}" aria-label="Dégâts subis par ${esc(libelle)}">
        <button type="button" class="principal petit" data-blesser="${i}">Blesser</button>`
      : `<button type="button" class="principal petit" data-suivi="${i}" data-cle="pv" data-pas="-1">Touché (−1)</button>
        <button type="button" class="secondaire petit" data-suivi="${i}" data-cle="pv" data-pas="1" aria-label="${esc(libelle)} : un coup de plus">+1</button>`}
    </div>
  </div>`;
}

export function htmlProfil(pr, suivi, o = {}) {
  const inter = !!o.interactif;
  const groupe = estGroupe(pr);
  const sante = enSante(pr);
  const c = pr.caracs;
  const bouton = (attrs, contenu, cls) => inter ? `<button type="button" class="${cls}" ${attrs}>${contenu}</button>` : `<span class="${cls}">${contenu}</span>`;
  const vals = VALEURS.filter((k) => c[k] != null).map((k) =>
    bouton(`data-jet="pct" data-nom="${k}" data-v="${c[k]}" title="Lancer le d% ≤ ${c[k]}"`, `<span class="nom">${k}</span><b>${c[k]}</b><small>&nbsp;</small>`, "val")).join("");
  const puces = [
    sante ? `<span class="puce">Santé <b>${c["Santé"]}</b>${groupe ? " chacun" : ""}</span>` : `<span class="puce">Coups <b>${c.Coups ?? 1}</b>${groupe ? " chacun" : ""}</span>`,
    c.Combat != null ? `<span class="puce">Sauvegarde d'Armure <b>${c.Combat}</b></span>` : "",
    pr.textes.vitesse ? `<span class="puce">Vitesse <b>${esc(pr.textes.vitesse)}</b></span>` : "",
  ].join("");

  let blocSuivi = "";
  if (inter) {
    blocSuivi = groupe
      ? `<h4 class="titre-suivi">Exemplaires (${suivi.length}) <small>suivis un par un</small></h4>
         ${suivi.map((e, i) => jauge(e, i, sante)).join("")}
         <div class="en-ligne groupe-actions">
           <button type="button" class="secondaire petit" data-ajout-exemplaire ${suivi.length >= MAX_EXEMPLAIRES ? "disabled" : ""}>+ Ajouter un exemplaire</button>
           <button type="button" class="secondaire petit" data-soigner>↺ Tout remettre à neuf</button></div>`
      : `<h4 class="titre-suivi">Suivi en jeu</h4>
         ${suivi[0] ? jauge(suivi[0], 0, sante) : ""}
         <div class="en-ligne groupe-actions"><button type="button" class="secondaire petit" data-soigner>↺ Remettre à neuf</button></div>`;
  } else if (groupe) {
    blocSuivi = `<h4 class="titre-suivi">Exemplaires (${pr.exemplaires.length})</h4>
      <p class="aide">${pr.exemplaires.map((n, i) => esc(n || `Exemplaire ${i + 1}`)).join(", ")}</p>`;
  }

  const attaques = pr.attaques.map((a, i) => `<div class="attaque">
      <span class="a-nom">${esc(a.nom)}${a.note ? `<em>${esc(a.note)}</em>` : ""}</span>
      ${a.v != null ? bouton(`data-jet="attaque" data-i="${i}" title="Jet de Combat : d% ≤ ${a.v}"`, `<b>Combat ${a.v}</b>`, "bouton-jet") : "<span></span>"}
      ${a.des ? bouton(`data-jet="des" data-des="${esc(a.des)}" data-nom="${esc(a.nom)} (dégâts)"`, `💥 Dégâts <b>${esc(a.des)}</b>`, "bouton-degats") : "<span></span>"}
    </div>`).join("");
  const qui = inter && groupe && suivi.length ? `<label class="en-ligne-label qui-agit">Qui agit ?
      <select id="qui-agit">${suivi.map((e, i) => `<option value="${i}" ${e.pv <= 0 ? "disabled" : ""}>${esc(e.nom)}${e.pv <= 0 ? " (hors de combat)" : ""}</option>`).join("")}</select></label>` : "";
  const t = pr.textes;
  return `<div class="profil-corps">
    <div class="profil-haut">
      <div><div class="caracs-pnj">${vals}</div>
        <div class="derives-pnj">${puces}</div></div>
      ${blocSuivi ? `<div>${blocSuivi}</div>` : ""}
    </div>
    ${pr.attaques.length ? `<h4>🗡️ Attaques</h4>${qui}${attaques}` : ""}
    ${t.competences ? `<p class="texte-libre"><strong>Compétences :</strong> ${esc(t.competences)}</p>` : ""}
    ${t.peur ? `<p class="texte-libre"><strong>Peur :</strong> ${esc(t.peur)}</p>` : ""}
    ${t.special ? `<p class="texte-libre"><strong>Spécial :</strong> ${esc(t.special)}</p>` : ""}
  </div>`;
}

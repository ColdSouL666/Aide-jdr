// Profil de jeu d'un PNJ ou d'une créature pour Mothership 1re édition (V13).
// Même principe que pour Cthulhu : le meneur écrit (ou colle) le profil en
// texte, le site le lit, permet de lancer les jets et suit la Santé et les
// Blessures de chaque exemplaire.
//
//   Exemplaires : 3                       (facultatif : groupe ; ou des noms)
//   Combat 50   Instinct 40   Loyauté 30  (Loyauté : facultatif)
//   Santé 20   Blessures 2   Armure 5     (« Coups 2 (20) » est aussi compris)
//   Attaques
//   - Griffes 2d10
//   - Fusil à impulsion 3d10 (longue portée)
//   Compétences : Pilotage, Piratage
//   Peur : jet de Peur à la première rencontre
//   Spécial :
//   Texte libre, sur plusieurs lignes.
import { esc } from "../ui.js";

export const MAX_EXEMPLAIRES = 30;
const VALEURS = ["Combat", "Instinct", "Loyauté"];

export const MODELE_PROFIL = `Combat 40   Instinct 30
Santé 15   Blessures 1   Armure 0
Attaques
- Poings 1d10`;

export const DESCRIPTION = "Combat, Instinct, attaques, Santé et Blessures suivies en direct.";
export const AIDE_JETS = "Clique sur Combat, Instinct ou Loyauté pour lancer 1D100 (réussite si ≤ valeur, double = critique), sur une attaque pour le jet de Combat puis les dégâts. Les jets vont dans le fil de la table (onglet Dés).";
export const SUIVI_ENREGISTRE = "Santé et Blessures enregistrées ✓";
export const SUIVI_NON_ENREGISTRE = "Santé non enregistrée : ";
export const AIDE_FORMAT = `Exemplaires : 3                      ← facultatif : groupe (ou des noms séparés par des virgules)
Combat 50   Instinct 40   Loyauté 30  ← Loyauté seulement pour les PNJ qui en ont
Santé 20   Blessures 2   Armure 5     ← « Coups 2 (20) » marche aussi (2 Blessures de 20)
Attaques
- Griffes 2d10                        ← une ligne par attaque : nom puis dégâts
- Fusil à impulsion 3d10 (longue portée)
Compétences : Pilotage, Piratage
Peur : jet de Peur à la première rencontre
Spécial :
Texte libre, sur plusieurs lignes si besoin.`;

// Jet d'une valeur : 1D100 ≤ valeur (mêmes chances que le 0–99 « sous la valeur »).
export const jetValeur = (v) => ({ expr: "1d100", mode: "le", seuil: v, sous: `1D100, réussite si ≤ ${v}` });

// Critique sur un double (11, 22… 99, et 100 qui vaut 00). Pas de critique pour un jet « ≥ ».
export function niveauReussite(total, v, mode = "le") {
  if (mode !== "le" || v == null) return null;
  const double = total === 100 || (total % 11 === 0 && total > 0);
  if (!double) return null;
  return total <= v ? "réussite critique (double)" : "échec critique (double)";
}

const RE_VAL = /(?<!\p{L})(Combat|Instinct|Loyaut[ée]|Sant[ée]|Blessures?|Armure|PA)\s*:?\s*(\d+)/giu;
const RE_COUPS = /(?<!\p{L})(?:Coups|Hits|Touches)\s*:?\s*(\d+)\s*\(\s*(\d+)\s*\)/iu;
const RE_DES = /(\d*)[dD](\d+)(\s*[+\-−]\s*\d+)?/;
const SECTIONS_LIBRES = [
  [/^comp[ée]tences?$/i, "competences"], [/^peur$/i, "peur"], [/^(?:sp[ée]cial|pouvoirs?|notes?)$/i, "special"],
  [/^vitesse$/i, "vitesse"]];

function nomValeur(m) {
  const k = m.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  return { combat: "Combat", instinct: "Instinct", loyaute: "Loyauté", sante: "Santé", blessure: "Blessures",
    blessures: "Blessures", armure: "Armure", pa: "Armure" }[k];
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
    const coups = l.match(RE_COUPS);
    const vals = [...l.matchAll(RE_VAL)];
    if (!/^[-•*]/.test(l) && (coups || (vals.length && (vals.length >= 2 || section !== "attaques")))) {
      for (const v of vals) p.caracs[nomValeur(v[1])] = +v[2];
      if (coups) { p.caracs.Blessures = +coups[1]; p.caracs["Santé"] = +coups[2]; }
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
  p.protection = p.caracs.Armure || 0;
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

export function resumeProfil(pr) {
  const c = pr.caracs;
  return [
    VALEURS.filter((k) => c[k] != null).map((k) => `${k} ${c[k]}`).join(", ") || "sans Combat ni Instinct",
    c["Santé"] != null ? `Santé ${c["Santé"]} × ${c.Blessures ?? 1} Blessure${(c.Blessures ?? 1) > 1 ? "s" : ""}` : "sans Santé",
    `${pr.attaques.length} attaque${pr.attaques.length > 1 ? "s" : ""}`,
    ...(pr.exemplaires ? [`groupe de ${pr.exemplaires.length}`] : []),
  ].join(" · ");
}

// --- Suivi en jeu : Santé (pv / max) et Blessures (pm / maxPm) ------------
const maxima = (pr) => ({ max: pr.caracs["Santé"] || 0, maxPm: Math.max(1, pr.caracs.Blessures || 1) });

export function suiviInitial(pr) {
  const { max, maxPm } = maxima(pr);
  const un = (nom) => ({ nom, pv: max, max, pm: 0, maxPm, grave: false });
  if (!pr.exemplaires) return [un("")];
  return pr.exemplaires.map((n, i) => un(n || `Exemplaire ${i + 1}`));
}

export function fusionnerSuivi(ancien, pr) {
  const neuf = suiviInitial(pr);
  const avant = Array.isArray(ancien) ? ancien : [];
  return neuf.map((e, i) => {
    const a = avant[i];
    if (!a) return e;
    const perdu = Math.max(0, (+a.max || 0) - (+a.pv || 0));
    const pm = Math.min(e.maxPm, Math.max(0, +a.pm || 0));
    return { ...e, pv: pm >= e.maxPm ? 0 : Math.max(0, e.max - perdu), pm };
  });
}

export function suiviValide(tracking, pr) {
  const t = Array.isArray(tracking) ? tracking.filter((x) => x && typeof x === "object") : [];
  if (!t.length) return suiviInitial(pr);
  if (!pr.exemplaires) return fusionnerSuivi(t.slice(0, 1), pr);
  const base = fusionnerSuivi(t, pr);
  const { max, maxPm } = maxima(pr);
  for (let i = base.length; i < Math.min(t.length, MAX_EXEMPLAIRES); i++) {
    const pm = Math.min(maxPm, Math.max(0, +t[i].pm || 0));
    base.push({ nom: String(t[i].nom || `Exemplaire ${i + 1}`).slice(0, 60), pv: pm >= maxPm ? 0 : Math.max(0, Math.min(max, +t[i].pv || 0)), max, pm, maxPm, grave: false });
  }
  return base;
}

// − / + : cle « pv » = Santé, « pm » = Blessures.
export function ajusterSuivi(e, cle, pas) {
  if (cle === "pv") e.pv = Math.max(0, Math.min(e.max, (+e.pv || 0) + pas));
  else {
    e.pm = Math.max(0, Math.min(e.maxPm, (+e.pm || 0) + pas));
    if (e.pm >= e.maxPm) e.pv = 0; else if (e.pv <= 0) e.pv = e.max;
  }
}

export function nouvelExemplaire(pr, suivi) {
  const { max, maxPm } = maxima(pr);
  return { nom: `Exemplaire ${suivi.length + 1}`, pv: max, max, pm: 0, maxPm, grave: false };
}

export function soigner(suivi) { suivi.forEach((s) => { s.pv = s.max; s.pm = 0; s.grave = false; }); }

// Dégâts moins l'armure ; à 0 de Santé, une Blessure et la Santé repart au
// maximum (le reste des dégâts continue). Toutes les Blessures : hors de combat.
export function blesser(e, degats, protection = 0) {
  const d = Math.max(0, Math.trunc(degats) - Math.max(0, protection));
  let reste = d;
  while (reste > 0 && e.pm < e.maxPm) {
    if (reste < e.pv) { e.pv -= reste; reste = 0; break; }
    reste -= e.pv;
    e.pm += 1;
    e.pv = e.pm >= e.maxPm ? 0 : e.max;
  }
  return d;
}

// --- Affichage -------------------------------------------------------------

function jauges(e, i, protection) {
  const pct = e.max ? Math.max(0, Math.min(100, (e.pv / e.max) * 100)) : 0;
  const hors = e.pm >= e.maxPm;
  const libelle = e.nom || "Santé";
  const badge = hors ? `<span class="badge etat-hors">Hors de combat</span>`
    : e.pm > 0 ? `<span class="badge etat-grave">${e.pm} Blessure${e.pm > 1 ? "s" : ""}</span>`
    : e.pv < e.max ? `<span class="badge etat-blesse">Touché</span>` : "";
  return `<div class="jauge-pnj jauge-ms${hors ? " hors" : ""}">
    <div><div class="j-tete"><span class="j-nom">${esc(libelle)} ${badge}</span>
      <span class="j-val">Santé <b>${e.pv}</b> / ${e.max} · Blessures <b>${e.pm}</b> / ${e.maxPm}</span></div>
      <div class="barre-pv ${pct <= 25 ? "bas" : pct <= 50 ? "moyen" : ""}"><i style="width:${pct}%"></i></div></div>
    <div class="j-boutons">
      <button type="button" class="secondaire" data-suivi="${i}" data-cle="pv" data-pas="-1" aria-label="${esc(libelle)} : Santé moins 1">−</button>
      <button type="button" class="secondaire" data-suivi="${i}" data-cle="pv" data-pas="1" aria-label="${esc(libelle)} : Santé plus 1">+</button>
      <input type="number" min="0" max="999" inputmode="numeric" placeholder="dég." data-blessure="${i}" aria-label="Dégâts subis par ${esc(libelle)}">
      <button type="button" class="principal petit" data-blesser="${i}">Blesser</button>
      <button type="button" class="secondaire petit" data-suivi="${i}" data-cle="pm" data-pas="1" title="Ajouter une Blessure">+1 Blessure</button>
    </div>
    ${protection ? `<label class="case ligne-protection"><input type="checkbox" data-protection="${i}" checked> déduire l'armure (${protection})</label>` : ""}
  </div>`;
}

export function htmlProfil(pr, suivi, o = {}) {
  const inter = !!o.interactif;
  const groupe = estGroupe(pr);
  const c = pr.caracs;
  const bouton = (attrs, contenu, cls) => inter ? `<button type="button" class="${cls}" ${attrs}>${contenu}</button>` : `<span class="${cls}">${contenu}</span>`;
  const vals = VALEURS.filter((k) => c[k] != null).map((k) =>
    bouton(`data-jet="pct" data-nom="${k}" data-v="${c[k]}" title="Lancer 1D100 ≤ ${c[k]}"`, `<span class="nom">${k}</span><b>${c[k]}</b><small>&nbsp;</small>`, "val")).join("");
  const puces = [
    c["Santé"] != null ? `<span class="puce">Santé <b>${c["Santé"]}</b>${groupe ? " chacun" : ""}</span>` : "",
    `<span class="puce">Blessures <b>${c.Blessures ?? 1}</b></span>`,
    c.Armure ? `<span class="puce">Armure <b>${c.Armure}</b></span>` : "",
    pr.textes.vitesse ? `<span class="puce">Vitesse <b>${esc(pr.textes.vitesse)}</b></span>` : "",
  ].join("");

  let blocSuivi = "";
  if (inter) {
    blocSuivi = groupe
      ? `<h4 class="titre-suivi">Exemplaires (${suivi.length}) <small>suivis un par un</small></h4>
         ${suivi.map((e, i) => jauges(e, i, pr.protection)).join("")}
         <div class="en-ligne groupe-actions">
           <button type="button" class="secondaire petit" data-ajout-exemplaire ${suivi.length >= MAX_EXEMPLAIRES ? "disabled" : ""}>+ Ajouter un exemplaire</button>
           <button type="button" class="secondaire petit" data-soigner>↺ Tout remettre à neuf</button></div>`
      : `<h4 class="titre-suivi">Suivi en jeu</h4>
         ${suivi[0] ? jauges(suivi[0], 0, pr.protection) : ""}
         <div class="en-ligne groupe-actions"><button type="button" class="secondaire petit" data-soigner>↺ Remettre à neuf</button></div>`;
  } else if (groupe) {
    blocSuivi = `<h4 class="titre-suivi">Exemplaires (${pr.exemplaires.length})</h4>
      <p class="aide">${pr.exemplaires.map((n, i) => esc(n || `Exemplaire ${i + 1}`)).join(", ")}</p>`;
  }

  const attaques = pr.attaques.map((a, i) => `<div class="attaque">
      <span class="a-nom">${esc(a.nom)}${a.note ? `<em>${esc(a.note)}</em>` : ""}</span>
      ${a.v != null ? bouton(`data-jet="attaque" data-i="${i}" title="Jet de Combat : 1D100 ≤ ${a.v}"`, `<b>Combat ${a.v}</b>`, "bouton-jet") : "<span></span>"}
      ${a.des ? bouton(`data-jet="des" data-des="${esc(a.des)}" data-nom="${esc(a.nom)} (dégâts)"`, `💥 Dégâts <b>${esc(a.des)}</b>`, "bouton-degats") : "<span></span>"}
    </div>`).join("");
  const qui = inter && groupe && suivi.length ? `<label class="en-ligne-label qui-agit">Qui agit ?
      <select id="qui-agit">${suivi.map((e, i) => `<option value="${i}" ${e.pm >= e.maxPm ? "disabled" : ""}>${esc(e.nom)}${e.pm >= e.maxPm ? " (hors de combat)" : ""}</option>`).join("")}</select></label>` : "";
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

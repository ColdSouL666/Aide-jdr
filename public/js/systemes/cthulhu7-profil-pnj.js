// Profil de jeu d'un PNJ pour L'Appel de Cthulhu V7 (V8, rangé dans le module
// du système en V12) : statistiques simplifiées des personnages et
// monstres, écrites comme dans les livres. Le même texte sert à l'import
// (bloc « Profil : ») et à la modification sur la fiche.
//
//   Exemplaires : 4                      (facultatif : profil de groupe ;
//                                         ou des noms séparés par des virgules)
//   FOR 55   CON 50   TAI 55   DEX 50   INT 50     (« – » pour une case vide)
//   APP 45   POU 45   ÉDU 60   SAN 40   PV 10      ((texte) après une valeur = remarque)
//   Imp : 0   Carrure : 0   MVT : 6/12 (en volant)   PM : 9
//   Attaques par round : 1
//   Combat
//   - Couteau 40 % (20/8), dégâts 1D4+2
//   - Titiller 40 % (20/8), effet 1D6+1 (rounds)
//   Esquive 25 % (12/5)
//   Protection : 2 points (peau)          (le nombre du début est déduit des blessures)
//   Compétences : Discrétion 30 %, Écouter 30 %
//   Perte de SAN : 0/1D6 à la vue de la créature
//   Sortilèges : Appeler le Noir
//   Pouvoirs :
//   Texte libre, sur plusieurs lignes.
import { esc } from "../ui.js";

export const MAX_EXEMPLAIRES = 30;
export const NOMS_CARACS = ["FOR", "CON", "TAI", "DEX", "INT", "APP", "POU", "ÉDU", "SAN"];

const RE_CARAC = /(?<!\p{L})(FOR|CON|TAI|DEX|INT|APP|POU|ÉDU|EDU|SAN|PV|PM)\s*:?\s*(\d+|[–—-](?!\s*\d))(?!\p{L})\*?(?:\s*\(([^)]*)\))?/gu;
const RE_DERIVE = /(?<!\p{L})(Imp|Impact|Carrure|MVT)\s*:\s*([+\-–]?[\dDd+\/]+)(?:\s*\(([^)]*)\))?/giu;
const RE_ATTAQUE = /^(.+?)\s+(\d+)\s*%\s*(?:\(\s*(\d+)\s*\/\s*(\d+)\s*\))?\s*,?\s*(?:(dégâts|degats|dommages|effet)\s*:?\s*([0-9dD+\-\s]+?)(?=\s*(?:\(|,|$)))?\s*,?\s*(.*)$/iu;
const SECTIONS_LIBRES = [
  [/^sortil[èe]ges?$/i, "sortileges"], [/^pouvoirs?(?: distinctifs| spéciaux| speciaux)?$/i, "pouvoirs"],
  [/^(?:protection|armure)$/i, "protection"], [/^perte de (?:san|sant[ée] mentale)$/i, "perteSan"],
  [/^attaques? par round$/i, "attaquesRound"], [/^notes?$/i, "pouvoirs"]];

export const MODELE_PROFIL = `FOR 50   CON 50   TAI 50   DEX 50   INT 50
APP 50   POU 50   ÉDU 50   SAN 50   PV 10
Imp : 0   Carrure : 0   MVT : 8   PM : 10
Combat
- Corps à corps 25 % (12/5), dégâts 1D3
Esquive 25 % (12/5)
Compétences : Discrétion 20 %, Écouter 20 %`;

// Textes de la page PNJ (V12 : sortis de pages-pnj.js).
export const DESCRIPTION = "Caractéristiques, combat, compétences, PV suivis en direct.";
export const AIDE_JETS = "Clique sur une valeur pour lancer 1D100 (½ et ⅕ en petit), ou sur des dégâts pour les lancer. Les jets vont dans le fil de la table (onglet Dés).";
export const SUIVI_ENREGISTRE = "PV et PM enregistrés ✓";
export const SUIVI_NON_ENREGISTRE = "PV non enregistrés : ";
export const AIDE_FORMAT = `Exemplaires : 4                     ← facultatif : profil de groupe
  (ou des noms : Tête noire au couteau, Tête noire à la batte, …)
FOR 55   CON 50   TAI 55   DEX 50   INT 50     ← « – » pour une case vide
APP 45   POU 45   ÉDU 60   SAN 40   PV 10      ← (texte) après une valeur = remarque
Imp : 0   Carrure : 0   MVT : 6/12 (en volant)   PM : 9
Attaques par round : 1
Combat
- Couteau 40 % (20/8), dégâts 1D4+2          ← une ligne par attaque
- Titiller 40 % (20/8), effet 1D6+1 (rounds)  ← « effet » au lieu de « dégâts »
Esquive 25 % (12/5)
Protection : 2 points (peau)                  ← le nombre est déduit des blessures
Compétences : Discrétion 30 %, Écouter 30 %
Perte de SAN : 0/1D6 à la vue de la créature
Sortilèges : Appeler le Noir
Pouvoirs :
Texte libre, sur plusieurs lignes si besoin.`;

// Jet d'une valeur du profil (caractéristique, compétence, attaque) : 1D100 ≤ valeur.
export const jetValeur = (v) => ({ expr: "1d100", mode: "le", seuil: v, sous: `1D100, réussite si ≤ ${v}` });

// Lit le texte d'un profil. Renvoie toujours un objet ; les lignes non comprises
// sont gardées dans les pouvoirs et signalées dans « avert ».
export function lireProfil(texte) {
  const p = { caracs: {}, remarques: {}, derives: {}, attaques: [], esquive: null, competences: [],
    exemplaires: null, textes: {}, avert: [], protection: 0 };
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
    if (/^combat\s*:?$/i.test(l)) { section = "combat"; continue; }
    if ((m = l.match(/^comp[ée]tences\s*:?\s*(.*)$/i))) { section = "competences"; if (m[1]) lireCompetences(p, m[1]); continue; }
    if ((m = l.match(/^esquive\s*:?\s*(\d+)\s*%?/i))) { p.esquive = +m[1]; section = null; continue; }
    const cle = l.match(/^([^:]+?)\s*:\s*(.*)$/);
    const libre = cle && SECTIONS_LIBRES.find(([re]) => re.test(cle[1].trim()));
    if (libre) {
      p.textes[libre[1]] = (p.textes[libre[1]] ? p.textes[libre[1]] + "\n" : "") + cle[2];
      section = libre[1]; continue;
    }
    const caracs = [...l.matchAll(RE_CARAC)], derives = [...l.matchAll(RE_DERIVE)];
    if (caracs.length + derives.length >= 2 || (caracs.length + derives.length === 1 && !section)) {
      for (const c of caracs) {
        const nom = c[1] === "EDU" ? "ÉDU" : c[1];
        p.caracs[nom] = /^\d+$/.test(c[2]) ? +c[2] : null;
        if (c[3]) p.remarques[nom] = c[3];
      }
      for (const d of derives) {
        const n = d[1].toLowerCase();
        p.derives[n.startsWith("imp") ? "Imp" : n === "carrure" ? "Carrure" : "MVT"] = d[2] + (d[3] ? ` (${d[3]})` : "");
      }
      continue;
    }
    if (section === "combat" || /^[-•*]/.test(l)) {
      const a = lireAttaque(l.replace(/^[-•*]\s*/, ""));
      if (a) { p.attaques.push(a); section = "combat"; continue; }
    }
    if (section === "competences") { lireCompetences(p, l); continue; }
    if (section && section in p.textes) { p.textes[section] += (p.textes[section] ? "\n" : "") + l; continue; }
    p.avert.push(l);
  }
  if (p.avert.length) p.textes.pouvoirs = [p.textes.pouvoirs, ...p.avert].filter(Boolean).join("\n");
  const prot = (p.textes.protection || "").match(/^\s*(\d+)/);
  p.protection = prot ? +prot[1] : 0;
  return p;
}

function lireAttaque(l) {
  const m = l.match(RE_ATTAQUE);
  if (!m) return null;
  const note = (m[7] || "").trim().replace(/^\((.*)\)$/, "$1");
  return { nom: m[1].trim().slice(0, 80), v: +m[2], des: m[6] ? m[6].replace(/\s+/g, "").toUpperCase() : "",
    effet: /effet/i.test(m[5] || ""), note };
}

function lireCompetences(p, texte) {
  for (const morceau of texte.split(/\s*,\s*/).filter(Boolean)) {
    const m = morceau.match(/^(.+?)\s+(\d+)\s*%?\.?$/);
    if (m) p.competences.push({ nom: m[1], v: +m[2] }); else p.avert.push(morceau);
  }
}

export const estGroupe = (pr) => !!pr?.exemplaires;

// Ce que le profil contient vraiment (pour l'aperçu).
export function resumeProfil(pr) {
  const nbC = Object.values(pr.caracs).filter((v) => v != null).length;
  return [
    `${nbC} valeur${nbC > 1 ? "s" : ""} (caractéristiques, SAN, PV, PM)`,
    `${pr.attaques.length} attaque${pr.attaques.length > 1 ? "s" : ""}${pr.esquive != null ? " + esquive" : ""}`,
    `${pr.competences.length} compétence${pr.competences.length > 1 ? "s" : ""}`,
    ...(pr.exemplaires ? [`groupe de ${pr.exemplaires.length}`] : []),
  ].join(" · ");
}

// --- Suivi en jeu (PV / PM) ----------------------------------------------

// Un exemplaire : { nom, pv, max, pm, maxPm, grave }
export function suiviInitial(pr) {
  const pv = pr.caracs.PV || 0, pm = pr.caracs.PM || 0;
  if (!pr.exemplaires) return [{ nom: "", pv, max: pv, pm, maxPm: pm, grave: false }];
  return pr.exemplaires.map((n, i) => ({ nom: n || `Exemplaire ${i + 1}`, pv, max: pv, grave: false }));
}

// Après une modification du profil : garde les PV en cours quand c'est possible.
export function fusionnerSuivi(ancien, pr) {
  const neuf = suiviInitial(pr);
  const avant = Array.isArray(ancien) ? ancien : [];
  return neuf.map((e, i) => {
    const a = avant[i];
    if (!a) return e;
    const r = { ...e };
    // Les blessures déjà reçues sont gardées, même si le maximum change.
    const perdu = Math.max(0, (+a.max || 0) - (+a.pv || 0));
    r.pv = Math.max(0, e.max - perdu);
    r.grave = !!a.grave && r.pv < r.max;
    if (e.maxPm != null && a.maxPm != null) r.pm = Math.max(0, e.maxPm - Math.max(0, (+a.maxPm || 0) - (+a.pm || 0)));
    return r;
  });
}

// Suivi lu en base, rendu cohérent avec le profil (nombre d'exemplaires, maxima).
export function suiviValide(tracking, pr) {
  const t = Array.isArray(tracking) ? tracking.filter((x) => x && typeof x === "object") : [];
  if (!t.length) return suiviInitial(pr);
  if (!pr.exemplaires) return fusionnerSuivi(t.slice(0, 1), pr);
  // Groupe : les exemplaires ajoutés en jeu sont gardés.
  const base = fusionnerSuivi(t, pr);
  const pv = pr.caracs.PV || 0;
  for (let i = base.length; i < Math.min(t.length, MAX_EXEMPLAIRES); i++) {
    base.push({ nom: String(t[i].nom || `Exemplaire ${i + 1}`).slice(0, 60), pv: Math.max(0, Math.min(pv, +t[i].pv || 0)), max: pv, grave: !!t[i].grave });
  }
  return base;
}

// Boutons − / + d'une jauge (cle : "pv" ou "pm").
export function ajusterSuivi(e, cle, pas) {
  const max = cle === "pv" ? e.max : e.maxPm;
  e[cle] = Math.max(0, Math.min(max, (+e[cle] || 0) + pas));
  if (cle === "pv" && e.pv >= e.max) e.grave = false;
}

// Exemplaire ajouté en jeu à un profil de groupe.
export function nouvelExemplaire(pr, suivi) {
  const pv = pr.caracs.PV || 0;
  return { nom: `Exemplaire ${suivi.length + 1}`, pv, max: pv, grave: false };
}

export function soigner(suivi) {
  suivi.forEach((s) => { s.pv = s.max; s.grave = false; if (s.maxPm != null) s.pm = s.maxPm; });
}

export function blesser(e, degats, protection = 0) {
  const d = Math.max(0, Math.trunc(degats) - Math.max(0, protection));
  if (d >= Math.ceil(e.max / 2) && d > 0) e.grave = true;
  e.pv = Math.max(0, e.pv - d);
  return d;
}

// Niveau de réussite d'un jet de pourcentage (pas de critique).
export function niveauReussite(total, v) {
  if (total > v) return null;
  if (total <= Math.floor(v / 5)) return `extrême (≤ ${Math.floor(v / 5)})`;
  if (total <= Math.floor(v / 2)) return `majeure (≤ ${Math.floor(v / 2)})`;
  return "ordinaire";
}

// --- Affichage -------------------------------------------------------------

const div = (v) => `${Math.floor(v / 2)} · ${Math.floor(v / 5)}`;

function jauge(e, i, cle, protection) {
  const pv = cle === "pv";
  const v = pv ? e.pv : e.pm, max = pv ? e.max : e.maxPm;
  const pct = max ? Math.max(0, Math.min(100, (v / max) * 100)) : 0;
  const etatPv = !pv ? "" : v <= 0 ? `<span class="badge etat-hors">Hors de combat</span>`
    : e.grave ? `<span class="badge etat-grave">Blessure grave</span>`
    : v < max ? `<span class="badge etat-blesse">Blessé</span>` : "";
  const libelle = e.nom || (pv ? "Points de vie" : "Points de magie");
  return `<div class="jauge-pnj${pv && v <= 0 ? " hors" : ""}">
    <div><div class="j-tete"><span class="j-nom">${esc(pv ? libelle : "Points de magie")} ${etatPv}</span>
      <span class="j-val"><b>${v}</b> / ${max}</span></div>
      <div class="barre-pv ${pct <= 25 ? "bas" : pct <= 50 ? "moyen" : ""}"><i style="width:${pct}%"></i></div></div>
    <div class="j-boutons">
      <button type="button" class="secondaire" data-suivi="${i}" data-cle="${cle}" data-pas="-1" aria-label="${esc(libelle)} : moins 1">−</button>
      <button type="button" class="secondaire" data-suivi="${i}" data-cle="${cle}" data-pas="1" aria-label="${esc(libelle)} : plus 1">+</button>
      ${pv ? `<input type="number" min="0" max="999" inputmode="numeric" placeholder="dég." data-blessure="${i}" aria-label="Dégâts subis par ${esc(libelle)}">
        <button type="button" class="principal petit" data-blesser="${i}">Blesser</button>` : ""}
    </div>
    ${pv && protection ? `<label class="case ligne-protection"><input type="checkbox" data-protection="${i}" checked> déduire la protection (${protection})</label>` : ""}
  </div>`;
}

// pr : profil lu ; suivi : exemplaires ; o.interactif : boutons actifs (sinon aperçu).
export function htmlProfil(pr, suivi, o = {}) {
  const inter = !!o.interactif;
  const groupe = estGroupe(pr);
  const c = pr.caracs;
  const bouton = (attrs, contenu, cls) => inter ? `<button type="button" class="${cls}" ${attrs}>${contenu}</button>` : `<span class="${cls}">${contenu}</span>`;

  const caracs = NOMS_CARACS.map((n) => {
    const v = c[n], rem = pr.remarques[n];
    if (v == null) return `<span class="val vide" title="${n} : sans objet"><span class="nom">${n}</span><b>–</b><small>&nbsp;</small></span>`;
    return bouton(`data-jet="pct" data-nom="${n}" data-v="${v}" title="Lancer 1D100 ≤ ${v}${rem ? " — " + esc(rem) : ""}"`,
      `<span class="nom">${n}</span><b>${v}</b><small>${div(v)}</small>`, `val${rem ? " note" : ""}`);
  }).join("");
  const remarques = Object.entries(pr.remarques).map(([n, r]) => `* ${n} : ${esc(r)}`).join(" · ");
  const d = pr.derives;
  const derives = [
    d.Imp != null ? (/d/i.test(d.Imp) ? bouton(`data-jet="des" data-des="${esc(d.Imp.replace(/^\+/, ""))}" data-nom="Impact"`, `Imp <b>${esc(d.Imp)}</b>`, "puce")
      : `<span class="puce">Imp <b>${esc(d.Imp)}</b></span>`) : "",
    d.Carrure != null ? `<span class="puce">Carrure <b>${esc(d.Carrure)}</b></span>` : "",
    d.MVT != null ? `<span class="puce">MVT <b>${esc(d.MVT)}</b></span>` : "",
    groupe && c.PV != null ? `<span class="puce">PV <b>${c.PV}</b> chacun</span>` : "",
    groupe && c.PM != null ? `<span class="puce">PM <b>${c.PM}</b></span>` : "",
    !groupe && !inter && c.PV != null ? `<span class="puce">PV <b>${c.PV}</b></span>` : "",
    !groupe && !inter && c.PM != null ? `<span class="puce">PM <b>${c.PM}</b></span>` : "",
  ].join("");

  let blocSuivi = "";
  if (inter) {
    blocSuivi = groupe
      ? `<h4 class="titre-suivi">Exemplaires (${suivi.length}) <small>PV suivis un par un</small></h4>
         ${suivi.map((e, i) => jauge(e, i, "pv", pr.protection)).join("")}
         <div class="en-ligne groupe-actions">
           <button type="button" class="secondaire petit" data-ajout-exemplaire ${suivi.length >= MAX_EXEMPLAIRES ? "disabled" : ""}>+ Ajouter un exemplaire</button>
           <button type="button" class="secondaire petit" data-soigner>↺ Remettre tous les PV</button></div>`
      : `<h4 class="titre-suivi">Suivi en jeu</h4>
         ${suivi[0] ? jauge(suivi[0], 0, "pv", pr.protection) + (suivi[0].maxPm ? jauge(suivi[0], 0, "pm") : "") : ""}
         <div class="en-ligne groupe-actions"><button type="button" class="secondaire petit" data-soigner>↺ Remettre PV et PM au maximum</button></div>`;
  } else if (groupe) {
    blocSuivi = `<h4 class="titre-suivi">Exemplaires (${pr.exemplaires.length})</h4>
      <p class="aide">${pr.exemplaires.map((n, i) => esc(n || `Exemplaire ${i + 1}`)).join(", ")}</p>`;
  }

  const attaques = pr.attaques.map((a, i) => `<div class="attaque">
      <span class="a-nom">${esc(a.nom)}${a.note ? `<em>${esc(a.note)}</em>` : ""}</span>
      ${bouton(`data-jet="attaque" data-i="${i}" title="Lancer 1D100 ≤ ${a.v}"`, `<b>${a.v} %</b><small>${div(a.v)}</small>`, "bouton-jet")}
      ${a.des ? bouton(`data-jet="des" data-des="${esc(a.des)}" data-nom="${esc(a.nom)} (${a.effet ? "effet" : "dégâts"})"`,
        `${a.effet ? "✦ Effet" : "💥 Dégâts"} <b>${esc(a.des)}</b>`, "bouton-degats") : "<span></span>"}
    </div>`).join("");
  const esquive = pr.esquive != null ? `<div class="attaque"><span class="a-nom">Esquive</span>
      ${bouton(`data-jet="pct" data-nom="Esquive" data-v="${pr.esquive}"`, `<b>${pr.esquive} %</b><small>${div(pr.esquive)}</small>`, "bouton-jet")}<span></span></div>` : "";
  const t = pr.textes;
  const perte = t.perteSan ? (() => {
    const m = t.perteSan.match(/^\s*(\d+)\s*\/\s*(\d*[dD]\d+(?:\s*[+-]\s*\d+)?)/);
    const de = m && m[2].replace(/\s+/g, "").toUpperCase();
    return `<p class="texte-libre"><strong>Perte de SAN :</strong> ${esc(t.perteSan)}${de ? " " + bouton(`data-jet="des" data-des="${de}" data-nom="Perte de SAN (jet raté)"`, `🎲 ${de}`, "puce") : ""}</p>`;
  })() : "";
  const qui = inter && groupe && suivi.length ? `<label class="en-ligne-label qui-agit">Qui agit ?
      <select id="qui-agit">${suivi.map((e, i) => `<option value="${i}" ${e.pv <= 0 ? "disabled" : ""}>${esc(e.nom)}${e.pv <= 0 ? " (hors de combat)" : ""}</option>`).join("")}</select></label>` : "";

  return `<div class="profil-corps">
    <div class="profil-haut">
      <div><div class="caracs-pnj">${caracs}</div>
        <div class="derives-pnj">${derives}</div>
        ${remarques ? `<p class="note-carac">${remarques}</p>` : ""}</div>
      ${blocSuivi ? `<div>${blocSuivi}</div>` : ""}
    </div>
    ${pr.attaques.length || pr.esquive != null || t.protection || t.attaquesRound ? `<h4>🗡️ Combat</h4>${qui}
      ${t.attaquesRound ? `<p class="texte-libre"><strong>Attaques par round :</strong> ${esc(t.attaquesRound)}</p>` : ""}
      ${attaques}${esquive}
      ${t.protection ? `<p class="texte-libre"><strong>Protection :</strong> ${esc(t.protection)}</p>` : ""}` : ""}
    ${pr.competences.length ? `<h4>Compétences</h4><div class="competences-pnj">${pr.competences.map((k) =>
      bouton(`data-jet="pct" data-nom="${esc(k.nom)}" data-v="${k.v}"`, `${esc(k.nom)} <b>${k.v} %</b>`, "puce")).join("")}</div>` : ""}
    ${perte || t.sortileges || t.pouvoirs ? `<h4>Santé mentale et pouvoirs</h4>${perte}
      ${t.sortileges ? `<p class="texte-libre"><strong>Sortilèges :</strong> ${esc(t.sortileges)}</p>` : ""}
      ${t.pouvoirs ? `<p class="texte-libre"><strong>Pouvoirs :</strong> ${esc(t.pouvoirs)}</p>` : ""}` : ""}
  </div>`;
}

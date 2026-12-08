// Import / export de PNJ et de lieux (V6).
//
// Format texte, une fiche par titre :
//   # PNJ : Henry Armitage            (ou « # Lieu : Bibliothèque Orne »)
//   Sous-titre : Bibliothécaire en chef
//   Statut : Vivant
//   Lieu : Bibliothèque Orne          (PNJ seulement : lieu où le trouver)
//   Visible : non                     (non par défaut)
//   Texte libre = ce que savent les personnages joueurs.
//   Secret : tout ce qui suit va dans les notes du meneur.
//   Profil : (V8) tout ce qui suit est le profil de jeu (statistiques), jusqu'à
//   un éventuel « Secret : ». Son écriture dépend du système (profilPnj
//   dans le module, ex. systemes/cthulhu7-profil-pnj.js).
//
// Le même contenu est accepté en JSON : [{ "type": "pnj", "nom": "…", "sous_titre": "…",
// "statut": "…", "lieu": "…", "visible": false, "description": "…", "secret": "…", "profil": "…" }].
import { normaliserTexte } from "./ui.js";
// Longueur maximale du texte d'un profil de jeu (même limite que la base).
const LIMITE_PROFIL = 20000;

export const LIMITES = { nom: 120, sousTitre: 200, texte: 20000, cartes: 200 };
const norm = (t) => normaliserTexte(t).replace(/[^a-z0-9]+/g, " ").trim();
const OUI = new Set(["oui", "o", "yes", "y", "vrai", "true", "1", "visible"]);
const NON = new Set(["non", "n", "no", "faux", "false", "0", "cache", "cachee", "invisible"]);

function lireVisible(v, erreurs, ou) {
  if (typeof v === "boolean") return v;
  if (v === undefined || v === null || v === "") return null;
  const t = norm(String(v));
  if (OUI.has(t)) return true;
  if (NON.has(t)) return false;
  erreurs.push(`${ou} : « Visible » doit valoir oui ou non (fiche laissée cachée).`);
  return false;
}

function lireType(t) {
  const x = norm(t);
  if (["pnj", "personnage", "npc"].includes(x)) return "pnj";
  if (["lieu", "lieux", "endroit", "place"].includes(x)) return "lieu";
  return null;
}

// Nettoie et vérifie une fiche lue (texte ou JSON).
function finaliser(k, erreurs, ou) {
  const carte = {
    kind: k.kind,
    name: String(k.name || "").trim(),
    subtitle: String(k.subtitle || "").trim(),
    status: String(k.status || "").trim(),
    lieu: k.kind === "pnj" ? String(k.lieu || "").trim() : "",
    visible: k.visible,
    description: String(k.description || "").replace(/\s+$/, "").replace(/^\s*\n/, ""),
    secret: String(k.secret || "").replace(/\s+$/, "").replace(/^\s*\n/, ""),
    profil: String(k.profil || "").trim(),
    ou,
  };
  if (!carte.name) { erreurs.push(`${ou} : fiche sans nom, ignorée.`); return null; }
  if (carte.name.length > LIMITES.nom) { erreurs.push(`${ou} : nom raccourci à ${LIMITES.nom} caractères.`); carte.name = carte.name.slice(0, LIMITES.nom); }
  if (carte.subtitle.length > LIMITES.sousTitre) carte.subtitle = carte.subtitle.slice(0, LIMITES.sousTitre);
  if (carte.description.length > LIMITES.texte) { erreurs.push(`${ou} : description trop longue, raccourcie.`); carte.description = carte.description.slice(0, LIMITES.texte); }
  if (carte.secret.length > LIMITES.texte) { erreurs.push(`${ou} : notes secrètes trop longues, raccourcies.`); carte.secret = carte.secret.slice(0, LIMITES.texte); }
  if (carte.profil.length > LIMITE_PROFIL) { erreurs.push(`${ou} : profil trop long, raccourci.`); carte.profil = carte.profil.slice(0, LIMITE_PROFIL); }
  return carte;
}

function lireJSON(source, erreurs) {
  let brut;
  try { brut = JSON.parse(source); } catch { erreurs.push("Le texte commence comme du JSON mais n'est pas du JSON valide."); return []; }
  const liste = Array.isArray(brut) ? brut : Array.isArray(brut?.cartes) ? brut.cartes : null;
  if (!liste) { erreurs.push("JSON attendu : une liste de fiches, ou { \"cartes\": [ … ] }."); return []; }
  return liste.map((x, i) => {
    const ou = `Fiche ${i + 1}`;
    const kind = lireType(x?.type || x?.kind || "");
    if (!kind) { erreurs.push(`${ou} : « type » doit être pnj ou lieu, fiche ignorée.`); return null; }
    return finaliser({
      kind, name: x.nom ?? x.name, subtitle: x.sous_titre ?? x.subtitle, status: x.statut ?? x.status,
      lieu: x.lieu ?? x.place, visible: lireVisible(x.visible, erreurs, ou),
      description: x.description, secret: x.secret ?? x.notes_meneur ?? x.gm_notes, profil: x.profil,
    }, erreurs, ou);
  }).filter(Boolean);
}

const CLES = {
  "sous titre": "subtitle", "soustitre": "subtitle", "role": "subtitle", "adresse": "subtitle", "ville": "subtitle",
  "statut": "status", "etat": "status", "lieu": "lieu", "visible": "visible",
};

// Lit le texte collé : renvoie { cartes, erreurs }.
export function lireImport(source) {
  const erreurs = [];
  const texte = String(source || "").replace(/\r/g, "").replace(/^﻿/, "");
  if (/^\s*[[{]/.test(texte)) {
    const cartes = lireJSON(texte.trim(), erreurs);
    return { cartes: cartes.slice(0, LIMITES.cartes), erreurs };
  }
  const cartes = [];
  let k = null;
  let zone = "texte";   // texte, secret ou profil
  let ignorees = 0;
  const fermer = () => { if (k) { const c = finaliser(k, erreurs, k.ou); if (c) cartes.push(c); } };
  texte.split("\n").forEach((ligne, i) => {
    const titre = ligne.match(/^#\s*([^:#]+?)\s*:\s*(.*)$/);
    if (titre && !ligne.startsWith("##")) {
      const kind = lireType(titre[1]);
      if (kind) {
        fermer();
        k = { kind, name: titre[2], subtitle: "", status: "", lieu: "", visible: null, description: "", secret: "", profil: "", ou: `Ligne ${i + 1} (${titre[2].trim() || "sans nom"})` };
        zone = "texte";
        return;
      }
    }
    if (!k) { if (ligne.trim()) ignorees++; return; }
    // « Profil : » et « Secret : » ouvrent leur bloc, dans n'importe quel ordre.
    const bloc = ligne.match(/^\s*(profil(?: de jeu)?|secrets?|notes du meneur)\s*:\s*(.*)$/i);
    if (bloc) {
      zone = /^profil/i.test(bloc[1]) ? "profil" : "secret";
      if (bloc[2].trim()) k[zone] += (k[zone] ? "\n" : "") + bloc[2];
      return;
    }
    if (zone !== "texte") { k[zone] += (k[zone] ? "\n" : "") + ligne; return; }
    const cv = ligne.match(/^\s*([A-Za-zÀ-ÿ -]{3,20}?)\s*:\s*(.*)$/);
    if (cv) {
      const cle = norm(cv[1]);
      const champ = CLES[cle];
      if (champ && !(champ === "lieu" && k.kind !== "pnj")) {
        if (champ === "visible") k.visible = lireVisible(cv[2], erreurs, `Ligne ${i + 1}`);
        else k[champ] = cv[2];
        return;
      }
    }
    k.description += (k.description ? "\n" : "") + ligne;
  });
  fermer();
  if (ignorees) erreurs.push(`${ignorees} ligne${ignorees > 1 ? "s" : ""} avant la première fiche ignorée${ignorees > 1 ? "s" : ""} (une fiche commence par « # PNJ : » ou « # Lieu : »).`);
  if (!cartes.length && !erreurs.length) erreurs.push("Aucune fiche trouvée : une fiche commence par « # PNJ : Nom » ou « # Lieu : Nom ».");
  if (cartes.length > LIMITES.cartes) erreurs.push(`Seules les ${LIMITES.cartes} premières fiches sont gardées.`);
  return { cartes: cartes.slice(0, LIMITES.cartes), erreurs };
}

// Compare avec les fiches existantes de la campagne et prépare l'import.
// existantes : [{ id, kind, name, ... }]. Renvoie les cartes enrichies
// ({ existante, lieuTrouve, avertissements }).
export function preparerImport(cartes, existantes, statutsConnus) {
  const parNom = (kind, nom) => existantes.find((x) => x.kind === kind && norm(x.name) === norm(nom));
  const lieuxImportes = new Set(cartes.filter((x) => x.kind === "lieu").map((x) => norm(x.name)));
  const vus = new Set();
  return cartes.map((x) => {
    const avertissements = [];
    const cle = x.kind + ":" + norm(x.name);
    if (vus.has(cle)) avertissements.push("En double dans le texte : seule la première sera ajoutée.");
    const doublon = vus.has(cle);
    vus.add(cle);
    if (x.status && !statutsConnus[x.kind].some((s) => norm(s) === norm(x.status))) avertissements.push(`Statut « ${x.status} » inhabituel (gardé tel quel).`);
    let lieuTrouve = null;
    if (x.lieu) {
      lieuTrouve = parNom("lieu", x.lieu) ? "existant" : lieuxImportes.has(norm(x.lieu)) ? "importe" : null;
      if (!lieuTrouve) avertissements.push(`Lieu « ${x.lieu} » introuvable : le PNJ sera ajouté sans lieu.`);
    }
    if (x.status) {
      const connu = statutsConnus[x.kind].find((s) => norm(s) === norm(x.status));
      if (connu) x.status = connu;
    }
    return { ...x, existante: parNom(x.kind, x.name) || null, lieuTrouve, avertissements, doublon };
  });
}

// Texte d'export (même format que l'import).
// profils : Map id → texte du profil (exporté avec les secrets seulement).
export function versTexte(cartes, secrets = new Map(), { avecSecrets = true, profils = new Map() } = {}) {
  const lieux = new Map(cartes.filter((x) => x.kind === "lieu").map((x) => [x.id, x.name]));
  const ordre = [...cartes].sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, "fr") : a.kind === "lieu" ? -1 : 1));
  return ordre.map((x) => {
    const l = [`# ${x.kind === "pnj" ? "PNJ" : "Lieu"} : ${x.name}`];
    if (x.subtitle) l.push(`Sous-titre : ${x.subtitle}`);
    if (x.status) l.push(`Statut : ${x.status}`);
    if (x.kind === "pnj" && x.place_id && lieux.has(x.place_id)) l.push(`Lieu : ${lieux.get(x.place_id)}`);
    l.push(`Visible : ${x.is_visible ? "oui" : "non"}`);
    if (x.description?.trim()) l.push(echapperLignes(x.description.trim()));
    const p = profils.get(x.id);
    if (avecSecrets && p?.trim()) l.push(`Profil :\n${echapperLignes(p.trim(), true)}`);
    const s = secrets.get(x.id);
    if (avecSecrets && s?.trim()) l.push(`Secret : ${s.trim()}`);
    return l.join("\n");
  }).join("\n\n") + "\n";
}

// Une ligne de description qui ressemblerait à un titre ou à « Clé : valeur »
// est protégée pour être relue telle quelle.
function echapperLignes(t, dansProfil = false) {
  return t.split("\n").map((ligne) => {
    if (/^#/.test(ligne)) return " " + ligne;
    if (/^\s*(profil(?: de jeu)?|secrets?|notes du meneur)\s*:/i.test(ligne)) return "· " + ligne;
    if (dansProfil) return ligne;
    const cv = ligne.match(/^\s*([A-Za-zÀ-ÿ -]{3,20}?)\s*:/);
    if (cv && (CLES[norm(cv[1])] || ["secret", "secrets", "notes du meneur"].includes(norm(cv[1])))) return "· " + ligne;
    return ligne;
  }).join("\n");
}

// Proposition de l'IA ({ cartes: [...] }) → texte au format d'import, pour relecture.
export function iaVersTexte(p) {
  const erreurs = [];
  const cartes = lireJSON(JSON.stringify(Array.isArray(p) ? p : p?.cartes || []), erreurs)
    .slice(0, 30)
    .map((x) => ({ ...x, is_visible: false, place_id: null }));
  const lieux = cartes.filter((x) => x.kind === "lieu");
  const secrets = new Map();
  cartes.forEach((x, i) => { x.id = "ia" + i; if (x.secret) secrets.set(x.id, x.secret); });
  for (const x of cartes) if (x.kind === "pnj" && x.lieu) x.place_id = lieux.find((l) => norm(l.name) === norm(x.lieu))?.id || null;
  // Lieu cité mais pas créé : on garde le nom tel quel.
  let texte = versTexte(cartes, secrets);
  for (const x of cartes) if (x.kind === "pnj" && x.lieu && !x.place_id) {
    texte = texte.replace(`# PNJ : ${x.name}\n`, `# PNJ : ${x.name}\nLieu : ${x.lieu}\n`);
  }
  return { texte, nombre: cartes.length, erreurs };
}

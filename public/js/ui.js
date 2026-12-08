// Petits outils d'affichage partagés par toutes les pages.

// Échappe un texte avant de l'insérer dans du HTML (protège contre l'injection).
export function esc(valeur) {
  return String(valeur ?? "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export const app = () => document.getElementById("app");

// Ambiance de la page à venir : appliquée seulement quand la page s'affiche,
// pour ne pas montrer l'ancienne page avec un autre fond pendant le chargement.
// nomSysteme : nom du système de jeu affiché à côté de « Aide JdR » (V11),
// rien hors d'une campagne ou d'une page propre à un système.
let themeSuivant = null;
let systemeSuivant = null;
export function choisirTheme(theme, nomSysteme = null) {
  themeSuivant = theme || "defaut";
  systemeSuivant = nomSysteme;
}

// Ambiances qui existent en version claire et sombre (V11). La version claire
// est celle par défaut ; chacun peut passer à l'autre avec le bouton de
// l'en-tête. Le choix est gardé sur l'appareil (navigateur).
const VARIANTES = {
  mothership: { clair: "mothership-labo", sombre: "mothership-station" },
};
let themeBase = "defaut";
const cleAmbiance = (base) => `ambiance-${base}`;
function lireAmbiance(base) {
  try { return localStorage.getItem(cleAmbiance(base)) === "sombre" ? "sombre" : "clair"; } catch { return "clair"; }
}
function appliquerTheme(base) {
  themeBase = base;
  const v = VARIANTES[base];
  const ambiance = v ? lireAmbiance(base) : null;
  document.body.dataset.theme = v ? v[ambiance] : base;
  const bouton = document.getElementById("bascule-ambiance");
  if (!bouton) return;
  bouton.hidden = !v;
  if (v) {
    const versSombre = ambiance === "clair";
    bouton.textContent = versSombre ? "☾" : "☀";
    bouton.title = versSombre ? "Passer au thème sombre" : "Passer au thème clair";
    bouton.setAttribute("aria-label", bouton.title);
  }
}
export function basculerAmbiance() {
  if (!VARIANTES[themeBase]) return;
  const nouvelle = lireAmbiance(themeBase) === "sombre" ? "clair" : "sombre";
  try { localStorage.setItem(cleAmbiance(themeBase), nouvelle); } catch { /* navigation privée */ }
  appliquerTheme(themeBase);
}
function afficherSysteme(nom) {
  const el = document.getElementById("nom-systeme");
  if (!el) return;
  el.textContent = nom || "";
  el.hidden = !nom;
}

// Barre de chargement en haut, si la page suivante tarde à s'afficher.
let minuterieChargement = null;
export function debutChargement() {
  clearTimeout(minuterieChargement);
  minuterieChargement = setTimeout(() => document.body.classList.add("page-en-chargement"), 120);
}
export function finChargement() {
  clearTimeout(minuterieChargement);
  document.body.classList.remove("page-en-chargement");
}

export function render(html) {
  if (themeSuivant) {
    appliquerTheme(themeSuivant);
    afficherSysteme(systemeSuivant);
    themeSuivant = null; systemeSuivant = null;
  }
  finChargement();
  app().innerHTML = html;
  window.scrollTo(0, 0);
  centrerOngletActif();
}

// Téléphone : les onglets de campagne tiennent sur une ligne qui défile de côté ;
// on amène l'onglet de la page affichée au milieu de la barre.
function centrerOngletActif() {
  const nav = app().querySelector(".onglets-campagne");
  const actif = nav?.querySelector(":scope > .actif");
  if (!nav || !actif || nav.scrollWidth <= nav.clientWidth) return;
  nav.scrollLeft = actif.offsetLeft - (nav.clientWidth - actif.offsetWidth) / 2;
}

// Affiche un message (succès / erreur) dans une zone .message du formulaire.
export function message(zone, texte, type = "erreur") {
  if (!zone) return;
  zone.className = "message " + type;
  zone.textContent = texte;
  zone.hidden = !texte;
}

// Traduit les erreurs techniques en messages compréhensibles.
export function traduireErreur(err) {
  const m = (err && (err.message || err.error_description || String(err))) || "";
  if (/Invalid login credentials/i.test(m)) return "E-mail ou mot de passe incorrect.";
  if (/Email not confirmed/i.test(m)) return "Ton adresse e-mail n'est pas encore confirmée : clique sur le lien reçu par e-mail.";
  if (/banned|User is banned/i.test(m)) return "Ce compte a été désactivé. Contacte l'admin.";
  if (/INVITATION_INVALIDE/.test(m)) return "Code d'invitation invalide ou déjà utilisé.";
  if (/PSEUDO_PRIS/.test(m)) return "Ce pseudo est déjà utilisé.";
  if (/PSEUDO_INVALIDE/.test(m)) return "Le pseudo doit faire entre 2 et 30 caractères.";
  if (/ACCES_REFUSE/.test(m)) return "Action réservée à l'admin.";
  if (/ACTION_IMPOSSIBLE: (.*)/.test(m)) return m.replace(/.*ACTION_IMPOSSIBLE: /, "");
  if (/Database error saving new user/i.test(m)) return "Inscription refusée : vérifie ton code d'invitation et ton pseudo.";
  if (/rate limit|too many/i.test(m)) return "Trop de tentatives ou d'e-mails envoyés. Réessaie dans un moment.";
  if (/Password should be at least/i.test(m)) return "Le mot de passe est trop court.";
  if (/should be different from the old/i.test(m)) return "Le nouveau mot de passe doit être différent de l'ancien.";
  if (/row-level security|permission denied/i.test(m)) return "Tu n'as pas le droit de faire ça.";
  if (/duplicate key/i.test(m)) return "Cet élément existe déjà.";
  if (/Failed to fetch|NetworkError/i.test(m)) return "Impossible de joindre le serveur. Vérifie ta connexion.";
  return "Erreur : " + m;
}

export function dateFr(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

// Bouton en deux temps (« Retirer » puis « Confirmer ? ») pour éviter les clics malheureux.
export function confirmerEnDeuxTemps(bouton, action) {
  if (bouton.dataset.confirme === "1") {
    bouton.disabled = true;
    return action();
  }
  const texte = bouton.textContent;
  bouton.dataset.confirme = "1";
  bouton.textContent = "Confirmer ?";
  bouton.classList.add("danger");
  setTimeout(() => {
    if (!bouton.isConnected) return;
    bouton.dataset.confirme = "";
    bouton.textContent = texte;
  }, 4000);
}

export function nomRole(role) {
  return role === "meneur" ? "Meneur" : role === "joueur" ? "Joueur" : role;
}

// Texte sans accents ni majuscules, pour les recherches.
export function normaliserTexte(t) {
  return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

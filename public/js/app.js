// Point d'entrée du site : gestion de la session et navigation entre les pages.
import { sb } from "./supabase.js";
import { render, esc, choisirTheme, basculerAmbiance, debutChargement, finChargement } from "./ui.js";
import { etat, naviguer } from "./state.js";
import * as auth from "./pages-auth.js";
import * as campagnes from "./pages-campagnes.js";
import * as admin from "./pages-admin.js";
import * as fiche from "./pages-fiche.js";
import * as catalogue from "./pages-catalogue.js";
import * as journal from "./pages-journal.js";
import * as pnj from "./pages-pnj.js";
import * as regles from "./pages-regles.js";
import * as ecran from "./pages-ecran.js";
import * as des from "./pages-des.js";
import * as carte from "./pages-carte.js";


// Pages accessibles sans être connecté.
const PAGES_PUBLIQUES = ["connexion", "inscription", "mot-de-passe-oublie"];

// Lecture d'un éventuel retour de lien e-mail (confirmation, mot de passe oublié).
function lireRetourEmail() {
  const brut = location.hash.startsWith("#") ? location.hash.slice(1) : "";
  if (!/(access_token|error)=/.test(brut)) return;
  const p = new URLSearchParams(brut);
  if (p.get("type") === "recovery") etat.recuperation = true;
  if (p.get("error")) {
    etat.erreurLien = p.get("error_code") === "otp_expired"
      ? "Ce lien a expiré ou a déjà servi. Refais une demande."
      : (p.get("error_description") || "Lien invalide.").replaceAll("+", " ");
  }
}

async function chargerProfil() {
  etat.profil = null;
  if (!etat.session) return;
  const { data } = await sb.from("profiles")
    .select("id, username, is_admin, is_active")
    .eq("id", etat.session.user.id).maybeSingle();
  etat.profil = data;
}

// Téléphone : le menu du site est rangé derrière le bouton « ☰ Menu ».
function ouvrirMenu(ouvert) {
  document.body.classList.toggle("menu-ouvert", ouvert);
  document.getElementById("bouton-menu").setAttribute("aria-expanded", String(ouvert));
}
document.getElementById("bascule-ambiance").addEventListener("click", basculerAmbiance);
document.getElementById("bouton-menu").addEventListener("click", (e) => {
  e.stopPropagation();
  ouvrirMenu(!document.body.classList.contains("menu-ouvert"));
});
document.addEventListener("click", (e) => {
  if (document.body.classList.contains("menu-ouvert") && !e.target.closest(".menu")) ouvrirMenu(false);
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") ouvrirMenu(false); });
window.addEventListener("hashchange", () => ouvrirMenu(false));

function majEntete() {
  const connecte = !!(etat.session && etat.profil && etat.profil.is_active);
  document.getElementById("entete").hidden = !connecte;
  document.getElementById("lien-admin").hidden = !(connecte && etat.profil.is_admin);
}

// Choisit la page à afficher selon l'adresse (#/...).
let hashPrecedent = location.hash;

// Demande confirmation avant de quitter une page avec des modifications non enregistrées.
function quitterAutorise() {
  if (!etat.nonEnregistre?.()) return true;
  return window.confirm("Des modifications ne sont pas enregistrées. Quitter quand même ?");
}

async function router() {
  if (location.hash !== hashPrecedent && !quitterAutorise()) {
    history.replaceState(null, "", hashPrecedent || "#/");
    return;
  }
  hashPrecedent = location.hash;
  etat.nettoyage?.();
  etat.nonEnregistre = null;
  etat.nettoyage = null;
  const brut = location.hash.replace(/^#\/?/, "");
  if (/(access_token|error)=/.test(brut)) return; // retour de lien e-mail en cours de traitement
  const [page, ...params] = brut.split("/").filter(Boolean);
  // Le fond change seulement quand la nouvelle page s'affiche (évite le flash clair).
  choisirTheme("defaut");

  document.querySelectorAll("[data-nav]").forEach((a) => {
    a.classList.toggle("actif", a.dataset.nav === (page || "accueil") ||
      ((page === "campagne" || page === "fiche") && a.dataset.nav === "accueil"));
  });

  if (etat.recuperation && etat.session) return auth.pageNouveauMotDePasse();

  if (!etat.session) {
    if (page === "inscription") return auth.pageInscription();
    if (page === "mot-de-passe-oublie") return auth.pageMotDePasseOublie();
    return auth.pageConnexion();
  }

  if (!etat.profil || !etat.profil.is_active) return auth.pageCompteBloque();
  if (PAGES_PUBLIQUES.includes(page)) return naviguer("/");

  debutChargement();
  try {
    switch (page) {
      case undefined: return await campagnes.pageAccueil();
      case "campagne": {
        const [id, section, ...reste] = params;
        if (section === "journal") return await journal.pageJournal(id, reste[0], reste[1]);
        if (section === "pnj" || section === "lieux") return await pnj.pagePnj(id, section, reste[0], reste[1]);
        if (section === "ecran") return await ecran.pageEcran(id);
        if (section === "carte") return await carte.pageCarte(id);
        if (section === "des") return await des.pageDes(id, reste[0]);
        if (section === "regles") return await regles.pageRegles({ campagneId: id, slug: reste[0], edition: reste[1] === "modifier" });
        return await campagnes.pageCampagne(id);
      }
      case "regles": return await regles.pageRegles({ systeme: params[0], slug: params[1], edition: params[2] === "modifier" });
      case "fiche": return await fiche.pageFiche(params[0]);
      case "catalogue": return await catalogue.pageCatalogue();
      case "compte": return auth.pageCompte();
      case "admin":
        if (!etat.profil.is_admin) return naviguer("/");
        return await admin.pageAdmin(params[0] || "invitations");
      default: return naviguer("/");
    }
  } catch (e) {
    console.error(e);
    render(`<section class="carte"><h1>Oups</h1><p>${esc(e.message || e)}</p>
      <p><a href="#/">Retour à l'accueil</a></p></section>`);
  } finally {
    finChargement();
  }
}

async function demarrer() {
  lireRetourEmail();
  const { data } = await sb.auth.getSession();
  etat.session = data.session;
  await chargerProfil();
  majEntete();

  sb.auth.onAuthStateChange((evenement, session) => {
    if (evenement === "PASSWORD_RECOVERY") etat.recuperation = true;
    const changement = (session?.user?.id || null) !== (etat.session?.user?.id || null);
    etat.session = session;
    if (evenement === "SIGNED_OUT" || changement) {
      // On attend la fin de l'appel en cours avant de relire le profil.
      setTimeout(async () => { await chargerProfil(); majEntete(); router(); }, 0);
    }
  });

  // Nettoie l'adresse après un lien e-mail, puis affiche la bonne page.
  if (/(access_token|error)=/.test(location.hash)) {
    history.replaceState(null, "", location.pathname + (etat.recuperation ? "#/nouveau-mot-de-passe" : "#/"));
  }
  window.addEventListener("hashchange", router);
  window.addEventListener("beforeunload", (e) => {
    if (etat.nonEnregistre?.()) { e.preventDefault(); e.returnValue = ""; }
  });
  router();
}

demarrer();

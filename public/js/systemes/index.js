// Liste des systèmes de jeu connus du site.
// Pour ajouter un système : créer son module (voir cthulhu7.js pour tout ce
// qu'un module peut fournir) et l'ajouter ici, avec une ligne dans la table
// game_systems.
//
// Le site n'affiche une fonction que si le module la fournit (V12) :
//   fiche de personnage ... nouvelleFiche, completer, afficher, calculer…
//   jets depuis la fiche .. jetsFiche, jetDepuisFiche, seuilsDemande, valeurSeuil
//   écran du meneur ....... resumeEcran ; rappels de règles : rappels, MEMOS
//   profils de PNJ ........ profilPnj (lecture, affichage et suivi d'un profil)
//   création par l'IA ..... contexteIA, depuisIA, CONSIGNES_IA ; PNJ : CONSIGNES_IA_PNJ
//   catalogue ............. CATALOGUE (étiquettes, périodes, champs d'arme)
//   lanceur de dés ........ DES (jet proposé, préréglages)
//   lecture d'un jet ...... niveauReussite (encart), niveauJet (historique, V14)
//   demandes de jet ....... jetDemande, LIBELLE_DEMANDE, AIDE_DEMANDE (dés propres à chaque personnage, V14)
//   tirages de création ... jet { tirage: true, remplir: [chemins] } (V14)
//   vocabulaire ........... MOTS (comment on appelle les personnages joueurs)
// Un système sans module (ou avec un module vide) garde tout le reste du site :
// campagnes, journal, PNJ et lieux, règles, dés, catalogue.
import * as cthulhu7 from "./cthulhu7.js";
import * as mothership from "./mothership.js";
import * as hexacrawl from "./hexacrawl.js";

export const SYSTEMES = { cthulhu7, mothership, hexacrawl };

// Vocabulaire du système, avec des mots neutres par défaut.
export function motsDuSysteme(systemId) {
  return { personnage: "Personnage", personnages: "personnages", ...(SYSTEMES[systemId]?.MOTS || {}) };
}

// Ce que le catalogue sait du système (V12). Les étiquettes (catégories) restent
// libres : celles du module sont seulement proposées en premier. Un objet est
// une arme quand son étiquette est dans « etiquettesArmes » ; ses champs
// d'arme (« champsArme ») sont propres au système.
export function catalogueDuSysteme(systemId) {
  const c = SYSTEMES[systemId]?.CATALOGUE || {};
  return {
    etiquettes: c.etiquettes || [],
    etiquetteParDefaut: c.etiquetteParDefaut || "",
    periodes: c.periodes || [],
    champsArme: c.champsArme || [],
    etiquettesArmes: c.etiquettesArmes || [],
    exemplePrix: c.exemplePrix || "",
  };
}

// Système de jeu : Mothership (V11, module créé en V12).
// Pour l'instant, seul le lanceur de dés est réglé. Les fiches de personnage,
// profils de PNJ, étiquettes du catalogue (ex. « Armes lourdes ») et consignes
// de l'IA viendront plus tard : tant qu'ils ne sont pas définis ici, le site
// masque ces fonctions pour les campagnes Mothership.
// Voir systemes/index.js pour la liste de ce qu'un module peut fournir.

// Lanceur de dés : jet proposé à l'ouverture, pas de préréglage en plus des génériques.
export const DES = { jetParDefaut: "1d100", prereglages: [] };

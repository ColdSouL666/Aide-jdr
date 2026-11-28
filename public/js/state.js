// État partagé : la session et le profil de la personne connectée.
export const etat = { session: null, profil: null, recuperation: false, erreurLien: null };

// Va vers une page (#/...). Recharge la page si on y est déjà.
export function naviguer(chemin) {
  if (location.hash === "#" + chemin) window.dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = chemin;
}

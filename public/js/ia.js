// Création d'un personnage par IA (admin seulement).
// L'IA (Groq ou Mistral, via la fonction serveur « generer-fiche ») propose une fiche ;
// le module du système la vérifie ; l'admin relit puis enregistre.
import { sb } from "./supabase.js";
import { naviguer } from "./state.js";
import { esc, message, traduireErreur } from "./ui.js";
import { chargerCatalogue } from "./inventaire.js";

let fond = null;

export function fermerIA() {
  fond?.remove();
  fond = null;
  document.body.classList.remove("panneau-ouvert");
  document.removeEventListener("keydown", echap);
}
const echap = (e) => { if (e.key === "Escape") fermerIA(); };

async function lireErreur(error) {
  try { const j = await error.context.json(); if (j?.erreur) return j; } catch { /* réponse non JSON */ }
  return { erreur: traduireErreur(error) };
}

// c : campagne { id, name, system_id } ; membres : [{ user_id, role, profiles }] ; systeme : module du système
export async function ouvrirCreationIA({ c, membres, systeme }) {
  fermerIA();
  if (!systeme?.contexteIA) return;
  const catalogue = await chargerCatalogue(c.system_id);
  let quota = (await sb.rpc("ai_quota")).data || { limite: 15, utilisees: 0 };
  let resultat = null;     // proposition vérifiée
  let enCours = false;

  fond = document.createElement("div");
  fond.className = "panneau-fond";
  fond.innerHTML = `
    <aside class="panneau panneau-ia" role="dialog" aria-modal="true" aria-labelledby="titre-ia">
      <header class="panneau-tete">
        <h2 id="titre-ia">✨ Créer avec l'IA</h2>
        <button type="button" class="petit secondaire" id="fermer-ia" aria-label="Fermer">✕</button>
      </header>
      <div class="panneau-corps">
        <form id="f-ia" class="formulaire">
          <label>Décris le personnage
            <textarea name="description" rows="4" maxlength="1000" required
              placeholder="ex. Professeur d'archéologie de 55 ans à Arkham, sceptique, ancien militaire, un peu alcoolique"></textarea></label>
          <label>Attribuer la fiche à
            <select name="proprio">
              <option value="">Personne pour l'instant</option>
              ${membres.map((m) => `<option value="${esc(m.user_id)}">${esc(m.profiles?.username || "?")}${m.role === "meneur" ? " (meneur)" : ""}</option>`).join("")}
            </select></label>
          <div class="en-ligne">
            <button type="submit" class="principal" id="generer-ia">Générer une proposition</button>
            <span class="compteur-ia" id="compteur-ia"></span>
          </div>
          <p class="aide">L'IA propose, le site vérifie les règles et le catalogue, puis tu relis avant d'enregistrer.
            N'écris pas d'informations personnelles : le texte est envoyé au service d'IA (Groq).</p>
          <p class="message" id="msg-ia" hidden></p>
        </form>
        <div id="apercu-ia"></div>
      </div>
    </aside>`;
  document.body.appendChild(fond);
  document.body.classList.add("panneau-ouvert");
  document.addEventListener("keydown", echap);
  fond.addEventListener("click", (e) => { if (e.target === fond) fermerIA(); });
  fond.querySelector("#fermer-ia").addEventListener("click", fermerIA);

  const form = fond.querySelector("#f-ia");
  const zone = fond.querySelector("#msg-ia");
  const apercu = fond.querySelector("#apercu-ia");

  const majCompteur = () => {
    const reste = quota.limite - quota.utilisees;
    fond.querySelector("#compteur-ia").textContent = `${quota.utilisees} sur ${quota.limite} aujourd'hui`;
    fond.querySelector("#compteur-ia").className = "compteur-ia" + (reste <= 0 ? " epuise" : "");
    fond.querySelector("#generer-ia").disabled = enCours || reste <= 0;
    const relancer = fond.querySelector("#relancer-ia");
    if (relancer) relancer.disabled = enCours || reste <= 0;
  };
  majCompteur();

  async function generer() {
    const description = form.description.value.trim();
    if (description.length < 5) return message(zone, "Décris le personnage en une phrase au moins.");
    enCours = true; majCompteur(); message(zone, "");
    apercu.innerHTML = `<p class="attente-ia">L'IA rédige la fiche… (10 à 30 secondes)</p>`;
    const { data, error } = await sb.functions.invoke("generer-fiche", {
      body: { description, campaign_id: c.id, contexte: systeme.contexteIA(catalogue) },
    });
    enCours = false;
    if (error) {
      const e = await lireErreur(error);
      if (e.utilisees != null) quota = { ...quota, utilisees: e.utilisees };
      apercu.innerHTML = "";
      majCompteur();
      return message(zone, e.erreur);
    }
    quota = { ...quota, utilisees: data.utilisees ?? quota.utilisees + 1 };
    try {
      resultat = systeme.depuisIA(data.proposition, catalogue);
    } catch (err) {
      apercu.innerHTML = "";
      majCompteur();
      return message(zone, "La proposition de l'IA est inutilisable : " + err.message + " Relance.");
    }
    afficherApercu();
    majCompteur();
  }

  function afficherApercu() {
    const r = resultat;
    const d = r.data;
    const comps = d.competences.filter((x) => x.valeur != null)
      .sort((a, b) => b.valeur - a.valeur);
    const carac = ["FOR", "CON", "TAI", "DEX", "APP", "INT", "POU", "EDU", "Chance"];
    apercu.innerHTML = `
    <section class="apercu-ia">
      <span class="tampon">Proposition — non enregistrée</span>
      <label class="champ-fiche">Nom <input id="nom-ia" maxlength="100" value="${esc(r.nom)}"></label>
      <p class="meta"><span>${esc(d.identite.occupation || "Occupation ?")}</span><span>${esc(d.identite.age)} ans</span>
        ${d.identite.residence ? `<span>${esc(d.identite.residence)}</span>` : ""}</p>
      ${r.corrections.length || r.avertissements.length ? `
        <div class="corrections-ia">
          <strong>Vérifié par le site :</strong>
          <ul>${r.corrections.map((x) => `<li>${esc(x)}</li>`).join("")}${r.avertissements.map((x) => `<li class="avertissement">${esc(x)}</li>`).join("")}</ul>
        </div>` : `<p class="succes-ia">✓ Vérifié par le site : rien à corriger.</p>`}
      <h3>Caractéristiques</h3>
      <div class="caracs-ia">${carac.map((k) => `<span><small>${k === "EDU" ? "ÉDU" : k}</small>${esc(d.carac[k])}</span>`).join("")}</div>
      <p class="discret">PV ${esc(d.etat.pv)} · PM ${esc(d.etat.pm)} · SAN ${esc(d.etat.san)}</p>
      <h3>Compétences améliorées (${comps.length})</h3>
      <ul class="liste-ia">${comps.map((x) => `<li>${esc(x.nom)}${x.spec ? ` (${esc(x.spec)})` : ""} <strong>${esc(x.valeur)} %</strong></li>`).join("")}</ul>
      <h3>Équipement (${r.objets.length})</h3>
      ${r.objets.length ? `<ul class="liste-ia">${r.objets.map((o) => `<li>${esc(o.item.name)}${o.quantite > 1 ? ` ×${o.quantite}` : ""}</li>`).join("")}</ul>` : `<p class="vide">Aucun objet.</p>`}
      ${d.argent.niveau_de_vie ? `<p>Niveau de vie : ${esc(d.argent.niveau_de_vie)}</p>` : ""}
      ${d.histoire.description ? `<h3>Description</h3><p>${esc(d.histoire.description)}</p>` : ""}
      ${["ideologie", "traits", "personnes"].filter((k) => d.histoire[k]).map((k) =>
        `<p><small class="discret">${{ ideologie: "Idéologie", traits: "Traits", personnes: "Personnes importantes" }[k]} :</small> ${esc(d.histoire[k])}</p>`).join("")}
      <div class="en-ligne actions-ia">
        <button type="button" class="principal" id="enregistrer-ia">Créer la fiche</button>
        <button type="button" class="secondaire" id="relancer-ia">Relancer</button>
      </div>
      <p class="aide">Tout reste modifiable ensuite sur la fiche.</p>
      <p class="message" id="msg-enregistrer-ia" hidden></p>
    </section>`;
    apercu.querySelector("#relancer-ia").addEventListener("click", generer);
    apercu.querySelector("#enregistrer-ia").addEventListener("click", enregistrer);
    apercu.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  async function enregistrer(e) {
    const bouton = e.target;
    const zoneE = fond.querySelector("#msg-enregistrer-ia");
    const nom = fond.querySelector("#nom-ia").value.trim();
    if (!nom) return message(zoneE, "Donne un nom au personnage.");
    bouton.disabled = true;
    const { data: fiche, error } = await sb.from("characters").insert({
      campaign_id: c.id, system_id: c.system_id, owner_id: form.proprio.value || null,
      name: nom, data: resultat.data,
    }).select("id").single();
    if (error) { bouton.disabled = false; return message(zoneE, traduireErreur(error)); }
    if (resultat.objets.length) {
      const { error: e2 } = await sb.from("character_items").insert(resultat.objets.map((o) => ({
        character_id: fiche.id, catalog_item_id: o.item.id, quantity: o.quantite,
      })));
      if (e2) console.error(e2); // la fiche existe : l'équipement pourra être ajouté à la main
    }
    fermerIA();
    naviguer("/fiche/" + fiche.id);
  }

  form.addEventListener("submit", (e) => { e.preventDefault(); generer(); });
  form.description.focus();
}

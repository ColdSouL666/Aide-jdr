// Mémos de règles affichés depuis une fiche (V6).
// Les passages viennent des fiches de règles en base (rules_sheets) : si
// l'admin modifie une fiche de règles, les mémos suivent automatiquement.
import { sb } from "./supabase.js";
import { esc, normaliserTexte } from "./ui.js";
import { miseEnForme } from "./mise-en-forme.js";

const cache = new Map(); // systemId -> Promise<[fiches]>

export function chargerRegles(systemId) {
  if (!cache.has(systemId)) {
    cache.set(systemId, sb.from("rules_sheets").select("slug, title, icon, body")
      .eq("system_id", systemId).then(({ data, error }) => {
        if (error) { cache.delete(systemId); throw error; }
        return data || [];
      }));
  }
  return cache.get(systemId);
}

// Découpe le texte d'une fiche de règles en passages : l'introduction (avant
// le premier « ## ») puis un passage par titre.
export function decouper(body) {
  const passages = [{ titre: null, texte: [] }];
  for (const ligne of String(body || "").replace(/\r/g, "").split("\n")) {
    if (ligne.startsWith("## ")) passages.push({ titre: ligne.slice(3).trim(), texte: [ligne] });
    else passages.at(-1).texte.push(ligne);
  }
  return passages.map((p) => ({ titre: p.titre, texte: p.texte.join("\n").trim() })).filter((p) => p.texte);
}

// Choisit les passages demandés (titre null = introduction). La comparaison
// ignore accents et majuscules et accepte un début de titre, pour résister
// aux petites retouches de l'admin.
export function choisirPassages(body, titres) {
  const tous = decouper(body);
  if (!titres?.length) return tous;
  const norm = (t) => normaliserTexte(t).replace(/[^a-z0-9]+/g, " ").trim();
  return titres.map((t) => (t === null
    ? tous.find((p) => p.titre === null)
    : tous.find((p) => p.titre && norm(p.titre).startsWith(norm(t))))).filter(Boolean);
}

let fond = null;
const echap = (e) => { if (e.key === "Escape") fermerMemo(); };

export function fermerMemo() {
  fond?.remove();
  fond = null;
  document.body.classList.remove("panneau-ouvert");
  document.removeEventListener("keydown", echap);
}

// memo : { titre, passages: [{ slug, titres: [...] }] }
// lienRegles : préfixe d'adresse vers les fiches de règles (ex. « #/campagne/ID/regles »).
export async function ouvrirMemo({ systemId, memo, lienRegles }) {
  fermerMemo();
  fond = document.createElement("div");
  fond.className = "panneau-fond";
  fond.innerHTML = `
    <aside class="panneau panneau-memo" role="dialog" aria-modal="true" aria-labelledby="titre-memo">
      <header class="panneau-tete">
        <h2 id="titre-memo">📖 ${esc(memo.titre)}</h2>
        <button type="button" class="petit secondaire" id="fermer-memo" aria-label="Fermer">✕</button>
      </header>
      <div class="panneau-corps corps-regle" id="corps-memo"><p class="discret">Chargement…</p></div>
    </aside>`;
  document.body.appendChild(fond);
  document.body.classList.add("panneau-ouvert");
  fond.addEventListener("click", (e) => { if (e.target === fond) fermerMemo(); });
  fond.querySelector("#fermer-memo").addEventListener("click", fermerMemo);
  document.addEventListener("keydown", echap);
  fond.querySelector("#fermer-memo").focus();

  const corps = fond.querySelector("#corps-memo");
  let fiches;
  try { fiches = await chargerRegles(systemId); } catch {
    corps.innerHTML = `<p class="message erreur">Impossible de charger les règles. Vérifie ta connexion.</p>`;
    return;
  }
  if (!corps.isConnected) return;
  const morceaux = memo.passages.map(({ slug, titres }) => {
    const f = fiches.find((x) => x.slug === slug);
    if (!f) return "";
    const passages = choisirPassages(f.body, titres);
    return `
      <section class="memo-passage">
        <h3 class="memo-source">${esc(f.icon || "📄")} ${esc(f.title)}</h3>
        ${miseEnForme((passages.length ? passages : decouper(f.body)).map((p) => p.texte).join("\n\n"))}
        <p><a href="${esc(lienRegles)}/${esc(slug)}" class="petit-texte">Voir toute la fiche « ${esc(f.title)} » →</a></p>
      </section>`;
  }).join("");
  corps.innerHTML = morceaux || `<p class="vide">Pas encore de fiche de règles pour ce point.
    <a href="${esc(lienRegles)}">Voir toutes les règles</a></p>`;
}

// Bandeaux de rappel (« Blessure grave possible… ») au-dessus de la fiche.
// rappels : [{ cle, texte, memo }] ; fermer(cle) est appelé quand on ferme un bandeau.
export function afficherRappels(zone, rappels, { systemId, lienRegles, fermer }) {
  if (!zone) return;
  zone.innerHTML = "";
  for (const r of rappels) {
    const div = document.createElement("div");
    div.className = "rappel";
    div.dataset.rappel = r.cle;
    div.setAttribute("role", "status");
    div.innerHTML = `<span class="rappel-texte">⚠ ${esc(r.texte)}</span>
      <span class="rappel-actions">
        ${r.memo ? `<button type="button" class="petit secondaire" data-voir>Voir la règle</button>` : ""}
        <button type="button" class="petit secondaire" data-fermer aria-label="Fermer ce rappel">✕</button>
      </span>`;
    div.querySelector("[data-voir]")?.addEventListener("click", () => ouvrirMemo({ systemId, memo: r.memo, lienRegles }));
    div.querySelector("[data-fermer]").addEventListener("click", () => { div.remove(); fermer?.(r.cle); });
    zone.appendChild(div);
  }
}

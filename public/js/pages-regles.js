// Fiches de règles d'un système de jeu (lecture pour tous, modification par l'admin).
import { sb } from "./supabase.js";
import { etat, naviguer } from "./state.js";
import { render, choisirTheme, esc, message, traduireErreur, confirmerEnDeuxTemps, dateFr } from "./ui.js";
import { verifier, chargerCampagne, ongletsCampagne } from "./campagne-commun.js";
import { miseEnForme } from "./mise-en-forme.js";

// p = { campagneId?, systeme?, slug? }
export async function pageRegles(p = {}) {
  const moi = etat.profil;
  let ctx = null;
  let systemeId = p.systeme;
  if (p.campagneId) {
    ctx = await chargerCampagne(p.campagneId);
    if (!ctx) return;
    systemeId = ctx.c.system_id;
  }
  const systemes = verifier(await sb.from("game_systems").select("id, name, theme").order("name"));
  if (!systemeId) systemeId = systemes[0]?.id;
  const systeme = systemes.find((s) => s.id === systemeId);
  if (!ctx) choisirTheme(systeme?.theme, systeme?.name);

  const fiches = verifier(await sb.from("rules_sheets")
    .select("id, slug, title, icon, summary, body, position, updated_at")
    .eq("system_id", systemeId).order("position").order("title"));

  const base = ctx ? `#/campagne/${ctx.c.id}/regles` : `#/regles/${systemeId}`;
  const enEdition = p.slug === "nouvelle" || p.edition;
  const courante = p.slug === "nouvelle" ? null : fiches.find((f) => f.slug === p.slug);

  const carte = (f) => `
    <li><a class="carte-regle ${courante?.id === f.id ? "courante" : ""}" href="${base}/${esc(f.slug)}">
      <h3>${esc(f.icon || "📄")} ${esc(f.title)}</h3>${f.summary ? `<p>${esc(f.summary)}</p>` : ""}</a></li>`;

  const lecture = (f) => `
    <article class="fiche-regle" id="fiche-regle">
      <h2>${esc(f.icon || "📄")} ${esc(f.title)}</h2>
      <div class="corps-regle">${miseEnForme(f.body)}</div>
      <p class="discret petit-texte">Mise à jour le ${dateFr(f.updated_at)}</p>
      ${moi.is_admin ? `<p><a class="bouton secondaire petit" href="${base}/${esc(f.slug)}/modifier">Modifier cette fiche</a></p>` : ""}
    </article>`;

  const formulaire = (f) => `
    <article class="fiche-regle" id="fiche-regle">
      <h2>${f ? "Modifier la fiche" : "Nouvelle fiche de règle"}</h2>
      <form id="f-regle" class="formulaire">
        <div class="en-ligne">
          <label style="flex:0 0 6em">Icône <input name="icon" maxlength="4" value="${esc(f?.icon || "")}" placeholder="🎲"></label>
          <label style="flex:1 1 240px">Titre <input name="title" maxlength="120" required value="${esc(f?.title || "")}"></label>
          <label style="flex:0 0 7em">Ordre <input name="position" type="number" min="0" max="9999" value="${esc(f?.position ?? (fiches.length + 1) * 10)}"></label>
        </div>
        <label>Résumé (affiché sur la carte) <input name="summary" maxlength="300" value="${esc(f?.summary || "")}"></label>
        <label>Texte
          <textarea name="body" rows="18" class="texte-regle">${esc(f?.body || "")}</textarea></label>
        <p class="aide">Mise en forme : « ## » en début de ligne pour un titre, « - » pour une liste,
          « | a | b | » pour un tableau (1re ligne = en-têtes), « > » pour un encadré, « Exemple : » pour un exemple,
          **gras** et *italique*.</p>
        <details class="apercu"><summary>Aperçu</summary><div class="corps-regle" id="apercu"></div></details>
        <div class="en-ligne">
          <button type="submit" class="principal">Enregistrer</button>
          <a class="bouton secondaire" href="${f ? `${base}/${esc(f.slug)}` : base}">Annuler</a>
          ${f ? `<button type="button" class="danger-leger" id="suppr-regle">Supprimer la fiche</button>` : ""}
        </div>
        <p class="message" id="msg" hidden></p>
      </form>
    </article>`;

  render(`
  ${ctx ? ongletsCampagne(ctx.c, "regles", ctx.gere) : ""}
  <section class="carte page-regles">
    ${ctx ? "" : `<h1>Règles</h1>`}
    <p class="tampon">${esc(systeme?.name || systemeId)} — aide-mémoire</p>
    ${!ctx && systemes.length > 1 ? `<p class="en-ligne">${systemes.map((s) =>
      `<a class="bouton ${s.id === systemeId ? "principal" : "secondaire"} petit" href="#/regles/${esc(s.id)}">${esc(s.name)}</a>`).join("")}</p>` : ""}
    <p class="aide">Résumés rédigés pour le site, pour jouer sans chercher dans le livre. En cas de doute, le livre de règles et le meneur ont le dernier mot.</p>
    ${fiches.length ? `<ul class="grille-regles">${fiches.map(carte).join("")}</ul>`
      : `<p class="vide">Aucune fiche de règle pour ce système pour l'instant.</p>`}
    ${moi.is_admin && !enEdition ? `<p><a class="bouton secondaire petit" href="${base}/nouvelle">+ Nouvelle fiche de règle</a></p>` : ""}
    ${enEdition && moi.is_admin ? formulaire(courante)
      : courante ? lecture(courante)
      : p.slug ? `<p class="vide">Cette fiche n'existe pas (ou plus).</p>` : ""}
  </section>`);

  if (courante && !enEdition && p.slug) document.getElementById("fiche-regle")?.scrollIntoView({ block: "start" });

  const form = document.getElementById("f-regle");
  if (!form) return;
  let modifie = false;
  etat.nonEnregistre = () => modifie;
  const apercu = () => { document.getElementById("apercu").innerHTML = miseEnForme(form.body.value); };
  form.addEventListener("input", () => { modifie = true; apercu(); });
  apercu();
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const zone = document.getElementById("msg");
    const valeurs = {
      title: form.title.value.trim(), icon: form.icon.value.trim() || null,
      summary: form.summary.value.trim() || null, body: form.body.value,
      position: +form.position.value || 100,
    };
    let slug = courante?.slug;
    let reponse;
    if (courante) {
      reponse = await sb.from("rules_sheets").update(valeurs).eq("id", courante.id);
    } else {
      slug = valeurs.title.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
        .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "fiche";
      if (fiches.some((f) => f.slug === slug)) slug += "-" + Date.now().toString(36).slice(-4);
      reponse = await sb.from("rules_sheets").insert({ ...valeurs, slug, system_id: systemeId });
    }
    if (reponse.error) return message(zone, traduireErreur(reponse.error));
    modifie = false;
    naviguer(`${base.slice(1)}/${slug}`);
  });
  const suppr = document.getElementById("suppr-regle");
  suppr?.addEventListener("click", () => confirmerEnDeuxTemps(suppr, async () => {
    const { error } = await sb.from("rules_sheets").delete().eq("id", courante.id);
    if (error) return message(document.getElementById("msg"), traduireErreur(error));
    modifie = false;
    naviguer(base.slice(1));
  }));
}

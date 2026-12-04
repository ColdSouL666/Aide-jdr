// Journal de campagne : comptes rendus du meneur et notes des joueurs.
import { sb } from "./supabase.js";
import { etat, naviguer } from "./state.js";
import { render, esc, message, traduireErreur, confirmerEnDeuxTemps, dateFr } from "./ui.js";
import { verifier, chargerCampagne, ongletsCampagne, texteLibre, dateLongue } from "./campagne-commun.js";

const HORS_SEANCE = "notes";

// vue : undefined (dernière séance), id d'une séance, "notes", "nouveau" ; action : "modifier"
export async function pageJournal(campagneId, vue, action) {
  const moi = etat.profil;
  const ctx = await chargerCampagne(campagneId);
  if (!ctx) return;
  const { c, gere } = ctx;
  const base = `/campagne/${c.id}/journal`;

  const seances = verifier(await sb.from("journal_entries")
    .select("id, session_number, title, played_on, ingame_date, body, is_published, created_by, updated_at")
    .eq("campaign_id", c.id)
    .order("session_number", { ascending: false, nullsFirst: false })
    .order("played_on", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false }));
  const notes = verifier(await sb.from("journal_notes")
    .select("id, entry_id, author_id, body, is_shared, created_at, updated_at")
    .eq("campaign_id", c.id).order("created_at"));
  // PNJ et lieux (pour les citer dans un compte rendu) et liens existants.
  const cartes = verifier(await sb.from("campaign_cards")
    .select("id, kind, name, is_visible").eq("campaign_id", c.id).order("name"));
  const liens = seances.length ? verifier(await sb.from("journal_entry_cards")
    .select("entry_id, card_id").in("entry_id", seances.map((s) => s.id))) : [];

  // Séance affichée.
  const idsSeances = new Set(seances.map((s) => s.id));
  let courante = null;
  if (vue && vue !== HORS_SEANCE && vue !== "nouveau") courante = seances.find((s) => s.id === vue) || null;
  if (!vue) courante = seances.find((s) => s.is_published || gere) || null;
  const horsSeance = vue === HORS_SEANCE || (!courante && vue !== "nouveau");
  const edition = gere && (vue === "nouveau" || (courante && action === "modifier"));
  if (vue && vue !== HORS_SEANCE && vue !== "nouveau" && !courante) {
    render(`${ongletsCampagne(c, "journal", gere)}<section class="carte"><p class="vide">Ce compte rendu n'existe pas ou n'est pas encore publié.</p>
      <p><a href="#${base}">Retour au journal</a></p></section>`);
    return;
  }

  // Notes de la vue : celles de la séance, ou celles sans séance visible.
  const notesVue = notes.filter((n) => horsSeance
    ? !n.entry_id || !idsSeances.has(n.entry_id)
    : n.entry_id === courante?.id);
  const nbHors = notes.filter((n) => !n.entry_id || !idsSeances.has(n.entry_id)).length;
  const nbNotes = (id) => notes.filter((n) => n.entry_id === id).length;

  const titreSeance = (s) => `${s.session_number != null ? `Séance ${s.session_number} — ` : ""}${esc(s.title)}`;

  const sommaire = `
    <aside class="sommaire">
      <h2>Séances</h2>
      ${seances.length ? `<ul>${seances.map((s) => `
        <li class="${courante?.id === s.id ? "courant" : ""}">
          <a href="#${base}/${esc(s.id)}">${titreSeance(s)}</a>
          <small>${s.played_on ? esc(dateFr(s.played_on)) : ""}${s.ingame_date ? ` · en jeu : ${esc(s.ingame_date)}` : ""}${nbNotes(s.id) ? ` · ${nbNotes(s.id)} note${nbNotes(s.id) > 1 ? "s" : ""}` : ""}</small>
          ${s.is_published ? "" : `<span class="badge cadenas">🔒 Brouillon</span>`}
        </li>`).join("")}</ul>` : `<p class="vide">Aucun compte rendu ${gere ? "pour l'instant" : "publié pour l'instant"}.</p>`}
      <ul><li class="${horsSeance ? "courant" : ""}"><a href="#${base}/${HORS_SEANCE}">📓 Notes hors séance</a>
        <small>${nbHors} note${nbHors > 1 ? "s" : ""}</small></li></ul>
      ${gere ? `<p><a class="bouton principal plein" href="#${base}/nouveau">+ Nouveau compte rendu</a></p>` : ""}
    </aside>`;

  const cites = (s) => {
    const ids = new Set(liens.filter((l) => l.entry_id === s.id).map((l) => l.card_id));
    const liste = (kind) => cartes.filter((k) => k.kind === kind && ids.has(k.id))
      .map((k) => `<a href="#/campagne/${esc(c.id)}/${kind === "pnj" ? "pnj" : "lieux"}/${esc(k.id)}">${esc(k.name)}</a>`).join("");
    const pnj = liste("pnj"), lieux = liste("lieu");
    if (!pnj && !lieux) return "";
    return `<p class="meta">${pnj ? `PNJ cités : <span class="liens-pnj">${pnj}</span>` : ""}
      ${lieux ? `Lieux : <span class="liens-pnj">${lieux}</span>` : ""}</p>`;
  };

  const lectureSeance = (s) => `
    <article class="compte-rendu">
      <span class="tampon">Compte rendu du meneur</span>
      <h2 class="titre-cr">${titreSeance(s)}</h2>
      <p class="meta">
        ${s.played_on ? `<span>📅 Jouée le ${esc(dateLongue(s.played_on))}</span>` : ""}
        ${s.ingame_date ? `<span>🕰 En jeu : ${esc(s.ingame_date)}</span>` : ""}
        ${gere ? (s.is_published ? `<span class="badge vert">👁 Visible des joueurs</span>`
          : `<span class="badge cadenas">🔒 Brouillon : invisible des joueurs</span>`) : ""}
      </p>
      ${s.body ? texteLibre(s.body) : `<p class="vide">Pas encore de texte.</p>`}
      ${cites(s)}
      ${gere ? `<p class="en-ligne">
        <a class="bouton secondaire petit" href="#${base}/${esc(s.id)}/modifier">Modifier</a>
        <button type="button" class="secondaire petit" id="basculer-publication">${s.is_published ? "Repasser en brouillon" : "Publier pour les joueurs"}</button>
      </p>` : ""}
    </article>`;

  const formSeance = (s) => {
    const ids = new Set(s ? liens.filter((l) => l.entry_id === s.id).map((l) => l.card_id) : []);
    const prochain = Math.max(0, ...seances.map((x) => x.session_number ?? 0)) + 1;
    const cases = (kind) => cartes.filter((k) => k.kind === kind).map((k) => `
      <label class="case"><input type="checkbox" name="cite" value="${esc(k.id)}" ${ids.has(k.id) ? "checked" : ""}>
        ${esc(k.name)}${k.is_visible ? "" : ` <small class="discret">(caché)</small>`}</label>`).join("");
    return `
    <form id="f-seance" class="formulaire compte-rendu">
      <h2 class="titre-cr">${s ? "Modifier le compte rendu" : "Nouveau compte rendu"}</h2>
      <div class="grille-champs">
        <label>N° de séance <input name="session_number" type="number" min="0" max="9999" value="${esc(s ? s.session_number ?? "" : prochain)}"></label>
        <label>Jouée le <input name="played_on" type="date" value="${esc(s?.played_on || (s ? "" : new Date().toISOString().slice(0, 10)))}"></label>
        <label>Date dans l'histoire <input name="ingame_date" maxlength="100" placeholder="ex. 17 janvier 1925" value="${esc(s?.ingame_date || "")}"></label>
      </div>
      <label>Titre <input name="title" maxlength="150" required value="${esc(s?.title || "")}" placeholder="ex. L'entrepôt de Red Hook"></label>
      <label>Compte rendu <textarea name="body" rows="14" placeholder="Ce qui s'est passé, les indices trouvés, les questions en suspens…">${esc(s?.body || "")}</textarea></label>
      ${cartes.length ? `
        <fieldset class="cites"><legend>PNJ et lieux cités</legend>
          ${cartes.some((k) => k.kind === "pnj") ? `<div><strong>PNJ</strong>${cases("pnj")}</div>` : ""}
          ${cartes.some((k) => k.kind === "lieu") ? `<div><strong>Lieux</strong>${cases("lieu")}</div>` : ""}
        </fieldset>` : ""}
      <label class="case"><input type="checkbox" name="is_published" ${s?.is_published ? "checked" : ""}>
        Publié : visible des joueurs (sinon, brouillon visible par toi seul)</label>
      <div class="en-ligne">
        <button type="submit" class="principal">Enregistrer</button>
        <a class="bouton secondaire" href="#${base}${s ? "/" + esc(s.id) : ""}">Annuler</a>
        ${s ? `<button type="button" class="danger-leger" id="suppr-seance">Supprimer le compte rendu</button>` : ""}
      </div>
      <p class="message" id="msg-seance" hidden></p>
    </form>`;
  };

  const carteNote = (n) => {
    const moiAuteur = n.author_id === moi.id;
    const auteur = moiAuteur ? "Moi" : esc(ctx.pseudo(n.author_id) || "Ancien membre");
    const badge = n.is_shared ? `<span class="badge vert">👁 Partagée</span>`
      : moiAuteur ? `<span class="badge cadenas">🔒 Privée (toi + le meneur)</span>`
      : `<span class="badge cadenas">🔒 Privée</span> <span class="alerte-meneur">visible par toi car tu es meneur</span>`;
    return `
    <div class="note-joueur ${n.is_shared ? "" : "note-privee"}" data-note="${esc(n.id)}">
      <header><span class="auteur">${auteur}</span><span>${badge}</span></header>
      <div class="note-texte">${texteLibre(n.body)}</div>
      <footer><small class="discret">${esc(dateFr(n.created_at))}${n.updated_at && n.updated_at.slice(0, 16) !== n.created_at.slice(0, 16) ? " (modifiée)" : ""}</small>
        ${moiAuteur ? `<span class="en-ligne">
          <button type="button" class="petit secondaire" data-modifier-note="${esc(n.id)}">Modifier</button>
          <button type="button" class="petit danger-leger" data-suppr-note="${esc(n.id)}">Supprimer</button></span>` : ""}
      </footer>
    </div>`;
  };

  const formNote = (n) => `
    <form class="formulaire form-note" data-form-note="${esc(n?.id || "")}">
      ${n ? "" : `<h3>Ajouter une note</h3>`}
      <textarea name="body" rows="${n ? 5 : 3}" maxlength="20000" required placeholder="Ce que ton personnage a remarqué, tes hypothèses, ce que tu ne veux pas oublier…">${esc(n?.body || "")}</textarea>
      <div class="en-ligne">
        <select name="is_shared" aria-label="Visibilité de la note">
          <option value="0" ${n && !n.is_shared ? "selected" : ""}>🔒 Privée (moi${ctx.estMeneur ? "" : " + le meneur"})</option>
          <option value="1" ${n?.is_shared ? "selected" : ""}>👁 Partagée avec la table</option>
        </select>
        <button type="submit" class="principal">${n ? "Enregistrer" : "Ajouter la note"}</button>
        ${n ? `<button type="button" class="secondaire" data-annuler-note>Annuler</button>` : ""}
      </div>
      <p class="message" hidden></p>
    </form>`;

  const zoneNotes = `
    <section class="notes-seance">
      <h2>${horsSeance ? "Notes hors séance" : "Notes sur cette séance"}</h2>
      ${ctx.estMeneur ? `<p class="aide">En tant que meneur, tu lis toutes les notes, y compris les notes privées des joueurs.</p>`
        : `<p class="aide">Une note privée n'est lue que par toi et le meneur. Une note partagée est lue par toute la table.</p>`}
      ${notesVue.length ? notesVue.map(carteNote).join("") : `<p class="vide">Aucune note${horsSeance ? "" : " sur cette séance"} pour l'instant.</p>`}
      ${ctx.estMembre ? formNote(null) : `<p class="discret">Seuls les membres de la campagne peuvent écrire des notes.</p>`}
    </section>`;

  render(`
  ${ongletsCampagne(c, "journal", gere)}
  <section class="carte journal">
    <div class="deux-colonnes">
      ${sommaire}
      <div class="contenu-journal">
        ${edition ? formSeance(vue === "nouveau" ? null : courante)
          : horsSeance ? `<p class="aide">Notes qui ne concernent pas une séance précise : pistes, théories, listes de suspects…</p>`
          : lectureSeance(courante)}
        ${edition ? "" : zoneNotes}
      </div>
    </div>
  </section>`);

  const recharger = () => pageJournal(campagneId, vue, action);

  // --- Compte rendu (meneur) ---
  const fs = document.getElementById("f-seance");
  if (fs) {
    let modifie = false;
    etat.nonEnregistre = () => modifie;
    fs.addEventListener("input", () => { modifie = true; });
    fs.addEventListener("submit", async (e) => {
      e.preventDefault();
      const zone = document.getElementById("msg-seance");
      const valeurs = {
        session_number: fs.session_number.value === "" ? null : Math.max(0, Math.floor(+fs.session_number.value)),
        played_on: fs.played_on.value || null,
        ingame_date: fs.ingame_date.value.trim() || null,
        title: fs.title.value.trim(),
        body: fs.body.value,
        is_published: fs.is_published.checked,
      };
      const existante = vue === "nouveau" ? null : courante;
      const rep = existante
        ? await sb.from("journal_entries").update(valeurs).eq("id", existante.id).select("id").single()
        : await sb.from("journal_entries").insert({ ...valeurs, campaign_id: c.id }).select("id").single();
      if (rep.error) return message(zone, traduireErreur(rep.error));
      const id = rep.data.id;
      // Liens vers les PNJ / lieux cités : on remplace la liste.
      const coches = [...fs.querySelectorAll("input[name=cite]:checked")].map((x) => x.value);
      const avant = new Set(liens.filter((l) => l.entry_id === id).map((l) => l.card_id));
      const aRetirer = [...avant].filter((x) => !coches.includes(x));
      const aAjouter = coches.filter((x) => !avant.has(x));
      if (aRetirer.length) {
        const r = await sb.from("journal_entry_cards").delete().eq("entry_id", id).in("card_id", aRetirer);
        if (r.error) return message(zone, traduireErreur(r.error));
      }
      if (aAjouter.length) {
        const r = await sb.from("journal_entry_cards").insert(aAjouter.map((card_id) => ({ entry_id: id, card_id })));
        if (r.error) return message(zone, traduireErreur(r.error));
      }
      modifie = false;
      naviguer(`${base}/${id}`);
    });
    const suppr = document.getElementById("suppr-seance");
    suppr?.addEventListener("click", () => confirmerEnDeuxTemps(suppr, async () => {
      const { error } = await sb.from("journal_entries").delete().eq("id", courante.id);
      if (error) return message(document.getElementById("msg-seance"), traduireErreur(error));
      modifie = false;
      naviguer(base);
    }));
  }

  document.getElementById("basculer-publication")?.addEventListener("click", async (e) => {
    e.target.disabled = true;
    const { error } = await sb.from("journal_entries")
      .update({ is_published: !courante.is_published }).eq("id", courante.id);
    if (error) { e.target.disabled = false; return alerteNote(e.target, error); }
    recharger();
  });

  // --- Notes ---
  function alerteNote(el, error) {
    const zone = el.closest("form, .note-joueur, article")?.querySelector(".message");
    if (zone) message(zone, traduireErreur(error));
    else window.console.error(error);
  }

  // Prévient avant de quitter la page avec une note en cours d'écriture.
  if (!fs) etat.nonEnregistre = () => [...document.querySelectorAll(".form-note textarea")]
    .some((t) => t.value.trim() && t.value !== t.defaultValue);

  function brancherFormNote(form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const id = form.dataset.formNote;
      const valeurs = { body: form.body.value.trim(), is_shared: form.is_shared.value === "1" };
      if (!valeurs.body) return;
      form.querySelector("button[type=submit]").disabled = true;
      const { error } = id
        ? await sb.from("journal_notes").update(valeurs).eq("id", id)
        : await sb.from("journal_notes").insert({
            ...valeurs, campaign_id: c.id, entry_id: horsSeance ? null : courante.id,
          });
      if (error) {
        form.querySelector("button[type=submit]").disabled = false;
        return message(form.querySelector(".message"), traduireErreur(error));
      }
      form.body.value = form.body.defaultValue;
      recharger();
    });
    form.querySelector("[data-annuler-note]")?.addEventListener("click", recharger);
  }
  document.querySelectorAll(".form-note").forEach(brancherFormNote);

  document.querySelectorAll("[data-modifier-note]").forEach((b) => b.addEventListener("click", () => {
    const n = notes.find((x) => x.id === b.dataset.modifierNote);
    const bloc = b.closest(".note-joueur");
    bloc.querySelector(".note-texte").innerHTML = formNote(n);
    bloc.querySelector("footer").hidden = true;
    brancherFormNote(bloc.querySelector(".form-note"));
    bloc.querySelector("textarea").focus();
  }));

  document.querySelectorAll("[data-suppr-note]").forEach((b) => b.addEventListener("click", () =>
    confirmerEnDeuxTemps(b, async () => {
      const { error } = await sb.from("journal_notes").delete().eq("id", b.dataset.supprNote);
      if (error) { b.disabled = false; return alerteNote(b, error); }
      recharger();
    })));
}

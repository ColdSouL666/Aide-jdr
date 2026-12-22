// Carte hexagonale d'HexaCrawl (V15).
// Hexagones à côtés plats au nord et au sud, colonnes impaires décalées vers
// le bas, cases nommées colonne + ligne (A1, B1…).
// Le brouillard de guerre est propre à chaque joueur et garanti par la base :
// la page ne reçoit que ce que la fonction hex_vue lui envoie (tout pour le
// meneur, ce que son personnage a vu pour un joueur). Les déplacements, la
// fouille et la fin de tour passent par des fonctions de la base qui
// vérifient le tour, les points de mouvement et les cases vues.
import { sb } from "./supabase.js";
import { etat } from "./state.js";
import { render, esc, message, traduireErreur } from "./ui.js";
import { verifier, chargerCampagne, ongletsCampagne } from "./campagne-commun.js";
import { SYSTEMES } from "./systemes/index.js";
import { lire, pourLaBase, htmlPetitsDes } from "./des.js";

const R3 = Math.sqrt(3);
const T = 30; // rayon d'un hexagone (centre → sommet), en unités de la carte
const centre = (c, r) => ({ x: T * (1 + 1.5 * c), y: T * R3 * (0.5 + r + 0.5 * (c & 1)) });
function points(c, r, k = 1) {
  const { x, y } = centre(c, r);
  const p = [];
  for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i; p.push(`${(x + T * k * Math.cos(a)).toFixed(1)},${(y + T * k * Math.sin(a)).toFixed(1)}`); }
  return p.join(" ");
}
const versAxial = (c, r) => ({ q: c, r: r - (c - (c & 1)) / 2 });
const depuisAxial = (q, r) => ({ c: q, r: r + (q - (q & 1)) / 2 });
const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
export const cle = (c, r) => `${c}:${r}`;
export const nomCase = (c, r) => String.fromCharCode(65 + (c % 26)) + (r + 1);
export function distance(a, b) {
  const x = versAxial(a.c, a.r), y = versAxial(b.c, b.r);
  return (Math.abs(x.q - y.q) + Math.abs(x.q + x.r - y.q - y.r) + Math.abs(x.r - y.r)) / 2;
}
const ICONES = { evenement: "!", pnj: "☻", objet: "✦", lieu: "⌂" };
const TYPES = { evenement: "Événement", pnj: "PNJ", objet: "Objet", lieu: "Lieu" };
const COULEURS_PIONS = ["#7c2516", "#2f5d8a", "#3d7a3a", "#8a5a1f", "#6b3d8a", "#1f7a7a", "#a33b6b", "#4a4a4a"];

export async function pageCarte(campagneId) {
  const ctx = await chargerCampagne(campagneId);
  if (!ctx) return;
  const { c, gere } = ctx;
  const systeme = SYSTEMES[c.system_id];
  if (!systeme?.CARTE) {
    render(`${ongletsCampagne(c, "campagne", gere)}<section class="carte"><p class="vide">Ce système de jeu n'a pas de carte.</p></section>`);
    return;
  }
  const moi = etat.profil;
  const S = {
    cartes: [], carte: null, vue: null, persos: [], regard: "", mode: "jouer", onglet: "tour",
    choisi: null, outil: null, visionPour: "", pionPour: "", nonLus: 0, cam: { x: 0, y: 0, k: 1 }, cadre: false,
  };
  const $ = (id) => document.getElementById(id);

  // --- Chargement -------------------------------------------------------------
  async function chargerCartes() {
    S.cartes = verifier(await sb.from("hex_maps").select("id, name, cols, rows, is_active, created_at")
      .eq("campaign_id", c.id).order("created_at", { ascending: false }));
    S.carte = S.cartes.find((x) => x.is_active) || S.cartes[0] || null;
  }
  async function chargerPersos() {
    S.persos = verifier(await sb.from("characters").select("id, name, owner_id, data")
      .eq("campaign_id", c.id).eq("status", "actif").order("name"));
  }
  async function chargerVue() {
    if (!S.carte) { S.vue = null; return; }
    const { data, error } = await sb.rpc("hex_vue", { p_map: S.carte.id, p_character: S.regard || null });
    if (error) throw new Error(traduireErreur(error));
    const avant = S.vue?.journal?.[0]?.id;
    S.vue = data;
    if (avant && S.onglet !== "journal") S.nonLus += (data.journal || []).findIndex((j) => j.id === avant) > 0
      ? data.journal.findIndex((j) => j.id === avant) : 0;
    indexer();
  }
  // Index des cases et des types pour l'affichage.
  let CASES = new Map(), TERR = new Map();
  function indexer() {
    CASES = new Map((S.vue?.cases || []).map((x) => [cle(x.c, x.r), x]));
    TERR = new Map((S.vue?.terrains || []).map((t) => [t.id, t]));
  }

  const meneur = () => !!S.vue?.meneur;
  const toutVoir = () => meneur() && !S.regard;
  const persoVu = () => S.vue?.personnage || null;
  const pionDe = (id) => S.vue?.pions?.find((p) => p.character_id === id);
  const nomPerso = (id) => S.persos.find((p) => p.id === id)?.name || S.vue?.pions?.find((p) => p.character_id === id)?.name || "?";
  const actif = () => S.vue?.carte?.actif || null;
  const peutJouer = () => {
    const p = persoVu();
    return S.mode === "jouer" && !!p && !!pionDe(p) && S.vue.carte.is_active && (!actif() || actif() === p);
  };
  const urlImage = (chemin) => /^(https?:|data:)/.test(chemin) ? chemin : sb.storage.from("hexacrawl").getPublicUrl(chemin).data.publicUrl;

  // --- Mouvement (même calcul que la base) ---------------------------------------
  function voisins(c0, r0) {
    const a = versAxial(c0, r0), k = S.vue.carte;
    return DIRS.map(([dq, dr]) => depuisAxial(a.q + dq, a.r + dr)).filter((v) => v.c >= 0 && v.r >= 0 && v.c < k.cols && v.r < k.rows);
  }
  const coutCase = (x) => {
    if (!x) return null;
    const t = TERR.get(x.t);
    return t ? t.cost : 1;
  };
  // Dijkstra sur les cases connues : distance et case précédente.
  function parcours() {
    const p = pionDe(persoVu());
    const dist = new Map([[cle(p.c, p.r), 0]]), par = new Map();
    const file = [{ c: p.c, r: p.r, d: 0 }];
    while (file.length) {
      file.sort((a, b) => a.d - b.d);
      const cur = file.shift();
      for (const v of voisins(cur.c, cur.r)) {
        const x = CASES.get(cle(v.c, v.r));
        const cout = coutCase(x);
        if (cout == null) continue;
        const d = cur.d + cout, k = cle(v.c, v.r);
        if (d > (p.pm ?? 0) || (dist.has(k) && dist.get(k) <= d)) continue;
        dist.set(k, d); par.set(k, cle(cur.c, cur.r)); file.push({ c: v.c, r: v.r, d });
      }
    }
    dist.delete(cle(p.c, p.r));
    return { dist, par, depart: cle(p.c, p.r) };
  }
  function chemin(vers, { par, depart }) {
    const out = [];
    let k = vers;
    while (k && k !== depart) { out.unshift(k.split(":").map(Number)); k = par.get(k); }
    return out;
  }

  // --- Affichage de la page ---------------------------------------------------------
  function page() {
    render(`
    ${ongletsCampagne(c, "carte", gere)}
    <section class="carte hx-page">
      <div class="hx-barre">
        <span class="hx-etat-tour" id="hx-etat-tour"></span>
        <span class="hx-espace"></span>
        ${gere && S.carte ? `<span class="hx-segment" id="hx-mode">
          <button type="button" data-mode="jouer" class="${S.mode === "jouer" ? "actif" : ""}">Partie</button>
          <button type="button" data-mode="preparer" class="${S.mode === "preparer" ? "actif" : ""}">Préparer la carte</button></span>
        <label class="hx-regard">Carte vue par <select id="hx-regard"></select></label>` : ""}
      </div>
      <p class="message" id="hx-msg" hidden></p>
      ${S.carte ? `
      <div class="hx-grille">
        <div class="hx-zone" id="hx-zone">
          <svg id="hx-svg" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Carte hexagonale"></svg>
          <div class="hx-bulle" id="hx-bulle"></div>
          <div class="hx-zoom">
            <button type="button" id="hx-zoom-plus" title="Zoomer" aria-label="Zoomer">+</button>
            <button type="button" id="hx-zoom-moins" title="Dézoomer" aria-label="Dézoomer">−</button>
            <button type="button" id="hx-cadrer" title="Voir toute la carte" aria-label="Voir toute la carte">⤢</button>
          </div>
          <div class="hx-legende" id="hx-legende"></div>
        </div>
        <div class="carte hx-panneau">
          <div class="hx-onglets" id="hx-onglets"></div>
          <div id="hx-contenu"></div>
        </div>
      </div>` : `<div id="hx-vide"></div>`}
    </section>
    <div class="hx-encart" id="hx-encart" hidden><div class="carte" id="hx-encart-carte" role="dialog" aria-modal="true"></div></div>`);
    if (!S.carte) return dessinerSansCarte();
    brancherPage();
    toutDessiner();
    cadrer();
  }

  function toutDessiner() {
    dessinerBarre();
    dessinerCarte();
    dessinerPanneau();
  }

  function dessinerSansCarte() {
    const z = $("hx-vide");
    if (!gere) { z.innerHTML = `<p class="vide">Le meneur n'a pas encore préparé de carte pour cette campagne.</p>`; return; }
    z.innerHTML = formNouvelleCarte(true);
    brancherNouvelleCarte(z);
  }

  const formNouvelleCarte = (premiere) => `
    <form class="formulaire hx-form-carte" id="hx-nouvelle-carte">
      <h2>${premiere ? "Créer la carte de la partie" : "Nouvelle carte"}</h2>
      <p class="aide">Chaque case est d'abord en « ${esc(systeme.CARTE.terrainsDepart[0].name)} ». Tu peindras ensuite les terrains${premiere ? ", et tu pourras remplacer les types de cases (et leurs images) par les tiens" : ""}.${premiere ? "" : " La carte actuelle est gardée mais n'est plus active."}</p>
      <div class="options-jet">
        <label>Nom<input name="nom" maxlength="100" value="${premiere ? esc(c.name) : ""}" required></label>
        <label>Colonnes<input name="cols" type="number" min="7" max="20" value="12" required></label>
        <label>Lignes<input name="rows" type="number" min="7" max="20" value="12" required></label>
      </div>
      <button type="submit" class="principal">Créer la carte</button>
      <p class="message" id="hx-msg-creation" hidden></p>
    </form>`;

  function brancherNouvelleCarte(racine) {
    racine.querySelector("#hx-nouvelle-carte")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target, zone = racine.querySelector("#hx-msg-creation");
      const cols = Math.min(20, Math.max(7, +f.cols.value || 12)), rows = Math.min(20, Math.max(7, +f.rows.value || 12));
      f.querySelector("button").disabled = true;
      try {
        let terrains = verifier(await sb.from("hex_terrains").select("id, position").eq("campaign_id", c.id).order("position"));
        if (!terrains.length) {
          terrains = verifier(await sb.from("hex_terrains").insert(systeme.CARTE.terrainsDepart.map((t, i) =>
            ({ campaign_id: c.id, name: t.name, cost: t.cost, color: t.color, position: i + 1 }))).select("id, position"));
          terrains.sort((a, b) => a.position - b.position);
        }
        const { error } = await sb.rpc("hex_create_map", { p_campaign: c.id, p_name: f.nom.value.trim(), p_cols: cols, p_rows: rows, p_terrain: terrains[0]?.id || null });
        if (error) throw new Error(traduireErreur(error));
        S.mode = "preparer"; S.onglet = "preparer";
        await recharger(true);
      } catch (err) {
        f.querySelector("button").disabled = false;
        message(zone, err.message);
      }
    });
  }

  async function recharger(complet = false) {
    if (complet) { await chargerCartes(); await chargerPersos(); S._ordre = null; }
    await chargerVue();
    if (complet || !$("hx-svg")) { page(); ecouter(); } else toutDessiner();
  }
  // Prévient les joueurs qu'une case ou un type de case a changé (ils
  // redemandent alors leur vue, filtrée par la base).
  const prevenir = () => sb.from("hex_maps").update({ updated_at: new Date().toISOString() }).eq("id", S.carte.id);

  // --- Barre du haut ---------------------------------------------------------
  function dessinerBarre() {
    const v = S.vue, k = v.carte;
    const a = actif();
    let t = `<b>${esc(k.name)}</b> · manche ${k.round}`;
    if (!k.is_active) t += " · <em>partie en pause</em>";
    else if (a) t += ` · au tour de <b>${esc(nomPerso(a))}</b>`;
    $("hx-etat-tour").innerHTML = t;
    const sel = $("hx-regard");
    if (sel) {
      const avecPion = (v.pions || []).map((p) => p.character_id);
      sel.innerHTML = `<option value="">Le meneur (tout)</option>${S.persos.filter((p) => avecPion.includes(p.id) || p.id === S.regard)
        .map((p) => `<option value="${esc(p.id)}" ${p.id === S.regard ? "selected" : ""}>${esc(p.name)}</option>`).join("")}`;
    }
    const bulle = $("hx-bulle");
    if (bulle) {
      const p = persoVu();
      bulle.textContent = S.mode === "preparer" ? (S.outil ? "Clique ou glisse sur la carte pour peindre" : "Choisis un outil dans le panneau")
        : !p ? (meneur() ? "Vue du meneur : tout est visible" : "Ton personnage n'est pas encore sur la carte")
        : peutJouer() ? `${pionDe(p)?.pm ?? 0} point${(pionDe(p)?.pm ?? 0) > 1 ? "s" : ""} de mouvement : clique une case en surbrillance`
        : a ? `Au tour de ${nomPerso(a)}` : "Partie en pause";
    }
  }

  // --- Dessin de la carte ----------------------------------------------------------
  const bornes = () => ({ w: T * (1.5 * (S.vue.carte.cols - 1) + 2), h: T * R3 * (S.vue.carte.rows + 0.5) });

  function niveauMeneur(k) {
    // En vue « tout » : la case a-t-elle été vue par au moins un personnage ?
    if (!S._visionsUnion) {
      S._visionsUnion = new Map();
      for (const cases of Object.values(S.vue.visions || {})) for (const [c0, r0, l] of cases) {
        const kk = cle(c0, r0);
        S._visionsUnion.set(kk, Math.max(S._visionsUnion.get(kk) || 0, l));
      }
    }
    return S._visionsUnion.get(k) || 0;
  }

  function dessinerCarte() {
    const svg = $("hx-svg");
    if (!svg) return;
    S._visionsUnion = null;
    const v = S.vue, k = v.carte, b = bornes(), tout = toutVoir();
    const jeu = peutJouer() ? parcours() : null;
    const terrains = v.terrains || [];
    let s = `<defs>
      <filter id="hx-flou" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${T * .32}"/></filter>
      <filter id="hx-nuages"><feTurbulence type="fractalNoise" baseFrequency=".012" numOctaves="4" seed="7"/><feColorMatrix values="0 0 0 0 .09  0 0 0 0 .07  0 0 0 0 .05  0 0 0 -1.1 1.35"/></filter>
      <pattern id="hx-hachures" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="rgba(20,14,8,.08)"/><line x1="0" y1="0" x2="0" y2="8" stroke="rgba(20,14,8,.32)" stroke-width="1.5"/></pattern>
      <clipPath id="hx-hexbb" clipPathUnits="objectBoundingBox"><polygon points="0,.5 .25,0 .75,0 1,.5 .75,1 .25,1"/></clipPath>
      <mask id="hx-masque" maskUnits="userSpaceOnUse" x="-3000" y="-3000" width="${b.w + 6000}" height="${b.h + 6000}">
        <rect x="-3000" y="-3000" width="${b.w + 6000}" height="${b.h + 6000}" fill="white"/><g filter="url(#hx-flou)">`;
    for (let c0 = 0; c0 < k.cols; c0++) for (let r0 = 0; r0 < k.rows; r0++) {
      const kk = cle(c0, r0), x = CASES.get(kk);
      const niv = tout ? niveauMeneur(kk) : x?.niveau || 0;
      if (niv === 2) s += `<polygon points="${points(c0, r0, 1.15)}" fill="black"/>`;
      else if (niv === 1) s += `<polygon points="${points(c0, r0, 1.1)}" fill="#5a5a5a"/>`;
    }
    s += `</g></mask>`;
    // une seule copie de chaque image de tuile, réutilisée sur chaque case
    for (const t of terrains) (t.images || []).forEach((src, i) => {
      s += `<symbol id="hx-tuile-${t.id}-${i}" viewBox="0 0 200 173.2" preserveAspectRatio="none"><image href="${esc(urlImage(src))}" width="200" height="173.2" preserveAspectRatio="xMidYMid slice" clip-path="url(#hx-hexbb)"/></symbol>`;
    });
    s += `</defs><g id="hx-monde"><rect x="-2000" y="-2000" width="${b.w + 4000}" height="${b.h + 4000}" fill="#1c1610"/>`;
    // terrains
    for (const x of CASES.values()) {
      const t = TERR.get(x.t);
      const { x: cx, y: cy } = centre(x.c, x.r);
      if (t?.images?.length) {
        const n = (x.c * 7 + x.r * 13) % t.images.length;
        s += `<use href="#hx-tuile-${t.id}-${n}" x="${cx - T}" y="${cy - T * R3 / 2}" width="${T * 2}" height="${T * R3}"/>`;
      } else s += `<polygon class="hx-hex" points="${points(x.c, x.r)}" fill="${esc(t?.color || "#b9a77a")}"/>`;
    }
    // noms de lieux et contenus connus
    const parCase = new Map();
    for (const ct of v.contenus || []) { const kk = cle(ct.c, ct.r); if (!parCase.has(kk)) parCase.set(kk, []); parCase.get(kk).push(ct); }
    for (const x of CASES.values()) {
      const { x: cx, y: cy } = centre(x.c, x.r);
      if (x.nom) s += `<text class="hx-nom-case" x="${cx}" y="${cy + T * .8}">${esc(x.nom)}</text>`;
    }
    for (const [kk, cts] of parCase) {
      const [c0, r0] = kk.split(":").map(Number);
      const { x: cx, y: cy } = centre(c0, r0);
      cts.slice(0, 4).forEach((ct, i, l) => {
        const ix = cx - (l.length - 1) * 7.5 + i * 15, iy = cy - T * .58;
        s += `<g class="${ct.hidden || ct.pris ? "hx-icone-cachee" : ""}"><circle class="hx-icone-fond" cx="${ix}" cy="${iy}" r="7"/><text class="hx-icone" x="${ix}" y="${iy + 3.5}">${ICONES[ct.kind] || "?"}</text></g>`;
      });
    }
    // grille cliquable
    for (let c0 = 0; c0 < k.cols; c0++) for (let r0 = 0; r0 < k.rows; r0++)
      s += `<polygon class="hx-hex-zone" data-k="${c0}:${r0}" points="${points(c0, r0)}"/>`;
    // brouillard
    if (tout) s += `<rect x="-40" y="-40" width="${b.w + 80}" height="${b.h + 80}" fill="url(#hx-hachures)" mask="url(#hx-masque)" style="pointer-events:none"/>`;
    else s += `<g mask="url(#hx-masque)" style="pointer-events:none"><rect x="-3000" y="-3000" width="${b.w + 6000}" height="${b.h + 6000}" fill="#17110b"/><rect x="-60" y="-60" width="${b.w + 120}" height="${b.h + 120}" filter="url(#hx-nuages)" opacity=".9"/></g>`;
    // champ de vision actuel du personnage regardé
    const pv = persoVu() && pionDe(persoVu());
    if (pv && !tout) for (let c0 = 0; c0 < k.cols; c0++) for (let r0 = 0; r0 < k.rows; r0++)
      if (distance(pv, { c: c0, r: r0 }) <= (v.rayon || 1)) s += `<polygon points="${points(c0, r0, .97)}" fill="none" stroke="rgba(255,240,200,.35)" stroke-width="1.2" stroke-dasharray="3 3" style="pointer-events:none"/>`;
    // cases atteignables
    if (jeu) for (const [kk, d] of jeu.dist) {
      const [c0, r0] = kk.split(":").map(Number);
      const { x: cx, y: cy } = centre(c0, r0);
      s += `<polygon class="hx-cible" data-k="${kk}" points="${points(c0, r0, .92)}"/><text class="hx-cout" x="${cx + T * .5}" y="${cy + 4}">${d}</text>`;
    }
    if (S.choisi) { const [c0, r0] = S.choisi.split(":").map(Number); s += `<polygon class="hx-choisi" points="${points(c0, r0, .94)}"/>`; }
    // pions, regroupés par case
    const groupes = new Map();
    for (const p of v.pions || []) { const kk = cle(p.c, p.r); if (!groupes.has(kk)) groupes.set(kk, []); groupes.get(kk).push(p); }
    for (const [kk, ps] of groupes) {
      const [c0, r0] = kk.split(":").map(Number);
      const { x: cx, y: cy } = centre(c0, r0);
      ps.forEach((p, i) => {
        const dx = ps.length > 1 ? (i - (ps.length - 1) / 2) * 19 : 0;
        const enJeu = p.character_id === actif();
        s += `<g class="hx-pion ${enJeu ? "actif" : ""}" transform="translate(${cx + dx},${cy + 3})"><title>${esc(p.name)}</title>${enJeu ? '<circle class="halo" r="14"/>' : ""}<circle class="fond" r="9.5" fill="${esc(p.color)}"/><text y="3.5">${esc(initiales(p.name))}</text></g>`;
      });
    }
    s += `</g>`;
    svg.innerHTML = s;
    appliquerCam();
    // légende
    const leg = $("hx-legende");
    if (leg) leg.innerHTML = terrains.map((t) => `<span><i style="background:${esc(t.color)}"></i>${esc(t.name)} ${t.cost == null ? "✕" : t.cost}</span>`).join("")
      + `<span title="Coût de déplacement ; ✕ = infranchissable">· coût</span>`;
  }
  const initiales = (n) => String(n || "?").split(/\s+/).filter(Boolean).map((m) => m[0]).join("").slice(0, 2).toUpperCase();

  // --- Caméra (déplacer, zoomer) ---------------------------------------------------------
  function cadrer() {
    const z = $("hx-zone");
    if (!z || !S.vue) return;
    const r = z.getBoundingClientRect(), b = bornes();
    const k = Math.min(r.width / b.w, r.height / b.h) * .96;
    S.cam = { k, x: (r.width - b.w * k) / 2, y: (r.height - b.h * k) / 2 };
    const p = !toutVoir() && persoVu() && pionDe(persoVu());
    if (p && (S.vue.carte.cols > 9 || innerWidth < 760)) centrerSur(p.c, p.r, Math.max(k, 1.4));
    appliquerCam();
  }
  function centrerSur(c0, r0, k) {
    const r = $("hx-zone").getBoundingClientRect(), p = centre(c0, r0);
    S.cam.k = k || S.cam.k;
    S.cam.x = r.width / 2 - p.x * S.cam.k; S.cam.y = r.height / 2 - p.y * S.cam.k;
  }
  function appliquerCam() { $("hx-monde")?.setAttribute("transform", `translate(${S.cam.x},${S.cam.y}) scale(${S.cam.k})`); }
  function zoomer(f, px, py) {
    const r = $("hx-zone").getBoundingClientRect();
    px ??= r.width / 2; py ??= r.height / 2;
    const k2 = Math.max(.3, Math.min(4, S.cam.k * f));
    S.cam.x = px - (px - S.cam.x) * k2 / S.cam.k; S.cam.y = py - (py - S.cam.y) * k2 / S.cam.k; S.cam.k = k2;
    appliquerCam();
  }

  // --- Panneau de droite ----------------------------------------------------------------
  function dessinerPanneau() {
    const onglets = [["tour", "Tour"], ["case", "Case"], ["journal", "Journal"]];
    if (gere) onglets.push(["preparer", "Préparer"]);
    if (!onglets.some(([k]) => k === S.onglet)) S.onglet = "tour";
    $("hx-onglets").innerHTML = onglets.map(([k, t]) => `<button type="button" data-onglet="${k}" class="${S.onglet === k ? "actif" : ""}">${t}${
      k === "journal" && S.nonLus ? `<span class="hx-pastille">${S.nonLus}</span>` : ""}</button>`).join("");
    const z = $("hx-contenu");
    z.innerHTML = S.onglet === "case" ? panneauCase() : S.onglet === "journal" ? panneauJournal()
      : S.onglet === "preparer" ? panneauPreparer() : panneauTour();
    brancherPanneau(z);
  }

  function panneauTour() {
    const v = S.vue, p = persoVu(), pion = p && pionDe(p), k = v.carte;
    let h = "";
    if (p && pion) {
      const pm = pion.pm ?? 0;
      h += `<h2>${esc(nomPerso(p))}</h2>
        <div class="hx-mouvement" title="Points de mouvement restants">${Array.from({ length: k.pm_per_turn }, (_, i) => `<i class="${i < pm ? "" : "utilise"}"></i>`).join("")}<span>${pm} / ${k.pm_per_turn} PM</span></div>`;
      if (peutJouer()) {
        h += `<p class="aide">Clique une case en surbrillance pour t'y rendre (le chiffre est son coût). Tu ne peux aller que sur des cases déjà vues.</p>
          <div class="hx-actions">
            <button type="button" class="secondaire" data-action="fouiller" ${pion.searched ? "disabled" : ""}>🔍 Fouiller la case${pion.searched ? " (fait)" : ""}</button>
            <button type="button" class="principal" data-action="fin-tour">Fin de tour</button>
          </div>`;
      } else if (S.mode === "jouer") {
        h += `<p class="hx-attente">${!k.is_active ? "La partie est en pause." : `Au tour de <b>${esc(nomPerso(actif()))}</b>. La carte se met à jour toute seule.`}</p>`;
      }
      const ici = (v.contenus || []).filter((x) => x.c === pion.c && x.r === pion.r);
      h += `<h3>Ici : ${nomCase(pion.c, pion.r)}${CASES.get(cle(pion.c, pion.r))?.nom ? ` — ${esc(CASES.get(cle(pion.c, pion.r)).nom)}` : ""}</h3>
        ${ici.length ? ici.map(htmlContenu).join("") : `<p class="vide">Rien de connu sur cette case.</p>`}`;
    } else if (meneur() && !S.regard) {
      h += `<h2>Partie</h2>`;
      const ordre = k.turn_order || [];
      h += ordre.length ? `<ol class="hx-ordre">${ordre.map((id) => `<li class="${id === actif() ? "actif" : ""}">${esc(nomPerso(id))}${pionDe(id) ? ` <small>${nomCase(pionDe(id).c, pionDe(id).r)} · ${pionDe(id).pm} PM</small>` : " <small>(pas de pion)</small>"}</li>`).join("")}</ol>
        ${actif() ? `<div class="hx-actions"><button type="button" class="secondaire" data-action="fin-tour-meneur">Passer au suivant</button></div>` : ""}`
        : `<p class="aide">Pas d'ordre de jeu : chacun joue quand il veut. Fixe l'ordre dans l'onglet « Préparer ».</p>`;
      h += `<p class="aide">Pour jouer à la place d'un joueur ou voir sa carte, choisis-le dans « Carte vue par ».</p>`;
    } else {
      h += `<p class="vide">${meneur() ? "Ce personnage n'a pas de pion." : "Ton personnage n'est pas encore sur la carte : le meneur doit le poser."}</p>`;
    }
    return h;
  }

  function htmlContenu(ct) {
    return `<div class="hx-contenu-case ${ct.hidden ? "cache" : ""}">
      <span class="hx-type">${ICONES[ct.kind] || ""} ${TYPES[ct.kind] || ""}${ct.hidden ? " · à fouiller" : ""}${ct.pris ? (ct.pris_par_moi ? " · pris" : " · déjà pris") : ""}</span>
      <strong>${esc(ct.title)}</strong>${ct.body ? `<div class="texte-tape">${esc(ct.body)}</div>` : ""}
      ${ct.test?.carac ? `<small class="discret">Test : ${esc(systeme.NOMS_CARACS?.[ct.test.carac] || ct.test.carac)}${ct.test.mod ? ` (${ct.test.mod > 0 ? "facile" : "difficile"})` : ""}${ct.test.pv ? ` · échec −${ct.test.pv} PV` : ""}${ct.test.sm ? ` · −${ct.test.sm} SM` : ""}</small>` : ""}
      ${ct.gm_note ? `<p class="hx-secret">${esc(ct.gm_note)}</p>` : ""}
      ${meneur() && S.mode === "preparer" ? `<button type="button" class="petit secondaire" data-suppr-contenu="${esc(ct.id)}">Retirer</button>` : ""}
    </div>`;
  }

  function panneauCase() {
    if (!S.choisi) return `<p class="vide">Clique une case de la carte pour voir ce qu'on en sait.</p>`;
    const [c0, r0] = S.choisi.split(":").map(Number);
    const x = CASES.get(S.choisi);
    const t = x && TERR.get(x.t);
    let h = `<h2>Case ${nomCase(c0, r0)}${x?.nom ? ` — ${esc(x.nom)}` : ""}</h2>`;
    if (!x) return h + `<p class="vide">Case inconnue : personne ne sait ce qu'il y a là.</p>`;
    h += `<p>${esc(t?.name || "Terrain inconnu")} · ${t ? (t.cost == null ? "infranchissable" : `coût ${t.cost}`) : ""}${!toutVoir() ? ` · ${x.niveau === 2 ? "explorée" : "aperçue de loin"}` : ""}</p>`;
    const cts = (S.vue.contenus || []).filter((ct) => ct.c === c0 && ct.r === r0);
    h += cts.length ? cts.map(htmlContenu).join("") : `<p class="vide">${toutVoir() ? "Aucun contenu sur cette case." : "Rien de connu ici."}</p>`;
    if (meneur() && S.mode === "preparer") {
      h += `<h3>Nom du lieu</h3>
        <div class="en-ligne"><input id="hx-nom-lieu" maxlength="60" value="${esc(x.nom || "")}" placeholder="ex. Moulin abandonné">
          <button type="button" class="secondaire" data-action="nom-lieu">OK</button></div>
        <h3>Ajouter un contenu</h3>
        <form class="hx-petit-form" id="hx-form-contenu">
          <label>Type <select name="kind">${Object.entries(TYPES).map(([k, n]) => `<option value="${k}">${n}</option>`).join("")}</select></label>
          <label>Titre <input name="title" maxlength="120" required placeholder="ex. Des corbeaux vous observent"></label>
          <label>Texte lu par le joueur <textarea name="body" rows="3" maxlength="4000"></textarea></label>
          <label class="case"><input type="checkbox" name="hidden"> Caché : il faut fouiller la case pour le trouver</label>
          <fieldset><legend>Test à l'entrée (facultatif)</legend>
            <div class="hx-test">
              <select name="carac" aria-label="Caractéristique"><option value="">Pas de test</option>${(systeme.STATS || []).map(([k, n]) => `<option value="${k}">${n}</option>`).join("")}</select>
              <select name="mod" aria-label="Difficulté"><option value="0">Normal</option><option value="1">Facile (+1)</option><option value="-1">Difficile (−1)</option></select>
              <label>Échec : − PV <input name="pv" type="number" min="0" max="20" value="0"></label>
              <label>− SM <input name="sm" type="number" min="0" max="50" value="0"></label>
            </div></fieldset>
          <label>Note du meneur (jamais montrée) <textarea name="gm_note" rows="2" maxlength="4000"></textarea></label>
          <button type="submit" class="principal">Ajouter sur ${nomCase(c0, r0)}</button>
        </form>`;
    }
    return h;
  }

  function panneauJournal() {
    const j = S.vue.journal || [];
    S.nonLus = 0;
    return `<h2>Journal</h2>${meneur() && !S.regard ? `<p class="aide">Tu vois tout ; chaque joueur ne voit que ses découvertes et les fins de tour.</p>` : ""}
      ${j.length ? `<ul class="hx-journal">${j.map((l) => `<li><time>${new Date(l.quand).toLocaleString("fr-FR", { weekday: "short", hour: "2-digit", minute: "2-digit" })}${l.prive ? " · 🔒" : ""}</time>${esc(l.texte)}</li>`).join("")}</ul>`
        : `<p class="vide">Rien pour l'instant.</p>`}`;
  }

  function panneauPreparer() {
    const v = S.vue, k = v.carte;
    const outil = (o, contenu, titre = "") => `<button type="button" data-outil="${o}" class="${S.outil === o ? "actif" : ""}" title="${esc(titre)}">${contenu}</button>`;
    const vignette = (t) => t.images?.length ? `<i class="hx-vignette" style="background-image:url('${esc(urlImage(t.images[0]))}')"></i>` : `<i style="background:${esc(t.color)}"></i>`;
    const persosOpts = (sel) => S.persos.map((p) => `<option value="${esc(p.id)}" ${p.id === sel ? "selected" : ""}>${esc(p.name)}</option>`).join("");
    if (S.mode !== "preparer") return `<p class="aide">Passe en mode « Préparer la carte » (en haut) pour peindre les terrains, poser les pions et placer les contenus.</p>
      <button type="button" class="principal" data-mode="preparer">Préparer la carte</button>`;
    return `
      <h2>Pinceau</h2>
      <p class="aide">Choisis un outil puis clique ou glisse sur la carte. Sans outil, un clic montre la case (onglet « Case »).</p>
      <h3>Terrain</h3>
      <div class="hx-outils">${(v.terrains || []).map((t) => outil(`terrain:${t.id}`, `${vignette(t)}${esc(t.name)}`)).join("")}</div>
      <h3>Brouillard d'un joueur</h3>
      <div class="en-ligne"><select id="hx-vision-pour" aria-label="Personnage">${persosOpts(S.visionPour)}</select></div>
      <div class="hx-outils">${outil("vision:2", "Explorée")}${outil("vision:1", "Aperçue")}${outil("vision:0", "Inconnue")}</div>
      <h3>Pions</h3>
      <div class="en-ligne"><select id="hx-pion-pour" aria-label="Personnage">${persosOpts(S.pionPour)}</select></div>
      <div class="hx-outils">${outil("pion", "📍 Poser le pion sur une case")}${outil("", "✋ Aucun outil")}</div>

      <h2 class="hx-sep">Ordre de jeu</h2>
      <p class="aide">Les personnages cochés jouent chacun leur tour, dans cet ordre. Sans personne coché, chacun joue quand il veut.</p>
      <ul class="hx-ordre-edit">${ordreEdition().map(({ p, dans }, i) => `<li>
        <label class="case"><input type="checkbox" data-ordre-dans="${esc(p.id)}" ${dans ? "checked" : ""}> ${esc(p.name)}</label>
        ${pionDe(p.id) ? `<small>${nomCase(pionDe(p.id).c, pionDe(p.id).r)}</small>` : `<small class="discret">pas de pion</small>`}
        <span><button type="button" class="petit" data-ordre-haut="${i}" aria-label="Monter">↑</button><button type="button" class="petit" data-ordre-bas="${i}" aria-label="Descendre">↓</button></span></li>`).join("")}</ul>
      <div class="hx-reglages">
        <label>Nom de la carte<input id="hx-nom-carte" maxlength="100" value="${esc(k.name)}"></label>
        <label>Points de mouvement par tour<input type="number" id="hx-pm" min="1" max="20" value="${k.pm_per_turn}"></label>
      </div>
      <div class="hx-actions">
        <button type="button" class="principal" data-action="enregistrer-partie">Enregistrer l'ordre et les réglages</button>
        <button type="button" class="secondaire" data-action="pause">${k.is_active ? "Mettre la partie en pause" : "Reprendre la partie"}</button>
      </div>
      <p class="message" id="hx-msg-partie" hidden></p>

      <h2 class="hx-sep">Types de cases</h2>
      <p class="aide">Nom, coût de déplacement (vide = infranchissable), couleur et images de tuiles (PNG, WebP ou JPEG, 2 Mo au plus, hexagone à côtés plats en haut et en bas). Plusieurs images = variantes alternées.</p>
      <div class="hx-types">${(v.terrains || []).map((t) => `
        <div class="hx-type-case" data-terrain="${esc(t.id)}">
          ${vignette(t)}
          <input value="${esc(t.name)}" data-champ="name" maxlength="60" aria-label="Nom">
          <input type="number" min="1" max="9" value="${t.cost ?? ""}" data-champ="cost" placeholder="✕" aria-label="Coût" title="Coût de déplacement (vide = infranchissable)">
          <input type="color" value="${esc(t.color)}" data-champ="color" aria-label="Couleur">
          <button type="button" class="petit" data-suppr-terrain="${esc(t.id)}" aria-label="Supprimer ce type">✕</button>
          <span class="hx-images">${(t.images || []).map((src, i) => `<span class="hx-image"><img src="${esc(urlImage(src))}" alt=""><button type="button" class="lien petit" data-retirer-image="${i}">retirer</button></span>`).join("")}
            <label class="lien petit">+ images<input type="file" accept="image/png,image/webp,image/jpeg" multiple data-ajout-images hidden></label></span>
        </div>`).join("")}</div>
      <div class="hx-actions"><button type="button" class="secondaire" data-action="nouveau-terrain">+ Nouveau type</button></div>
      <p class="message" id="hx-msg-types" hidden></p>

      <details class="hx-sep"><summary>Nouvelle carte…</summary><div id="hx-zone-nouvelle">${formNouvelleCarte(false)}</div></details>`;
  }

  function ordreEdition() {
    const ordre = S.vue.carte.turn_order || [];
    const dedans = ordre.map((id) => S.persos.find((p) => p.id === id)).filter(Boolean).map((p) => ({ p, dans: true }));
    const dehors = S.persos.filter((p) => !ordre.includes(p.id)).map((p) => ({ p, dans: false }));
    S._ordre ||= [...dedans, ...dehors];
    return S._ordre;
  }

  // --- Événements ---------------------------------------------------------------
  function brancherPage() {
    document.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => changerMode(b.dataset.mode)));
    $("hx-regard")?.addEventListener("change", async (e) => { S.regard = e.target.value; S.choisi = null; await chargerVue(); toutDessiner(); cadrer(); });
    $("hx-zoom-plus").addEventListener("click", () => zoomer(1.25));
    $("hx-zoom-moins").addEventListener("click", () => zoomer(.8));
    $("hx-cadrer").addEventListener("click", cadrer);
    $("hx-onglets").addEventListener("click", (e) => {
      const b = e.target.closest("[data-onglet]");
      if (b) { S.onglet = b.dataset.onglet; dessinerPanneau(); }
    });
    brancherCarte();
  }
  function changerMode(m) {
    S.mode = m; S.outil = null;
    if (m === "preparer") S.onglet = "preparer";
    document.querySelectorAll("#hx-mode [data-mode]").forEach((b) => b.classList.toggle("actif", b.dataset.mode === m));
    toutDessiner();
  }

  function brancherCarte() {
    const svg = $("hx-svg");
    let glisse = null, peint = false, aPeint = new Set();
    const caseSous = (ev) => document.elementFromPoint(ev.clientX, ev.clientY)?.dataset?.k || null;
    svg.addEventListener("wheel", (e) => { e.preventDefault(); const r = svg.getBoundingClientRect(); zoomer(e.deltaY < 0 ? 1.15 : .87, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    svg.addEventListener("pointerdown", (e) => {
      if (S.mode === "preparer" && S.outil && S.outil !== "pion") {
        peint = true; aPeint = new Set();
        const k = caseSous(e);
        if (k) { peindre(k); aPeint.add(k); }
        svg.setPointerCapture(e.pointerId);
        return;
      }
      glisse = { x: e.clientX, y: e.clientY, cx: S.cam.x, cy: S.cam.y, bouge: false };
      svg.setPointerCapture(e.pointerId);
    });
    svg.addEventListener("pointermove", (e) => {
      if (peint) {
        const k = caseSous(e);
        if (k && !aPeint.has(k)) { peindre(k); aPeint.add(k); }
        return;
      }
      if (!glisse) return;
      const dx = e.clientX - glisse.x, dy = e.clientY - glisse.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) glisse.bouge = true;
      if (glisse.bouge) { S.cam.x = glisse.cx + dx; S.cam.y = glisse.cy + dy; appliquerCam(); svg.classList.add("glisse"); }
    });
    svg.addEventListener("pointerup", async (e) => {
      svg.classList.remove("glisse");
      if (peint) { peint = false; await enregistrerPeinture(aPeint); return; }
      const g = glisse; glisse = null;
      if (!g || g.bouge) return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const k = el?.dataset?.k;
      if (!k) return;
      if (el.classList.contains("hx-cible") && peutJouer()) return seDeplacer(k);
      if (S.mode === "preparer" && S.outil === "pion") return poserPion(k);
      S.choisi = k; S.onglet = "case";
      dessinerCarte(); dessinerPanneau();
    });
  }

  // Peinture (meneur) : terrain ou brouillard d'un joueur. Affichage immédiat,
  // enregistrement à la fin du geste.
  function peindre(k) {
    const [type, val] = S.outil.split(":");
    const [c0, r0] = k.split(":").map(Number);
    if (type === "terrain") {
      const x = CASES.get(k);
      if (x) x.t = val; else CASES.set(k, { c: c0, r: r0, t: val, niveau: null });
      S.vue.cases = [...CASES.values()];
    } else if (type === "vision") {
      const pid = S.visionPour;
      const liste = (S.vue.visions[pid] ||= []);
      const i = liste.findIndex(([a, b]) => a === c0 && b === r0);
      if (i >= 0) liste.splice(i, 1);
      if (+val > 0) liste.push([c0, r0, +val]);
      if (S.regard === pid) { const x = CASES.get(k); if (x) x.niveau = +val || null; }
    }
    dessinerCarte();
  }
  async function enregistrerPeinture(cases) {
    if (!cases.size) return;
    const [type, val] = S.outil.split(":");
    const cellules = [...cases].map((k) => k.split(":").map(Number));
    let error;
    if (type === "terrain") {
      ({ error } = await sb.from("hex_tiles").upsert(cellules.map(([c0, r0]) =>
        ({ map_id: S.carte.id, c: c0, r: r0, terrain_id: val, name: CASES.get(cle(c0, r0))?.nom ?? null }))));
    } else {
      ({ error } = await sb.rpc("hex_reveal", { p_map: S.carte.id, p_character: S.visionPour, p_cells: cellules, p_level: +val }));
    }
    if (error) message($("hx-msg"), traduireErreur(error));
    else if (type === "terrain") await prevenir();
    await chargerVue(); toutDessiner();
  }

  async function poserPion(k) {
    if (!S.pionPour) return;
    const [c0, r0] = k.split(":").map(Number);
    const deja = pionDe(S.pionPour);
    const couleur = deja?.color || COULEURS_PIONS[S.persos.findIndex((p) => p.id === S.pionPour) % COULEURS_PIONS.length];
    const { error } = await sb.rpc("hex_place", { p_map: S.carte.id, p_character: S.pionPour, p_c: c0, p_r: r0, p_color: couleur });
    if (error) return message($("hx-msg"), traduireErreur(error));
    await chargerVue(); toutDessiner();
  }

  async function seDeplacer(k) {
    const p = persoVu();
    const pas = chemin(k, parcours());
    if (!pas.length) return;
    const { data, error } = await sb.rpc("hex_move", { p_map: S.carte.id, p_character: p, p_path: pas });
    if (error) return message($("hx-msg"), traduireErreur(error));
    message($("hx-msg"), "");
    S.vue = data.vue; indexer();
    S.choisi = k;
    toutDessiner();
    const nouveaux = (S.vue.contenus || []).filter((ct) => data.nouveaux?.includes(ct.id));
    for (const ct of nouveaux) await montrerContenu(ct, p);
  }

  async function fouiller() {
    const p = persoVu();
    const { data, error } = await sb.rpc("hex_search", { p_map: S.carte.id, p_character: p });
    if (error) return message($("hx-msg"), traduireErreur(error));
    S.vue = data.vue; indexer(); toutDessiner();
    const trouves = (S.vue.contenus || []).filter((ct) => data.trouves?.includes(ct.id));
    if (!trouves.length) return encart(`<h2>🔍 Fouille</h2><p>Tu ne trouves rien de plus ici.</p><div class="hx-actions"><button type="button" class="principal" data-fermer>Continuer</button></div>`);
    for (const ct of trouves) await montrerContenu(ct, p);
  }

  async function finDeTour(perso) {
    const { data, error } = await sb.rpc("hex_end_turn", { p_map: S.carte.id, p_character: perso });
    if (error) return message($("hx-msg"), traduireErreur(error));
    await chargerVue(); toutDessiner();
    return data;
  }

  // --- Encart d'événement, avec le test et ses conséquences ---------------------------------
  function encart(html) {
    return new Promise((fin) => {
      const e = $("hx-encart"), k = $("hx-encart-carte");
      k.innerHTML = html; e.hidden = false;
      k.querySelector("button")?.focus();
      const fermer = () => { e.hidden = true; e.removeEventListener("click", clic); fin(); };
      const clic = async (ev) => {
        const b = ev.target.closest("button");
        if (ev.target === e || b?.hasAttribute("data-fermer")) return fermer();
        if (b?.dataset.test) { b.disabled = true; await lancerTest(k, b.dataset.test, b.dataset.perso); }
        if (b?.dataset.perte) { b.disabled = true; await appliquerPerte(k, b); }
      };
      e.addEventListener("click", clic);
    });
  }
  const contenusParId = (id) => (S.vue.contenus || []).find((x) => x.id === id);

  function montrerContenu(ct, perso) {
    const t = ct.test?.carac ? ct.test : null;
    return encart(`<span class="hx-type">${ICONES[ct.kind] || ""} ${TYPES[ct.kind] || ""} · case ${nomCase(ct.c, ct.r)}</span>
      <h2>${esc(ct.title)}</h2>${ct.body ? `<div class="texte-tape">${esc(ct.body)}</div>` : ""}
      ${ct.kind === "objet" && ct.pris_par_moi ? `<p class="hx-attente">Tu prends l'objet : note-le dans le sac de ta fiche.</p>` : ""}
      ${t ? `<p><b>Test de ${esc(systeme.NOMS_CARACS?.[t.carac] || t.carac)}</b>${t.mod ? ` (${t.mod > 0 ? "facile, +1" : "difficile, −1"})` : ""}${t.pv || t.sm ? ` · en cas d'échec : ${[t.pv ? `−${t.pv} PV` : "", t.sm ? `−${t.sm} SM` : ""].filter(Boolean).join(", ")}` : ""}</p>
        <div id="hx-resultat-test"></div>
        <div class="hx-actions"><button type="button" class="principal" data-test="${esc(ct.id)}" data-perso="${esc(perso)}">🎲 Lancer le test</button>
        <button type="button" class="secondaire" data-fermer>Plus tard</button></div>`
      : `<div class="hx-actions"><button type="button" class="principal" data-fermer>Continuer</button></div>`}`);
  }

  async function lancerTest(k, idContenu, perso) {
    const ct = contenusParId(idContenu), t = ct?.test;
    const fiche = S.persos.find((p) => p.id === perso);
    if (!t || !fiche) return;
    const rang = systeme.rang ? systeme.rang(systeme.completer(fiche.data), t.carac) : 1;
    const expr = systeme.exprRang ? systeme.exprRang(rang, +t.mod || 0) : "1d6";
    const lu = lire(expr);
    const { data, error } = await sb.rpc("roll_dice", {
      p_campaign: c.id, p_groups: pourLaBase(lu.groupes), p_modifier: lu.modif,
      p_label: `${ct.title} (${systeme.NOMS_CARACS?.[t.carac] || t.carac})`.slice(0, 120),
      p_threshold_mode: "ge", p_threshold: systeme.SEUIL || 4, p_visibility: gere ? "cache" : "prive", p_character: perso,
    });
    const zone = k.querySelector("#hx-resultat-test");
    if (error) { zone.innerHTML = `<p class="message erreur">${esc(traduireErreur(error))}</p>`; return; }
    const niveau = systeme.niveauDe ? systeme.niveauDe(data.total) : (data.success ? "Réussite" : "Échec");
    const pertes = data.success === false ? [["pv", +t.pv || 0, "PV"], ["san", +t.sm || 0, "SM"]].filter(([, n]) => n > 0) : [];
    zone.innerHTML = `<div class="hx-de">${htmlPetitsDes(data)} <span class="hx-total">${data.total}</span></div>
      <p class="${data.success ? "hx-ok" : "hx-ko"}">${esc(niveau)}</p>
      ${pertes.length ? `<div class="hx-actions">${pertes.map(([cleEtat, n, nom]) => `<button type="button" class="secondaire" data-perte="${cleEtat}" data-n="${n}" data-perso="${esc(perso)}">Appliquer −${n} ${nom}</button>`).join("")}</div>` : ""}
      <p class="aide">Jet visible par toi et le meneur seulement.</p>`;
    k.querySelector("[data-test]")?.remove();
    const plusTard = k.querySelector("[data-fermer]");
    if (plusTard) plusTard.textContent = "Continuer";
  }

  async function appliquerPerte(k, b) {
    const { error } = await sb.rpc("adjust_character_state", { p_character: b.dataset.perso, p_key: b.dataset.perte, p_delta: -(+b.dataset.n) });
    b.textContent = error ? traduireErreur(error) : `${b.textContent.replace("Appliquer ", "")} : fait`;
  }

  // --- Panneau : actions ------------------------------------------------------------------
  function brancherPanneau(z) {
    z.querySelectorAll("[data-action]").forEach((b) => b.addEventListener("click", () => action(b.dataset.action, b)));
    z.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => changerMode(b.dataset.mode)));
    z.querySelectorAll("[data-outil]").forEach((b) => b.addEventListener("click", () => {
      S.outil = b.dataset.outil || null;
      if (S.outil?.startsWith("vision") && !S.visionPour) S.visionPour = S.persos[0]?.id || "";
      if (S.outil === "pion" && !S.pionPour) S.pionPour = S.persos[0]?.id || "";
      dessinerPanneau(); dessinerBarre();
    }));
    z.querySelector("#hx-vision-pour")?.addEventListener("change", (e) => { S.visionPour = e.target.value; });
    z.querySelector("#hx-pion-pour")?.addEventListener("change", (e) => { S.pionPour = e.target.value; });
    if (!S.visionPour) S.visionPour = S.persos[0]?.id || "";
    if (!S.pionPour) S.pionPour = S.persos[0]?.id || "";
    z.querySelectorAll("[data-suppr-contenu]").forEach((b) => b.addEventListener("click", async () => {
      const { error } = await sb.from("hex_contents").delete().eq("id", b.dataset.supprContenu);
      if (error) return message($("hx-msg"), traduireErreur(error));
      await chargerVue(); toutDessiner();
    }));
    z.querySelector("#hx-form-contenu")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target, [c0, r0] = S.choisi.split(":").map(Number);
      const test = f.carac.value ? { carac: f.carac.value, mod: +f.mod.value || 0, pv: +f.pv.value || 0, sm: +f.sm.value || 0 } : null;
      const { error } = await sb.from("hex_contents").insert({ map_id: S.carte.id, c: c0, r: r0, kind: f.kind.value,
        title: f.title.value.trim(), body: f.body.value.trim(), hidden: f.hidden.checked, test, gm_note: f.gm_note.value.trim() });
      if (error) return message($("hx-msg"), traduireErreur(error));
      await chargerVue(); toutDessiner();
    });
    // ordre de jeu
    z.querySelectorAll("[data-ordre-dans]").forEach((b) => b.addEventListener("change", () => {
      const o = S._ordre.find((x) => x.p.id === b.dataset.ordreDans); if (o) o.dans = b.checked;
    }));
    const bouger = (i, d) => { const j = i + d; if (j < 0 || j >= S._ordre.length) return; [S._ordre[i], S._ordre[j]] = [S._ordre[j], S._ordre[i]]; dessinerPanneau(); };
    z.querySelectorAll("[data-ordre-haut]").forEach((b) => b.addEventListener("click", () => bouger(+b.dataset.ordreHaut, -1)));
    z.querySelectorAll("[data-ordre-bas]").forEach((b) => b.addEventListener("click", () => bouger(+b.dataset.ordreBas, 1)));
    // types de cases
    z.querySelectorAll(".hx-type-case [data-champ]").forEach((el) => el.addEventListener("change", async () => {
      const id = el.closest("[data-terrain]").dataset.terrain;
      const v = el.dataset.champ === "cost" ? (el.value === "" ? null : Math.min(9, Math.max(1, +el.value))) : el.value.trim();
      if (el.dataset.champ === "name" && !v) return;
      const { error } = await sb.from("hex_terrains").update({ [el.dataset.champ]: v }).eq("id", id);
      if (error) return message($("hx-msg-types"), traduireErreur(error));
      await prevenir();
      await chargerVue(); dessinerCarte(); dessinerBarre();
    }));
    z.querySelectorAll("[data-suppr-terrain]").forEach((b) => b.addEventListener("click", async () => {
      if (b.dataset.confirme !== "1") { b.dataset.confirme = "1"; b.textContent = "Sûr ?"; return; }
      const { error } = await sb.from("hex_terrains").delete().eq("id", b.dataset.supprTerrain);
      if (error) return message($("hx-msg-types"), traduireErreur(error));
      await chargerVue(); toutDessiner();
    }));
    z.querySelectorAll("[data-retirer-image]").forEach((b) => b.addEventListener("click", async () => {
      const id = b.closest("[data-terrain]").dataset.terrain;
      const t = TERR.get(id);
      const images = t.images.filter((_, i) => i !== +b.dataset.retirerImage);
      const { error } = await sb.from("hex_terrains").update({ images }).eq("id", id);
      if (error) return message($("hx-msg-types"), traduireErreur(error));
      await chargerVue(); toutDessiner();
    }));
    z.querySelectorAll("[data-ajout-images]").forEach((inp) => inp.addEventListener("change", async () => {
      const id = inp.closest("[data-terrain]").dataset.terrain;
      const zone = $("hx-msg-types");
      const ajout = [];
      for (const f of inp.files) {
        if (f.size > 2 * 1024 * 1024) { message(zone, `« ${f.name} » dépasse 2 Mo : exporte-la en WebP pour l'alléger.`); continue; }
        const ext = (f.type.split("/")[1] || "png").replace("jpeg", "jpg");
        const chemin = `${c.id}/${crypto.randomUUID()}.${ext}`;
        const { error } = await sb.storage.from("hexacrawl").upload(chemin, f, { contentType: f.type, upsert: false });
        if (error) { message(zone, traduireErreur(error)); continue; }
        ajout.push(chemin);
      }
      if (!ajout.length) return;
      const { error } = await sb.from("hex_terrains").update({ images: [...(TERR.get(id).images || []), ...ajout] }).eq("id", id);
      if (error) return message(zone, traduireErreur(error));
      await chargerVue(); toutDessiner();
    }));
    const zn = z.querySelector("#hx-zone-nouvelle");
    if (zn) brancherNouvelleCarte(zn);
  }

  async function action(a, b) {
    const p = persoVu();
    if (a === "fouiller") return fouiller();
    if (a === "fin-tour") return finDeTour(p);
    if (a === "fin-tour-meneur") return finDeTour(actif());
    if (a === "nom-lieu") {
      const [c0, r0] = S.choisi.split(":").map(Number);
      const x = CASES.get(S.choisi);
      const { error } = await sb.from("hex_tiles").upsert({ map_id: S.carte.id, c: c0, r: r0, terrain_id: x?.t ?? null, name: $("hx-nom-lieu").value.trim() || null });
      if (error) return message($("hx-msg"), traduireErreur(error));
      await prevenir();
      await chargerVue(); toutDessiner();
    }
    if (a === "enregistrer-partie") {
      const ordre = S._ordre.filter((x) => x.dans).map((x) => x.p.id);
      const pm = Math.min(20, Math.max(1, +$("hx-pm").value || 3));
      const changeOrdre = JSON.stringify(ordre) !== JSON.stringify(S.vue.carte.turn_order || []);
      const maj = { turn_order: ordre, pm_per_turn: pm, name: $("hx-nom-carte").value.trim() || S.vue.carte.name, updated_at: new Date().toISOString() };
      if (changeOrdre) maj.turn_index = 0;
      const { error } = await sb.from("hex_maps").update(maj).eq("id", S.carte.id);
      if (error) return message($("hx-msg-partie"), traduireErreur(error));
      if (changeOrdre && ordre[0]) await sb.from("hex_tokens").update({ pm, searched: false }).eq("map_id", S.carte.id).eq("character_id", ordre[0]);
      S._ordre = null;
      await chargerVue(); toutDessiner();
      message($("hx-msg-partie"), "Enregistré.", "succes");
    }
    if (a === "pause") {
      const { error } = await sb.from("hex_maps").update({ is_active: !S.vue.carte.is_active, updated_at: new Date().toISOString() }).eq("id", S.carte.id);
      if (error) return message($("hx-msg-partie"), traduireErreur(error));
      await chargerVue(); toutDessiner();
    }
    if (a === "nouveau-terrain") {
      const pos = Math.max(0, ...(S.vue.terrains || []).map((t) => t.position || 0)) + 1;
      const { error } = await sb.from("hex_terrains").insert({ campaign_id: c.id, name: "Nouveau type", cost: 1, color: "#b9a77a", position: pos });
      if (error) return message($("hx-msg-types"), traduireErreur(error));
      await chargerVue(); toutDessiner();
    }
  }

  // --- Mise à jour en direct ----------------------------------------------------------------
  let attente = null;
  const planifier = () => { clearTimeout(attente); attente = setTimeout(async () => { try { await chargerVue(); if ($("hx-svg")) toutDessiner(); } catch { /* hors ligne */ } }, 250); };
  let canal = null;
  function ecouter() {
    if (canal) sb.removeChannel(canal);
    if (!S.carte) return;
    canal = sb.channel("carte-" + S.carte.id)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "hex_maps", filter: `id=eq.${S.carte.id}` }, planifier)
      .subscribe();
  }
  let largeur = innerWidth;
  const auRedim = () => { if (innerWidth !== largeur) { largeur = innerWidth; cadrer(); } };
  window.addEventListener("resize", auRedim);
  etat.nettoyage = () => { window.removeEventListener("resize", auRedim); if (canal) sb.removeChannel(canal); clearTimeout(attente); };

  await chargerCartes();
  await chargerPersos();
  if (S.carte) await chargerVue();
  page();
  ecouter();
}

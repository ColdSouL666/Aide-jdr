// Mise en forme simple et sûre des fiches de règles (le texte est échappé d'abord).
//   ## Titre        → sous-titre
//   - élément       → liste
//   | a | b |       → tableau (1re ligne = en-têtes)
//   > texte         → encadré
//   Exemple : …     → exemple
//   **gras**, *italique*
import { esc } from "./ui.js";

function enLigne(t) {
  return esc(t)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, "$1<em>$2</em>");
}

export function miseEnForme(source) {
  const lignes = String(source || "").replace(/\r/g, "").split("\n");
  const html = [];
  let i = 0;
  const prendre = (test) => {
    const bloc = [];
    while (i < lignes.length && test(lignes[i])) bloc.push(lignes[i++]);
    return bloc;
  };
  while (i < lignes.length) {
    const l = lignes[i];
    if (!l.trim()) { i++; continue; }
    if (l.startsWith("## ")) { html.push(`<h3>${enLigne(l.slice(3))}</h3>`); i++; continue; }
    if (/^- /.test(l)) {
      const items = prendre((x) => /^- /.test(x));
      html.push(`<ul>${items.map((x) => `<li>${enLigne(x.slice(2))}</li>`).join("")}</ul>`);
      continue;
    }
    if (l.startsWith("|")) {
      const rangs = prendre((x) => x.startsWith("|"))
        .filter((x) => !/^\|[\s|:-]+\|?\s*$/.test(x))
        .map((x) => x.replace(/^\|/, "").replace(/\|\s*$/, "").split("|").map((c) => c.trim()));
      const [tete, ...corps] = rangs;
      html.push(`<div class="tableau-defilant"><table class="tableau-regle">
        <thead><tr>${tete.map((c) => `<th>${enLigne(c)}</th>`).join("")}</tr></thead>
        <tbody>${corps.map((r) => `<tr>${r.map((c, k) => `<td data-label="${esc(tete[k] || "")}">${enLigne(c)}</td>`).join("")}</tr>`).join("")}</tbody>
      </table></div>`);
      continue;
    }
    if (l.startsWith(">")) {
      const bloc = prendre((x) => x.startsWith(">")).map((x) => x.replace(/^>\s?/, ""));
      html.push(`<div class="encadre">${bloc.map(enLigne).join("<br>")}</div>`);
      continue;
    }
    // Paragraphe : lignes consécutives jusqu'à une ligne vide ou un autre bloc.
    const para = [lignes[i++]];
    while (i < lignes.length && lignes[i].trim() && !/^(## |- |\||>)/.test(lignes[i])) para.push(lignes[i++]);
    const texte = para.map(enLigne).join("<br>");
    html.push(/^Exemple\s*:/i.test(para[0]) ? `<p class="exemple">${texte}</p>` : `<p>${texte}</p>`);
  }
  return html.join("\n");
}

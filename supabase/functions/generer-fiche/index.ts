// Fonction serveur « generer-fiche » (Supabase Edge Function).
// Reçoit une description de personnage, demande une proposition de fiche à
// l'IA et la renvoie au site SANS rien enregistrer : le site la vérifie,
// l'affiche, et l'admin décide de l'enregistrer.
//
// Secret nécessaire (Supabase > Edge Functions > Secrets) : GROQ_API_KEY (gratuit,
// utilisé en priorité) ou MISTRAL_API_KEY (offre payante).
// Réservé à l'admin, 15 générations par jour (table ai_generations).
import { createClient } from "npm:@supabase/supabase-js@2";

// Fournisseurs possibles (API compatibles OpenAI). Le premier dont la clé existe est utilisé.
const FOURNISSEURS = [
  { nom: "Groq", secret: "GROQ_API_KEY", url: "https://api.groq.com/openai/v1/chat/completions",
    modele: "openai/gpt-oss-120b", extra: { reasoning_effort: "low" } },
  { nom: "Mistral", secret: "MISTRAL_API_KEY", url: "https://api.mistral.ai/v1/chat/completions",
    modele: "mistral-small-latest", extra: {} },
];
const LIMITE_JOUR = 15;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reponse = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const CONSIGNES = `Tu crées des personnages (investigateurs) pour le jeu de rôle L'Appel de Cthulhu, 7e édition, années 1920 sauf indication contraire.
Réponds UNIQUEMENT avec un objet JSON valide, sans texte autour, de cette forme :
{
  "nom": "Prénom Nom",
  "identite": { "occupation": "", "age": 35, "sexe": "", "residence": "", "naissance": "" },
  "carac": { "FOR": 50, "CON": 50, "TAI": 50, "DEX": 50, "APP": 50, "INT": 50, "POU": 50, "EDU": 50, "Chance": 50 },
  "competences": [ { "id": "bibliotheque", "valeur": 60, "spec": "" } ],
  "objets": [ { "numero": 1, "quantite": 1 } ],
  "argent": { "niveau_de_vie": "Modeste", "especes": "", "capital": "" },
  "histoire": { "description": "", "ideologie": "", "personnes": "", "lieux": "", "biens": "", "traits": "" }
}
Règles de création à respecter :
- FOR, CON, DEX, APP, POU et Chance entre 15 et 90 ; TAI, INT et EDU entre 40 et 90 ; plutôt des multiples de 5.
- Compétences : utilise uniquement les identifiants de la liste fournie. Ne donne que les compétences améliorées (au-dessus de la base), entre 8 et 14 compétences, aucune au-delà de 80.
- Points à répartir : environ EDU × 4 pour les compétences de l'occupation, plus INT × 2 pour les autres.
- "Mythe de Cthulhu" reste à 0. "Crédit" cohérent avec l'occupation.
- "spec" seulement pour les compétences qui demandent une spécialité (ex. Science : Chimie).
- Objets : uniquement des numéros de la liste du catalogue fournie, 3 à 8 objets utiles et cohérents.
- niveau_de_vie parmi : Sans le sou, Pauvre, Modeste, Aisé, Riche, Très riche.
- Textes en français, courts (2 à 4 phrases pour la description, une phrase pour les autres).`;

// Mode « pnj » (V6) : PNJ et lieux d'un scénario, relus avant import.
const CONSIGNES_PNJ = `Tu aides le meneur d'une partie de L'Appel de Cthulhu (7e édition, années 1920 sauf indication contraire) à préparer un scénario.
Propose des PNJ (personnages non joueurs) et des lieux à partir de sa demande.
Réponds UNIQUEMENT avec un objet JSON valide, sans texte autour, de cette forme :
{
  "cartes": [
    { "type": "lieu", "nom": "", "sous_titre": "ville ou adresse", "statut": "À explorer", "description": "", "secret": "" },
    { "type": "pnj", "nom": "", "sous_titre": "rôle ou profession", "statut": "Vivant", "lieu": "nom d'un lieu", "description": "", "secret": "" }
  ]
}
Règles :
- 3 à 12 fiches au total, sauf si la demande précise un nombre (15 au plus).
- "description" : ce que les investigateurs peuvent apprendre ou voir, 1 à 3 phrases, sans rien dévoiler du mystère.
- "secret" : ce que seul le meneur doit savoir (motivations, liens avec le mythe, indices), 1 à 3 phrases.
- "lieu" d'un PNJ : le nom exact d'un lieu de ta liste ou d'un lieu déjà présent dans la campagne, sinon laisse vide.
- Ne recrée pas une fiche déjà présente dans la campagne.
- Noms et textes en français, cohérents avec l'époque.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return reponse({ erreur: "Méthode non autorisée." }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const jeton = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const sbService = createClient(url, service, { auth: { persistSession: false } });

  // 1. Qui appelle ? Seul un admin actif peut générer.
  const { data: u } = jeton ? await sbService.auth.getUser(jeton) : { data: null };
  if (!u?.user) return reponse({ erreur: "Connexion requise." }, 401);
  const { data: profil } = await sbService.from("profiles")
    .select("is_admin, is_active").eq("id", u.user.id).maybeSingle();
  if (!profil?.is_admin || !profil?.is_active) return reponse({ erreur: "Réservé à l'admin." }, 403);

  // 2. Limite du jour.
  const { data: quota, error: errQuota } = await sbService.rpc("ai_quota");
  if (errQuota) return reponse({ erreur: "Impossible de lire la limite du jour." }, 500);
  if (quota.utilisees >= LIMITE_JOUR) {
    return reponse({ erreur: `Limite atteinte : ${LIMITE_JOUR} générations aujourd'hui. Réessaie demain.`, utilisees: quota.utilisees, limite: LIMITE_JOUR }, 429);
  }

  // 3. Demande.
  let corps: { description?: string; campaign_id?: string; contexte?: string; mode?: string };
  try { corps = await req.json(); } catch { return reponse({ erreur: "Demande illisible." }, 400); }
  const description = String(corps.description || "").trim().slice(0, 1000);
  const contexte = String(corps.contexte || "").slice(0, 20000);
  const modePnj = corps.mode === "pnj";
  if (description.length < 5) return reponse({ erreur: modePnj ? "Décris le scénario en une phrase au moins." : "Décris le personnage en une phrase au moins." }, 400);

  const f = FOURNISSEURS.find((x) => Deno.env.get(x.secret));
  if (!f) return reponse({ erreur: "Aucune clé d'IA n'est rangée dans Supabase (secret GROQ_API_KEY)." }, 503);
  const cle = Deno.env.get(f.secret)!;

  // 4. Appel à l'IA (réponse JSON imposée).
  let r: Response;
  try {
    r = await fetch(f.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cle}` },
      body: JSON.stringify({
        model: f.modele,
        ...f.extra,
        temperature: 0.8,
        max_tokens: 3500,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: (modePnj ? CONSIGNES_PNJ : CONSIGNES) + "\n\n" + contexte },
          { role: "user", content: (modePnj ? "Demande du meneur : " : "Personnage demandé : ") + description },
        ],
      }),
    });
  } catch {
    return reponse({ erreur: `Impossible de joindre ${f.nom}. Réessaie dans un moment.` }, 502);
  }
  if (!r.ok) {
    const detail = await r.text().catch(() => "");
    console.error(f.nom, r.status, detail.slice(0, 500));
    const message = r.status === 401 ? `La clé ${f.nom} est refusée : vérifie le secret ${f.secret}.`
      : r.status === 402 ? `${f.nom} demande une offre active sur le compte (abonnement ou crédit).`
      : r.status === 429 ? `${f.nom} est saturé ou la limite gratuite est atteinte. Réessaie dans une minute.`
      : `${f.nom} n'a pas pu répondre. Réessaie.`;
    return reponse({ erreur: message }, 502);
  }

  // La génération compte dès que l'IA a répondu.
  await sbService.from("ai_generations").insert({
    created_by: u.user.id,
    campaign_id: /^[0-9a-f-]{36}$/i.test(corps.campaign_id || "") ? corps.campaign_id : null,
  });

  const resultat = await r.json();
  const texte = resultat?.choices?.[0]?.message?.content || "";
  let proposition: unknown;
  try { proposition = JSON.parse(texte); } catch {
    return reponse({ erreur: "La réponse de l'IA était illisible. Relance.", utilisees: quota.utilisees + 1, limite: LIMITE_JOUR }, 502);
  }
  return reponse({ proposition, utilisees: quota.utilisees + 1, limite: LIMITE_JOUR });
});

// Connexion à Supabase (base de données + comptes).
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm";

const SUPABASE_URL = "https://duvbnkvtalcjnsxezkqh.supabase.co";
// Clé publique (publishable) : elle est faite pour être visible dans le site.
// La sécurité est assurée par les règles de la base (voir supabase/*.sql).
const SUPABASE_KEY = "sb_publishable_oA25AllDHV8TMa2aM2CjAw_4t2vNhru";

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

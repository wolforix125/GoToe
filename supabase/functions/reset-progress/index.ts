// Supabase Edge Function: reset-progress
// Deletes ALL of the signed-in player's recorded games, which wipes that player's row from both global leaderboards (3x3 and 4x4).
// Called by the game when the RESET card is drawn, or when the player loses a game while holding the key ("one chance").
// It only ever touches the caller's own games (the user id comes from the verified sign-in token, never from the request).
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const send = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return send(405, { error: "method_not_allowed", message: "POST only." });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u, error: uerr } = token ? await admin.auth.getUser(token) : { data: null, error: new Error("no token") };
  if (uerr || !u || !u.user) return send(401, { error: "not_authenticated", message: "Your session ended. Sign in again." });
  const { error } = await admin.from("games_gotoe").delete().eq("user_id", u.user.id);
  if (error) { console.error("reset-progress failed:", error.message); return send(500, { error: "server_error", message: "Could not reset." }); }
  return send(200, { ok: true });
});

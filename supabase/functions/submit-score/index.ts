// Supabase Edge Function: submit-score
// Receives { game_id, moves } from the game, replays the whole game with the same rules as the page,
// works out the score itself, and records it with the record_game() SQL function.
// The browser never sends a score, only the moves, so a score can't simply be typed in.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const send = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// ---- replay:start (same rules as Game in index.html; human = Black = 1, dealer = White = 2) ----
const secOf = (i: number) => Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3);
const destOf = (i: number) => (Math.floor(i / 9) % 3) * 3 + (i % 3);
const cellsIn = (s: number) => {
  const o: number[] = [], r0 = Math.floor(s / 3) * 3, c0 = (s % 3) * 3;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push((r0 + r) * 9 + c0 + c);
  return o;
};

// Each player's score = size of their largest connected group + 1 per 3x3 section they fill completely.
function areaScore(cells: number[]) {
  const best = [0, 0, 0], seen = new Set<number>();
  for (let i = 0; i < 81; i++) {
    if (!cells[i] || seen.has(i)) continue;
    const p = cells[i], stack = [i];
    let size = 0;
    seen.add(i);
    while (stack.length) {
      const j = stack.pop() as number, r = Math.floor(j / 9), c = j % 9;
      size++;
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nr = r + dr, nc = c + dc;
        if (nr < 0 || nr > 8 || nc < 0 || nc > 8) continue;
        const k = nr * 9 + nc;
        if (cells[k] === p && !seen.has(k)) { seen.add(k); stack.push(k); }
      }
    }
    if (size > best[p]) best[p] = size;
  }
  const bonus = [0, 0, 0];
  for (let q = 0; q < 9; q++) {
    const v = cells[cellsIn(q)[0]];
    if (v && cellsIn(q).every((k) => cells[k] === v)) bonus[v]++;
  }
  return [0, best[1] + bonus[1], best[2] + bonus[2]];
}

// Returns { ok: true, human, dealer } or { ok: false, why }.
function replay(moves: number[]) {
  const cells: number[] = Array(81).fill(0);
  let turn = 1, forced: number | null = null, passes = 0, over = false;
  for (let n = 0; n < moves.length; n++) {
    const m = moves[n];
    if (over) return { ok: false, why: "Moves continue after the game ended." };
    if (m === -1) {
      passes++;
      if (passes >= 2) over = true;
      else { turn = 3 - turn; forced = null; }
      continue;
    }
    if (!Number.isInteger(m) || m < 0 || m > 80) return { ok: false, why: `Move ${n + 1} is not a cell.` };
    if (cells[m] !== 0) return { ok: false, why: `Move ${n + 1} is on a taken cell.` };
    if (forced !== null && forced !== secOf(m)) return { ok: false, why: `Move ${n + 1} is in the wrong section.` };
    cells[m] = turn; passes = 0;
    if (!cells.includes(0)) { over = true; continue; }
    turn = 3 - turn;
    const d = destOf(m);
    forced = cellsIn(d).some((k) => cells[k] === 0) ? d : null;
  }
  if (!over) return { ok: false, why: "The game was not finished." };
  const a = areaScore(cells);
  return { ok: true, human: a[1], dealer: a[2] };
}
// ---- replay:end ----

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return send(405, { error: "method_not_allowed", message: "POST only." });

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Who is this? Check the sign-in token ourselves.
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u, error: uerr } = token ? await admin.auth.getUser(token) : { data: null, error: new Error("no token") };
  if (uerr || !u || !u.user) return send(401, { error: "not_authenticated", message: "Your session ended. Sign in again." });

  // 2. Read and check the request.
  let body: { game_id?: unknown; moves?: unknown };
  try { body = await req.json(); } catch { return send(400, { error: "invalid_game", message: "Unreadable request." }); }
  const gameId = body.game_id, moves = body.moves;
  if (typeof gameId !== "string" || !UUID.test(gameId)) return send(422, { error: "invalid_game", message: "Bad game id." });
  if (!Array.isArray(moves) || moves.length < 1 || moves.length > 200) return send(422, { error: "invalid_game", message: "Bad move list." });

  // 3. Replay it ourselves.
  const r = replay(moves as number[]);
  if (!r.ok) return send(422, { error: "invalid_game", message: r.why });

  // 4. Record it.
  const { data, error } = await admin.rpc("record_game", {
    p_user: u.user.id, p_game_id: gameId, p_moves: moves, p_human: r.human, p_dealer: r.dealer,
  });
  if (error) {
    const m = String(error.message || "");
    if (m.includes("duplicate_game")) return send(409, { error: "duplicate_game", message: "Already recorded." });
    if (m.includes("rate_limited")) return send(429, { error: "rate_limited", message: "Too fast. Wait a minute and press retry." });
    if (m.includes("daily_limit")) return send(429, { error: "daily_limit", message: "Daily limit of 50 recorded games reached. Try tomorrow." });
    if (m.includes("no_profile")) return send(403, { error: "no_profile", message: "Choose a username first." });
    console.error("record_game failed:", m);
    return send(500, { error: "server_error", message: "Could not record the score. Try again." });
  }
  return send(200, data);
});

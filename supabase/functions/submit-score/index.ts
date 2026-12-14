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
// A round is one board: stones until it is full, then the bell (-3): the board is resolved by liberties (groups of 1-3 stones with no liberty are captured as prisoners for the
// other side; the side that placed the last stone captures first). Prisoners add up over the whole game.
// Score = stones with an orthogonal friend (1 point each) + all prisoners won, and White also gets KOMI. Black (the human) must be strictly ahead of White (komi included) at the bell to go on, otherwise the game ends.
// After a round Black is ahead in: -2 = END THE GAME; a stone instead = continue. Continuing keeps the stones left; if nothing was captured the table is cleared and Black opens a fresh round.
// Scores have no ceiling: prisoners keep adding up for as long as Black stays ahead.
const secOf = (i: number) => Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3);
const destOf = (i: number) => (Math.floor(i / 9) % 3) * 3 + (i % 3);
const cellsIn = (s: number) => {
  const o: number[] = [], r0 = Math.floor(s / 3) * 3, c0 = (s % 3) * 3;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push((r0 + r) * 9 + c0 + c);
  return o;
};
const N4: number[][] = [];
for (let i = 0; i < 81; i++) {
  const r = Math.floor(i / 9), c = i % 9, o: number[] = [];
  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const nr = r + dr, nc = c + dc; if (nr >= 0 && nr < 9 && nc >= 0 && nc < 9) o.push(nr * 9 + nc); }
  N4.push(o);
}
const KOMI = 7;   // as in Go: White (the dealer) gets +7 komi. Must match KOMI in public/index.html. Keep it a whole number: the database stores whole scores.
const WEAK = 3;

function dead(cells: number[], victim: number) {
  const out: number[] = [], seen = new Set<number>();
  for (let i = 0; i < 81; i++) {
    if (cells[i] !== victim || seen.has(i)) continue;
    const grp = [i], stack = [i];
    seen.add(i);
    let lib = false;
    while (stack.length) {
      const j = stack.pop() as number;
      for (const k of N4[j]) {
        if (cells[k] === victim) { if (!seen.has(k)) { seen.add(k); stack.push(k); grp.push(k); } }
        else if (cells[k] === 0) lib = true;
      }
    }
    if (!lib && grp.length <= WEAK) grp.forEach((k) => out.push(k));
  }
  return out;
}
function resolve(cells: number[], mover: number) {
  const c = cells.slice(), gain = [0, 0, 0];
  const a = dead(c, 3 - mover); a.forEach((k) => { c[k] = 0; }); gain[mover] += a.length;
  const b = dead(c, mover); b.forEach((k) => { c[k] = 0; }); gain[3 - mover] += b.length;
  return { cells: c, gain };
}
function connected(cells: number[]) {
  const t = [0, 0, 0];
  for (let i = 0; i < 81; i++) { const p = cells[i]; if (p && N4[i].some((k) => cells[k] === p)) t[p]++; }
  return t;
}

// Returns { ok: true, human, dealer } or { ok: false, why }.
function replay(moves: number[]) {
  let cells: number[] = Array(81).fill(0);
  const pris = [0, 0, 0];
  let turn = 1, forced: number | null = null, last = -1, over = false, pending = false, fresh = false;
  for (let n = 0; n < moves.length; n++) {
    const m = moves[n];
    if (over) return { ok: false, why: "Moves continue after the game ended." };
    if (m === -3) {
      if (pending || cells.includes(0)) return { ok: false, why: `Move ${n + 1}: the bell can only be rung on a full board.` };
      const r = resolve(cells, 3 - turn), taken = r.gain[1] + r.gain[2];
      cells = r.cells; pris[1] += r.gain[1]; pris[2] += r.gain[2]; forced = destOf(last); fresh = taken === 0;
      const t = connected(cells);
      if (t[1] + pris[1] <= t[2] + pris[2] + KOMI) over = true; else pending = true;
      continue;
    }
    if (m === -2) {
      if (!pending) return { ok: false, why: `Move ${n + 1}: the game can only be ended right after the bell.` };
      over = true; continue;
    }
    if (!Number.isInteger(m) || m < 0 || m > 80) return { ok: false, why: `Move ${n + 1} is not a cell.` };
    if (pending) {
      pending = false;
      if (fresh) { cells = Array(81).fill(0); turn = 1; forced = null; last = -1; fresh = false; }
    }
    if (cells[m] !== 0) return { ok: false, why: `Move ${n + 1} is on a taken cell.` };
    if (forced !== null && forced !== secOf(m) && cellsIn(forced).some((k) => cells[k] === 0)) return { ok: false, why: `Move ${n + 1} is in the wrong section.` };
    cells[m] = turn; last = m;
    turn = 3 - turn;
    forced = destOf(m);
  }
  if (!over) return { ok: false, why: "The game was not finished." };
  const t = connected(cells);
  return { ok: true, human: t[1] + pris[1], dealer: t[2] + pris[2] + KOMI };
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
  if (!Array.isArray(moves) || moves.length < 1 || moves.length > 20000) return send(422, { error: "invalid_game", message: "Bad move list." });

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

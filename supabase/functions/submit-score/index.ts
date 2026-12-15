// Supabase Edge Function: submit-score
// Receives { game_id, moves, mode } from the game (mode 3 = the 9x9 table, 4 = the 16x16 table), replays the whole game
// with the same rules as the page (GoToe rulebook v4.0), works out the score itself and records it with record_game_gotoe().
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
// GoToe rulebook v4.0 on a 9x9 (3x3 sections) or 16x16 (4x4 sections) table.
// * Black moves first. The cell a stone takes inside its section sends the opponent to that section; if it has no legal move for them, any section will do. After a pass, anywhere.
// * Go captures, live: an enemy group left without liberties is removed at once (stones become prisoners for the mover), EXCEPT the enemy's Champion Chain. Suicide is illegal, except a Champion Chain may stand without liberties.
// * Champion Chain: a player's chain that is STRICTLY longer than all their other chains (a tie = none). Immune to the zero-liberty capture, and each stone scores 2.
// * Positional superko: no move may recreate any earlier board position (the empty board counts).
// * Move code -3 = the bell = a pass. Two passes in a row end the game. Then groups with no liberty that are not a Champion Chain are dead: removed, and prisoners for the other side.
// * Score = Champion stones x 2 + other living stones + prisoners, and White also gets K (komi). Whole numbers only: the database stores whole scores.
const K = 7;   // must match KOMIS in public/index.html (same value for both tables, as the rulebook proposes)
function mkGeo(N: number) {
  const D = N * N, n = D * D, nb: number[][] = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / D), c = i % D, o: number[] = [];
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const nr = r + dr, nc = c + dc; if (nr >= 0 && nr < D && nc >= 0 && nc < D) o.push(nr * D + nc); }
    nb.push(o);
  }
  const secOf = (i: number) => Math.floor(i / (D * N)) * N + Math.floor((i % D) / N);
  const destOf = (i: number) => (Math.floor(i / D) % N) * N + (i % N);
  const cellsIn = (s: number) => {
    const o: number[] = [], r0 = Math.floor(s / N) * N, c0 = (s % N) * N;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) o.push((r0 + r) * D + c0 + c);
    return o;
  };
  return { N, D, n, nb, secOf, destOf, cellsIn };
}
type Geo = ReturnType<typeof mkGeo>;
type Grp = { col: number; st: number[]; libs: number };
function scan(geo: Geo, c: number[]) {
  const n = geo.n, id = new Int16Array(n).fill(-1), stamp = new Int16Array(n).fill(-1), groups: Grp[] = [];
  for (let i = 0; i < n; i++) {
    if (!c[i] || id[i] >= 0) continue;
    const col = c[i], gi = groups.length, st = [i]; let libs = 0; id[i] = gi;
    for (let a = 0; a < st.length; a++) for (const k of geo.nb[st[a]]) {
      const v = c[k];
      if (v === 0) { if (stamp[k] !== gi) { stamp[k] = gi; libs++; } } else if (v === col && id[k] < 0) { id[k] = gi; st.push(k); }
    }
    groups.push({ col, st, libs });
  }
  return { id, groups };
}
function champOf(groups: Grp[], p: number): Grp | null {
  let best: Grp | null = null, tie = false;
  for (const g of groups) if (g.col === p) {
    if (!best || g.st.length > best.st.length) { best = g; tie = false; } else if (g.st.length === best.st.length) tie = true;
  }
  return tie ? null : best;
}
function applyMove(geo: Geo, cells: number[], i: number, p: number): { cells: number[]; caps: number } | null {
  if (cells[i] !== 0) return null;
  const c = cells.slice(), o = 3 - p; c[i] = p;
  let sc = scan(geo, c), caps = 0;
  const oc = champOf(sc.groups, o);
  for (const g of sc.groups) if (g.col === o && g.libs === 0 && g !== oc) { for (const k of g.st) c[k] = 0; caps += g.st.length; }
  if (caps) sc = scan(geo, c);
  const mine = sc.groups[sc.id[i]];
  if (mine.libs === 0 && mine !== champOf(sc.groups, p)) return null;
  return { cells: c, caps };
}
const keyOf = (c: number[]) => c.join("");
function areaOf(geo: Geo, cells: number[], pris: number[]) {
  const sc = scan(geo, cells), stones = [0, 0, 0], champ = [0, 0, 0];
  for (let i = 0; i < geo.n; i++) if (cells[i]) stones[cells[i]]++;
  for (const p of [1, 2]) { const g = champOf(sc.groups, p); if (g) champ[p] = g.st.length; }
  return [0, stones[1] + champ[1] + pris[1], stones[2] + champ[2] + pris[2] + K];
}
function finalArea(geo: Geo, cells: number[], pris: number[]) {
  const sc = scan(geo, cells), ch = [null, champOf(sc.groups, 1), champOf(sc.groups, 2)], c = cells.slice(), dead = [0, 0, 0];
  for (const g of sc.groups) if (g.libs === 0 && g !== ch[g.col]) { for (const k of g.st) c[k] = 0; dead[g.col] += g.st.length; }
  return areaOf(geo, c, [0, pris[1] + dead[2], pris[2] + dead[1]]);
}

// Returns { ok: true, human, dealer } or { ok: false, why }.
function replay(size: 3 | 4, moves: number[]) {
  const geo = mkGeo(size);
  let cells: number[] = Array(geo.n).fill(0);
  const pris = [0, 0, 0], seen = new Set<string>([keyOf(cells)]);
  let turn = 1, forced: number | null = null, passes = 0, over = false;
  for (let n = 0; n < moves.length; n++) {
    const m = moves[n];
    if (over) return { ok: false, why: "Moves continue after the game ended." };
    if (m === -3) { passes++; turn = 3 - turn; forced = null; if (passes >= 2) over = true; continue; }
    if (!Number.isInteger(m) || m < 0 || m >= geo.n) return { ok: false, why: `Move ${n + 1} is not a cell.` };
    if (cells[m] !== 0) return { ok: false, why: `Move ${n + 1} is on a taken cell.` };
    const legalAt = (k: number) => { const r = applyMove(geo, cells, k, turn); return r && !seen.has(keyOf(r.cells)) ? r : null; };
    const r = legalAt(m);
    if (!r) return { ok: false, why: `Move ${n + 1} is illegal (suicide or a repeated position).` };
    if (forced !== null && forced !== geo.secOf(m) && geo.cellsIn(forced).some((k) => cells[k] === 0 && legalAt(k))) return { ok: false, why: `Move ${n + 1} is in the wrong section.` };
    cells = r.cells; pris[turn] += r.caps; seen.add(keyOf(cells)); passes = 0;
    turn = 3 - turn; forced = geo.destOf(m);
  }
  if (!over) return { ok: false, why: "The game was not finished." };
  const a = finalArea(geo, cells, pris);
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
  let body: { game_id?: unknown; moves?: unknown; mode?: unknown };
  try { body = await req.json(); } catch { return send(400, { error: "invalid_game", message: "Unreadable request." }); }
  const gameId = body.game_id, moves = body.moves;
  if (body.mode !== 3 && body.mode !== 4) return send(422, { error: "invalid_game", message: "Bad board size." });
  const size: 3 | 4 = body.mode;
  if (typeof gameId !== "string" || !UUID.test(gameId)) return send(422, { error: "invalid_game", message: "Bad game id." });
  if (!Array.isArray(moves) || moves.length < 1 || moves.length > 20000) return send(422, { error: "invalid_game", message: "Bad move list." });

  // 3. Replay it ourselves.
  const r = replay(size, moves as number[]);
  if (!r.ok) return send(422, { error: "invalid_game", message: r.why });

  // 4. Record it. The name comes from the player's profile (get_my_profile, called with their own token).
  const asUser = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: prof } = await asUser.rpc("get_my_profile");
  const username = (Array.isArray(prof) ? prof[0] : prof)?.username;
  if (!username) return send(403, { error: "no_profile", message: "Choose a username first." });
  const { data, error } = await admin.rpc("record_game_gotoe", {
    p_user: u.user.id, p_username: username, p_size: size, p_game_id: gameId, p_moves: moves, p_human: r.human, p_dealer: r.dealer,
  });
  if (error) {
    const m = String(error.message || "");
    if (m.includes("duplicate_game")) return send(409, { error: "duplicate_game", message: "Already recorded." });
    if (m.includes("rate_limited")) return send(429, { error: "rate_limited", message: "Too fast. Wait a minute and press retry." });
    if (m.includes("daily_limit")) return send(429, { error: "daily_limit", message: "Daily limit of 50 recorded games reached. Try tomorrow." });
    if (m.includes("no_profile")) return send(403, { error: "no_profile", message: "Choose a username first." });
    console.error("record_game_gotoe failed:", m);
    return send(500, { error: "server_error", message: "Could not record the score. Try again." });
  }
  return send(200, data);
});

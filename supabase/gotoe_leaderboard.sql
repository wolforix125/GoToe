-- GoToe leaderboards (rulebook v4.0), one per board size: size 3 = 9x9 table, size 4 = 16x16 table.
-- Run this ONCE in the Supabase SQL editor (Dashboard > SQL Editor > New query > paste > Run).
-- The rules changed (Champion Chains, passing, no bell score check), so old games can no longer be replayed: this makes NEW tables
-- and leaves your old record_game / get_leaderboard data alone (the game no longer calls them). The player's name is stored with each game.

create table if not exists public.games_gotoe (
  id         uuid primary key,
  user_id    uuid not null,
  username   text not null,
  size       int  not null check (size in (3, 4)),
  moves      jsonb not null,
  human      int  not null,
  dealer     int  not null,
  created_at timestamptz not null default now()
);
create index if not exists games_gotoe_user_idx on public.games_gotoe (user_id, created_at desc);
create index if not exists games_gotoe_size_idx on public.games_gotoe (size);
alter table public.games_gotoe enable row level security;   -- no policies: only the functions below can touch it

create or replace function public.record_game_gotoe(p_user uuid, p_username text, p_size int, p_game_id uuid, p_moves jsonb, p_human int, p_dealer int)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from games_gotoe where id = p_game_id) then raise exception 'duplicate_game'; end if;
  if (select count(*) from games_gotoe where user_id = p_user and created_at > now() - interval '1 minute') >= 6 then raise exception 'rate_limited'; end if;
  if (select count(*) from games_gotoe where user_id = p_user and created_at > now() - interval '1 day') >= 50 then raise exception 'daily_limit'; end if;
  insert into games_gotoe (id, user_id, username, size, moves, human, dealer) values (p_game_id, p_user, p_username, p_size, p_moves, p_human, p_dealer);
  return jsonb_build_object('ok', true, 'human', p_human, 'dealer', p_dealer, 'result', case when p_human > p_dealer then 'win' when p_human < p_dealer then 'loss' else 'draw' end);
end $$;
revoke all on function public.record_game_gotoe(uuid, text, int, uuid, jsonb, int, int) from public, anon, authenticated;
grant execute on function public.record_game_gotoe(uuid, text, int, uuid, jsonb, int, int) to service_role;

-- Top p_limit players of one board size (most wins, then best margin, then fewest losses), plus the caller's own row if they are further down.
create or replace function public.get_leaderboard_gotoe(p_size int, p_limit int default 10)
returns table ("rank" bigint, username text, wins bigint, losses bigint, draws bigint, best_score int, best_margin int, is_me boolean)
language sql stable security definer set search_path = public as $$
  with per as (
    select g.user_id,
           (array_agg(g.username order by g.created_at desc))[1] as username,
           count(*) filter (where g.human > g.dealer) as wins,
           count(*) filter (where g.human < g.dealer) as losses,
           count(*) filter (where g.human = g.dealer) as draws,
           max(g.human) as best_score,
           max(g.human - g.dealer) as best_margin
    from games_gotoe g where g.size = p_size group by g.user_id
  ), ranked as (
    select row_number() over (order by wins desc, best_margin desc nulls last, losses asc, user_id) as "rank", * from per
  )
  select r."rank", r.username, r.wins, r.losses, r.draws, r.best_score, r.best_margin, (r.user_id = auth.uid()) as is_me
  from ranked r where r."rank" <= greatest(p_limit, 1) or r.user_id = auth.uid() order by r."rank";
$$;
grant execute on function public.get_leaderboard_gotoe(int, int) to anon, authenticated;

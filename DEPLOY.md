# Put TOGOE online with Render (about 10 minutes)

You need: a free GitHub account and a free Render account. (Your Supabase project from before stays; step 3 changes its sign-in settings.)

## 1. Upload this folder to GitHub
1. github.com -> **New repository** -> name it `togoe` -> Create.
2. Click **uploading an existing file**, drag in everything from this folder (the `public` folder, `render.yaml`,
   `DEPLOY.md`, and the hidden `.github` folder), then **Commit changes**.
   (If the hidden `.github` folder is awkward to upload, skip it and do the optional step at the bottom later.)

## 2. Create the site on Render
1. render.com -> **New +** -> **Static Site** -> connect your GitHub -> pick `togoe`.
2. Fill in:
   * **Build Command:** `echo ok`
   * **Publish Directory:** `public`
3. **Create Static Site.** In a minute you get an address like `https://togoe.onrender.com`. Open it: the game loads.

## 3. Set up username + password sign-in in Supabase
Players sign in with a username and password (no Google). Behind the scenes a username becomes a private login
address like `alice@togoe.onrender.com`; nothing is ever emailed. Two settings are needed:

Supabase -> **Authentication -> Sign In / Providers**
* **Email** provider: make sure it is **enabled**, and turn **Confirm email OFF**. (If it stays on, sign-up fails, because the
  fake addresses can never confirm.)
* **Google** provider: switch it **off**. You can also delete the Google Cloud OAuth client; it is no longer used.
* Optional: raise **Minimum password length** (the game itself asks for at least 6).

Supabase -> **Authentication -> URL Configuration**: nothing is needed any more for sign-in, but set **Site URL** to
`https://YOUR-SITE.onrender.com` anyway.

If sign-up ever says the address was refused, open `public/index.html`, find `LOGIN_DOMAIN` near the top and change it
to a domain that has mail records (your own domain is ideal).

Note: there is no password reset (no real emails exist). A player who forgets a password can create a new account;
you can delete the old one under Supabase -> Authentication -> Users.


## 3b. Deploy the score-checking function (needed for the global leaderboard)
Finished games are sent to a Supabase Edge Function called `submit-score`. It replays the moves, works out the score
itself and saves it. Without it the game shows "cannot reach the server" when a game ends.
1. Supabase -> **Edge Functions** -> **Deploy a new function** -> **Via Editor**.
2. Name it exactly `submit-score`. Paste the whole of `supabase/functions/submit-score/index.ts` over the sample code. **Deploy**.
   **Redeploy this function every time `index.ts` changes.** It replays the whole game under the GoToe rulebook v4.0 for both board sizes:
   forced sections, live Go captures, Champion Chains (immune, worth double), positional superko, the bell as a pass (two passes end the game),
   dead-stone removal and the final score (Champion x 2 + other stones + prisoners, + 7 komi for White). It accepts up to 20000 moves per game.
   If an old copy is still deployed, finished games will be rejected as invalid.
3. Open the function's **Settings** (or Details) and turn **Verify JWT** OFF, then save. (The function checks the player's
   token itself; the gateway check blocks the browser's preflight request.)
   With the CLI instead: `supabase functions deploy submit-score --no-verify-jwt`.

## 3c. Leaderboard tables for the new rules (needed once)
The rules changed (Champion Chains, passing instead of the bell score check), so old games can no longer be replayed. The game now saves to NEW tables,
one leaderboard per board size (3x3 and 4x4 HARD). Your old data is left alone but is no longer used.
1. Supabase -> **SQL Editor** -> **New query** -> paste all of `supabase/gotoe_leaderboard.sql` -> **Run** (once).
2. **Redeploy `submit-score`** (step 3b) with the new `index.ts`. It reads the player's name from `get_my_profile` (already in your project).
3. Replace `public/index.html` on GitHub (step 5).
Until steps 1 and 2 are done both tables still play and keep a leaderboard on the device, but finished games cannot be saved online.

## 3d. Deploy the reset function (needed for the secret-room RESET card and the one-chance loss)
Same steps as 3b: Supabase -> **Edge Functions** -> **Deploy a new function** -> **Via Editor**, name it exactly `reset-progress`, paste all of
`supabase/functions/reset-progress/index.ts`, **Deploy**, then turn **Verify JWT** OFF (or `supabase functions deploy reset-progress --no-verify-jwt`).
It deletes only the signed-in player's own games, so only that player's global leaderboard row disappears. Without it the global leaderboard is not reset
(this device's data still is).

## 4. (removed) Google consent screen
Not needed any more.

## 5. Updating the game later
Replace `public/index.html` in GitHub (Add file -> Upload files). Render redeploys by itself.

## Optional: stop Supabase pausing
The free Supabase plan pauses after about a week without activity. The file `.github/workflows/keepalive.yml` pings it
every 3 days. In the repo: **Actions** tab -> enable workflows -> **keep-supabase-awake** -> **Run workflow** once to check it
shows a green tick. (GitHub can turn scheduled jobs off after long repo inactivity; just re-enable them.)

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
   **Redeploy this function every time `index.ts` changes.** It replays the whole game: stones, the bell (-3: resolves the board by liberties and counts),
   the stay-ahead rule (Black must be strictly ahead at every bell or the game ends), the confirm step (-2 = end right after the bell; a stone instead =
   continue), stalemate table clears, and the score (connected stones + prisoners, no ceiling). It accepts up to 20000 moves per game.
   If an old copy is still deployed, finished games will be rejected as invalid.
3. Open the function's **Settings** (or Details) and turn **Verify JWT** OFF, then save. (The function checks the player's
   token itself; the gateway check blocks the browser's preflight request.)
   With the CLI instead: `supabase functions deploy submit-score --no-verify-jwt`.

## 4. (removed) Google consent screen
Not needed any more.

## 5. Updating the game later
Replace `public/index.html` in GitHub (Add file -> Upload files). Render redeploys by itself.

## Optional: stop Supabase pausing
The free Supabase plan pauses after about a week without activity. The file `.github/workflows/keepalive.yml` pings it
every 3 days. In the repo: **Actions** tab -> enable workflows -> **keep-supabase-awake** -> **Run workflow** once to check it
shows a green tick. (GitHub can turn scheduled jobs off after long repo inactivity; just re-enable them.)

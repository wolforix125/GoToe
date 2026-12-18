# GoToe tutorial - what changed / what to finish

## Changed (public/index.html only)
- HOW TO PLAY (waiver menu) now skips the hallway and drops you straight into the room in a scripted 3x3 practice round (`Tut.start()`).
- Also a "PLAY THE TUTORIAL" button in the side panel's "How to play" section.
- Dealer text box (`#tut`) with NEXT / SKIP TUTORIAL. Board accepts ONLY the pulsing cell the dealer assigns; his stones are placed by his hand.
- Lesson script (all moves verified against the real engine): forced sections -> capture (live Go) -> Champion Chain -> scoring -> bell/pass.
- Score table, HUD, leaderboard, score submission are off during the tutorial (game never ends, bot is off: `botSide = 0`).
- Finishing/skipping resets to a fresh normal 3x3 game vs the dealer (no waiver/hallway again).

## Edit the lesson
`Tut.steps` near the end of the script. Cell index = row*9+col. Step types: `{t, you:cell}`, `{t, deal:cell}`, `{t}`, `{t, last:true}`.
If you change moves, check legality: the cell must be in the forced section (position of the previous stone inside its section).

## Not tested in a browser (no WebGL/CDN here) - please check
1. Clicking HOW TO PLAY in the waiver menu: room should appear with the dealer and the text box; check nothing from the hallway (paper/lids/music) lingers.
2. The capture animation, then the next step appears only after the hand is idle (`settle()`).
3. Skip mid-animation, then play a real game.

## Ideas to continue
- Offer the tutorial automatically for first-time players (localStorage flag).
- Add a bell step (player rings the bell) - currently explained in text only.
- 4x4 HARD tutorial; remove the unused `HOWTO` text / `oldHowText` if you don't need them.
- Mobile: check the text box doesn't cover the board on small screens.

## Update 2: restart + cabin
- START OVER (end screen, was SIT DOWN AGAIN) now fades out and does `location.reload()`: you start again in the hallway and wake up on the floor.
- The room is now a log cabin: log walls (`logTex`), ceiling + beams, plank door, moonlit window (left), stone fireplace with fire (right), rug under the table. Code is the "THE CABIN" block before `const DS`. Room fog is pushed back (16-54) so the walls show; fire/moon lights are in `candles` (with `k` strength) so they dim with the game's lights-out effects.
- Untested visually: check wall brightness, that the defeat camera still looks right with a wall behind the dealer, and perf with 2 extra lights.
- A score submission still in flight when you press START OVER could be cut by the reload.

## Update 3: big cabin, trees, fire, walk-in, top view, slower music
- Cabin rebuilt on a 4x4 grid of 28-unit blocks (112 x 112, ceiling 30). The table fills ONE block: the back-left corner block, against the left wall with the window. Constants: `BLK, CX0..CZ1, FY, CY` at the top of the "THE CABIN" block.
- Window is a real hole in the left wall; outside: snowy ground, ~110 pines (seeded random, trees near the moon's sight line are kept short), moon, stars. Moon light is in `candles` (k: 1.7).
- Fireplace (back wall, x 11..29) has logs, 9 additive flame cones, embers, 30 sparks and a flickering light; `cabinFrame(t, dim)` animates it and it sinks when the lights go out. A couch, bookshelf, rugs and two doors (back, front) are added.
- Entrance: you now WALK from the front door (`DOOR`) to the table: steady pace, head bob, a real footstep sound per step (`walkCam`, `WALK_AT/WALK_MS/EYE`). The old float and the hall-footstep sfx are gone. The tutorial skips the walk (`enterRoom(true)`).
- TOP VIEW: button bottom-right (top-right during the tutorial) or key T. The camera glides straight above the board (far edge/dealer at the top); hover highlight and clicks work the same. Auto-off on game over.
- Music is 2.5x slower (step 400 -> 1000 ms, note/bass lengths and echo scaled). The heartbeat thump was left alone.
- Tested: the cabin block runs against real three r128 in node (633 objects, fire animation, walk maths). NOT tested visually.
- Check: wall/ceiling brightness, tree density/perf on phones, top-view framing on portrait screens, that the couch/fireplace sit nicely in the right of the screen, door/wall z-fighting.

## Update 4: extremely detailed trees
- The old cone trees are replaced by procedurally modelled pines (`pineGeo(seed, lvl)` in the "THE FOREST" block): ridged, leaning, root-flared trunk with moss on one side and bark colour variation; roots and dead branch stubs; 12 tiers of branches (hero) with twigs, needle sprays (dark base, light tips), snow caps on every limb, pine cones, a leader with snow tip; snow ring, needle litter and fallen sticks at the foot.
- 3 levels of detail, merged per variant (vertex colours) and drawn with InstancedMesh: 12 hero pines (~19.5k triangles each) near the window, 42 mid (~4k), 48 far (~1.6k). About 480k triangles in total on desktop.
- Phones / weak CPUs (`LOWPOW`: <=4 cores or touch screen): half the trees and hero pines use the mid model. Dial counts in the last block (`Math.round(4 * half)` etc.) or lower `nT / ns / nsp` in `pineGeo`.
- Checked in node against three r128: no NaNs, sizes and triangle counts as above. NOT checked visually: look at tree scale vs the window, snow brightness, and frame rate.

## Update 5: one tree only
- The forest is gone: exactly ONE detailed pine now stands outside, framed by the window (position `(-36, -34)`, scale 2 in the last lines of the cabin block). Snow ground, moon and stars stay. Move/scale the tree there if it sits wrong in the window; `pineGeo` can still make mid/far variants if you want more trees later.

## Update 6: the ring, the mirror painting, the secret room
- RING: a gold ring lies on the table (front-left). Click it to wear it (flies to you, "RING" badge bottom-left, saved in localStorage `goToeRing`).
- After the game (win or lose) START OVER reloads to the hallway as before. Flip the light on, then click the LAST painting (the one nearest the door). With the ring on it shimmers like glass.
- Gate: you must be #1 on a leaderboard (3x3 or 4x4). Online = global rank 1 via `get_leaderboard_gotoe`; offline/not configured = top row of the "this device" board. Otherwise: "your reflection does not move".
- Pass: you walk to the painting, the picture ripples like water (SVG displacement + rings + white-out, `ripple()`), and you arrive in a small stone room (`sec` group at x=400) with a table and 3 face-down cards, shuffled every visit: RESET / KEY / BLANK. One pick, then a fade back to the hallway.
  - KEY: the card shrinks into a gold key that rises and spins; saved as `goToeKey`; "KEY" badge. Use `window.GOTOE_HAS_KEY()` in later puzzles. Once you own the key the painting no longer opens.
  - RESET: clears this device's leaderboard rows, the ring and the key (`resetProgress()`). The GLOBAL leaderboard is on the server and is NOT reset (it would need a new delete function + edge function).
  - BLANK: nothing.
- The mirror on the secret room's back wall lets you leave without choosing.
- NOT tested in a browser: ring click target/placement on the table, ripple look (SVG filter on a WebGL canvas can be flaky in Safari; the rings/white-out still play), card flip orientation, mobile.

## Update 7: the true ending (win while holding the key)
- `onEnd`: win vs the dealer with `Key.on` -> `finale()`: he reaches out his left hand (`finHand`), FREEZE FRAME (`FIN.freeze`, grey/contrast filter, static crash), then his meshes are "deleted" one by one with a magenta/black missing-texture flash (`finDelete`), room goes dark, a chiptune plays (`finaleTune`, original tune) and the back door (left of the dealer) glows; click it -> white-out, "THE DOOR WAS NEVER LOCKED.", reload (`finOpen`, placeholder).
- Test: in index-test.html open it with `?key` at the end of the address (holds the key), or run `finale()` in the console while in the room.
- Not tested in a browser: hand pose (palm/tilt are guesses), door glow position on the back wall, tune volume.

## Update 8: one chance
- RING: only kept by WINNING a round. It lives in memory; a win sets a one-shot token (`goToeRingWon`) that survives the START OVER reload exactly once. Refresh, loss or draw = ring gone (it is back on the table next round).
- KEY (card room) still persists (`goToeKey`). With the key: WIN = the true ending; LOSE = everything resets (`resetAll()`: this device + your own global leaderboard rows via the `reset-progress` edge function, and that lost game is not recorded). The RESET card does the same.
- "Global reset" = the player's OWN games only (other players are untouched). Deploy `supabase/functions/reset-progress/index.ts` (DEPLOY.md 3d).
- index-test.html skips the server reset (console log only) so testing never wipes your real leaderboard row.


## Update: first-person gun prop
- Added a procedural low-poly sidearm to the existing first-person forest hand rig. It is visible during the outdoor sequence and does not replace the hand animation.
- The supplied Wendigo GLB is no longer loaded; the in-code procedural Wendigo remains active.
- This update adds the visible gun prop only; the wall-lock/key pickup interaction and firing/deer sequence are not yet wired into gameplay.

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

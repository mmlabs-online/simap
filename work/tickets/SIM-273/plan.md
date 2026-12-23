Status: READY

# Plan — SIM-273: Animate the two pets fighting and show hearts above them (GAM-11)

## In short
- Pets lunge and recoil on the existing overlay canvas, from one pure function of the time since the round resolved.
- Hearts are a DOM layer at a fixed css size above the pets. The board shows no hearts and no number, and goes from 92 to
  **64 px** high.
- The hit lands **1250 ms** after the round resolves; everything is still by 1875 ms, before `SHOW_MS` (2000).
- Client only: no endpoint, migration, rule or time changes. No High path; predicted tier Medium.
- About 300 non-test lines (70 of them demo) and 250 test lines. No split.
- Third in the batch: BUG-047, SIM-272, SIM-273.

All positions and counts here come from reading the code and hand calculation. Nothing was run.

## Scope summary
- D245 (2): "Pets lunge when they attack and recoil when hit, with their existing frames and no idle bouncing; hearts move
  from the board to above each pet, and the board gets smaller (SIM-273)." Ming: "Lao vào và giật lùi", "Trên đầu pet, bỏ
  ở bảng".
- `docs/spec-v1.md` GAM-11 *On the arena*: "every viewer of the room sees the two pets on the arena [...] with names, HP,
  each round's moves after it resolves, and the result [...]. The losing pet lies down (`sleep` frame); no blood or
  injury." and "Fights use the existing pet frames plus code-drawn effects, so every pet works with no new art (OQ-354)."
- GAM-11 *Reduced motion and accessibility*: "moves and results appear as still icons and text, with no shaking or
  flashing; nobody gets more than 3 flashes a second. Moves differ by icon and word, not colour alone."
- GAM-11 *Performance*: "the VIS-05 bar holds with one running match in the room."

**Spec text** (`docs/spec-v1.md`, GAM-11)
- *On the arena*: replace "with names, HP, each round's moves after it resolves, and the result" with "with three hearts
  above each pet, and a board with the names, each round's moves after it resolves, and the result".
- New bullet after *On the arena*:
  > - [ ] **The fight** (D245). When a round has resolved, a pet that attacks lunges and a pet that loses hearts recoils.
  >   The hearts change when the hit lands and "-1" or "-2" floats up: the hearts really lost. The animation ends before
  >   the next round opens, and a viewer who arrives later sees the end state. Pets do not bounce while the fighters
  >   choose. Without room above the arena the hearts are just below it. During a match the board and the hearts are drawn
  >   above name tags.
- *Reduced motion and accessibility*: after "with no shaking or flashing;" add "pets do not lunge or recoil and hearts
  just change;".

The last sentence of the new bullet follows question 1; drop it if Ming says no.

## Decisions where the consults differ
| Point | Decision | Why |
|---|---|---|
| Hearts | **DOM, fixed css size** (ux) | A 7 px canvas heart is about 3 css px at zoom 0.4, and three of them are wider than the 19 css px between the pets. Name tags are DOM, so they always cover canvas hearts; a DOM layer can sit above them. DOM hearts do not depend on pet frames or on the canvas, so they survive `onArenaFail`. They cost two React renders a round and nothing per frame. The board needs no number. |
| One time source | Canvas and DOM both use the same kept `t0` and the same `HIT_MS` | The frontend consult's reason for canvas was a second timer. Here it is one timeout to `t0 + HIT_MS`; the canvas checks its key every 50 ms, so they differ by at most about 50 ms. |
| Hit | **1250 ms** | See *When a spectator gets the round*. 700 is too early for most missed-choice rounds; 1125 leaves only 125 ms for the fallback read. 1250 is on the 125 ms grid and leaves 625 ms for the recoil and the number. |
| Board height | **64 px**, not 56 or 72 | See *Board*. At 56 the arena button (44 px) reaches the result line when the board is at the top of the map. At 72 the board fits some phone rooms with 0 or 1 px to spare, and its second status line is not needed. |
| Hearts lost | Really lost, not rule damage | "-2" next to one vanishing heart reads as an error. Question 2. |
| Who lunges | See *Moves* | "The attacking pet" (ticket) does not cover Guard against a missed choice, where Guard deals the damage. |

**When a spectator gets the round** (read in the code)
- Both chose: the second pick resolves the round and notifies the room (`play.ts:90`), so the read arrives after a signal
  and one round trip.
- Missed choice: a fighter's page reads 250 ms after the deadline (`usePetBattle.ts:29`); that request settles the round
  and notifies the room (`settle.ts:58`). So a spectator gets it after 250 ms plus two round trips and the signal.
- Neither fighter's page is open, or the signal is lost: the spectator's own read at 1000 ms (`useRoomBattle.ts:12`) plus
  its round trip.
- 1250 ms covers the first two in normal networks, and the third with a round trip under 250 ms. With the stream down,
  polling often shows only the end state, which the ticket allows.

## The fight
`n = floor((now - t0) / 125)`. Distances are whole room px, towards the middle; the right pet mirrors.

| Step (ms) | Pets | Hearts and board |
|---|---|---|
| 0-3 (0) | Rest. The move shapes travel in 4 steps and stay, as today | Moves on the board, old hearts |
| 4-7 (500) | A lunging pet pulls back 3 | |
| 8 (1000) | Half lunge, walk frame 1 | |
| 9 (1125) | Full lunge, walk frame 2 | |
| 10 (1250) **hit** | The pet that loses hearts is at -4 per heart lost, frame 0. Any other lunging pet holds the full lunge | New hearts, "-N" on the board and floating up |
| 11 (1375) | Hit pet holds; attacker at half, walk frame 3 | |
| 12 (1500) | Hit pet at half recoil; attacker at rest | |
| 13+ (1625) | Both at rest | The floating number is gone at 1875 |

- Full lunge: 16 when one pet lunges, 8 each when both do. The fighter boxes are 16 px apart, so two 32 px wide pets
  touch and do not overlap. Recoil is at most 8, which stays on the arena (the box starts 8 px in).
- The shadow moves with the body. The Butterfly keeps its hover and its wing clock and moves by the same distance. An
  uploaded pet without walk frames moves with its `sit` frame (`petPoseOps` already falls back).

**Moves.** A pet lunges when it chose Attack; chose Special and the other did not choose Attack; or chose Guard and the
other missed.

| Left / right | Lunges | Loses |
|---|---|---|
| Attack / Attack | both | nobody |
| Guard / Guard | nobody | nobody |
| Special / Special | both | nobody |
| Attack / Guard | left, thrown back by the guard | left 1 |
| Guard / Attack | right, thrown back | right 1 |
| Attack / Special | left; the Special never starts | right 1 |
| Special / Attack | right | left 1 |
| Special / Guard | left | right 2 |
| Guard / Special | right | left 2 |
| Attack or Special / missed | left | right 1 |
| Guard / missed | left (a shove) | right 1 |
| Missed / any | mirror of the three above | left 1 |
| Missed / missed | nobody; "No choice" twice | nobody |

**Hearts lost.** `arenaScene` replays `past` without the last round, `max(0, hp - damage)` from 3 hearts, into
`hpBefore`. The scene's `last.damage` becomes `min(hpBefore, damage)`. So the board, the floating number, the recoil and
the screen reader's line agree: Special against Guard on 1 heart is "-1" and a recoil of 4. Never `hp + damage`.
The fighters' sheet keeps the rule damage ("loses 2 hearts", `round-text.ts:28-29`), which is out of scope.

**Other cases**
| Case | Shown |
|---|---|
| Deciding round | Animated like any other; the loser lies down and the winner line appears at 2000 ms (`result` phase) |
| Give up | Straight to the result: current hearts, no animation, also in the middle of a reveal |
| Loss by two missed choices | The last round is revealed first, then the result |
| Draw, void | Last round as usual, then both stand |
| Late viewer | Before the hit: the rest of the animation. After it: new hearts, "-N" on the board. After 1875 ms: end state |
| Second read of the same round | `t0` is kept per battle id and round, also after the reveal, so no hit plays twice |
| Hidden page | Nothing runs. When shown, the pose, the hearts and the number are computed from the time |
| Reduced motion | From the first frame: new hearts, moves, "-N", shapes at their end place. No lunge, recoil, walk frame or floating number |
| Canvas cannot paint | Pets go back to their owners as today. Hearts and board stay and change at the same time |
| Pet frames not loaded | The hearts are there; the pet appears when its sheet loads |

Nothing flashes: each shape, number and heart changes once per round.

## Hearts and board
**Hearts** (`ARENA_HEARTS` = 46 x 18 css px at every zoom)
- Three 14 px `favorite` icons, filled or outlined, `text-primary` on a `bg-surface` pill with a 1 px border. A lost
  heart becomes an outline, so colour carries nothing.
- Pill bottom at room px `arena.y - 4`. That is 1 px above the tallest pet (32 x 48 starts at -3); the only flier is
  16 x 16 and stays below it. One line for both pets, so it does not jump with the pet's size. A 16 px pet has a gap
  below its hearts; the floating number is in that gap.
- Centred on each pet, but each pill stays 1 px off the arena's middle line and grows outwards, so they never overlap at
  zoom 0.4. At the map's edge the pair moves inside together.
- No room above (arena on the top row, or row 1 at small zoom): the pills go 4 px **below** the arena and the board below
  them. Clamping them at the top would cover a tall pet.
- The number is a 12 px bold label next to the pill on the pet's side. It rises 8 px and is then gone.

**Board**, `min(200, map width)` x 64. Rows: border 1, names 18, moves 26, status 18, border 1. The status row starts at
45, below the 44 px button.

| Phase | Names | Moves | Status |
|---|---|---|---|
| ready | both | empty | Get ready! |
| choose, round 1 | both | empty | Round 1 · Choosing |
| choose, later | both | "Last:", icon, word; secondary colour, no "-N" | Round 3 · Choosing |
| reveal before the hit | both | icon, word | Round 2 |
| reveal after the hit | both | icon, word, "-1" | Round 2, or Round 2 · No damage |
| win, draw, void | both | last moves with "-N" | winner line, "It's a draw!" or "Battle called off" |
| forfeit | both | full width: "Minh forfeited." | winner line |

**Place** (`arenaBoardRect`, match only; the open board does not change)
- The board keeps 4 px from the hearts (or the art, when that is higher) instead of only the art.
- Hand check for the six phone rooms of SIM-266 at fit zoom (1.1 to 0.4): with 64 px the board fits above or below at
  **every** arena row, so it covers no pet and no heart. SIM-266 covered part of a pet in 16 x 10 row 4 and 20 x 12 row 5.
- `lift` becomes `art.top - min(board top, hearts top)`, at least 0, so the button also stays off the hearts. Left over:
  with the arena on the top rows a near member's **Battle** button lies over the art, as today.
- A map that fits the board neither above nor below keeps SIM-266's rule (the place that covers less of the arena).
- The board and both pills are obstacles for seat tags and emotes.

**Above name tags** (M-266, question 1, default yes): `z-20` on the match board and the pills. The arena button gets
`z-20` too, or the board would hide it where they overlap. The open board keeps its place under the tags. A hovered seat
tag (`z-20`, later in the page) and speech bubbles still show over the board.

## Acceptance criteria → verification
Demo pages are `/dev/pet-battle` and `/dev/roommap-busy` in `next dev`.

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Each of the nine pairs and a missed choice has a readable animation, over before the next round opens | `arena-painters.test.ts` "who lunges and who recoils in all 16 pairs", "still from 1625 ms"; demo `?state=map-fight&moves=all` and one pair at a time; GIF |
| 2 | Hearts above both pets during the whole match, for every kind of pet; they change with the hit; readable at zoom 0.4 to 3 | `arena-board.test.ts` "hearts: ..."; `ArenaBoard.test.tsx` "hearts change with the hit"; demo with `pets=small`, `large`, `butterfly`, `upload` at zoom 0.4, 0.6, 1 and 3 |
| 3 | No hearts on the board, smaller, never hides a pet at SIM-266's positions | `ArenaBoard.test.tsx` "the board has no hearts"; `arena-board.test.ts` phone table: 0 cover of pets and hearts |
| 4 | Nothing shows before its round resolves; a late viewer sees the end state | `arena-scene.test.ts` *move secrecy* (unchanged); `useArenaScene.test.ts` "a later read of the same round keeps t0"; demo `map-fight&late=600`, `1500` and `1900` |
| 5 | Reduced motion: nothing lunges, shakes or floats; under 3 flashes a second | `arena-painters.test.ts` "reduced motion"; `ArenaBoard.test.tsx` "reduced motion shows the end at once"; demo with `prefers-reduced-motion` |
| 6 | Screen readers get names, hearts and results as today | Existing state line and announcer tests pass unchanged. One intended difference: the line says "-1" when only 1 heart was left |
| 7 | No measurable time per frame over SIM-266 | `arena-painters.test.ts` "at most 10 frames in a reveal"; the measurement in Approach 6 |

## Ming verification after merge
- One match on a real phone: the lunge and the hit are readable, and no frames are dropped (the open part of M-266).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/pet-battle/arena-scene.ts` (22-23, 56-62, 86-96) | `hpBefore` on each contestant; `last.damage` is hearts really lost | Criteria 1, 2 | No |
| `src/lib/sprites/arena-painters.ts` (16-25, 46-107, 189-216) | `HIT_MS`, `revealPose`, `reveal.lost`; pose used by painters and frame key | Criteria 1, 5, 7 | No |
| `src/lib/sprites/arena-board.ts` | Match height 64, `ARENA_HEARTS`, heart places, `lift` | Criteria 2, 3 | No |
| `src/ui/roomlayout/useArenaScene.ts` (45-63) | `keepT0`, `useArenaStage`, `useHitLanded`; `arenaStageOf` takes `t0` | Criterion 4 | No |
| `src/ui/roomlayout/ArenaBoard.tsx` (42-124) | New rows; hearts and number; `reveal` and `reduced` props | Criteria 2, 3, 5 | No |
| `src/ui/roomlayout/RoomMap.tsx` (578-581, 958-974) | Use the hook; hearts independent of `arenaFailed`; obstacles | Wiring | No |
| `src/ui/roomlayout/ArenaOverlay.tsx` (42) | `z-20` | Button above the raised board | No |
| `src/ui/copy/pet-battle.ts` (172) | `lastRound` becomes `last: "Last:"` | Moves row | No |
| `src/app/globals.css` (after 254) | `.arena-loss` keyframes, invisible by default | The floating number | No |
| `src/app/dev/pet-battle/{page.tsx,MapDemo.tsx}` | `map-fight` state, `hp`, `late`, `moves=all`, `minZoom` 0.4; a battle id per loop | GIF, review | No |
| `src/app/dev/roommap-busy/{BusyRoomDemo.tsx,busy-fixture.ts}` | Use the hook; a battle id per loop; hearts that fit the round | Criterion 7 | No |
| `docs/spec-v1.md` | GAM-11 text above | Scope | No |
| Tests below | Extend | R5 | No |
| `work/tickets/SIM-273/screenshots/*` | GIF and screenshots | UI PR rule | No |

Not touched: `WalkLayer.tsx` (it already repaints on the frame key; the ticket lists it), `SeatOverlay.tsx`,
`FollowTags.tsx`, `paint.ts`, `depth.ts`, the fighters' sheet, `match.ts`, `rules.ts`, `src/server/**`.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `arena-scene.test.ts` › "hpBefore replays the earlier rounds" | First round 3; three rounds; no past round gives the current HP |
| … › "Special against Guard on 1 heart loses 1, not 2" | Clamp at 0 |
| `arena-painters.test.ts` › "who lunges and who recoils in all 16 pairs" | The table above, by `roundDamage` |
| … › "steps: pull back, lunge, hit at 1250 ms, recoil, still from 1625 ms" | Whole px; body and shadow move together |
| … › "two 32 px pets touch and never overlap; a recoil stays on the arena" | Distances |
| … › "reduced motion: the end pose at every moment, one frame key" | Criterion 5 |
| … › "at most 10 frames in a reveal", over all 16 pairs | Criterion 7 |
| … › "a Butterfly and a pet with only a sit frame move the same distance" | Fliers, uploads |
| `arena-board.test.ts` › "hearts: above every pet box, off the middle line, inside the map" | Zoom 0.4, 0.6, 1, 1.5, 3; arena at both edges |
| … › "hearts: below the arena on the top row, and the board below them" | Top row |
| … › "the button stays off the hearts" | `lift` |
| `useArenaScene.test.ts` › "a later read of the same round keeps t0; the next round and another battle get a new one" | `keepT0`, also after a choose phase |
| … › "the stage carries the hearts lost" | `reveal.lost` |
| `ArenaBoard.test.tsx` › "hearts change with the hit" | `reveal.t0` now and 1300 ms ago: old hearts without "-N", new hearts with it |
| … › "reduced motion shows the end at once" | Criterion 5 |
| … › "the board has no hearts" | Heart icons only in `data-arena-hearts` |
| … › "later rounds show the last moves without the damage" | Choose row |
| `RoomMap.test.tsx` › "hearts for both fighters during a match, none for an open challenge" | Wiring |

**Existing expectations that change on purpose**
| Test | Change |
|---|---|
| `arena-painters.test.ts` "changes at most 4 times in a reveal" | At most 10: the pets now move |
| `arena-painters.test.ts`, `useArenaScene.test.ts` fixtures | `reveal` gains `lost`; `arenaStageOf` takes `t0` |
| `arena-board.test.ts` "centred above", "below at the top edge" | The board keeps clear of the hearts |
| … "a map too small for both" | Expected at the map's bottom, not at 0: it covers 6 px of the arena's front edge and no pet or heart. Also assert that |
| … phone table | `firstRule` and `someCover` go. New, stricter: at every position the board covers 0 of both pet boxes and both hearts. `RESULT_LINE` 44 stays |
| `ArenaBoard.test.tsx` | Height literal 92 to 64; "Last: Round 1" becomes "Last:" in the moves row |

These must pass **unchanged**: the four "goes away and comes back says nothing again" and "next event" cases (SIM-266
attempt 1), "a 16 px pet on arena row 4 and 5 [...] is clear of the match board" and "keeps the button off the board"
(attempt 2), no stake with `FighterBattle` input, and the board being `aria-hidden` without an animation class.

If a phone position fails the stricter table, do not loosen the test: record the position and why no place is better.

## Approach
1. **Scene and pose first**, with their tests. `revealPose(step, moves, lost)` returns `{ dx, frame }` per side.
   `arenaPainters` adds `dx` after `inBox`. `arenaFrameKey` is built from the effect step and the pose values, so equal
   poses do not repaint. `still` uses the last step.
2. **Board and hearts places** (pure), then the phone table.
3. **`useArenaStage(scene, rect, clock)`** keeps `{ key: battleId:no, t0 }` in a ref, like `kept` in `useArenaScene`, and
   memoises the stage on scene, rect and `t0`. A new read no longer makes a new stage object. In `RoomMap` compute the
   stage always and pass `arenaFailed ? null : stage` to `WalkLayer`; the hearts get `stage.reveal`.
4. **`useHitLanded(reveal, reduced)`** is true without a reveal or when `performance.now() >= t0 + HIT_MS`, read during
   render; one `setTimeout(max(0, wait))` re-renders. Call it once inside `ArenaBoard`, which renders board and hearts, so
   the map itself does not re-render at the hit.
   - The number is keyed by `t0` and fixes its CSS `animation-delay` (`HIT_MS - elapsed`, negative when late) at mount.
     Changing the delay on a later render would restart it. `.arena-loss` has `opacity: 0` outside its 625 ms, so late
     viewers and reduced motion never see it.
5. **Demos.**
   - `map-fight`: a loop of 3.5 s on a running server clock: 750 ms choosing, 2 s reveal, 750 ms choosing. `moves=<pair>`
     or `all` (the nine pairs, then none-attack, none-guard, none-special, none-none); `hp=1` starts both on 1 heart;
     `late=<ms>` holds back the resolved round, so late reads can be seen.
   - Give each loop its own battle id in `map-fight`, `map-play` and `busyBattle`. With a fixed id the kept `t0` would
     play the animation only once.
   - `busyBattle`: the unhurt fighter has 3 hearts.
6. **Measurement** (criterion 7). Production builds of `main` and the branch with the demo gate opened in the copies,
   `/dev/roommap-busy?battle=1`, arena in view, 1x and 2x.
   - Count overlay repaints per reveal in a quiet room and time inside `paintWalkers`.
   - CDP `ScriptDuration` per frame, 7 or more interleaved runs, plus an A/A pair of `main` against itself. Pass: the
     difference is inside the A/A spread. "Frames over 20 ms" is not a bar (SIM-266 noise was up to 9%).
   - `main`'s demo keeps one battle id and the branch's changes it; say so next to the numbers.
7. **Browser check** with the real `useRoomBattle` against faked reads: a second read in the reveal, a lost signal, a page
   hidden over the hit, give up during a reveal, the overlay's `getContext` null, 390 px, arena on the top row.
   "Last: Special" and "No choice" must not be cut in the 200 px board; if they are, reduce the gaps, never the word.
8. **PR**: GIF of `moves=all`; screenshots at zoom 0.4, 1 and 3, 390 px, top row, large pets, reduced motion.

R1 holds (lib and ui only). R4: files outside the list are recorded in `impl-log.md`.

## Specialist input used
- ux: adopted DOM hearts, old HP from past rounds, hearts really lost, who moves (except the Special's deeper crouch and
  Guard's shorter shove, dropped to keep one rule), "Last:" in the moves row, board above tags. Rejected: 700 ms, 56 px,
  hearts clamped at the top edge, a second size at zoom 1.5 and 2.5 (one size is readable everywhere), removing the beaten
  shape at the hit, room for a 32 x 48 flier (none exists).
- frontend: adopted one pose function for painters and key, the kept `t0`, the late hit, repaint counting and the A/A
  pair, hearts as obstacles. Rejected: canvas hearts with a number on the board below zoom 1, 72 px, Guard lunging against
  Attack (the attacker running into the guard shows the same result and matches the ticket).

## Assumptions
- **SIM-272** (`work/tickets/SIM-272/plan.md`, READY) lands first. It edits `RoomMap.tsx`, `ArenaOverlay.tsx`,
  `copy/pet-battle.ts` and `docs/spec-v1.md` at other lines; expect a rebase. It adds a `"go"` button on open challenges
  and does not change `arena-board.ts`. This ticket does not move the open board, so SIM-272's layout check (B7) stays
  valid, but it asks for a re-run; do one pass at 390 px. The button's `z-20` applies to `"go"` too.
- **BUG-047** edits only `battle-flow.ts` and its test: no overlap.
- Name tags of walking members still do not avoid the board; with question 1 they are drawn under it.
- Where round trips are long, viewers see only the end state. The GIF is made with instant reads and the PR says so.
- Follow-up, not done: the fighters' sheet says "loses 2 hearts" when 1 was left.

## Blocking questions
None. Non-blocking questions for Ming:

1. M-266: may the battle board and the hearts be drawn above name tags during a match? A name behind them is hidden until
   the match leaves the map, and the arena button is above name tags too. Default: **yes, during a match**.
2. A pet with 1 heart left is hit by a Special (rule: 2 hearts). Show "-1", the hearts really lost, on the map? The
   fighters' sheet keeps saying 2. Default: **yes, "-1"**.
3. The hit lands about 1.25 s after the round resolves, so viewers whose page gets the round late still see it. Default:
   **yes**.
4. When the arena stands at the top edge of the map there is no room above it. Show the hearts just below the arena
   there? Default: **yes**.

## Split proposal
None. If the non-test diff passes 500 lines, stop and split: hearts, board and `hpBefore` first (hearts change at once),
then lunge, recoil, number and `t0` as SIM-273.1.

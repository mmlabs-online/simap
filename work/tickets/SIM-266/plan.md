Status: READY

# Plan — SIM-266: Pet battle on the room map (GAM-11)

**In short**
- One PR, client only: no endpoint, migration or High path. Predicted tier: Medium.
- Viewers see a board above the arena, the two pets on it, and simple code-drawn move effects. The fighters' normal pets are hidden while their pets are on the arena.
- It builds on SIM-264, SIM-265 and SIM-265.1. **None of them is built yet**, so names and shapes come from their plans. Start after SIM-265.1 is merged.

## Scope summary
From `docs/spec-v1.md`:
- **GAM-09** *Open a challenge*: "Confirming opens a challenge that everyone viewing the room sees on the arena ("Lan · Shiba · 10 cookies")."
- **GAM-11** *On the arena*: "During a match every viewer of the room sees the two pets on the arena instead of beside their owners, with names, HP, each round's moves after it resolves, and the result ("Lan's Shiba wins!"). The losing pet lies down (`sleep` frame); no blood or injury. Characters stay where they are. If the arena is removed during the match, the pets return to their owners on the map and the match goes on in the fighters' sheets. Fights use the existing pet frames plus code-drawn effects, so every pet works with no new art (OQ-354)."
- **GAM-11** *Spectators*: "They cannot bet, act or see a move before the round resolves. The stake shows on the open challenge; during and after the match only the fighters see it."
- **GAM-11** *Reduced motion and accessibility*: "moves and results appear as still icons and text, with no shaking or flashing; nobody gets more than 3 flashes a second. Moves differ by icon and word, not colour alone."
- **GAM-11** *Performance*: "the VIS-05 bar holds with one running match in the room."
- **VIS-08** (`:2847`): "during a pet battle the two fighters' pets, a Butterfly too, are drawn on the arena on every map surface that would show them, then return to their owners."
- **VIS-05**: "Ambient frames tick at 8 fps or less, the overlay canvas repaints only when a frame changes, and everything stops while the browser tab is hidden."
- **OQ-354** (accepted default): "one shared set of code-drawn effects for the three moves, with a small variation (colour or particle) for some bundled pets and the standard one for every other pet".
- D236, D36.

GAM-10 and GAM-12 set limits only: `SHOW_MS`, the end rules, and no unresolved move on screen.

## Acceptance criteria → verification
Unit tests run with `pnpm test`. There is no jsdom, so logic is tested as pure functions and views as static markup. Test names are in **Tests to write**.

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | An open challenge shows on the arena with the challenger's name, pet and stake. | `arena-scene.test.ts` *open*; `ArenaBoard.test.tsx` *open*; demo `?state=map-open`. |
| 2 | During a match every viewer sees both pets on the arena and not beside their owners, with names and HP; the Butterfly and Admin-uploaded pets work too. | `arena-painters.test.ts`; `depth.test.ts` and `placement.test.ts` *hiddenPets*; `RoomMap.test.tsx` *no heart button*; demo `map-choose` with `pets=small`, `large`, `butterfly`, with and without reduced motion. |
| 3 | Moves play only after the round resolves; the losing pet lies down and the result is shown; afterwards both pets return. | `arena-scene.test.ts` *phases*, *move secrecy*, *end*; `arena-painters.test.ts` *loser*; demo `map-reveal`, `map-result`, `map-play`. |
| 4 | Spectators never see the stake during or after the match. | `arena-scene.test.ts` and `ArenaBoard.test.tsx` *no stake with `FighterBattle` input*. |
| 5 | If the arena is removed during a match, the pets return and the map keeps working. | `arena-scene.test.ts` *hiddenPetsOf*; `RoomMap.test.tsx` *arena removed*; demo `arena-removed`. |
| 6 | With reduced motion, moves and results are still icons and text; nothing flashes more than 3 times a second; the VIS-05 bar holds. | `arena-painters.test.ts` *frame key*, *reduced*; `ArenaBoard.test.tsx` *no animation*; screenshot with reduced motion; the measurement in Approach 9. |

## Ming verification after merge
Needs signed-in members: a local run (`pnpm dev`) with battles turned on, or production after SIM-267.
1. Two members play while a third watches. The third sees both pets on the arena, each round's moves and the result, and no stake after the match starts.
2. Watch one match on a real phone.
3. An Admin removes the arena during a match: on a page left open, both pets are back beside their owners after the next round update.

## Files to create / modify
No file is on a High path.

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/pet-battle/arena-scene.ts` | Create (pure): `ArenaScene`, `arenaScene(battle, serverMs)`, `sceneEvent`, `hiddenPetsOf`, `MAP_RESULT_MS`, `STALE_MS` | AC 1 to 5; the only place a `BattleView` becomes map content | No |
| `src/lib/sprites/arena-painters.ts` | Create (pure): `ArenaStage`, `arenaPainters`, `arenaFrameKey`, effect shapes, `SPARK_PETS` | AC 2, 3, 6 | No |
| `src/lib/sprites/arena-board.ts` | Create (pure): `arenaBoardRect`, board sizes | AC 1; position, 390 px | No |
| `src/lib/sprites/depth.ts` | `layerPainters` takes `hiddenPets` and `arena`; check in `follow` (`:258`) and in the pets loop (`:295`) | AC 2 | No |
| `src/lib/sprites/placement.ts` | `art.hiddenPets`: skip the static pet ops (`:826`) but still count them in `bounds` | AC 2 with idle animation off | No |
| `src/ui/roomlayout/useArenaScene.ts` | Create: the scene of a snapshot, with one timeout to its next change | AC 3 | No |
| `src/ui/roomlayout/ArenaBoard.tsx` | Create: the board, the state line and the announcer | AC 1 to 4, 6 | No |
| `src/ui/roomlayout/WalkLayer.tsx` | `arena`, `hiddenPets`, `onArenaFail`; frame key, ticking and draw dependencies (plus `atlas`) | AC 2, 3, 6 | No |
| `src/ui/roomlayout/RoomMap.tsx` | `presenceView.arena.snapshot`; scene, hidden pets, board, `lift`, sheet refs, `WalkLayer` mount condition | Wiring | No |
| `src/ui/roomlayout/SeatOverlay.tsx` | Optional `obstacles`, added at `:296` and `:451` | Name tags and emotes move off the board | No |
| `src/ui/checkin/CheckinPage.tsx` | Pass the existing `useRoomBattle` snapshot in `presenceView.arena` | One room read | No |
| `src/ui/copy/pet-battle.ts` | Extend `map` | D36 | No |
| `src/ui/pet-battle/battle-fixtures.ts` | Add map fixtures if missing | Tests, demo | No |
| `src/app/dev/pet-battle/page.tsx`, `PetBattleDemo.tsx` | Add the map states | Screenshots | No |
| `src/app/dev/roommap-busy/page.tsx`, `BusyRoomDemo.tsx`, `busy-fixture.ts` | `?battle=1`: an arena at tile (61, 20) and a looping match; no change without it | AC 6 measurement | No |
| Test files under **Tests to write** | Create or extend | R5 | No |
| `work/tickets/SIM-266/screenshots/*` | Add | UI PR rule in `CLAUDE.md` | No |

Not touched: `src/server/**`, `src/app/api/**`, `db/**`, `src/lib/sprites/{pet,pet-fly,pet-hit,idle}.ts`, `src/ui/roomlayout/{paint.ts,PetHearts.tsx}`, `src/app/dev/arena/**`, `docs/spec-v1.md`.

## Data model / migration
None.

## API contract
None. The map uses `RoomBattleState` (SIM-264) from the one `useRoomBattle` call in `CheckinPage` (SIM-265). **No second room read, signal handler or poll is added.**

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/pet-battle/arena-scene.test.ts` › *open*: name, pet, stake; null from `expiresAt`, and for cancelled and expired | AC 1 |
| … › *phases*: ready, choose, resolving, reveal, final reveal, result, and the exact instant of each change; `until` is that instant | AC 3 |
| … › *end*: null from `endedAt + MAP_RESULT_MS`; null from `deadlineAt + STALE_MS` | AC 3 |
| … › *no stake with `FighterBattle` input*: stake 737, pot 1474, cookies 737; running and finished, both sides, every outcome: the serialised scene has none of the numbers and no `stake`, `pot` or `cookies` key | AC 4 |
| … › *move secrecy*: `yourMove: "special"` and `opponentReady: true` change nothing in the scene | AC 3 |
| … › *hiddenPetsOf*: both member ids in every match phase; empty for open, no scene, no arena, other room, overlay failure | AC 2, 5 |
| … › *sceneEvent*: opened, started, result once each; no event per round; null for a fighter | AC 6 |
| `src/lib/sprites/arena-painters.test.ts` › *16 × 16, 32 × 32, 32 × 48 and the 32 × 16 sleep frame sit bottom-centre in their box; the right one is mirrored* | AC 2 |
| … › *Butterfly*: hovers and flaps; still when reduced; `sleep` on the floor when it loses | AC 2, 6 |
| … › *uploaded pet*: a `pet.u-…` key; missing walk frames fall back to `sit`; no sheet yet draws nothing and does not throw | AC 2 |
| … › *loser*: `sleep` in the result only; both stand for draw and void | AC 3 |
| … › *depth*: the arena does not mask its pets; furniture in front does; a character in front sorts after them | AC 2 |
| … › *effects*: only in the reveal; none for a missed choice; mirrored by side; spark for listed pets only | AC 3 |
| … › *reduced*: effects at their end position from the first frame | AC 6 |
| … › *frame key*: at most 4 changes in a reveal; constant while choosing without a Butterfly; constant when reduced | AC 6 |
| `src/lib/sprites/arena-board.test.ts` › *above; below at the top edge; clamped at both sides; room narrower than the board; button space reserved only with a button* | AC 1, 390 px |
| `src/lib/sprites/depth.test.ts` › extend *hiddenPets*: seated, asleep with "zzz", sofa sleeper, walking, standing, lobby member, own, Butterfly seated and walking; the owner is still drawn; other pets unchanged; empty set gives the same output | AC 2 |
| `src/lib/sprites/placement.test.ts` › extend *hiddenPets*: static pet and Butterfly gone, `petRests` and `bounds` unchanged, `list.pets` unchanged, empty set gives the same output | AC 2 |
| `src/lib/sprites/pet-hit.test.ts` › extend: *`arena:` painters give no click target* | AC 2 |
| `src/ui/roomlayout/ArenaBoard.test.tsx` › *open*; *each phase*; *icon and word for each move, "No choice", "-2", "No damage"*; *forfeit, draw, void*; *Vietnamese names* | AC 1 to 3 |
| … › *no stake with `FighterBattle` input*: markup of board, state line and announcer, including the announcer after an opened event is followed by a running match | AC 4 |
| … › *board is `aria-hidden` and pointer-inert; no animation class or style*; *announcer empty for a fighter and on the first snapshot* | AC 6 |
| `src/ui/roomlayout/RoomMap.test.tsx` › extend: *no heart button for the two fighters, others keep theirs*; *arena removed: buttons back, no board*; *no change without a snapshot* | AC 2, 5 |
| `src/ui/roomlayout/SeatOverlay.test.tsx` › extend: *a tag moves off an obstacle; same markup without one* | AC 2 |
| `src/app/dev/pet-battle/page.test.tsx` stays green | Demo not in production |

`RoomMap` loads its atlas in an effect. If its static markup cannot reach the map part, test the exported filter it uses for `PetHearts` instead, and check the rest in the demo.

## Approach
**1. Where the consults differ**

| Point | Decision | Why |
|---|---|---|
| Board size | One board, `min(200, map width)` CSS px wide at every zoom (UX). Not 96 px scaled. | At zoom 0.5 the arena is 48 px wide: no name or HP fits. |
| Board layout | *Open:* one line, "Lan · Shiba · 10 cookies". Name and pet truncate, the stake never does. *Match:* two columns (name, hearts with "2/3", last move), then one status line of at most two lines. Fixed heights of about 28 and 92 px. | The open text is the spec's own wording, so it replaces the UX consult's. Fixed heights stop jumps and let the button and tags avoid the board. |
| Position | Centred above the arena art; below it when there is no room; clamped to the map. Space for the 44 px button counts only while `button` is set. | As `KioskDisplay.tsx:165-166` clamps. |
| Move effects | Both. The board's icon and word carry the meaning. The canvas shapes are decoration. No lunge. | AC 6 needs icon and word; OQ-354 and the ticket ask for code-drawn effects. A lunge adds motion and nothing else. |
| Pet pose | Standing, facing each other: `walk.e.0` through `petPoseOps`, mirrored on the right. It falls back to `sit.e`. | The picture reviewed in SIM-262 uses this frame (`ArenaDemo.tsx:72`). Sitting is the resting pose everywhere else. |
| Reveal | **Strict server time** through `phaseAt`, no 2 s hold per browser. The last round's moves stay on the board, marked "Round 2", until the next round resolves. | A hold would make the map lag behind the fighter's sheet. Keeping the last moves gives a late viewer several seconds to read them, with no timer per browser. |
| Butterfly | Hovers about 6 px above its shadow and flaps; one still frame when reduced; `sleep` on the floor when it loses. | D221: it flies and does not rest. |
| Announcements | See Approach 6. The map is silent for fighters in every case, not only while their sheet is open. | A hidden match opens its own result (SIM-265.1), so nothing is lost and nothing is said twice. |
| HP | The new value shows with the reveal. | The API's HP already includes it. |

**2. The scene.** `arenaScene(battle, serverMs)` uses `phaseAt` and returns one of two shapes, or null:

```ts
type SceneFighter = { memberId: string; name: string; pet: BattlePet };
type ArenaScene = { key: string; battleId: string; until: number | null; viewerFights: boolean } & (
  | { kind: "open"; challenger: SceneFighter; stake: number }
  | {
      kind: "match";
      phase: "ready" | "choose" | "reveal" | "result"; // "choose" includes resolving
      round: number | null;
      fighters: BySide<SceneFighter & { hp: number }>;
      last: PastRound | null;
      result: { outcome: Outcome; winner: Side | null } | null;
    }
);
```

- It is built field by field, never by spreading the battle. `stake` exists only in the `open` shape. `pot`, `cookies`, `yourMove` and `opponentReady` are never read.
- `until` is the server instant of the next change. `useArenaScene` sets one timeout to it and keeps the same object while `key` is unchanged, so the map re-renders about three times a round, not per tick.
- The scene ends by itself: at `expiresAt` for a challenge, and at `endedAt + MAP_RESULT_MS` (10 s) for a result. No signal does this.
- A running match with no newer answer 60 s after its deadline (`STALE_MS`) also ends the scene. An offline page must not keep the pets on the arena.

**3. The stake never reaches a spectator after the start**

| Place | What stops it |
|---|---|
| API | A spectator gets `stake: null` unless the challenge is open (SIM-264). |
| Board and state line | They take only an `ArenaScene`, whose match shape has no stake. |
| Announcer | Its text comes from the current scene. The opening message, which names the stake, is replaced or cleared when the match starts, so it does not stay in the page. |
| A fighter's own map | A fighter's room read is a `FighterBattle` with stake, pot and cookies. The same function drops them, so a shared screen does not show them either. |

The tests use a `FighterBattle` with numbers that appear nowhere else. **Limit:** a viewer whose signal stream is down may keep seeing the *open* challenge, with its stake, until the next 30 s read or `expiresAt`.

**4. Hiding the normal pets.** `hiddenPetsOf` returns both fighters' member ids while the scene is a match, the arena is in the loaded layout, `battle.roomId` is the shown room, and the overlay has not failed. Otherwise it is empty. The seat's `avatarSeed`, `Who.seed` and `PetRest.memberId` are all the member id, so one set covers every path.

| Where the pet is drawn or clicked | Idle animation | Change |
|---|---|---|
| Static canvas, seated, Butterfly included (`placement.ts:826`) | off | Skip its ops and occluders; keep its box in `bounds`, or the whole map could shift |
| Overlay: seated, asleep with "zzz", seated Butterfly, sofa sleeper (`depth.ts:295-312`) | on | Skip by `p.memberId` |
| Overlay: walking, standing, lobby, own, checking in or out, flying Butterfly (`follow`, `depth.ts:251-290`) | on and off | Skip by `who.seed` |
| `PetHearts` buttons (`RoomMap.tsx:853`) | both | Leave the two members out |
| Static click boxes (`RoomMap.tsx:739-742`) | off | Leave them out |
| Live click boxes (`petTargets`) | both | Follow the painters; `arena:` ids match no seat |

- `petRests`, `list.pets` and `offSeat` stay as they are. Other pets keep their tiles, walks are not re-planned, and the sleep timer goes on.
- `art.hiddenPets` is passed only while idle animation is off, by a joined key as `wavingKey` does (`RoomMap.tsx:502`). With idle on, the draw list is not rebuilt.
- Whether the arena is placed comes from `arenaRect` on the layout, not from `list.arena`: the list itself depends on the hidden set.
- **Restored** whenever the set is empty: the result time is over, the match disappears from the answer, the arena is gone from either read, or the room changes.
- **Overlay cannot paint:** `WalkLayer` calls a new `onArenaFail` beside the existing ones (`:240-246`). `RoomMap` then empties the set and draws no arena pets; the board stays. Today reduced motion reports no failure at all, because there are no idle or ambient items.

**5. Pets and effects on the canvas.** `arenaPainters` adds painters inside `layerPainters`, so there is no second canvas or frame loop.
- Each frame goes bottom-centre in its `ARENA_FIGHTERS` box. For a 32 × 48 pet that is the box's top-left, as `arena.ts:4-8` asks.
- Ids are `arena:left` (challenger), `arena:right` and `arena:fx:*`. `baseY` is the arena's bottom edge. `masksFor` compares with a strict `>`, so the arena does not hide its own pets.
- Effects are `PixelOp` rects in the existing dark and light tones, so `paint.ts` does not change. Attack: three slashes. Guard: a thick arc in front of the guarding pet. Special: an eight-point star. They sit in the middle gap, the left one higher and the right one lower.
- Each effect travels in four 125 ms steps from `resolvedAt`, then stays still until the reveal ends. A viewer who arrives late sees the end position. Nothing blinks, so the 3-flash limit holds by construction.
- *Variation (OQ-354):* pets in `SPARK_PETS` (`pet.magician`, `pet.butterfly`, `pet.snowman`) get four extra pixels around the same shape.
- `WalkLayer` mounts for a match even with nothing else to draw. Its draw effect also depends on `atlas`, so a late uploaded sheet appears under reduced motion.
- Both fighters' `pet.key` go into `uploadedRefsOf` (`RoomMap.tsx:252-263`), since a fighter may no longer have a seat here.

**6. Board and screen reader.**
- `ArenaBoard` renders after `PetHearts` and before `SeatOverlay`. Name tags and bubbles stay on top. It is `aria-hidden` and takes no clicks.
- When the board is above the arena, `RoomMap` passes its height as `ArenaOverlay`'s `lift`, so **Accept** sits above it. The board's rect goes to `SeatOverlay` as an obstacle. Tags of walking members do not avoid it; they are drawn on top.
- *State line* (`sr-only`, not live), for everyone: names, pets, HP, round, last moves or result. For an open challenge it includes the stake.
- *Announcer:* one polite region, mounted while the arena is placed. It says only that a challenge opened, a battle started, and the result, once each. Not the rounds: the spec asks for those in the fighter's sheet. It is empty on the first snapshot, and always when `you !== "spectator"`.

**7. Copy** (`petBattleCopy.map`; amounts through `cookies()`)
- "{name} · {pet} · {n cookies}", "Get ready!", "Round {n} · Choosing", "Round {n}", "No choice", "-{n}", "No damage".
- "{name}'s {pet} wins!", with "{loser} forfeited." for a forfeit; "It's a draw!"; "Battle called off".
- Announcements: "{name} wants to battle with {pet}. Stake: {n cookies}." and "Pet battle started: {a}'s {petA} against {b}'s {petB}."
- Move names come from `petBattleCopy.moves`.

**8. Demo page, screenshots and GIF.** `/dev/pet-battle?state=…&pets=small|large|butterfly|upload`, using a real `RoomMap` with fixtures.

| State | Shows |
|---|---|
| `map-open` | Challenge, with the **Accept** button |
| `map-ready`, `map-choose` | Pets on the arena, owners without pets |
| `map-reveal` with `&moves=attack-guard` and so on, `none` for a missed choice | Effects, icons, damage |
| `map-result` with `&end=win\|forfeit\|draw\|void` | Loser lying down, result line |
| `arena-removed` | A running match whose arena disappears after 3 s |
| `map-play` | A scripted match in a loop, for the GIF |

- Still states use instants one hour ahead, so they need no special clock.
- `upload` uses a `pet.u-…` key whose frames the demo supplies itself. No request is made.
- Screenshots: open, choose, reveal, result, draw; each pet size once; the arena at the top edge; zoom 0.6 and 3; a neighbour's name tag and bubble beside the board.
- 390 px: open, reveal and result, with no horizontal page scroll and no text cut except names.
- Reduced motion (Playwright `reducedMotion: "reduce"`): choose, reveal, result. This also shows the idle-off path.
- GIF of `map-play`: one round and the result, 10 fps, with ffmpeg as in SIM-256. The capture script stays in the scratchpad.
- One-off check, recorded in `impl-log.md`: make the overlay's `getContext` return null in Playwright, and see that both pets are beside their owners.

**9. The VIS-05 bar.** GAME-041's method (`work/tickets/GAME-041/plan.md:40-46`): headless Chromium, 1600 × 1000, `/dev/roommap-busy`, five readings 2 s apart after the 10 s window settles, at 1x and 2x. Compare `main` with this branch at `?battle=1` (8 walkers, all pets, one looping match with a Butterfly, board included).
- *Pass:* at 1x, 0.0% of frames over 20 ms in every reading; p50 16.7 ms at both zooms; the 2x median not above the highest `main` reading of the same run.
- Record the table in `impl-log.md`.

**Rules:** R1 (lib is pure; the UI imports no server code), R4, R5, R6 (no role or org decision here), D36.

**Order of work:** scene → painters and board geometry → `hiddenPets` in depth and placement → `WalkLayer` → board and copy → `RoomMap`, `CheckinPage` → demo, screenshots, measurement.

## Specialist input used
**UX consult**
- Adopted: board in screen px, columns, collision rules, effect shapes, stake only from a pure function, state line plus one live region, silence for fighters, copy.
- Changed: open text follows the spec; standing pose; no 2 s hold; Butterfly hovers.

**Frontend consult**
- Adopted: `hiddenPets` by member id, painters in `layerPainters`, bottom-centre placement, sheet refs, `onArenaFail`, own end of the result, snapshot passed down from `CheckinPage`.
- Changed: the overlay filter is in `layerPainters` only, so `list.pets` and the sleep timer survive; one timeout instead of a 125 ms tick in React; no lunge; no pet picture on the challenge.

**Added here:** `bounds` kept when a static pet is hidden, the end of a stale match, the OQ-354 variation (neither consult mentions it), and clearing the spoken stake.

## Assumptions
1. **SIM-264, SIM-265 and SIM-265.1 are not implemented.** Their plans are the contract and are not changed here. Before coding, compare the merged names with this plan: `useRoomBattle`, `presenceView.arena`, `ArenaOverlay` and its `lift`, `arenaRect`, `ARENA_HEADROOM`, `list.arena`, `phaseAt`, `roundResult`, `Hearts`, `MoveIcon`.
2. The proposed shape `{ snapshot: { state, clock } | null, … }` of `useRoomBattle` holds. If it differs, only the `CheckinPage` line and the `snapshot` type change.
3. `MAP_RESULT_MS` equals SIM-264's `RESULT_LINGER_MS`. If SIM-264 exports that from `src/lib`, import it instead. R1 forbids importing it from `src/server`.
4. An open page does not reload its layout when an Admin removes the arena. The pets return because the next battle read has no match (SIM-264). The arena art itself stays until the layout is read again, as for every fixture today.
5. Uploaded pets are 16 × 16 (`wardrobe-sheet-frames.ts:51-59`). The ticket's "32 × 48 pet" is a bundled one, such as `chibi_girl`.
6. Only the check-in page shows a map with presence, so it is the only surface to change.
7. **Capture** (PNG) shows no arena pets. With idle animation on it shows no present member's pet today either.

**Hotspots**
- **BUG-046** (open) is about a seated character painted over tall items in front of it. It changes `placement.ts`, `idle.ts` and `depth.ts`, and this ticket edits two of them. **It is not fixed here.** Whichever lands second rebases. Do not seat a demo member directly behind the arena, or the bug shows in the screenshots.
- `RoomMap.tsx`, `CheckinPage.tsx`, the copy file, the fixtures and the demo are also edited by SIM-265 or SIM-265.1.

**Risks**
- At 390 px the board covers part of a small room for up to about two minutes.
- With the signal stream down, spectators read every 30 s and may miss rounds or the result.

**Board change for the orchestrator:** SIM-266 depends on SIM-265.1, not only on SIM-262 and SIM-264.

**Questions for Ming** (not blocking; the default applies if there is no answer)

| # | Question | Default |
|---|---|---|
| 1 | A fighter who walks into another room during the match: may their pet still follow them there? That room's data does not include the match, so hiding it needs an API change. | Yes for now; record a follow-up against spec `:2847` |
| 2 | Is the pet's name enough on an open challenge, without a picture? The pet stays beside its owner until the match starts. | Yes |
| 3 | Which bundled pets get the small effect variation (OQ-354)? | Magician, Butterfly and Snowman: a few extra sparks |
| 4 | Should the last round's moves stay on the board until the next round resolves? | Yes |

## Blocking questions
None.

## Split proposal
**One PR.** I estimate 550 to 650 non-test lines plus the demo, above the 400-line guide. Drawing the pets, hiding the normal ones and restoring them must ship together, or a pet appears twice or not at all.

If Ming or the reviewer wants smaller PRs, the safe cut is:
- **SIM-266:** everything except the canvas effects. The board already shows moves by icon and word.
- **SIM-266.1** (depends on SIM-266): the effect shapes, their steps in `arenaFrameKey`, `SPARK_PETS`, and the GIF. About 120 lines. SIM-267 would then depend on SIM-266.1.

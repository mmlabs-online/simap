## SIM-266 UX consult: pet battle on the room map (read-only)

### Findings
- **Geometry.** The fighter boxes are x 8..40 and 56..88, y -3..45 in a 96 px footprint (`src/lib/sprites/arena.ts:9-12`). That leaves a 16 px gap for effects. At zoom 0.5 the arena is 48 screen px wide, so names, HP and words cannot go on the canvas.
- **Existing patterns.** Bubbles are screen px and clamped to the map (`SeatOverlay.tsx:111-121`, z-30 at `:205`). Name tags are z-10 (`:44`). The kiosk display is an `aria-hidden`, pointer-inert layer (`KioskDisplay.tsx:168-172`). Tag placement already takes obstacle rects (`SeatOverlay.tsx:296,451`).
- **Stake leak path.** A fighter's room read is a `FighterBattle`, which always has `stake`, `pot` and `cookies` (SIM-264 plan `:130-138,170`).
- **Reveal can be missed.** Spectators wake 1000 ms after the deadline (SIM-265 plan `:153`) and the reveal lasts 2 s, so a timed-out round leaves about 1 s.
- **Nothing ends the result.** No signal fires when the 10 s linger ends (SIM-264 `:170`), and `nextBattleWake` has no wake for ended matches (SIM-265 `:105`).
- **Art.** Uploaded pets must have `sleep` (`wardrobe-sheet.test.ts:170`) and the Butterfly has a sleep frame. SIM-265's `art.arena` and `ArenaOverlay` are not in the code yet.

### Recommendations

**Board (AC1, AC2)**
- One DOM "scoreboard" in screen px, `pointer-events-none`, up to 200 px wide, centred above the arena art (headroom 16) and clamped like a bubble. Flip it below the arena when there is no room above. The same size works at every zoom and at 390 px.
- Two `min-w-0` columns, challenger left and opponent right, matching the pets. Each has the truncated member name, 3 filled or outline hearts and "2/3". One status line underneath may wrap to two lines. No pet names in the columns.
- `ArenaOverlay`'s `lift` takes the board height, so **Accept** sits above the board.

| Phase | Board | Arena |
|---|---|---|
| Open | "{name} wants to battle" / "{pet} · Stake {n} cookies" | Empty; the pet stays with its owner |
| Get ready | HP, "Get ready!" | Both pets sit, facing each other |
| Choosing / resolving | "Round {n} · Choosing" | Sit. No countdown, and no "Ready" (spectators do not get it) |
| Reveal | Icon and word under each side, plus "-1" or "-2" on the side hit; "No damage" otherwise | Effects; new HP |
| Result | Winner line | Loser uses `sleep`, **without zzz**; winner sits |
| Draw / void | "It's a draw!" / "Battle called off" | Both sit |
| Cancelled / expired | Board disappears | Unchanged |

- **Stake (AC3).** Build the board from a pure function that reads `stake` only when `status === "open"`, and never reads `pot` or `cookies`. Test it with `FighterBattle` input, running and finished, including the screen-reader string.
- **Timing (AC3).** Hold each newly seen reveal for 2 s from when the browser first shows it, even past `opensAt`. Do not replay an old round for a late viewer. Show the final reveal, then the result (SIM-265 `:241`). Drop it locally at `endedAt` + 10 s, and drop an open challenge at `expiresAt`.

**Collisions (AC2)**
- Render the board before `SeatOverlay`, below name tags and bubbles. Bubbles are short-lived and may cover it.
- Pass the board rect as an obstacle to tag and emote placement, so tags of people standing above the arena move aside.
- Hide the fighters' follower or resting pet, flying Butterfly, `PetHearts` button (`RoomMap.tsx:851-857`) and static hit boxes (`:739-749`) together, with idle animation both on and off.

**Effects (AC3, AC6; OQ-354)**
- Draw them in room px in the centre gap, with a dark outline and light fill. Shapes carry the meaning:
  - Attack: three claw slashes pointing at the opponent.
  - Guard: a thick arc in front of the guarding pet.
  - Special: an eight-point star.
- With both moves shown, offset the two effects vertically so they do not merge.
- Play once: travel for about 500 ms, hold, then clear, on the 125 ms ambient tick. No blinking, white hit flash, shake or repeat, so the 3-flashes limit holds by construction.
- The board's icon and word are the authority; effects are unreadable below zoom 1. Reuse SIM-265.1's `MoveIcon` and move names.
- **Reduced motion:** effects appear still at their end position, with the same board and no timers beyond phase changes.
- **Performance:** repaint only on a phase or frame change and stop in a hidden tab.
- **Pets:** bottom-centre small pets in the box and put 32 x 48 pets at its top-left. Mirror the right-hand pet, `sleep` included. The Butterfly sits on the floor on the arena.

**Screen reader (AC6)**
- The visual board and effects are `aria-hidden`.
- Add a non-live `sr-only` line with the current state: "Pet arena: {a}'s {petA}, {hp} of 3 HP, against {b}'s {petB}, {hp} of 3 HP. Round {n}." After a reveal, append "{a} chose {move}. {b} chose {move}."
- Add one always-mounted polite region that announces only challenge opened, battle started and result, keyed by match id and type. No rounds or countdowns.
- Keep it silent when `you !== "spectator"`, because the fighter's sheet announces.

**Copy** (`petBattleCopy.map`, amounts via `cookies()`)
- "{name} wants to battle" · "{pet} · Stake {cookies}"
- "Get ready!" · "Round {n} · Choosing"
- "Attack" · "Guard" · "Special" · "No choice" · "-{n}" · "No damage"
- "{name}'s {pet} wins!" · second line for forfeit: "{loser} forfeited."
- "It's a draw!" · "Battle called off"
- Announcements: "{name} wants to battle with {pet}. Stake {cookies}." · "Pet battle started: {a}'s {petA} against {b}'s {petB}." · then the winner, draw or called-off line.

**Verify**
- Demo states: open, ready, choosing, the three moves, both miss, win, forfeit, draw, void.
- Capture each at zoom 0.6, 1 and 3, at 390 px, with reduced motion, with the arena at the top and side edges, and with a bubble and a name tag beside it.
- Include a small pet, a 32 x 48 pet and the Butterfly, plus a GIF.

### Risks
- At 390 px a 200 px board covers much of a small room for up to about 2 minutes.
- While the signal stream is down, spectators poll every 30 s and may miss whole rounds or the result. Show the latest state only.
- Lying down is hard to see at low zoom, so the result line and "0/3" must carry it.
- Removing the arena has two reads, layout and battle. Draw fighters and board only when both `list.arena` and a battle exist, otherwise restore the followers (AC5).

### Open questions (defaults proposed)
1. Spec `:2847` says fighters' pets are on the arena on every map surface that shows them. A fighter who walks to another room would still have a follower there, because that room's read has no match. Default: accept and record a follow-up.
2. Should the open challenge also show a small pet picture? Default: the pet name only.
3. Should the board name members, with pet names only in the result and screen-reader text? Default: yes.

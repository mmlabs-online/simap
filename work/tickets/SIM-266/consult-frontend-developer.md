## SIM-266 frontend consult

Paths are relative to `/home/user/simap`. SIM-264, 265 and 265.1 are planned but not built (`src/lib/pet-battle/view.ts` is absent), so their names below come from the plans.

### Findings
1. **Pets come from several paths.**
   - Static canvas when idle animation is off (`src/lib/sprites/placement.ts:823-827`).
   - Overlay resting and sleeping pets and flyers (`src/lib/sprites/depth.ts:295-312`).
   - Walking and off-seat pets, keyed by `who.seed` (`depth.ts:251-290`).
   - `PetHearts` buttons, fed from `seatViews` (`src/ui/roomlayout/RoomMap.tsx:851-858`).
   - The seed is the member id (`src/lib/presence/home.ts:29`, `seat-presence.ts:9`).
2. **Only the check-in map shows pets with a presence view** (`src/ui/roomlayout/RoomMapSection.tsx:120`).
3. **The overlay canvas sits above all furniture**, and depth comes from painter order plus masks (`depth.ts:61-63,192-200`). `WalkLayer` mounts only when it has content (`RoomMap.tsx:781-786`).
4. **Uploaded pets are 16×16, not 32×48** (`src/lib/sprites/wardrobe-sheet-frames.ts:37,51-59`). 32×48 pets are bundled ones such as `chibi_girl` and `suit_boy`, whose `sleep` frame is 32×16.
5. **Uploaded sheets are requested only for pets in `seatViews` and the lobby** (`RoomMap.tsx:252-263`).
6. **Nothing signals the end of the 10 s result linger.** SIM-265 plans `nextBattleWake` to return none when ended (`work/tickets/SIM-265/plan.md:105`). Without a local expiry, the pets would stay on the arena.

### Recommendations
**Hide the normal pets (AC2)**
- Pass `hiddenPets: ReadonlySet<memberId>`. Do not strip `pet` from views or `Who`, and leave `petRests` unchanged (`placement.ts:777-790`), so walk planning and other pets' tiles do not move.
- Apply it at:
  - `placement.ts:824-827`: skip both `idlePets` and `petStatic`.
  - `depth.ts` `follow` (by `who.seed`) and the `o.pets` loop (by `p.memberId`). The second is needed because off-seat sleepers are added to `pets`.
  - The `PetHearts` seats list (`RoomMap.tsx:853`) and `staticRests` (`:739-742`).
- Add its joined key to the draw-list memo dependencies.
- The set is non-empty only while the scene draws the fighters: running, or finished and inside the linger. An open challenge hides nothing.

**Arena pets and depth**
- Draw them as painters inside `layerPainters`, not on a separate canvas, or they would cover characters standing in front.
- `baseY = arena.y + arena.h`. The arena does not mask its own pets (strict `>`), furniture and characters in front do, and those behind are drawn first. Use `masksFor`.
- Add the arena painters to the `WalkLayer` mount condition and draw effect dependencies, including `atlas`.
- Use ids `arena:left` and `arena:right`, so `petTargets` (`src/lib/sprites/pet-hit.ts:28-31`) never makes heart buttons.
- Challenger on the left, opponent on the right.
  - Call `petPoseOps` (`src/lib/sprites/pet.ts:182`) with dir `e` or `w`, which already handles mirroring and missing walk frames.
  - Then place each frame by the `ARENA_FIGHTERS` box, bottom-centre, not by its anchor (as `src/app/dev/arena/ArenaDemo.tsx:71-91`). This works for 16×16, 32×48 and the 32×16 sleep frame.
- Losing pet: the `sleep` frame, mirrored on one side to face the other pet. If an upload has none, show `sit` plus a "down" icon or word.
- Butterfly: skip `flyOps`, which anchors to an owner's head. Draw its `walk.e` frames a few px above its floor shadow, flapping at 125 ms steps, still under reduced motion, and `sleep` on the floor when it loses.

**Names, HP, effects and result (AC1-3)**
- New `ArenaScene` HTML overlay with `pointer-events-none`, placed before `SeatOverlay` so name tags stay above.
- Use one card above the arena (about 96 px wide at 1x), not two tags. Clamp it to the canvas as `KioskDisplay.tsx:165-166` does, and put it below if there is no room above.
- Reuse `Hearts`, `MoveIcon`, the outcome copy (265.1), `PetFigure` and `ArenaOverlay` `lift` (265). Move effects are icon plus word, with a small lunge offset on the canvas pet.
- Open challenge: name, pet (`PetFigure` and pet name) and stake, lifted clear of the Accept button.
- Strip `stake`, `pot`, `cookies`, `yourMove` and `opponentReady` in the map model. Stake appears only when `status === "open"`, even for fighters.

**Timing**
- One pure `arenaScene(battle, serverMs, reduced)` returning side poses, card content, `hidden` and a `key`. It reuses `phaseAt` and `SHOW_MS`.
- One `useArenaScene` hook using `serverNowMs` (`src/lib/lottery/clock.ts:22`), ticking at 125 ms and setting state only when `key` changes. It stops in a hidden tab. Canvas and HTML share it, so no second rAF loop.
- It ends the scene itself at `result.endedAt + RESULT_LINGER_MS`; export that constant from `src/lib/pet-battle`.
- Final round: play the reveal, then lie down and show the result. A late reload jumps to the current state.

**No second room read**
- `CheckinPage` passes the `useRoomBattle` snapshot and its server clock through `presenceView.arena`.
- Show a scene only if `battle.roomId` matches the shown room and `list.arena` exists. Removing the arena then returns the pets immediately, even with a stale snapshot (AC5), and a moved arena is followed.

**Reduced motion, idle off, failures (AC6)**
- When `reduced || idleFailed`: fixed poses, no lunge, no CSS animation; icons and text change per phase.
- No blinking or flashing at all, which satisfies the 3-per-second limit by construction.
- If `WalkLayer` cannot paint, clear `hidden`, so static pets stay beside their owners. Today only idle, ambient and walk failures are reported (`WalkLayer.tsx:240-246`), so add an arena one.

**Images**
- Add both fighters' `pet.key` to the pets passed to `uploadedRefsOf`; a fighter may have left the seats list.
- While a sheet loads or after it fails, draw no sprite; the card with names and HP remains, and a later atlas change repaints.

**Performance (VIS-05)**
- At most four extra sprites (plus icons), stepped at 8 fps, and no repaint while waiting for moves except Butterfly flapping.
- Check on the busy room with one running match.

**Pure and testable (no jsdom)**
- `arenaScene`: each phase, boundaries, linger end, reduced motion, win, forfeit, draw, void, stake and move secrecy.
- `arenaPainters`: 16, 32×48, Butterfly, missing frames, depth and masks.
- `layerPainters` and `buildDrawList` with `hiddenPets`: seated, sleeping, walking, standing, flying, `petRests` unchanged, golden output unchanged when empty.
- `ArenaScene` as static markup.

**Demo and GIF**
- Extend `/dev/pet-battle` (265) with a real `RoomMap`: `state=map-open|map-choose|map-reveal|map-result|arena-removed`, plus `pets=small|large|butterfly`, `reduced=1` and a scripted server clock.
- Capture with a Playwright script in the scratchpad, encoded by ffmpeg palettegen at 10 fps (as SIM-256), into `work/tickets/SIM-266/screenshots/`. Include 390 px.

### Risks
- The ticket's `Depends on` lists only 262 and 264 (`ticket.md:10`), but this needs 265 and 265.1 (SIM-265 `plan.md:209,226`).
- `RoomMap.tsx` and `WalkLayer.tsx` are hotspots; rebase after 265.
- Confirm that `BattleFighter.memberId` is the same id as `RoomPresenceMember.memberId`, or nothing is hidden.
- The card can cover seat tags or the zoom and mute controls when the arena is at a room edge.
- PNG export (`exportPng`) takes only the draw list, so it will not include arena pets, and with idle off it would show the fighters' pets nowhere. Passing the hidden set only to the on-screen list needs a second list; the default is to accept this.
- Fighters could hear the result twice (sheet and map). Announce from the map only when the sheet is closed.

### Open questions
1. During an open challenge, does the challenger's pet stay beside its owner? Default: yes, with a small figure in the label.
2. Should the test-plan wording "32 × 48 pet" be read as a bundled pet, since uploads are 16×16? Default: yes.
3. Should spectators on the map see each round's moves only for `SHOW_MS`, with no history? Default: yes.

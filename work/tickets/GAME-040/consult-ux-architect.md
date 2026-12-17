# Consult — ux-architect — GAME-040 (2026-12-16)

Sources read: the ticket, spec VIS-08 (lines 2545-2586) and OQ-253/254, `idle.ts`, `ambient.ts` and `depth.ts`. Not read: `placement.ts` or the map component that owns the live region, so the points about them still need confirming.

## Findings
- **Tick and gating.** `AMBIENT_TICK_MS` is 125 ms (8 fps). `ambientOn` and `idleOn` are `presenceView && !reduced && !failed`. `ambientTicking` and `idleTicking` stop on `hidden`. The pet tick should reuse the same `reduced`, `failed` and `hidden` gates.
- **Depth sort.** `DepthPainter.kind` is `"character" | "ambient"`. `sortPainters` orders by `baseY`, then kind rank (character 0, ambient 1), then id. `layerPainters` assembles idle, ambient, walkers, remote and own painters into one list.
- **Masks.** Furniture occlusion works through `mask` ops from `masksFor(occluders, feetY, rect)`. A pet needs the same mask; without it, a pet on a tile behind a desk draws over the desk.
- **Reduced motion.** `idleOn` is false when `reduced` is true, so the overlay canvas is not animated. The reduced-motion static `sit` frame, with no zzz, therefore has to come from the static placement path in `placement.ts`. There is one existing `reduced: true` use at `placement.ts:759`. Confirm which path draws reduced-motion idle characters.
- **Data availability.** `SeatView.pet` is a validated draw key via `isPetDrawKey` (`map-view.ts:138`). `keys.json` has 66 `pet.*` frames. Frame set: `walk` ×4 directions, `sit` for s/e/n, and `sleep` ×1 (side view, mirrored by facing).
- **Spec rules.**
  - Candidate rest tiles, in order: left of the chair, right of the chair (as seen from the chair's facing), then behind the chair.
  - A tile counts only if it is a PRE-09 free tile (in the room, not blocked, not a desk, chair or standing spot) and not already taken by another pet.
  - Pets are placed in member id order, so every browser agrees.
  - With no free tile, the pet overlaps the chair tile, drawn at the character's feet offset 8 px to the side away from the desk.
  - A public chair or sofa sit spot uses the same order around the spot.
  - A desk-only seat uses the standing spot as its anchor.
- **Sleep delay.** Default 60 s of the owner seated without moving, timed from when this browser drew the owner seated. A reload restarts the timer. Nothing comes from the server.

## Recommendations
1. **Rest rule (AC1).**
   - Pure `src/lib/sprites/pet.ts`, e.g. `petRestTiles(seats, blocked, grid)`.
   - Input: seats sorted by member id, a free-tile predicate and a taken set. Output: `{tile, overlap}` per member.
   - Resolve "left" and "right" through the chair's facing with a small direction table, and unit-test all four facings.
   - Test: all free, left blocked, left and right blocked, all blocked (overlap with the 8 px offset), a tile taken by an earlier member id, input order shuffled (same output), and a desk-only spot.
   - A pet's tile is not free for a later pet but is free for characters. Pets may overlap characters, which the spec allows.
   - "Behind the chair" is the tile opposite the facing; usually the desk side or a wall, so often blocked. That is fine.
2. **Painter (AC2).**
   - Add `kind: "pet"` to `DepthPainter` and rank it in `sortPainters`.
   - Pet `baseY` = `(tileY + 1) * TILE`. For the overlap fallback, use the chair's `baseY` so it sorts with the owner.
   - Decide whether the pet draws before or after its owner on a tie, and test it. Suggest the pet behind the owner.
   - Use `masksFor` with the pet's rect so furniture in front hides it.
   - Name tags, bubbles, seat-state overlays and the VIS-05 tint stay above. Confirm they are drawn after the sorted list.
3. **Sleep timer (OQ-254).**
   - Pure `sleepAt(seatedSince, now, delayMs)`, with `SLEEP_DELAY_MS = 60_000` and an injected clock in tests.
   - A small client-local map `seatId -> firstSeenSeated` lives in the map component, not in server state.
   - Reset the entry when the owner stands, changes seat, or the seat changes occupant.
   - Zzz drawn in code on the overlay layer, stepped with `AMBIENT_TICK_MS`, 3 glyphs with a phase offset by `ambientIndex`. No atlas frame.
   - The `sleep` frame is mirrored by facing; test the mirroring.
4. **Static and reduced-motion path.**
   - Pets in `placement.ts` as static `sit` pets, goldens unchanged when no pet is present.
   - New golden case with pets.
   - Reduced motion shows the static `sit` frame and never `sleep` or zzz.
   - With motion on, pets are in the overlay and idle painters. Do not draw them twice (as already done for idle characters).
5. **Accessibility (AC2).**
   - Pets only on canvas: no DOM, no tab stops, no `aria-label`, no live-region text, no pointer handler.
   - Hit-testing is by tile coordinates, so a click on a pet's tile hits the tile. Test that the hit-test result is unchanged with a pet present.
   - Grep the map component's live-region builder (not read) and confirm it ignores `pet`.
6. **Readability in light and dark.**
   - The map canvas has its own palette in both themes, and the VIS-05 time tint applies. Check the pet shadow and outline against the floor in both themes.
   - Zzz needs contrast on light floors: dark outline with a light fill, or the reverse; check on the lightest and darkest floor.
   - Ming reviews the pet sheets (D138), so the manual step should include a zzz pass in both themes.
7. **Crowded rooms.**
   - Pets do not count toward `MAX_WALKERS` (8).
   - Budget: one extra frame op per pet and one repaint per 125 ms tick. Add the pet frame index and sleeping flag to the frame key (`idleFrameKey` or a new `petFrameKey`), so the overlay repaints only on change.
   - With reduced motion there is no tick.
   - Measure with 30+ seated pets. Cap or skip pets only if the VIS-05 bar fails, and note that as a follow-up.
8. **Editor and D78.**
   - The editor must not pass `pet` into placement. Test: `SeatView.pet` set, editor render has no pet ops.
   - No storage, `fetch` or `localStorage` for pet state. The sleep map lives in memory.
   - Run `pnpm check:layers`. `pet.ts` lives in `lib`, so it imports no UI or server code.

## Risks
- **Double drawing or a missing pet in reduced motion**, depending on which path owns static idle characters. The main structural risk.
- **Sleep timer reset on layout reload.** Layout polls or realtime refreshes could rebuild `SeatView` objects. Key the timer by seat id and member id, not object identity, or pets will never fall asleep.
- **Rest tile flicker.** The free-tile test depends on current layout and occupancy; when a member arrives or leaves, other pets may move tiles. Deterministic but visible; accept and note.
- **Facing ambiguity.** "Left" and "right" are as seen from the chair's facing; a viewer-relative implementation would be wrong. Use a test table.
- **Golden churn.** Static pets in placement could alter existing goldens if emitted when the pet field is absent. Gate strictly on `pet`.
- **Missing frame in the manifest.** Painters already skip a missing key, so a pet with a missing frame draws nothing. Keep that.

## Open questions
- Is a pet drawn before or after its owner on an equal `baseY` (overlap fallback)? Suggest the pet behind, at the owner's feet.
- Should "seated without moving" also reset when the owner's PRE-10 status changes, or only on seat or occupancy change? OQ-254 default says seated only; suggest the default.
- Does the check-in map (own character, remote members) share the same rest path as room maps? Follow behaviour is GAME-041, so confirm a standing owner's rest pet (the tile behind them) is out of scope for GAME-040. Suggest limiting this ticket to the seat rest rule.
- Should the 8 px overlap offset flip with the chair's facing? "Away from the desk" suggests it is derived from the desk side. Confirm the formula in the plan.

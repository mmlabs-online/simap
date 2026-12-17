Verdict: PASS

## Attempt 1 — 2026-12-17
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0 (2643 files checked).
- `pnpm typecheck` — exit 0; `pnpm check:layers` — exit 0, "check-layers: 2520 files, no violations".
- `pnpm test` — exit 0, "Test Files 995 passed | 1 skipped (996)", "Tests 10487 passed | 7 skipped (10494)".
- `pnpm build` — exit 0 (Next.js build completed).
- `pnpm test:db` — not applicable (CI-only; no DB change in this ticket).
These match the impl-log claims.

### Acceptance criteria
- [x] 1. Butterfly drawn above its owner's head (seated, standing, walking) and circling; other pets unchanged — evidence:
  `depth.test.ts` › "fliers (GAME-046)" › "a seated owner's butterfly circles over the idle seat's head" (more than 8
  distinct x over a lap, body y within [headY − 5, headY + 1]) and "standing and walking owners (own, remote, presence
  walker) are anchored at the owner's frame; alpha follows a fade"; "non-flying pets: layerPainters output is identical
  with and without the fly options"; `pet.test.ts` › "restTiles without fliers is unchanged"; `pet-fly.test.ts` ›
  "body cell top stays in [headY - 5, headY + 1] over a full lap". Room maps: the `o.pets` loop
  (`src/lib/sprites/depth.ts:294-311`) handles seat pets on presence maps; static path at `placement.ts:819`.
- [x] 2. Wings flap (walk frames cycle) and shadow on the floor — `pet-fly.test.ts` › "wing frame cycles 0..3 on 125 ms
  steps", "shadow stays on the owner's ground line, x follows dx"; `depth.test.ts` asserts `flyshadow:pet:seat` sorts
  before the owner.
- [x] 3. Never sleeps, no "zzz" — `pet.test.ts` › "isAsleep is false for a flier long after PET_SLEEP_MS…";
  `depth.test.ts` › "no sleep key and no zzz painter long after PET_SLEEP_MS"; `pet-follow.test.ts` › "offSeatSleepers
  leaves fliers out". `idle.ts:97` `petFrameKey` passes the full `PetRest` (with `prefix`) to `isAsleep`, so the key
  also never flips to sleep.
- [x] 4. Ambient clock, hidden tab, overlays above, hearts at drawn position — `pet-fly.test.ts` › "changes only on 125 ms
  steps; empty with no flier or still"; `WalkLayer.tsx:189` `flyFrameKey` in `timerKey`, `WalkLayer.tsx:299-300`
  `ticking` adds `fliers && !reduced && !hidden`, interval unchanged; `paint.ts` unchanged (top ops after painters, tags
  and bubbles are DOM); `pet-hit.test.ts` › "a flier's box is its drawn body frame, not the shadow (shadow painter
  skipped)", "a flier's box is the still frame at headY; non-fliers unchanged"; `RoomMap.tsx:682-688` passes `headOf`.
- [x] 5. Reduced motion: still above the head — `pet-fly.test.ts` › "still: same ops at any clock, walk.s.0 at the
  top-centre"; `depth.test.ts` › "fly.still: standing own butterfly is the still frame, whatever the clock";
  `placement.test.ts` › "idle off: a seated butterfly is drawn still above headY with its shadow; a shiba seat is
  unchanged"; `RoomMap.tsx:747` passes `reduced` to `WalkLayer`.
- [x] 6. Unit tests cover circle, never-sleeps, shadow, reduced motion, non-fliers unchanged — all plan tests present
  in `pet-fly.test.ts` (new), `pet.test.ts`, `pet-follow.test.ts`, `pet-hit.test.ts`, `depth.test.ts`,
  `placement.test.ts`; `pnpm test` green.

Ming verification after merge (not reviewer-verified; carry into the PR):
- Equip the Butterfly, check in, sit over 60 s (no sleep, no zzz), stand, walk, sit on a sofa; check-in map and a room
  map with presence; butterfly reads as flying on top of the head and is not hidden by the name tag, with and without a
  status pill, at fit zoom and 2x.
- OS "reduce motion" on: butterfly still on top of the head.
- Taste call on the D221 numbers (height band, 12 x 3 px ellipse, 4 s lap, orbit in front of / behind the head).

### Issues
None.

### Scope
Changed files match the plan's file list: `pet.ts`, `pet-fly.ts` (new), `pet-follow.ts`, `depth.ts`, `placement.ts`,
`pet-hit.ts`, `WalkLayer.tsx`, `RoomMap.tsx` (named in the plan with its reason), their tests, `docs/spec-v1.md`,
`docs/art/style-guide.md`, `work/decisions.md` (D221 is the next free number on `origin/main`), plus the loop's own
work files and board row. `paint.ts` unchanged as the plan expected. No High path touched.

Checked for a double-drawn butterfly: an owner at the seat has `motionFrame` null (`move.ts:319`), so `own`/remote
`follow` gets no owner painter and only the `o.pets` seat rest draws it; off-seat fliers are left out of the sleepers
added to `pets` (`pet-follow.ts:70-73`), so the off-seat dedupe the non-flier path needs does not apply.

### Rules (CLAUDE.md)
No violations found. R1: new logic is pure in `src/lib/sprites`, UI only wires props (`check:layers` clean). R2/R3/R6/R7
not touched. R4: within plan. R5: checks green, new logic tested.

### Blockers from review agents
None (no review-trigger paths changed).

### Nits (do not block)
- `docs/spec-v1.md` VIS-08 *Drawing* and *Room maps* insertions leave lines longer than the surrounding wrap width
  (e.g. "bubbles, seat-state overlays and the VIS-05 tint stay above. The Butterfly flies on a flat ellipse around the
  top of its owner's head, below the name"); rewrap when next touched.
- `WalkLayer.tsx` computes `fliersOf` twice per render/draw (timerKey and ticking); cheap, but could be memoised with
  the other pet inputs.

### Follow-ups (out of scope)
- Local visual check (plan step 9) was not done in the headless session; Ming's post-merge check covers it.
- The picker preview (`src/ui/portal/pixel-look-preview.ts`) still shows the butterfly sitting; if Ming wants it to fly
  there too, that is a separate ticket.

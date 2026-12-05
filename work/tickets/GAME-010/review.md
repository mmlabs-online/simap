Verdict: PASS

## Attempt 1 — 2026-12-03
Verdict: PASS

Diff base: `origin/feature/change-game-ui...HEAD` (GAME track, D142).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1342 files, no violations".
- `pnpm test` — exit 0; Test Files 532 passed | 1 skipped (533); Tests 5314 passed | 7 skipped (5321). Matches impl-log.
- `pnpm build` — exit 0; "Compiled successfully".
- `pnpm test:db` — CI-only, no schema change in this diff; not run.
- Extra: `time-tint.test.ts`, `useTimeTint.test.ts`, `RoomMap.test.tsx` under `TZ=America/New_York`, `TZ=Asia/Tokyo`,
  `TZ=Pacific/Kiritimati` (UTC+14), `TZ=America/Los_Angeles` — 3 files, 18 tests passed in each zone.

### Acceptance criteria
- [x] Tint changes with UTC+7 time, not the browser's zone — evidence: `src/lib/sprites/time-tint.ts` uses only
  `(epochMs + 7h) mod 24h` with positive modulo (`msOfDay`), no `Date` local getters or `Intl`; tests
  `time-tint.test.ts` › "band by UTC+7 hour" (all 24 hours plus every boundary second 04:59:59/05:00, 08:59:59/09:00,
  16:59:59/17:00, 19:59:59/20:00) and "converts from UTC, not the local zone" (16:59:59Z and 17:00Z night across UTC+7
  midnight, pre-1970 negative epoch wrap); passed in four TZs (above). `msToNextBand` covers the wrap 20:00 → 05:00
  (9 h) and 23:59:59 → 05:00, and the loop asserts every result lands in a different band.
- [x] Name tags, bubbles and overlays keep their contrast — evidence: tint div at `src/ui/roomlayout/RoomMap.tsx:277-284`
  sits after `WalkLayer` (265) and before `<SeatOverlay>` (285), `absolute` with no z-index, `pointer-events-none`,
  `aria-hidden="true"`. SeatOverlay seat buttons are positioned and later in DOM order; tags `z-10`/`z-20`, bubbles
  and open-tag buttons `z-30` (`SeatOverlay.tsx:49,66,120,244-245,283`), so all DOM text is above the tint. Max alpha
  0.20 (`time-tint.test.ts` › "tint alphas"). Static mock (scratchpad `game-010-tints.png`) shows tags readable in all
  four bands. Canvas-drawn seat-state overlays are under the tint — see "Spec conflict for Ming".
- [x] The tint stays with reduced motion — evidence: `useTimeTint` has no dependency on `useReducedMotion`, `WalkLayer`,
  `idleOn` or `ambientOn`; `RoomMap.test.tsx` › "tint renders under prefers-reduced-motion" passes.
- [x] (plan #4) Editor canvas has no tint — evidence: `EditorCanvas.tsx` not in the diff; `grep useTimeTint|time-tint src`
  hits only `RoomMap.tsx`, the new modules and their tests.
- [x] (plan #5) Tint updates over time without the ambient ticker — evidence: `useTimeTint.test.ts` › "switches band at
  the boundary with fake timers" (fires at exactly 17:00, re-arms for 20:00, `stop()` leaves 0 timers and removes the
  `visibilitychange` listener) and "re-reads on visibilitychange" (re-armed, timer count stays 1).
- Hydration: server snapshot is `() => null` (`useTimeTint.ts:32`), and `RoomMap` renders no tint for `null`
  (`RoomMap.test.tsx` › "no tint before hydration"). Snapshot is a string primitive, so no render loop.
- Timer cleanup: unsubscribe clears the pending timeout and the listener; an early or late timer fire only re-reads
  the band and re-arms (self-correcting); `msToNextBand` is <= 24 h, far under the setTimeout limit.
- impl-log claims match the code and my check runs (file list, tests, check numbers).

Ming verification after merge (from plan, for the PR): look at the check-in view and a room page at morning, day,
evening and night (UTC+7), and with OS reduced motion on; confirm the look is soft and tags stay readable; taste check
of colours and hour bands (morning 05-08, day 09-16, evening 17-19, night 20-04).

### Spec conflict for Ming (must be stated in the PR)
VIS-05 (`docs/spec-v1.md:1341-1343`) and the ticket Scope say seat-state overlays are drawn **above** the tint. The
`state.pending`, `state.cannot` and `state.mine.tint` sprites are painted inside `paintRoom` on the static canvas, so
the DOM tint sits over them (at most 20% alpha, uniform, so hues stay distinct). The plan recorded this as an
assumption for Ming. Not treated as a blocker because the acceptance criterion (keep contrast) is met and moving them
above the tint needs a paint-pipeline change outside this plan; Ming decides whether a follow-up is wanted.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `src/lib/sprites/time-tint.ts` is pure; ui imports lib via `@/`. R4: all changed files are
in the plan's file list. R5: new logic has tests. R2/R3/R6/R7 not touched.

### Blockers from review agents
None (no review-trigger path changed).

### Nits (do not block)
- `RoomMap.test.tsx` › "tint layer sits before the seat overlay in DOM order" only asserts canvas-before-tint (no seats
  rendered); tint-before-SeatOverlay is by code placement (`RoomMap.tsx:277-285`). The impl-log says so.
- The plan named a TZ-switching test; the tests use `Date.UTC` fixtures instead. Equivalent given no local getters, and
  verified by running under four TZs.

### Follow-ups (out of scope)
- Draw seat-state overlays above the tint, if Ming wants the literal VIS-05 layering (see spec conflict).

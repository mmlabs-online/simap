# Review — SIM-252

## Attempt 1 — 2026-12-18
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0, types generated, tsc clean.
- `pnpm check:layers` — exit 0, "check-layers: 2572 files, no violations".
- `pnpm test` — exit 0, "Test Files 1014 passed | 1 skipped (1015)", "Tests 10872 passed | 7 skipped (10879)". Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` (CI-only) — not run: no local Postgres. No `db/migrations/**` or `*.sql` file in the diff, and `src/server/map-items/sql-sync.test.ts` is unchanged and green.

### Acceptance criteria
- [x] AC1 atlas has `sofa.e`/`sofa.w` 32 × 64, tiles [1,2], and older frames are unchanged. Evidence: `scripts/sprites/committed-atlas.test.ts` › "every pre-SIM-252 frame is unchanged" (572-frame fixture) and › "sofa.e and sofa.w are export frames 32x64, anchor [0,0], tiles [1,2], blocks true; pixels equal sofa-vertical.mjs". The older pre-X tests now count `SIM_252_KEYS`. officeScene version and coordinates were updated, and the suite is green.
- [x] AC2 the editor places the sofa east and west with vertical art and a 1 × 2 footprint, and r0 is unchanged. Evidence: `rotations.test.ts` › "sofa rotations (SIM-252)"; `item-spec.test.ts` › "SIM-252 sofa spec"; `layout.test.ts` › "SIM-252 vertical sofa: …" (bounds and overlap use 1x2, 180 is refused); `placement.test.ts` › "SIM-252 vertical sofa". Golden diffs: in the editor golden only the sofa turn lines changed (r90/r270, box 1x2). The placement golden has additions only (0 removed lines). The layout golden changed 6 lines, all `fixture sofa@…r90/r270`, which went from `layout_bad_rotation` to `ok`/`layout_out_of_bounds`. That differs from the plan's "additions only", but impl-log explains it and the change is correct.
- [x] AC3 `sitSpotsOf` for e/w and the unchanged s. Evidence: `sit-spots.test.ts` › "SIM-252 sofa: rotation 90 … rotation 270 … rotation 0 … resized 3x1 at rotation 90 gives 3 spots facing e".
- [x] AC4 a member can sit on a vertical sofa and faces the seat side. Evidence: `walk-path.test.ts` › "SIM-252: a sofa at rotation 90 …"; `positions.unit.test.ts` › "vertical sofa sit (SIM-252)" (sit accepted at (3,5); (4,5) refused with `position_invalid`); screenshot `screenshots/lobby-u-lounge-closeup.png` shows both sitters facing their open sides. Caveat: see the 🟡 note below (depth on the top tile). The plan's Assumptions section deferred it to a follow-up.
- [x] AC5 no catalog change. Evidence: no migration file in `git diff --stat origin/main...HEAD`. `sql-sync.test.ts` is unchanged and passes. `library.test.ts` › "SIM-252: sofa stays one 2 x 1 fixture row …".
- [x] AC6 spec and screenshots. Evidence: `docs/spec-v1.md` LAY-07 *Sittable items* bullet replaced with the plan's text, the OQ-123 note was added, and `work/tickets/SIM-252/screenshots/lobby-u-lounge{,-closeup}.png` are present. The editor screenshot (plan step 8c) was not taken because the editor needs sign-in. The PR must say so.

Ming verification after merge (carry into the PR):
- In a real org, build a U lounge (one horizontal sofa and two vertical ones). Sit on each side from two browsers, and check that the other browser sees each sitter facing the seat side.
- Check that existing rooms with sofas look the same as before the deploy.

### Issues
None blocking.

#### Note — 🟡 should-fix (deferred by the approved plan) — rendering depth
- **Where**: `src/lib/sprites/placement.ts:924-929`. A furniture occluder's line is `(row + 1) * TILE`, and `row` is the bottom row of the footprint (`sortRow`, `:747-749`).
- **Expected**: a member sitting on the top tile of a vertical sofa is drawn on the sofa, like one on the bottom tile.
- **Actual**: impl-log reports that the sofa masks the top-tile sitter because the sofa sorts and occludes by its bottom row, so only the head shows. The code confirms this. The lobby demo seats the second sitter on the bottom tile (8,6), not (8,5) as the plan said, so the screenshot does not show the problem. impl-log discloses this.
- **Fix instruction**: none for this ticket. Plan › Assumptions says: "If `depth` puts the sitter behind the sofa back, record it in impl-log. A depth fix is a follow-up unless it is a one-line spec flag." It is not a one-line fix: a sittable fixture must not occlude its own sitters. Open a follow-up ticket before Ming's post-merge check, because half of the sit spots on every 1 × 2 vertical sofa are affected in production.

### Rules (CLAUDE.md)
No violations found. R1: the lobby demo imports lib only, and check:layers is clean. R2/R6/R7: no schema, query or route change. R3: no config. R4: every changed code or doc file is in the plan's file list. R5: the new logic in `rotations.ts` (`ESW_ONLY`, generic `nextRotation`, which keeps NS_ONLY and four-way behaviour; a rotation outside the list goes to `list[0]`) and in the sit rule is tested. No High path is touched.

### Blockers from review agents
None. (`work/tickets/SIM-252/security-review.md` is present and untracked. The orchestrator copies any 🔴 from it.)

### Nits (do not block)
- `LobbyDemo.tsx` seats `ids[4]` at (8,6), not the plan's (8,5). This is justified by the depth note above but is not listed under impl-log "Out-of-plan files / deviations".
- `work/backlog.md` adds the SIM-252 row as `IN_PROGRESS` on this branch. Orchestrator bookkeeping: make sure the board shows the final state when this lands on `main`.
- `work/runs/vm.jsonl` records SIM-252 with the reason "Approve plan SIM-251 (M-250)". This is the pre-renumber ID, kept as history.

### Follow-ups (out of scope)
- Depth: do not let a sittable fixture (vertical sofa) occlude the sitters on its own upper tiles (see the note above).
- Layout editor dev page or screenshot of the turned sofa (plan step 8c) once the editor can be shown without sign-in.
- Drop the unused `db` area from the ticket (no migration was needed).

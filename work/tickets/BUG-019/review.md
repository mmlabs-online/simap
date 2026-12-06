Verdict: PASS
## Attempt 1 — 2026-12-06

Reviewed: branch `claude/nifty-faraday-w0ezum`, implementation commit `e6397398`, ticket diff `671c030e...e6397398`
(origin/main `5195c946` is an ancestor of HEAD).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1651 files)
- `pnpm typecheck` — exit 0 (route types generated, tsc clean)
- `pnpm check:layers` — exit 0, "check-layers: 1546 files, no violations"
- `pnpm test` (full suite) — exit 1: "Test Files 1 failed | 608 passed | 1 skipped (610)", "Tests 2 failed | 6279 passed | 7 skipped (6288)".
  The only 2 failures are the known unrelated ones in `scripts/ci-workflows.test.ts` (`workflows runner choice (D84)` ›
  "every job's runs-on is the D84 runner expression" and "runs-on resolves per SIMAP_RUNNER and the dispatch input";
  release.yml from #305, fail on main too, file untouched by this ticket). The implementer's own test failure noted in
  impl-log is fixed: all BUG-019 tests pass in the full run.
- `pnpm build` — exit 0

### Acceptance criteria
- [x] Regression test fails before the fix and passes after — evidence: reviewer copied the new
      `src/ui/roomlayout/paint.test.ts` into a worktree at `671c030e` (pre-fix code) and ran it: "Tests 2 failed | 35 passed";
      × "paints the mine seat as a faint outline, no fill" (no `outline` op), × "small box: line width clamps so the edges
      never overlap". On HEAD both pass (full suite above). Matches impl-log "Regression test (written first)".
- [x] Mine seat is a teal outline around the seat box at ~20 %, desk not tinted, whole device pixels at every zoom —
      evidence: `src/ui/roomlayout/paint.ts:108-129` (four non-overlapping edge `fillRect`s from `screenRect`, integer
      `lw`, `globalAlpha = OUTLINE_ALPHA` = 0.2 at `paint.ts:174`, `fillStyle = STATUS_DOT.mine`, save/restore, no
      full-box fill); test asserts at zoom 1, 2, 3.5: no full-box `fillRect`, alpha literal 0.2, `#14b8a6`, exact edge
      rects with integer coords, no `state.mine.tint` drawImage. `placement.test.ts` › "mine outline is one rect over the
      whole seat box" and per-shape test confirm the op still equals the seat box and appears only for `mine`.
- [x] All checks pass — evidence: above (only the 2 known unrelated failures).
- [x] Decision row and style guide §6 — evidence: `work/decisions.md` D150 (D149 was last); `docs/art/style-guide.md:145`
      "My seat | faint teal outline (about 20 % opacity) around the seat box, no fill; the desk is not tinted".

Ming verification after merge (carry to the PR): look at a room map with your own seat: faint teal outline, no teal
fill (visual taste of the 20 % strength and the 2 px width).

### Scope
Changed files match the plan's file list (`paint.ts`, `paint.test.ts`, `placement.ts`, `placement.test.ts`, style
guide, decisions) plus ticket/board bookkeeping (`work/backlog.md`, `work/tickets/BUG-019/*`). No High path touched.
No leftover `type: "tint"` / `TINT_ALPHA` users in `src` or `scripts` (grep). The frame-level `tint` field is untouched.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `paint.ts` (ui) imports only `@/lib` (check:layers clean). R4: in plan. R5: checks green, new
logic tested.

### Blockers from review agents
None.

### Nits (do not block)
- `src/ui/roomlayout/paint.test.ts:666,668`: the `(o.type as string) === "outline"` casts were needed only while the
  test was written before the rename; now plain `o.type === "outline"` type-checks.
- `src/lib/sprites/placement.test.ts:327,973`: local variable still named `tints`; `outlines` would read better.
- `paint.ts:110-117`: for a box 1 device px high, `lw` clamps to 1 and the top and bottom rects coincide (alpha
  doubles on that row). Not reachable with real seat boxes (at least one tile).

### Follow-ups (out of scope)
- None.

Verdict: PASS

## Attempt 1 — 2026-12-06
Verdict: PASS

Reviewed diff: `c42b525e` (BUG-017: plan) .. `6899e0ca` (HEAD). The BUG-016 commits on this branch are not part of this review.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format. Finished in 163ms on 1648 files"
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: exit 0, "check-layers: 1546 files, no violations"
- `pnpm test`: exit 0, "Test Files 608 passed | 1 skipped (609)", "Tests 6262 passed | 7 skipped (6269)" (matches impl-log)
- `pnpm build`: exit 0
- `pnpm test:db`: CI-only, not touched (no DB change)

Regression check on pre-fix code: scratch worktree at `c42b525e` (pre-fix `device-slots.ts` / `placement.ts`) with the new `desk-devices.test.ts` copied in, `vitest run src/lib/sprites/desk-devices.test.ts -t "BUG-017 regression"`: exit 1, "Tests 60 failed | 12 passed | 89 skipped (161)", failures "laptop within its box", "pc within its box", "phone within its box" (24 > box). The 12 passing are the monitor-only cases (box stays 24), as the impl-log says. On HEAD all 72 pass.

### Acceptance criteria
- [x] Regression test reproduces the bug, fails before the fix and passes after; every slot kind is drawn no larger than its box and stays on the tabletop in all 4 directions. Evidence: `src/lib/sprites/desk-devices.test.ts` › "BUG-017 regression: an uploaded image is drawn in its kind's box and stays on the tabletop" (3 desks x 4 dirs x 5 kinds + all six). It uses its own hard-coded oracle (`IMAGE_BOX_ORACLE`), not the product table. It checks square + size, base strip inside the tabletop, no overlap between strips, and for the PC: at least half outside the drawn desk and clear of the chair. The six-image case uses the existing BUG-016 `LAPTOP_STACKS` exemption only for the laptop; the single-image cases are not loosened (plan step 5). Pre-fix run fails (see above).
- [x] Monitor screen rect of an image monitor equals its drawn box. Evidence: in code both come from the same `d.image` (`placement.ts:545-557` monitors rect, `placement.ts:639-651` image op), so they cannot drift; tested in `placement.test.ts` › "BUG-017: the screen rect of an image monitor equals its drawn image box" (4 rotations, one and two monitors, lit seat), which checks the `screen` op against the image op through the `screenRect` inset.
- [x] Layout treats the image as its kind's box (plan criterion 3). Evidence: `device-slots.ts:251-260` feeds `IMAGE_BOX[e.kind]` to the BUG-016 layout box and `bx`/`by`; `device-slots.test.ts` › "imageBox: ..." and "an image placement carries its box (size, dx, dy) ..."; the regression test's strip/overlap assertions.
- [x] All checks pass (above).

Ming verification after merge (from plan.md, for the PR): in a real room, device types of slot phone / other / laptop / pc with an uploaded image (24-100 px) look right on a desk at a few zoom levels; the per-kind sizes (phone 12, other 14, pc 16, laptop 20, monitor 24) are a first guess.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: only `src/lib/sprites/**` changed, no new cross-layer imports (`check:layers` clean). R4: every changed source file is in the plan's file list; the other changes are the ticket's own work files (`impl-log.md`, `ticket.md`, `backlog.md` state row by the orchestrator). R5: checks green, new logic tested, regression fails before the fix. R2/R3/R6/R7 not touched. No High path changed.

### Blockers from review agents
None.

### Nits (do not block)
- `placement.test.ts` › "BUG-017: the screen rect ..." checks `x`, `w` and one of two `y` forms of the `screen` op, not `h`, and accepts either view's `y`; it proves equality only through the `screenRect` inset. Acceptable because `DrawList` does not expose `monitors` and the code takes both rects from the same `d.image`.
- `device-slots.ts:395` `...(r.f && r.size ? { image: ... } : {})` uses `size: 0` as the "not an image" sentinel; `image ? size : undefined` would read more plainly.
- Monitor-only cases of the regression test pass before the fix too (the monitor box is still 24). Expected, and the other kinds cover the bug.

### Follow-ups (out of scope)
- None.

# Impl log — BUG-033

## Attempt 1

### Files touched
- `src/lib/sprites/overlay.ts` — `PRESENCE_DOT` (present = `STATUS_DOT.occupied`, away = `STATUS_DOT.empty`); required: one presence-to-colour map, no new hex.
- `src/ui/roomlayout/SeatOverlay.tsx` — `NameTag` dot: inline green + `ring-1 ring-surface`, no `bg-current`; hover dot uses `PRESENCE_DOT[seatPresence]` (+ ring) when presence is set, else `STATUS_DOT[view.state]`; required: two of the three wrong dots.
- `src/ui/roomlayout/FollowTags.tsx` — follow tag dot, same as `NameTag`; required: third wrong dot.
- Tests: `src/lib/sprites/overlay.test.ts` (T5), `src/ui/roomlayout/SeatOverlay.test.tsx` (T1 modified, T2, T4), `src/ui/roomlayout/FollowTags.test.tsx` (T3).

### Tests added and regression evidence
Run on the unchanged source (tests only):
`pnpm test <the three test files>` → `Tests 4 failed | 56 passed`. Failed before the fix: T1 ("name tags and the open tag use tokens only"), T2 (hover dot follows presence), T3 (follow tag dot), T5 (`PRESENCE_DOT` did not exist). T4 (non-presence guard) passed before and after, as planned.
After the fix all pass.

### Checks
- `pnpm format:check` — exit 0, all files correct format
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — `2291 files, no violations`
- `pnpm test` — `Test Files 901 passed | 1 skipped (902)`, `Tests 9395 passed | 7 skipped (9402)`
- `pnpm build` — not run (not requested in this attempt).

### Out-of-plan files
None.

### Follow-ups
None.

### Scope self-check
Only plan files changed; no new hex; away ring and "Away" cue untouched; no `aria-hidden` added; not committed (as instructed).

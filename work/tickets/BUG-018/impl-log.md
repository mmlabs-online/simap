# Implementation log — BUG-018

## Attempt 1

### Regression test (first)
`always mode: only a present seat gets an always-visible tag (BUG-018)` was written before the fix and run on HEAD (BUG-015 included): `pnpm vitest run src/ui/roomlayout/SeatOverlay.test.tsx -t "only a present seat"` failed with `AssertionError: expected [ …(2) ] to have a length of 1 but got 2`. It passes after the fix.

### Files touched
- `src/ui/roomlayout/SeatOverlay.tsx` — fix: tags only for `presence === "present"`; NameTag simplified; away ring + Away word in the hover/focus tag.
- `src/ui/roomlayout/SeatOverlay.test.tsx` — new tests, updated away/unknown tests.
- `docs/spec-v1.md` — LAY-06 and PRE-06 lines (spec conflict decided by Ming).
- `work/decisions.md` — row D149.

### Tests added / changed
- SeatOverlay.test.tsx: new "only a present seat gets an always-visible tag", new "away seat's hover/focus tag carries the ring and the Away word"; updated "one visible tag per present seat", "present tag has the filled dot ...", "before the first presence answer ...", "desk-only away ...", "crowded room at zoom 0.1" (present); replaced the three desk/chair/Standard away width tests with "desk-only, chair-only and Standard away seats draw no visible tag".

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck, check:layers: pass
- test: Test Files 1 failed | 608 passed; Tests 2 failed | 6278 passed | 7 skipped. The 2 failures are the known scripts/ci-workflows.test.ts D84 runner tests (release.yml, #305), failing on main, untouched.
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Spec OQ-84/85 text (`docs/spec-v1.md` ~:1852-1857) still mentions grey name tags; left as history per plan.

### Scope self-check
- Could the diff be smaller? No.

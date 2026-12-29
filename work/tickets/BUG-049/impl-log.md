## Attempt 1 — 2026-12-29

SIM-304 (merged after the plan) did not touch `seated-cover.ts` or `placement.ts`: the code was as the plan describes.

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/seated-cover.ts` | The fix in `placeSitters`: sitters back row first; a sitter's key is raised to overlapping moved things on its row or behind |
| `src/lib/sprites/placement.test.ts` | Regression test |
| `work/tickets/BUG-049/screenshots/{before,after}.png` | UI PR rule (repro room, temporary dev page, `deviceScaleFactor: 2`; both looked at) |

### Tests added / changed
- `src/lib/sprites/placement.test.ts` › `BUG-049: a screen moved for the row behind does not cover the sitter on its own row` (added; no existing test changed)
- Failed before the fix: `AssertionError: expected 17 to be greater than 22` (first op of sitter `a` against `screen.projector`). Passes after. The idle-on mask lines of the plan are kept.

### Comparison before / after (temporary script, removed)
4 processes, fixed seeds, about 37 s each. Both `buildDrawList`s, painted per pixel from the atlas when the op lists differ; idle-mode masks compared in about one room in ten.

| Profile | Rooms | Op order differs | Visibly differs |
|---|---|---|---|
| sparse | 39,000 | 1 | 0 |
| dense | 18,200 | 0 | 0 |
| rows | 23,400 | 2 | 2 |
| big | 13,000 | 0 | 0 |
| screen | 234,000 | 1,084 | 335 |
| all | 327,600 | 1,087 | 337 |

- Masks differ: 0 rooms.
- The repro room, injected in every process, was reported as a `fix` (202 px), so the harness sees the bug.
- 336 rooms: every changed pixel is `fix` (a furniture or wall thing that covered a seated person on its row or in front of it, now under the person).
- 1 room (`screen` profile: two seats, `screen.projector`, `decor.tet.caudoi` rot 270 on the chair tile of `s1`) had `fix` pixels plus 41 px classed `other`. Looked at the rendered picture: the person, before hidden by the câu đối, is now in front of it. All 41 px are the translucent `avatar.shadow` (alpha 78) of that same person, now painted over the câu đối; the top opaque op is unchanged, which is why the script did not class them `fix`. Judged part of the fix. No person or device is newly hidden.
- Unexplained: 0.

### Checks (actual output summary)
- typecheck: exit 0; check:layers: "3047 files, no violations"
- format:check: "All matched files use the correct format."
- test: 1200 files passed, 1 skipped; 13327 tests passed, 7 skipped
- build: exit 0; check:dev-bundle: "no dev-token strings in .next/static"
- `pnpm test src/lib/sprites/placement`: 4 files, 186 tests passed

### Not verified
- `test:db` (not needed, no DB change).
- No real sign-in or production map; the screenshots come from a temporary dev page.
- Custom images are not in the comparison; the 2-million-room exhaustive two-seat run of the BUG-046 review was not repeated.
- The idle overlay animation itself was not looked at (masks and op lists only).

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? no
- Diff size: +25 / -0 lines in code and tests

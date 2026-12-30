## Attempt 1 — 2026-12-29
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, all 3216 files formatted
- `pnpm typecheck && pnpm check:layers` — exit 0; 3047 files, no violations
- `pnpm build` — exit 0; `pnpm check:dev-bundle` — no dev-token strings
- `pnpm test` — exit 0; 1200 files passed, 1 skipped; 13327 tests passed, 7 skipped (matches impl-log)
- `pnpm vitest run src/lib/sprites/placement` — 4 files, 186 tests passed
- `test:db` — not run (no DB change)

### Acceptance criteria
- [x] Regression test fails before, passes after — evidence: `placement.test.ts` › `BUG-049: a screen moved for the row behind does not cover the sitter on its own row`. With `origin/main`'s `seated-cover.ts` it fails (`expected 17 to be greater than 22`). It also fails with only the sort removed or only the key raise removed, so both lines are needed.
- [x] The person on the screen's row is in front, the person behind is still covered — evidence: the same test (static order and idle masks); both screenshots viewed (before: only hands and feet of the right-hand person; after: the whole person; the left-hand person is the same).
- [x] Existing `placement*` tests pass unchanged — evidence: `placement.test.ts` is +20 / -0, no snapshot changed, 186 passed.
- [x] No other visible change in generated rooms — evidence: own comparison below. One class impl-log did not meet; judged part of the fix.

### Own comparison with `origin/main` (temporary scripts, removed)
4 processes, about 52 s per run, new seeds, the ticket's layout injected and reported as a fix in every process. About 600,000 rooms that pass `checkLayoutRules`: small rooms with a projector or window, dense rows, 16 x 14 rooms with `scene.tet`, `scene.tet.bench`, `table.xidach.large` or `machine.tug`, random changes (add, remove, move) of rooms whose draw order already differed, and packed chair-only clusters; static pets in about half of the rooms of the last three runs; idle masks in about one room in eight. Every changed pixel was traced to the pairs of ops that swapped.

- Idle masks: no difference in any room.
- No two people changed order: none on one row, none in a chain of three or more. No visibly differing room in the last two runs had two people of one row overlapping.
- No person, furniture item, wall or static pet in front of a sitter went under that sitter.
- Projector, window, sofa, public chair, plant, Tết and Christmas items and the four newer items: the changes are a covered person now in front of a thing on their row or behind.
- Two stacked projectors showed up as "thing over thing". The two ops are identical (an artefact of the script, removed in the later runs).
- A `window.double` now over a static pet behind it (2 rooms, 40 px): correct, the window is in front.
- A public chair and a desk edge on one row swap (2 rooms, 14 px): a tie.

**One class to know about**: a sitter is now painted over the chair or desk of **another seat on the same row or a nearer row** (up to about 500 px; about 27 rooms, all from the packed chair-only profiles; none seen in the other profiles). Pictures viewed: on `origin/main` that chair or desk hides most of the sitter, and the fix shows them.
- This is the rule stated in `seated-cover.ts` (the desks, chairs and devices of seats never cover a sitter), not a row-order change.
- The code before BUG-046 draws these pairs the same way as the fix: checked on the 17 kept examples (the largest of each class per process), all 17.
- So it restores what BUG-046 changed by accident. Not a blocker. impl-log's "every changed pixel is `fix`" holds for its own profiles; the PR body should name this class.

### The câu đối case
Accepted. The 41 px are the person's own shadow, which moves with the person. A plain room with one seat and `decor.tet.caudoi.w` on its chair tile (no draw order moved) already paints `avatar.shadow` over the câu đối, so the fixed room now matches it.

### Screenshots
`screenshots/before.png` and `after.png` viewed. They show the reported layout and the fix.

### Issues
None.

### Scope
`seated-cover.ts` (+5), `placement.test.ts` (+20), impl-log, screenshots, ticket state. No High path, no out-of-plan file.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None.

### Nits (do not block)
- None.

### Follow-ups (out of scope)
- None new.

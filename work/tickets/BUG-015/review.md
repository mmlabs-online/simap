## Attempt 1 — 2026-12-06
Verdict: REWORK

### Checks (run by reviewer)
Run on `520f3bdb` (diff base `fe425c92`).
- `pnpm format:check` — exit 0, all files formatted.
- `pnpm typecheck && pnpm check:layers` — exit 0; check-layers: 1544 files, no violations.
- `pnpm test` — Test Files 1 failed | 606 passed | 1 skipped; Tests 1 failed | 6098 passed | 7 skipped. The failure is
  `src/server/identity/verify.test.ts › happy path` (`exp` 1796538599 vs 1796538598, a one-second boundary flake). This
  ticket does not touch that file. Re-ran it 3 times: 30/30 passed each time. Ticket files (`src/lib/sprites`,
  `SeatOverlay.test.tsx`): 35 files, 493 tests passed.
- `pnpm build` — exit 0.
- `pnpm test:db` — CI only, no DB surface in this diff.

### Regression evidence (bug ticket)
I re-ran the committed `tag-layout.test.ts` (from `520f3bdb`) against the pre-fix `tag-layout.ts` (from `fe425c92`), in
a scratch copy. Result: both `BUG-015 regression` cases fail (1x and 0.75x), along with 5 other cases that use the new
contract.
- **The fixture does reproduce the nameless dots.** A probe of the old `layoutTags` with exactly this fixture (desk
  rects, long names, area 384×320) gives **5 dots at 1x** (`r2s3, r3s2, r3s3, r3s5, r3s6`) and **6 dots at 0.75x**.
- **The committed test does not show it.** The `width >= TAG_MIN` check is never reached on the old code. The loop
  checks seat 0 first, and seat 0 already fails the above-the-head check (old tag top 66, head `ay` 24). That is why
  impl-log only names the above-the-head failure.
- I added a dot check before the loop (scratch only):
  `expect(tags.filter(t => t.width < TAG_MIN).map(t => t.id)).toEqual([])`. On the old code it fails with
  `expected [ Array(5) ] to deeply equal []` (1x) and `Array(6)` (0.75x).

So the "name only on hover" symptom is reproduced and the regression requirement is met. Issue 2 makes the committed
test show it directly.

### Acceptance criteria
- [x] The regression test fails on `main` before the fix and passes after. Evidence: my run above. Both the dot
  symptom and the placement symptom fail on the old code; all pass on `520f3bdb`.
- [ ] The expected behaviour holds at 1.0x and at the fit zoom: every seat has a name tag that **stays readable** when
  seats are adjacent, placed above the head. The above-the-head part and the no-dot part pass
  (`tag-layout.test.ts › BUG-015 regression` at 1x and 0.75x,
  `SeatOverlay.test.tsx › crowded room at zoom 0.1 … no dot`, `› tag anchor follows zoom … at 0.5, 1 and 3`,
  `placement.test.ts › seats carry spotX … headY`). The "stays readable" part FAILED, see Issue 1.
- [x] All checks pass. The only red test is the unrelated timing flake; it passes on re-run.
- Plan AC 6 (away look, away cue, open tags, edge clamp): kept. The existing SeatOverlay presence tests are green;
  `tags are clamped inside the area …` and `tags never cover an obstacle` pass.
- Ming verification after merge (from plan.md, carried to the PR): a visual check on `/` and `/checkin` at 1.0x and the
  fit zoom; tags drawn over the row above; bubble (D92) collision with the new tag position.

### Plan deviations (impl-log)
- `TAG_SHORT = 64` instead of 76. Acceptable on its own: the plan marks it "tunable later without a plan change". But
  together with `crowded` it decides the width of almost every tag, see Issue 1.
- Extra shift candidates `ax - 8` / `ax - w + 8`. Acceptable: they stay within the approach and keep the anchor inside
  the tag.
- The `crowded` rule (truncate first). Not acceptable as written, see Issue 1.

### Issues
#### Issue 1 — 🔴 blocker — the `crowded` rule truncates every adjacent seat's name, even when there is room for full names (unapproved plan change)
- **Where**: `src/lib/sprites/tag-layout.ts:91-95`, where `crowded` is computed and puts the `short` width first in
  `tries`.
- **Expected**: plan.md Approach step 3, approved by Ming, tries in this order: full width in rows 0–1, then short width
  in rows 0–1, then row 2 at full width, then row 2 at short width. Spec PRE-06 / D80 says tags "stay readable when
  seats are adjacent", and the ticket scope says truncate **or stack**. A seat should only get a truncated tag when no
  full-width slot is free.
- **Actual**: `crowded` is true whenever another anchor in the same row is within `(full + short) / 2` px. For any
  name of 9 or more characters that is 112 px or more, so any desk next to another one counts as crowded. Every such
  tag is then truncated to 64 px, which leaves about 30 px of text, about 4 glyphs (e.g. "Ngu…"). That is not enough
  to tell people apart; "Nguyễn" alone is shared by a large share of members.
  I probed `520f3bdb` (scratch):
  - Two seats 64 px apart in an empty 640×480 area, name "Nguyễn Văn An": both tags are 64 px with
    `truncated: true`, although stacking two 125 px tags fits.
  - The ticket's 6×4 grid: all 24 tags are 64 px wide. The pre-fix code gave 19 of 24 full-width tags (and 5 dots).

  So the fix trades nameless dots for names you still can't read without hovering, which is Ming's complaint. This
  order was never approved. impl-log justifies it only with the 6×4 fixture, whose top row has no room above it
  (heads at y = 24).
- **Fix instruction**:
  1. Remove `crowded`. Use the plan's `tries` order: `[0,full] [1,full] [0,short] [1,short] [2,full] [2,short]`.
  2. To stop greedy full-width tags from pushing later seats into overlap, reserve the minimum slot of every seat not
     placed yet. That slot is the row-0 rect centred on its anchor at `min(tagWidth(text).width, TAG_SHORT)` width,
     i.e. `rect(o.ax - w/2, o.ay - GAP - TAG_H, w)`.
  3. Pick the first candidate that overlaps no placed tag, no obstacle and no reserved slot. If there is none, take
     the first candidate that overlaps no placed tag and no obstacle. If there is still none, keep the existing forced
     least-overlap fallback.
  4. I prototyped steps 1–3 in a scratch copy. The committed `BUG-015 regression` cases still pass at 1x and 0.75x,
     including no overlap at 1x. The 64 px pair gets two full 125 px tags. The 6×4 grid gets 6 full-width tags
     instead of 0. Another approach is fine if it meets the tests in steps 5–6.
  5. Add `tag-layout.test.ts › two seats 64 px apart with free room above both get full-width, untruncated tags, no
     overlap, above their anchors`.
  6. Update `impossible density still gives a truncated text tag for every seat`: the first seat may now keep its
     full width, because it has a free slot. Assert what the plan stated: every tag has text and is inside the area,
     every forced tag has `width === min(full, TAG_SHORT)`, and the result is deterministic.
  7. Update impl-log's Deviations.

#### Issue 2 — 🟡 should-fix — the regression test hides the dot symptom on the old code
- **Where**: `src/lib/sprites/tag-layout.test.ts`, `BUG-015 regression`. `expect(t.width).toBeGreaterThanOrEqual(TAG_MIN)`
  sits inside the per-tag `forEach`.
- **Expected**: the red run on the old code names the reported symptom: some seats get no name (a dot).
- **Actual**: the above-the-head check fails first on seat 0, so the width check never runs on the old code.
- **Fix instruction**: right after `expect(tags).toHaveLength(24);`, add
  `expect(tags.filter((t) => t.width < TAG_MIN).map((t) => t.id)).toEqual([]);`. Re-run the file against
  `git show fe425c92:src/lib/sprites/tag-layout.ts` and record in impl-log that it now fails with the dot ids (5 at 1x,
  6 at 0.75x).

#### Issue 3 — 🟡 should-fix — the D146 row has no "Why" cell
- **Where**: `work/decisions.md:153`.
- **Expected**: 4 cells (`ID | Date | Decision | Why`), like the other rows (e.g. D80 has `Ming 2026-11-26: "luôn hiện"`).
- **Actual**: 3 cells. The source is missing.
- **Fix instruction**: add a last cell, e.g. `Ming 2026-12-06: "tên sẽ hiện trên đầu nhân vật"; plan approved
  ("duyệt plan BUG-015")`.

### Scope
- Every changed file is in the plan's file list (`work/backlog.md` and `ticket.md` only carry state changes).
- No High path is touched.

### Rules (CLAUDE.md)
No violations found.
- R1: `tag-layout.ts` and `placement.ts` are pure lib code; `SeatOverlay.tsx` imports only `@/lib/...`;
  `check:layers` is clean.
- R2/R3/R6/R7: nothing in this diff touches them.
- R4: Issue 1 is a plan deviation that changes behaviour.
- R5: new logic has tests.

### Blockers from review agents
None.

### Nits (do not block)
- `placement.test.ts › seats carry spotX …`: `Math.abs(seat.spotX - (tileX * TILE + TILE / 2)) <= 2 * TILE` is loose.
  An exact expected spot tile per shape would pin the desk-only standing tile (D107) better.
- `tag-layout.test.ts` regression: `t.top + TAG_H === 0 ||` can never be true (`top >= 0`); drop it.
- `placement.ts:566`: `seatBoxes.find` inside the seat loop is O(n²). Fine at room sizes; a `Map` would be clearer.

### Follow-ups (out of scope)
- `src/server/identity/verify.test.ts › happy path` flakes when the second rolls over between signing and the expected
  `exp`. Pin the clock or compare with a tolerance.
- Bubble (D92) still uses the desk-box anchor and may collide with the new tag position (Ming verification).

## Attempt 2 — 2026-12-06
Verdict: PASS

### Checks (run by reviewer)
Run on `f7f0fe02` (rework commit `b9dc73a9`; diff base `fe425c92`). Working tree clean.
- `pnpm format:check` — exit 0, all matched files use the correct format.
- `pnpm typecheck && pnpm check:layers` — exit 0; check-layers: 1544 files, no violations.
- `pnpm test` — exit 0; Test Files 607 passed | 1 skipped; Tests 6100 passed | 7 skipped. This matches impl-log. The
  `verify.test.ts` timing flake did not occur this run.
- `pnpm build` — exit 0.
- `pnpm test:db` — CI only; no DB surface in this diff.

### Attempt 1 issues
- **Issue 1 (🔴 `crowded` truncate-first): fixed.** `src/lib/sprites/tag-layout.ts:81-116`. `crowded` is gone. `tries`
  is now the plan order `[0,full] [1,full] [0,short] [1,short] [2,full] [2,short]`. A row-0 minimum slot at
  `min(full, TAG_SHORT)` width is reserved for every seat not placed yet (`slots`, `reserved = slots.slice(i + 1)`).
  Each tag takes the first of: a candidate free of placed tags and reserved slots, else a candidate free of placed
  tags, else the forced least-overlap `short` candidate. Obstacles are still pre-seeded in `taken`, so "free of
  obstacles" still holds. I probed the committed code in a scratch copy (deleted afterwards):
  - Two seats 64 px apart, 640×480, "Nguyễn Văn An": both tags are 125 px (the full width), `truncated: false`, side by
    side at the same row (left 153 and 298, top 216 = `ay - GAP - TAG_H`), no overlap, anchor inside each tag.
  - Ticket 6×4 grid at 1x: 6 tags at `TAG_MAX` (160, the full width for these 23-char names; it is truncated only
    because the name is longer than `TAG_MAX`), 18 at 64. 0 overlaps, 24/24 above the head, 24/24 anchors inside the
    tag. Attempt 1 gave 0 full-width tags; this matches my attempt-1 prototype. 0.75x: same widths; 17 overlaps, which
    the area forces (6 seats × 64 px minimum = 384 px in a 288 px row). No dots.
  - Six-seat rows at 64 px and 32 px pitch with free room above: 6/6 full-width tags, no overlap. 6×4 grid of
    realistic names (7–13 chars) with free room above: 24/24 full width, no overlap.
  The new test `two seats 64 px apart with free room above both get full-width, untruncated tags, no overlap, above
  their anchors` (`tag-layout.test.ts:90`) pins the pair case. `impossible density …` (`:128`) asserts that every tag
  has text and is inside the area, that every forced tag is `TAG_SHORT`, and that the result is deterministic.
- **Issue 2 (🟡 dot check hidden): fixed.** `tag-layout.test.ts:195` checks the dot ids right after
  `toHaveLength(24)`. I re-ran the committed test file against `git show fe425c92:src/lib/sprites/tag-layout.ts` in a
  scratch copy. Both `BUG-015 regression` cases fail on that line: `expected [ Array(5) ] to deeply equal []` (1x) and
  `expected [ Array(6) ] to deeply equal []` (0.75x). So the red run now names the reported symptom. The dead
  `t.top + TAG_H === 0 ||` term was dropped too (attempt-1 nit).
- **Issue 3 (🟡 D146 Why cell): fixed.** `work/decisions.md:153` now has 4 cells, with Why =
  `Ming 2026-12-06: "tên sẽ hiện trên đầu nhân vật"; plan approved ("duyệt plan BUG-015").`

### Acceptance criteria
- [x] The regression test fails on `main` before the fix and passes after. Evidence: my red run above (dots: 5 at 1x,
  6 at 0.75x), and the file is green in the full `pnpm test` run.
- [x] At 1.0x and at the fit zoom every seat has a name tag above the head, never a dot, and it stays readable when
  seats are adjacent. Evidence: `tag-layout.test.ts › BUG-015 regression` (1x, 0.75x), `› two seats 64 px apart …`,
  `SeatOverlay.test.tsx › crowded room at zoom 0.1 … no dot`, `› tag anchor follows zoom … at 0.5, 1 and 3`,
  `placement.test.ts › seats carry spotX … headY`, plus the probes above. Tags are truncated only when no full-width
  slot is free.
- [x] All checks pass (above).
- Plan AC 6 (away look, away cue, open tags, edge clamp): unchanged since attempt 1. SeatOverlay presence tests,
  `tags are clamped inside the area …` and `tags never cover an obstacle` are green.
- Ming verification after merge (from plan.md, carried to the PR): a visual check on `/` and `/checkin` at 1.0x and the
  fit zoom; tags drawn over the row above; bubble (D92) collision with the new tag position.

### Plan deviations (impl-log Attempt 2)
- `TAG_SHORT = 64` (plan 76, marked tunable) and the extra `ax - 8` / `ax - w + 8` shifts: acceptable, as in attempt 1.
- Reserved slots: an addition this review asked for. It keeps the plan's try order and only breaks ties between
  candidates, so no plan approval is needed.

### Issues
None.

### Scope
- The rework touches only `tag-layout.ts`, `tag-layout.test.ts`, `decisions.md` and the work files. All are in the
  plan's file list or carry state. No High path is touched.

### Rules (CLAUDE.md)
No violations found. R1: `tag-layout.ts` is pure lib code (type-only import from `./placement`), and `check:layers`
is clean. R2/R3/R6/R7 are not touched. R4: within the plan. R5: green checks, and the new logic has tests.

### Blockers from review agents
None.

### Nits (do not block)
- `impossible density …` widened its area from `4 * 32` to `8 * 32` so a full tag fits for the first seat. The old
  128 px case, where even the first tag cannot fit at full width, is no longer covered. A second `it` at `4 * 32`
  asserting all four tags are `TAG_SHORT` would keep it.
- Attempt-1 nits still open: the loose `spotX` tolerance in `placement.test.ts` and the O(n²) `seatBoxes.find` in
  `placement.ts:566`.
- The 0.75x regression case does not assert no-overlap. The fixture cannot avoid overlap at that zoom, so this is
  expected. A comment saying so would help the next reader.

### Follow-ups (out of scope)
- `src/server/identity/verify.test.ts › happy path` one-second `exp` flake (from attempt 1).
- Bubble (D92) still anchors to the desk box and may collide with the new tag position (Ming verification).

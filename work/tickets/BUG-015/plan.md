Status: READY

# Plan — BUG-015: Check-in map does not always show members' names (nameless dot fallback); tags sit by the desk, not above the character's head

## Scope summary
- Spec `docs/spec-v1.md` PRE-06 (line 1204): "Name tags are **always visible** in the presence view (D80 amends D50
  for this view only) and stay readable when seats are adjacent (no overlap: offset, stack or truncate, with the full
  name on hover/focus)."
- `work/decisions.md` D80: "In the presence view, name tags are always visible and must stay readable when seats are
  adjacent. Amends D50 (hover/focus only) for the presence view only; other map views keep D50."
- PRE-06 (line 1187-1191): away = "empty chair and a grey name tag"; desk-only seat (D107) "the character stands on the
  reserved standing spot … away = no character, grey name tag and an 'away' icon or text". Kept as today.
- **New placement rule (Ming, 2026-12-06, recorded here next to D80 as the ticket asks):** "the name should show above
  the character's head" ("tên sẽ hiện trên đầu nhân vật"). D80 amendment: in the presence view each name tag is
  anchored above its character's head (the seat's spot: chair tile, or the standing tile of a desk-only seat, D107),
  centred on it; overlaps are then resolved by a sideways shift, stacking upward, and truncation (full name on
  hover/focus). A tag never degrades to a name-less dot. Last resort in an impossibly dense layout: a truncated tag at
  the least-overlapping candidate (text stays visible).
- Ticket scope: every occupied seat shows a readable tag at all times; anchor above the head; keep away/neutral looks,
  the away cue and open desk tags (D77). Out of scope: non-presence views (D50) and bubble placement (D92).

### Root cause (confirmed, file:line)
- `src/lib/sprites/tag-layout.ts:73-88`: `find()` candidates are relative to the seat rect (`s.top - TAG_H - GAP` /
  `s.top + s.h + GAP`, up to two rows further out, above **or below**). `:98-103`: no free slot → `kind: "dot"` with no
  text (10 px marker).
- `src/ui/roomlayout/SeatOverlay.tsx:221-229`: `layoutTags` gets `rect(s)` = the desk footprint
  (`SeatBox` x/y/w/h = `parts.box`, built at `src/lib/sprites/placement.ts:508-521`). `SeatBox`
  (`placement.ts:47-56`) carries no character position, although `SeatItem.chairX/chairY` (`placement.ts:139-140`,
  set from `parts.spot` at `:452-453`) has it.
- `SeatOverlay.tsx:49-73` renders the dot; `:249-250` sets `hoverPos = null` for a dot, so the name is hover/focus-only.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Regression test reproduces the bug: fails on `main` before the fix, passes after | `tag-layout.test.ts › BUG-015 regression: 6x4 grid of adjacent 2-tile desks at 1.0x gives every seat a text tag above its character`. impl-log records the red run on the pre-fix code (test file applied to the `main` version of `tag-layout.ts`) and the green run after. |
| 2 | Every occupied seat in the presence view has a visible tag with text at all times; no name-less dot | Test 1 and `layoutTags › impossible density still gives a truncated text tag for every seat`; `SeatOverlay.test.tsx › always mode: crowded room at zoom 0.1 renders a text tag per occupied seat and no dot` (no `height === width` dot span, every named seat's name present in a visible tag). `grep -n '"dot"' src/lib/sprites/tag-layout.ts src/ui/roomlayout/SeatOverlay.tsx` returns only the presence marker `data-marker="dot"`. |
| 3 | Tag sits above the character's head, centred, then overlaps are resolved | `layoutTags › a lone seat's tag is centred on the anchor with its bottom at ay - GAP`; Test 1 asserts for every tag `top + TAG_H <= ay - GAP` (or `top === 0` when clamped at the top edge) and `left <= ax <= left + width`. `placement.test.ts › seats carry spotX (spot centre) and headY (top of the character's art)`. |
| 4 | Crowded tags truncate or stack but keep a visible name; full name on hover/focus | `layoutTags › crowded tags shrink to TAG_SHORT with truncated=true before stacking further`; existing `SeatOverlay.test.tsx › always mode: the hover and focus tag holds the code and the full name without truncate` stays green. |
| 5 | Holds at 1.0x and at the fit zoom below 1.0x (D91) | Test 1 has a `z = 0.75` variant (inputs scaled by z): every seat a text tag, inside the area, above-anchor rule holds. `SeatOverlay.test.tsx › always mode: tag anchor follows zoom (screenEdge of spotX/headY) at 0.5, 1 and 3`. |
| 6 | Away/neutral looks, away cue and open tags (D77) unchanged; tags stay inside the map (edge cut-off) | Existing SeatOverlay presence tests (away ring, grey style, `data-away-cue`, open tag centring, widths via `tagWidth`) stay green, with the one updated test in Tests to write; `layoutTags › tags are clamped inside the area at the left and right edges`; `layoutTags › tags never cover an obstacle (open-tag rects)`. |
| 7 | All checks pass | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. |

## Ming verification after merge
- Visual check on Home (`/`) and `/checkin` in a room with rows of adjacent desks, at 1.0x and at the fit zoom: every
  checked-in or away member shows a name tag above their character's head, none only on hover; crowded tags truncate
  and show the full name on hover/focus. Check that tags covering the desk/characters of the row above look acceptable,
  and whether a chat bubble (D92, still anchored to the desk box) collides with the new tag position.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/tag-layout.ts` | `TagSeat` becomes `{ id; ax; ay; text }` (anchor in overlay px). New `TAG_SHORT = 76` (truncated width). Rewrite `find`/`layoutTags` (candidates centred above the anchor, see Approach); remove `DOT`, `kind` and the dot fallback; forced least-overlap last resort. `openTagRect` takes its own `{ left; top; w; h }` box type (no longer `Pick<TagSeat, …>`). Update the doc comments. | Root cause (`:73-103`). | No |
| `src/lib/sprites/tag-layout.test.ts` | Add the regression test and new cases; rewrite the dot-based cases (`:22-27` `rectOf`, `:79-91`, `:103-139`) to the new contract; `seat()` helper builds `ax/ay`. | AC 1-6, R5. | No |
| `src/lib/sprites/placement.ts` | `SeatBox` (`:47-56`) gains required `spotX: number` (spot tile centre, room px) and `headY: number` (top of the character's rest-pose art, room px). Set `spotX = parts.spot.x * TILE + TILE / 2`, `headY = parts.spot.y * TILE` (default) in `seatBoxes.push` (`:508-521`); in the seated loop (`:548-563`) compute the rest-pose `charOps` for every seat with `avatarSeed !== null` **before** the `presence === "away"` skip, and set that seat box's `headY = min(op.y)` when `charOps` is non-empty. | Tag input must be the character, not the desk (ticket Technical notes). | No |
| `src/lib/sprites/placement.test.ts` | Add tests for `spotX`/`headY` (Standard, desk-only standing, chair-only, away seat). | AC 3, R5. | No |
| `src/ui/roomlayout/SeatOverlay.tsx` | Map each named seat to `{ id, ax: screenEdge(s.spotX, bounds.x, zoom), ay: screenEdge(s.headY, bounds.y, zoom), text }` (import `screenEdge` from `@/lib/sprites/zoom`) at `:221-229`. Remove the dot branch of `NameTag` (`:49-73`, incl. the away crescent SVG) and simplify `hoverPos` (`:249-250`) to `at ? {…} : null`. Away cue text and looks unchanged. | Root cause (`:221-229`, `:49-73`, `:249-250`). | No |
| `src/ui/roomlayout/SeatOverlay.test.tsx` | Update `desk-only away tag shows the Away text, and the away glyph as a dot; …` (`:393-407`) to the no-dot contract; add the crowded-room and anchor-follows-zoom tests. | AC 2, 5, 6. | No |
| `work/decisions.md` | Add one row (next free D number, after D145 or after any row BUG-014 adds) recording the D80 amendment quoted in Scope summary. | Ticket Technical notes ("record it next to D80"). | No |

No other files. No High path is touched (checked against `.claude/loop.config.md` → High paths).

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/sprites/tag-layout.test.ts › BUG-015 regression: 6x4 grid of adjacent 2-tile desks at 1.0x gives every seat a text tag above its character` | AC 1-3, 5. **Written first, red on the pre-fix code.** Geometry from the ticket probe: area `{ w: 6*64*z, h: 5*64*z }`; seat (c, r) desk rect `left = c*64*z, top = (32 + r*64)*z, w = 64*z, h = 32*z`; anchor `ax = (c*64 + 32)*z`, `ay = (24 + r*64)*z` (head just above the desk's back edge); names `Nguyễn Thị Ánh Dương ${r}${c}` (long, capped at `TAG_MAX`). The fixture objects carry **both** the desk rect fields and `ax/ay`, so the same file runs against the old `layoutTags` (which reads `left/top/w/h`) and reproduces the dots there. Assertions (no reference to `kind`): 24 results; every `width >= TAG_MIN` (a dot is 10 px wide, so this fails on `main`); every tag inside the area; every tag `top + TAG_H <= ay - GAP` or `top === 0`; `left <= ax <= left + width`; at z = 1 no two tags overlap. Variant `z = 0.75` (fit zoom, D91): same assertions except no-overlap. Implementer runs it once against `git show main:src/lib/sprites/tag-layout.ts` (e.g. temporarily restored) and records the failing assertion in impl-log. If those names do not produce a dot on the old code, keep the geometry and lengthen the names until it does, and record that. |
| `tag-layout.test.ts › a lone seat's tag is centred on the anchor with its bottom at ay - GAP` | AC 3. `left === round(ax - width/2)`, `top === ay - GAP - TAG_H`. |
| `tag-layout.test.ts › two adjacent seats at zoom 1 and 4: both placed above their anchors, no overlap` | Replaces `:57-68`. |
| `tag-layout.test.ts › crowded tags shrink to TAG_SHORT with truncated=true before stacking further` | AC 4. A row of seats 64 px apart with long names: some tags have `width === TAG_SHORT` and `truncated === true`; none is placed below its anchor. |
| `tag-layout.test.ts › impossible density still gives a truncated text tag for every seat` | AC 2. Replaces `:103-120` (area one row tall, 4 seats): every result `width === TAG_SHORT` (or full width if shorter), inside the area, deterministic. |
| `tag-layout.test.ts › tags are clamped inside the area at the left and right edges; a top-row tag clamps at y = 0` | AC 6 (edge cut-off from the BUG-014 screenshot). Replaces `:79-91` (the "goes below" expectation is dropped). |
| `tag-layout.test.ts › tags never cover an obstacle (open-tag rects)` | Keep `:93-101`, adapted to anchors. |
| `tag-layout.test.ts › is deterministic and follows the input (reading) order` | Keep `:141-147`, adapted. `openTagRect` test (`:150-161`) unchanged except the helper. Delete `a dot is never covered by a later tag` (`:122-139`): the dot no longer exists. |
| `src/lib/sprites/placement.test.ts › seats carry spotX (spot centre) and headY (top of the character's art)` | AC 3. In `presence per seat shape` (`:880`) using its `draw`/`avatarOps` helpers: Standard seat `spotX === chairX*TILE + TILE/2` (chair tile known from the fixture) and `headY === Math.min(...avatarOps(list).map(o => o.y))`; desk-only (`DESK`) uses the standing tile; chair-only (`CHAIR`) the chair tile; with `presence: { s1: "away" }` there are no avatar ops but `headY` equals the present value; a seat with `avatarSeed: null` has `headY === spot tile top`. |
| `src/ui/roomlayout/SeatOverlay.test.tsx › always mode: crowded room at zoom 0.1 renders a text tag per occupied seat and no dot` | AC 2. Uses the `one(..., crowd = 8)` helper (`:347-391`): every named seat's visible tag contains the name text; no visible tag span has `height` equal to its `width`; the desk-only away seat shows `data-away-cue` once; no `data-marker="away"`. |
| `SeatOverlay.test.tsx › desk-only away tag shows the Away text; present has no cue` (update of `:393-407`) | AC 6. Drops the dot/away-glyph expectations (`:403-406`). |
| `SeatOverlay.test.tsx › always mode: tag anchor follows zoom (screenEdge of spotX/headY) at 0.5, 1 and 3` | AC 5. Single seat: the visible tag's `left + width/2` is within 1 px of `screenEdge(seat.spotX, bounds.x, z)` and `top + TAG_H === screenEdge(seat.headY, bounds.y, z) - GAP` (unless clamped at 0). |

## Approach
1. **Regression test first** (`tag-layout.test.ts`, first row above). Confirm red on the pre-fix `tag-layout.ts`; record in impl-log.
2. **placement.ts**: add `spotX`/`headY` to `SeatBox`; set defaults in `seatBoxes.push` (`:508-521`); keep a
   `Map<string, SeatBox>` (or look up by id) so the seated loop (`:548-563`) can set `headY` from the rest-pose
   `charOps`. Restructure only the guard at `:551`: `if (view.avatarSeed === null) continue;` → compute `look`,
   `charOps`, set `headY` → `if (presence === "away") continue;` → the rest unchanged. Away seats draw nothing as
   before (their ops are discarded). No hardcoded sprite heights: `headY` comes from the actual frame ops (covers
   sit vs stand and headwear; consult open question answered).
3. **tag-layout.ts** `layoutTags({ seats, area, obstacles })`, per seat in input (reading) order:
   - `full = tagWidth(text)`, `short = min(full.width, TAG_SHORT)`; `base = ay - GAP - TAG_H`; `step = TAG_H + GAP`.
   - Candidate x for width `w`: `[ax - w/2, ax - TAG_H, ax - w + TAG_H]` (centred, then shifted so the anchor stays
     inside the tag near one end). y for row `k`: `base - k*step`. `rect()` keeps the existing clamp to the area.
   - Order: rows 0-1 at full width → rows 0-1 at `short` → row 2 at full → row 2 at `short`. First rect that hits no
     placed tag and no obstacle wins. `truncated = full.truncated || w < full.width`.
   - None free → forced: among the `short` candidates (rows 0-2), take the one with the smallest summed intersection
     area with `taken` (ties: first in order), `truncated = short < full.width || full.truncated`.
   - Never below the anchor; top-row anchors simply clamp to `y = 0`.
   - `PlacedTag = { id; left; top; width; truncated }`.
4. **SeatOverlay.tsx**: feed anchors via `screenEdge` (same rounding as `screenRect`, so 1.0x and fit zoom scale
   alike); remove the dot render branch and simplify `hoverPos`. The `text` (name plus away cue) is unchanged, so
   `tagWidth` widths in existing tests hold.
5. Update/extend tests as listed; add the decisions row; run all checks.

Rules: R1 (`tag-layout.ts`, `placement.ts` are `src/lib` pure; `SeatOverlay.tsx` is ui and imports lib via `@/`;
`pnpm check:layers`). R4 (bubble placement D92 and non-presence views untouched). R5 (logic covered by unit tests,
checks green). No R2/R3/R6/R7 surface. UI copy unchanged (D36).

## Specialist input used
- frontend-developer 1 (add the spot to `SeatBox`): adopted as `spotX`/`headY`; `headY` from actual char ops instead
  of art constants (no constant exists; ops are exact per pose).
- frontend-developer 2/ux 3 (anchor `ax/ay`, centred above, shift, stack upward): adopted. ux's "shifted position
  below" as a late fallback: rejected (contradicts "above the head"); top row clamps at y = 0 instead.
- frontend-developer 3/ux 3 (remove the dot; forced placement with text as last resort): adopted, `kind`/`DOT` removed.
- frontend-developer 4 (process in reading order): adopted (unchanged order).
- frontend-developer 5/ux 4 (SeatOverlay mapping, `hoverPos`, away cue, open tags as obstacles, edge clamp): adopted.
- frontend-developer 6/ux 5 (tests incl. fit zoom, edge clamp, placement fields): adopted.
- frontend-developer 7/ux 6 (record the rule): recorded in this plan and as a `work/decisions.md` row.
- frontend-developer "IdleSeat x/y reuse": rejected, `idle` is only present when `art.idle` is on.
- ux 7 (bubbles as obstacles): rejected for this ticket (D92 out of scope); flagged for Ming verification.
- ux "keep fields optional": rejected; the only literal `SeatBox` check is `placement.test.ts:806` (`toMatchObject`,
  unaffected), so required fields are safe and avoid fallback code.

## Assumptions
- Head anchor for away seats is where the rest-pose head would be (no character drawn), so the grey tag sits above the
  empty chair/standing spot.
- `TAG_SHORT = 76` px (about 6 characters plus the marker) is the truncated width; the full name is in the hover/focus
  tag (D80). Tunable later without a plan change.
- In an impossibly dense layout (mostly at small fit zooms) the forced last resort may overlap another tag; the name
  stays visible, which the report puts first. If Ming prefers tags stacked further away over overlap, that is a
  follow-up.
- Tags may cover the desk or characters of the row above (rows are 64 px apart at 1.0x, a tag is 22 px). Accepted: the
  name must be visible above the head.
- Bubble (D92) keeps its desk-box anchor (z-30, above tags); any collision is a follow-up.
- **Hotspot with BUG-014** (in progress concurrently on this branch): BUG-014 edits `src/lib/sprites/placement.ts`
  (`DrawOp` union at about `:28-41`, new `tint` op; the seat overlay loop at `:668-671`) and likely
  `placement.test.ts`, plus `overlay.ts` and `src/ui/roomlayout/paint.ts`. BUG-015 edits different hunks of
  `placement.ts` (`SeatBox` `:47-56`, `seatBoxes.push` `:508-521`, seated loop `:548-563`) and appends tests to
  `placement.test.ts`; it does not touch `overlay.ts` or `paint.ts`. The implementer should start from the tree after
  BUG-014's changes (or rebase onto them) and re-check line numbers; textual conflicts should be limited to adjacent
  test additions. Both tickets may add a `work/decisions.md` row: take the next free D number at implement time.

## Blocking questions
None.

## Split proposal
None. Estimate: about 250-350 changed lines, mostly tests.

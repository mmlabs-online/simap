Status: READY

# Plan — BUG-049: A projector screen can hide a person sitting on its own row (idle animation off)

No overlap with SIM-304: nothing here touches `RoomMap.tsx`, `src/lib/sprites/move.ts` or `src/lib/xidach/chairs.ts`.

## Scope summary
- Ticket, *Scope*: "Order sitters back row first, and never give a sitter a lower key than an overlapping moved thing on its row or behind it." *Out of scope*: "Any other draw order change; an editor warning for a projector on a chair's tile."
- `docs/spec-v1.md` PRE-09 *Drawing* (lines 2334-2338): "Characters (own and others', standing, walking or sitting) are drawn depth-sorted with the furniture by their tile row, so a character behind a desk, sofa or wall top is partly hidden by it and one in front covers it".
- `work/decisions.md` D266: "with idle animation off, a projector screen standing on an occupied chair's tile can be painted over that person when a sideways neighbour sits behind it (1 of 76,000 random rooms). It becomes BUG-049."

Root cause, checked by reading the current code: `placeSitters` (`src/lib/sprites/seated-cover.ts:108-127`) walks the sitters in seat order. Seat `a` (chair row 3) gets its key first. Seat `b` (a row behind) then raises the screen's key to after its desk (`:124`), past `a`'s key. `keepOrder`'s chain (`placement.ts:1121`) holds only `standing` and `behindDesk`, so nothing protects `a`.

The prototype in `work/tickets/BUG-046/review.md` (attempt 4, Issue 1) still applies as written: `placeSitters` has the same shape, names and `key = ... - 0.5` line (`:118`). Since then the drawing changes relevant here are new item kinds (scenes with sit and stand spots, the large table's seven parts with `:` ids); none edits the lines the fix touches. **Not run** (the planner has no shell): the implementer confirms the repro fails before changing code.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A regression test reproduces the bug: fails before, passes after | `placement.test.ts` › `BUG-049: a screen moved for the row behind does not cover the sitter on its own row`; run it with `seated-cover.ts` from `HEAD~` (or before the edit): it fails on `a` |
| 2 | In the layout, the person on the screen's row is in front, the person behind is still covered | Same test: `b`'s avatar ops are all before `screen.projector`, `a`'s all after it; after-screenshot |
| 3 | Existing `placement*` tests pass unchanged | `pnpm test src/lib/sprites/placement` (4 files, golden included); `git diff` shows only added lines in `placement.test.ts`, no snapshot change |
| 4 | No other visible change in generated rooms | Temporary comparison (Approach step 4); its summary in `impl-log.md`: rooms per profile, rooms that differ, classes, "unexplained: 0" or each case judged |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/src/lib/sprites/seated-cover.ts` | In `placeSitters`: sort `covered` by chair row; raise a sitter's key to overlapping already-moved things on its row or behind; comment | The fix | no |
| `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/src/lib/sprites/placement.test.ts` | One test in `describe("BUG-046 seated characters behind tall items")` (starts line 2264) | AC 1, 2 | no |
| `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/work/tickets/BUG-049/impl-log.md` | Log and comparison summary | AC 4 | no |
| `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/work/tickets/BUG-049/screenshots/{before,after}.png` | Repro room | CLAUDE.md UI PR rule (area `ui`) | no |

Temporary, never committed (delete, then `git status` must show none):
- `src/lib/sprites/seated-cover.before.tmp.ts`, `src/lib/sprites/placement.before.tmp.ts`, `src/lib/sprites/bug049-compare.tmp.test.ts`
- `src/app/dev/bug049-tmp/page.tsx` (screenshot only)

Committed size: about 45 lines (`seated-cover.ts` about 8, test about 35). Temporary script: about 150 lines.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/sprites/placement.test.ts` › `BUG-049: a screen moved for the row behind does not cover the sitter on its own row` (write first; must fail today) | AC 1, 2 |

Test body, using the helpers already in the block (`seatAt`, `views`, `both`, `avatarsOf`, `indexOfKey`):

```ts
const layout = room({
  w: 6,
  h: 5,
  seats: [seatAt("a", 3, 2), seatAt("b", 1, 2, 90)], // keep this order: it is what triggers the bug
  fixtures: [place("t", "screen.projector", 2, 3, 180)],
});
expect(checkLayoutRules(layout)).toEqual({ ok: true });
const dv = [{ type: "Monitor" }, { type: "PC" }] as SeatDevice[];
const { off, on } = both(layout, {}, { a: dv, b: dv });
const screen = indexOfKey(off, "screen.projector");
expect(avatarsOf(layout, off, "a").first).toBeGreaterThan(screen);
expect(avatarsOf(layout, off, "b").last).toBeLessThan(screen);
const shown = on.ops[indexOfKey(on, "screen.projector")];
expect(on.idle!.find((i) => i.seatId === "a")!.mask).not.toContain(shown);
expect(on.idle!.find((i) => i.seatId === "b")!.mask).toContain(shown);
```

The idle-on lines are expected to pass before and after. If the `b` mask line fails today, report it and drop it rather than widening the fix.

AC 3 and 4 need no new committed test.

## Approach
1. Add the test; run `pnpm test src/lib/sprites/placement.test.ts -t BUG-049`; record the failure.
2. In `placeSitters`:
   - before the main loop: `covered.sort((a, b) => a.seat.chairY - b.seat.chairY);` (a thing on a sitter's row or behind it is then already in place);
   - right after `key = Math.max(first, ...under...) - 0.5;` and before `placed.set` on the sitter's ops:
     ```ts
     const level = others.filter((o) => placed.has(o.op) && o.baseY <= (seat.chairY + 1) * tile);
     key = Math.max(key, ...meeting(level, ops, 0).map((o) => placed.get(o.op)!.key));
     ```
     On equal keys the existing `row` tie-break puts the sitter after the thing.
3. Run Checks from `.claude/loop.config.md` (format, typecheck + layers, test, build). R1: stays in `lib`, pure. R4: nothing else changes. R5: test above.
4. Comparison (temporary; about one minute of wall time per run).
   - `git show HEAD:src/lib/sprites/seated-cover.ts > src/lib/sprites/seated-cover.before.tmp.ts` (`HEAD` before the fix commit; use the base SHA once committed). Copy `placement.ts` to `placement.before.tmp.ts` and point its `./seated-cover` import at the copy.
   - `bug049-compare.tmp.test.ts` calls both `buildDrawList`s with the real manifest. Run as 4 processes, then `wait`: `for k in 0 1 2 3; do SHARD=$k pnpm exec vitest run src/lib/sprites/bug049-compare.tmp.test.ts > <scratchpad>/cmp-$k.log 2>&1 & done; wait`. Give the test a 120 s timeout; fixed seeds (from `SHARD`) and fixed room counts, tuned to end in about 50 s. Use fewer shards if `nproc` is under 4.
   - Paint only rooms whose `JSON.stringify(ops)` differ; most are identical, so the time goes to building.
   - Profiles (keep only rooms passing `checkLayoutRules`; all rotations; counts per profile reported):
     - random `sparse` and `dense` (9x10, as the existing generator at `placement.test.ts:2718`), `rows` (desk rows two apart);
     - `big` (16x14) that always places one of: `scene.tet` (3x4), `scene.tet.bench`, `table.xidach.large` (7x5), `machine.tug`;
     - `screen`: small rooms (6x5 to 7x6) with `screen.projector` or `window.double` and two or three seats, sideways ones included: the bug's shape;
     - pool: every library fixture (take the keys from the catalog so none is forgotten, including `table.xidach`, `sofa`, `chair.public`, Tết and Christmas decor), `prop.mug` / `prop.papers` on hosts;
     - seats: desk+chair, desk only, chair only; device mixes (none, Monitor, Monitor+PC, Monitor+PC+Laptop); half the rooms with static pets (`pets: true`, a pet in the view);
     - idle off for most; about one room in ten with `presence` + `idle: true` for some members, where the masks must also be equal.
   - The repro room is injected once per shard; the run fails if it is not reported as a `fix` (proves the harness sees the bug). Also report how many generated rooms differ: 0 natural hits is possible at this rate.
   - **Visible change**: paint each list in order into a per-pixel buffer (atlas pixels via `decodePng` from `scripts/sprites/png.mjs` on `public/sprites/office.png`; source-over; a tint is part of the compared colour; shadow, screen, outline as flat translucent boxes). A pixel is visibly changed when its final colour differs. An op-order difference with no changed pixel does not count.
   - **Judging**, per changed pixel, from the top opaque op before and after:
     - `fix`: before = a furniture or wall thing, after = a seated person (or own pet order unchanged) whose chair row is at or in front of the thing's line (`baseY <= (chairY + 1) * 32`, lines from `occluders` with `depth: true`). Allowed.
     - anything else (thing over a person, thing and thing, person and person, person over a thing in front by row): `other`. Print room, layout JSON, both op keys and pixel count.
     - Expected result: `other` = 0 (the reviewer's prototype had every other count unchanged). Any `other` case is rendered to a PNG in the scratchpad, looked at, and judged in `impl-log.md`: a person or device newly hidden is a failure; a change that follows the row order or a tie of items sharing a tile is listed with size and count. Do not extend the fix for a new class; stop and report it.
5. Screenshot. Possible, but no existing dev demo contains this layout. Add the temporary page `src/app/dev/bug049-tmp/page.tsx` (client component modelled on `src/app/dev/tet-decor/TetDecorDemo.tsx`: `buildDrawList` + `paintRoom` + `useAtlas`, the repro room with devices, `depth: true`, zoom 3), run `pnpm exec next dev -H 127.0.0.1 -p 3149` (own port, the other batch may run a server) and capture with Playwright. Take `after.png`, then put the old `seated-cover.ts` in place temporarily for `before.png` and restore. Delete the page, check `git status` (including `next-env.d.ts`). If no Playwright/Chromium is available, say so in the PR body (CLAUDE.md allows it).

## Specialist input used
None (Size XS, Gate none: fast lane, no consults).

## Assumptions
- Ming default 1: "visible" means a changed pixel colour, with no size threshold for counting; size only matters when judging an `other` case (BUG-046 treated strips up to 11 px as not visible).
- Ming default 2: the screenshot comes from a temporary, uncommitted dev page; no permanent demo is added.
- Ming default 3: a projector on a chair's tile stays allowed in the editor (out of scope in the ticket).
- The comparison covers library art, not custom images (they follow the same order rules; BUG-046 did the same).
- The exhaustive two-seat run of the BUG-046 review (2 million rooms) is not repeated: it does not fit in a minute. The `screen` profile samples the same shape.
- SIM-304 (IN_PROGRESS) does not list `seated-cover.ts` or `placement.test.ts`; no rebase expected.

## Blocking questions
None.

## Split proposal
None.

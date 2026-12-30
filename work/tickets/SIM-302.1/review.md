Verdict: PASS

## Attempt 1 — 2026-12-29
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, 3171 files.
- `pnpm typecheck && pnpm check:layers`: exit 0; 3002 files, no violations.
- `pnpm test`: 1180 files passed, 1 skipped; 13081 tests passed, 7 skipped (same as impl-log).
- `pnpm build`: exit 0 (in a copy of HEAD, so the running dev server was not disturbed).
- `pnpm test:db`: not run, no server code or migration changed; CI runs it.

### Acceptance criteria
- [x] Table top and seven chairs where GAM-13 says, with the right draw order. Evidence: `placement.test.ts` "the 7 x 5 xì dách set in parts", `xidach.test.ts` `XIDACH_LARGE_PARTS`; `?sitters=1` run in Chromium: upper and side sitters behind the top, lower ones in front of it and behind their backrest. A person on an upper open tile and one on a lower open tile are drawn right on the real `RoomMap`.
- [x] Seven hands of up to five cards do not cover each other. Evidence: `table-art.test.ts` (0 to 5 cards, 1 to 6 players, before and at the reveal). Own sweep, every set position in six room sizes, zoom 0.1 to 4.0: no card box meets another. In the browser the cards lie on the felt.
- [x] Names at their places, shortened, full on hover or focus. Evidence: own sweep from zoom 0.5: no name covers a card or another name. Chromium at zoom 1: seven long names shortened, one tab stop, arrows, Home and End move, the full name shows on focus and hover; no names at zoom 0.4, seven at 0.5. See Issue 1 for the clickable area.
- [x] Board and button cover no card, at desktop and 390 px. Evidence: `xidach-board.test.ts`; own sweep with the names included: none from zoom 0.9 in any room size tried. Browser check of 112 combinations (1100 and 390 px; middle, left, top, corner; betting and reveal; zoom 0.4 to 3): board covers no card. Limit below 0.9: see Nits.
- [x] Old table as before. Evidence: screenshots of HEAD and `origin/main` are byte-identical in 14 cases (seven states at 1100 and 390 px).
- [x] Ming has seen the art. Evidence: the uncommitted note in `ticket.md` by the orchestrator quotes "Hình được, cho merge"; I did not see the message itself.

Also checked:
- `follow.ts` (out of plan): 60,000 random cases without `cards` give the same result as the `origin/main` version, so tags in rooms without the set do not change. `cards` is passed only for the set. With it, no walker tag covered a card at any position on or round the set from zoom 0.5.
- `xidach-board.ts`: 8,000 random old-table cases equal to `origin/main`.
- Art: `xidach.mjs --export` reproduces the seven files; `sprites:pack --keep-atlas` reproduces `office.png` and `office.json` byte for byte. Earlier frames unchanged (committed-atlas test).
- Still not placeable: `OFFERED_XIDACH_TABLE` is the old table, and `isPlaceableKey` is false for all part keys.

### Issues
#### Issue 1 — 🟡 should-fix (does not block) — input
- **Where**: `src/ui/roomlayout/XidachNames.tsx`, the button's `style` (`width: p.box.w`)
- **Expected**: only the visible name takes the pointer. `name-places.ts` says a shorter name "is as wide as its letters".
- **Actual**: the button is always the full 60 px × zoom, while the pill is as wide as the letters. At zoom 2 "An" is a 24 px pill in a 120 px button. A click on the empty floor beside it hits the button, so nobody walks there, and hovering that floor opens the name. Side names reach 28 room px outside the set, so this can also lie over a neighbouring desk.
- **Why it does not block**: the set cannot be placed until SIM-304, so no user meets it before then. The strip is 16 px high.
- **Fix instruction**: put `pointer-events-none` on the button and `pointer-events-auto` on the visible pill (hover and click on the pill still reach the button), or size the button to its text with `maxWidth: p.box.w`, anchored by `grow`. Check with `elementFromPoint` beside a short name. Do it now or at the latest in SIM-304.

### Rules (CLAUDE.md)
No violations found. R4: the out-of-plan files are listed and justified in impl-log. No High path changed.

### Blockers from review agents
None

### Nits (do not block)
- The plan gives the "board covers a card" limit for a 7 × 5 room only. It also holds in slightly larger rooms: below zoom 0.9 in 8 × 6 and 9 × 7, at 0.6 and below in 11 × 9, at 0.3 and below in 14 × 12. The map allows zoom below 1.0 only when the whole room does not fit at 1.0, so small rooms rarely get there.
- In small rooms with no free space (for example 9 × 7, set at the bottom wall, zoom 1.1) the button covers up to 14 px of the board, as the least bad place.
- At zoom 0.4 in the demo, the tag of the person at the desk below the set covers 4 to 5 px of seat 5's cards; none from 0.5.

### Follow-ups (out of scope)
- A walker's tag can cover a place name (already in impl-log).
- SIM-304: names must not take the click on the owner's own chair; tall hats and pets of the lower sitters.
- Not checked: a real phone, a screen reader, a room with a database.

## After the review (orchestrator, 2026-12-29)
The should-fix (hit area of a name) was fixed with a test and checked in Chromium by the implementer; the orchestrator read the diff and accepts it. Nits stay.

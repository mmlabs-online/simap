## Attempt 1 — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `scripts/sprites/xidach.mjs` | Draws the table top, five chair parts and the composite; `--export` writes them (AC1) |
| `assets/art/export/table.xidach.large*.png` (7, new) | Exported art (AC1) |
| `src/lib/sprites/keys.json` | Six part keys, `variantOf: table.xidach.large`, `optional` (AC1) |
| `public/sprites/office.png`, `office.json` | `pnpm sprites:pack --keep-atlas` (AC1) |
| `src/lib/sprites/xidach.ts`, `placement.ts` | The set drawn in parts, each with its own depth line (AC1) |
| `src/lib/xidach/table-art.ts` | Seven card places, art box per table, `cardBoxes` (AC2) |
| `src/lib/xidach/name-places.ts` (new), `src/ui/roomlayout/XidachNames.tsx` (new), `src/ui/copy/xidach.ts` | Names at the places, hidden below zoom 0.5 (AC3) |
| `src/ui/roomlayout/XidachCards.tsx`, `RoomMap.tsx` | Art box of the set, seven boxes, names, board input (AC2 to AC4) |
| `src/lib/sprites/xidach-board.ts` | Board and button keep off the set, cards last of all (AC4) |
| `src/lib/sprites/follow.ts` | Out of plan, see below |
| `src/ui/announcements/officeScene.ts` | Out of plan: frame positions and version after the repack |
| `src/app/dev/xidach/map/XidachMapDemo.tsx` | `names=long`, `edge=left` / `corner` |
| `src/app/dev/xidach/map/XidachSittersDemo.tsx` (new), `page.tsx` | Out of plan: the seven-seated demo asked for with the task (`?sitters=1`) |
| `docs/spec-v1.md`, `docs/art/style-guide.md` | GAM-16 line on zoom 0.5 and changelog; inventory and export note |
| `scripts/sprites/fixtures/atlas-before-sim-302-1.json` (new) | Earlier frames stay identical (AC5) |
| `work/tickets/SIM-302.1/screenshots/*` | UI PR rule |

### Deviations from the plan
- Card boxes of seats 1 to 4 are 4 px further in (x 38 and 140, not 34 and 144), so they lie on the felt, not on the rim.
- Name tags: passing seven boxes to `avoid.over` alone did not keep a tag off the cards (`over` never moves a tag by
  itself). At 390 px the tag of a walker below the table covered seat 5's cards. `follow.ts` got a `cards` list: such a
  tag goes below the feet, and is lifted only when there is no room there. `RoomMap` asks for `feet` on the set.
- `registry.test.ts`: a variant had to have its base's footprint; the set's parts may be smaller than the set.
- `name-places.ts` also keeps a name inside the map vertically (1 px short under the lower chairs at zoom 0.5 with the
  set on the bottom wall).
- The group label reads "Players at the Xì dách table" (built from the settings title, because of the copy rule).

### Tests added / changed
- `scripts/sprites/xidach.test.ts` (parts, composite), `committed-atlas.test.ts` (parts present, earlier frames
  identical; the placeholder test now expects the export), `registry.test.ts`
- `src/lib/sprites/{placement,xidach,xidach-board,follow}.test.ts`; golden snapshot updated (only the large set, now in parts)
- `src/lib/xidach/table-art.test.ts`, `name-places.test.ts` (new)
- `src/ui/roomlayout/XidachNames.test.tsx` (new), `RoomMap.test.tsx` (the interim SIM-302 cases replaced)

### Checks (actual output summary)
- typecheck: exit 0
- check:layers: 3002 files, no violations
- format:check: all files formatted
- test: 1180 files passed, 1 skipped; 13081 tests passed, 7 skipped
- build (after typecheck): exit 0
- test:db: not run (no server code, no migration)

### Screenshots (`screenshots/`, deviceScaleFactor 2)
- `seven-seated-2x.png`: seven seated characters, six five-card hands and the banker's (the one to show Ming).
- `art-sheet.png`: the set at 4x, 2x, 1x and each chair alone.
- `large-reveal-2x.png` (with one name in full on hover), `-1x`, `-05x`, `-390`; `large-playing-390.png`;
  `large-corner-1x.png`; `large-empty-2x.png` (the set with no round); `old-table-2x.png`.
- Taken through a `next dev` server on port 3317 that was already running for this checkout; it was left running.

### Not checked
- Ming has not seen the art (AC6).
- No real phone (tap on a name), no screen reader, keyboard arrows only by unit test.
- The Map items list and palette picture of the composite were not looked at in a browser; no room with a database.
- The seated demo paints with the map's draw list, depth masks and card canvas, but not with `RoomMap`; nobody can sit
  yet (SIM-303, SIM-304).

### Out-of-plan files
`src/lib/sprites/follow.ts` (and its test), `src/ui/announcements/officeScene.ts`,
`src/app/dev/xidach/map/XidachSittersDemo.tsx`, `page.tsx`, `scripts/sprites/registry.test.ts`, the golden snapshot.
Reasons above.

### Follow-ups (noticed, not done)
- A walker's name tag can cover a place name (not a card), for example "Bên" over seat 2's name at 390 px.
- A name is a button over its chair: SIM-304 must not let it take the click on the owner's own chair.
- SIM-304: check tall hats and pets of the lower sitters, and the draw order of the map's still sitters, once they sit.
- The `table.xidach.large` placeholder in `scripts/sprites/placeholders.mjs` is no longer used.

### Scope self-check
- Could the diff be smaller? No: beyond the plan there is only what is listed under *Out-of-plan files*.
- Diff size: see `git diff --stat`; most of it is the drawing script, tests and `office.json`.

## Fixes after review — 2026-12-29

- Review issue 1 (should-fix): a name button took the pointer over its whole box. The button is now
  `pointer-events-none` and the visible name `pointer-events-auto`, so a click or hover beside a short name reaches the
  map. Test added in `XidachNames.test.tsx`. Nits left as they are.
- Chromium on `/dev/xidach/map?table=large&cards=5&zoom=2`, the name "An" (24 px pill in a 120 px button): beside it
  `elementFromPoint` and the click hit the map canvas and the full name stays hidden; on the pill the click hits the
  button and focuses it, hover shows the full name, ArrowRight moves to the next name. A touch tap on the pill at
  390 px focuses it and shows the full name.
- Checks: typecheck exit 0; check:layers no violations; format:check clean; test 1180 files passed, 1 skipped
  (13082 tests passed, 7 skipped); build exit 0.

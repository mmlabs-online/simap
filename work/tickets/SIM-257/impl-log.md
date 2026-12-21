# Implementation log — SIM-257

## Attempt 1
### Files touched
- `scripts/seasons/tet-cursor.mjs` (new): art rows, palette (8 colours), render, contact sheet, CLI. Required because plan scope bullet 1.
- `scripts/seasons/tet-cursor.test.ts` (new): art, CSS and sheet tests. Required because AC 1-4.
- `public/seasons/tet/cursor.png`, `cursor@2x.png` (new, generated). Required because scope bullet 1.
- `src/styles/seasons/tet.css`: header + cursor block (copy of christmas.css with tet). Required because scope bullet 2.
- `scripts/seasons/christmas-cursor.test.ts`: "other season files" replaced by generic cross-season guard. Required because tet.css now has `cursor:`.
- `work/tickets/SIM-257/screenshots/`: `tet-cursor-contact.png`, `tet-cursor-overlay-theme.png`, `tet-cursor-overlay-map.png`.

### Deviations
- Arrow head: the Christmas head had its right tip hidden by the bow, so rows 13-18 were redrawn (diagonal lower edge) so the arrow reads without the bow. Tip, rim at x=4 and hotspot unchanged.
- Red body count threshold in the art test is > 45 (plan said > 60) because the redrawn head has 56 red pixels.
- Layer-count test counts `@layer \w+ {` (the new header comment mentions "@layer").
- Blossom is a five-petal form built from five 3x3 petals around a 3x3 centre, 13x13 px with outline; it is blocky at 1x. Ming decides at review (decision 4: plus/X fallback).
- Local dev: the symlinked node_modules breaks Turbopack, so I replaced it with a real `pnpm install --frozen-lockfile` (untracked, ignored).

### Computed cursor (Playwright, next dev :3257, deviceScaleFactor 2)
- `/dev/theme?season=tet`: html, link, button, `.cursor-pointer` -> `image-set(url(.../seasons/tet/cursor.png) 1dppx, ...)`; text input -> `text`; disabled `disabled:cursor-not-allowed` -> `not-allowed`.
- Cursor attribute removed: html -> `auto`.
- `?season=christmas`: html/link/button/cursor-pointer -> `/seasons/christmas/cursor.png`; never tet.
- forced-colors active (tet): html -> `auto`. Touch/mobile context (tet): html -> `auto`.

### Checks
format:check exit 0; typecheck exit 0; check:layers exit 0; test exit 0 (full run; scripts/seasons + src/lib/color 94 passed); build exit 0.

### Out-of-plan files
None.
### Follow-ups
None.
### Scope self-check
Only planned files changed.

## Attempt 2 (REWORK, design change D232)

### Files touched
- `scripts/seasons/tet-cursor.mjs`: rewritten; `ARROW_PALETTE`/`ARROW_ROWS` (firecrackers on a red tag, 5 colours), `HAND_PALETTE`/`HAND_ROWS` (firework burst, 7 colours), `HAND_HOTSPOT` 15 15, `render()` returns `{arrow, hand}`, new `contactSheet()`, CLI writes four PNGs. Required because: D232.
- `public/seasons/tet/cursor.png`, `cursor@2x.png` (regenerated), `pointer.png`, `pointer@2x.png` (new). Required because: generated art.
- `src/styles/seasons/tet.css`: html rule alone (cursor.png 2 2), links rule (pointer.png 15 15), `.cursor-pointer` utilities now pointer.png 15 15; comments rewritten. Required because: AC 1-3.
- `scripts/seasons/tet-cursor.test.ts`: art and css blocks rewritten per plan (attempt 2 tests). Required because: AC 1-4, R5.
- `docs/spec-v1.md`: SHL-07 Season cursor text replaced with D232 text; OQ-333 annotated as superseded. Required because: spec is source of truth.
- `work/tickets/SIM-257/screenshots/`: `tet-cursor-contact.png` replaced; `tet-cursor-overlay-arrow-map.png`, `tet-cursor-overlay-hand-link.png` added; the two mai overlays removed with `git rm`.

### Art notes
- Original pixel art drawn as character rows (rows laid out with a scratch script outside the repo, then pasted as literals); the reference image was only looked at, never copied, traced, sampled or committed.
- Arrow: tag with gold inner ring, gold cord, 3 crackers each cut in two red halves by the cord (6 red groups) with gold caps. Tip (2,2) is the unique min x+y pixel. The tag reads as a rounded hexagon/octagon at 32 px (the sharp tip needs an 8-neighbour outline there); Ming may ask for a crisper hexagon.
- Hand: 3x3 core, 8 long rays plus 8 short knight-direction rays, orange/red tips; bounding box centred on (15,15).
- Test thresholds as planned: crackers >= 4 red groups of >= 6 px (actual 6), tag red > 25, tag gold > 12, gold > 8 in the cracker part.

### Checks
format:check exit 0; typecheck exit 0; check:layers exit 0; test exit 0 (1020 files passed, 10967 tests passed, 7 skipped; scripts/seasons 45 passed incl. christmas-cursor and tokens); build exit 0.

### Computed cursor (Playwright, next dev :3257, deviceScaleFactor 2, `/dev/theme`)
- tet: html and plain `<button>` -> `/seasons/tet/cursor.png ... 2 2`; link, `.cursor-pointer`, `Button` -> `/seasons/tet/pointer.png ... 15 15`; text input -> `text`; disabled `cursor-pointer disabled:cursor-not-allowed` -> `not-allowed`; `cursor-grab` -> `grab`; cursor attribute removed -> `auto`.
- christmas: html, link, button, `.cursor-pointer` -> `/seasons/christmas/cursor.png 2 2` only, no tet url.
- tet + forced colours: html `auto`, link `pointer`. tet + hasTouch/isMobile: html `auto`, link `pointer`.
- Dev server stopped.

### Out-of-plan files
None.
### Follow-ups
None.
### Scope self-check
Only planned files changed.

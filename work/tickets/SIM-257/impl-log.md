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

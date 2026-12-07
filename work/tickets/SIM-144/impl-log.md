# Impl log — SIM-144

## Attempt 1

### Files touched
- `scripts/seasons/stocking-cursor.mjs` (new): pixel rows, palette, `HOTSPOT`, `render()`, `contactSheet()`, CLI. Required by D138 (art by script).
- `scripts/seasons/stocking-cursor.test.ts` (new): art, hotspot, determinism and CSS-structure tests (16 tests, names as in plan).
- `public/seasons/christmas/cursor.png`, `cursor@2x.png` (new, generated).
- `src/styles/seasons/christmas.css`: cursor block appended in `@layer base`, header comment updated.
- `work/tickets/SIM-144/stocking-contact.png`: copy of the contact sheet for the PR (Ming's art review).

### How the art was drawn
Original, no third-party art or generator. The character rows in `ROWS` are the source of truth; the first draft of the
layout was produced with a throwaway scratch script (not committed) that laid out a toe wedge, a diagonal foot, a bent
leg and a white cuff with a 1 px outline and 1 px halo, and the rows were then pasted in as literal data. The shape is a
stocking bent about 45 degrees, toe (white patch) up-left, red body with a shade strip, white fur cuff at the bottom.
It is rough; Ming reviews it (merge condition).

### Contact sheet
`/home/user/simap/.cache/seasons/stocking-contact.png` (regenerate: `node scripts/seasons/stocking-cursor.mjs --contact`);
copy for the PR: `/home/user/simap/work/tickets/SIM-144/stocking-contact.png`.

### Checks
- `pnpm format:check`: exit 0.
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1592 files, no violations".
- `pnpm test`: Test Files 628 passed | 1 skipped; Tests 6458 passed | 7 skipped.
- `pnpm build`: exit 0. The built CSS in `.next/static/chunks/*.css` contains `url(/seasons/christmas/cursor.png) 2 2,auto`
  and the `image-set(...)` declaration (path emitted untouched; chunks dir, not `static/css`).
- Playwright (Chromium, static page with the CSS and `data-season-cursor="on"`): plain text and button compute to the
  stocking `image-set(...)`, input computes `text`, link computes `pointer`. Not run: real app via `pnpm dev`, touch and
  forced-colors emulation, Safari/Firefox/Retina (manual, per plan).

### Out-of-plan files
- `src/lib/color/tokens.test.ts`: its season test parsed every block of `christmas.css` and asserted exactly 2; the new
  `@layer base` block broke it. It now strips the `@layer base { ... }` block before parsing token blocks. Required to
  keep `pnpm test` green.

### Follow-ups
- Safari `image-set` hotspot behaviour is unverified (plan Assumption 6).

### Scope self-check
Only cursor art, CSS, their tests, and the one test-parser adjustment; Ming's batch answer 2 applied (buttons, selects,
checkboxes show the stocking; text fields keep the I-beam; explicit cursors stay).

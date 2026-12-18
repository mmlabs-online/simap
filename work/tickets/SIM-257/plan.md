Status: READY

# Plan — SIM-257: Tết season cursor (SHL-07)

## Scope summary
- `docs/spec-v1.md` SHL-07 *Effects* (lines 1611–1614): "**Season cursor** (OQ-333): a Tết arrow (default: red arrow,
  gold rim, a small yellow five-petal mai blossom where the Christmas arrow has its bow), replacing the default arrow
  and the hand exactly as the Christmas cursor does (D154), hotspot at the tip, 32 × 32 and 64 × 64, original pixel art
  made for simap (D138). Each season's cursor applies only while that season is on (the Christmas arrow never shows
  with Tết, and the reverse)."
- SHL-07 *Art* (lines 1617–1620): "All Tết art (blossoms, cursor, decor, floors) is original pixel art drawn by code in
  simap (D138 …) … with a review sheet Ming checks before merge (OQ-339). No third-party art, no AI image generator, no
  readable Hán or Nôm characters."
- SHL-06 *Season cursor* (lines 1569–1577): fine pointer that can hover only; arrow and hand replaced; "Every other
  cursor stays the browser's normal one: the I-beam in text fields (OQ-133), grab and grabbing on the map, not-allowed
  (also on disabled buttons), resize, move, wait or progress, crosshair …"; "Touch and coarse-pointer devices are
  unaffected"; 32 × 32 with transparent background plus 64 × 64 for high density; "an outline that reads on light and
  dark pages"; click lands on the hotspot; if the image cannot load, the normal arrow or hand shows.
- OQ-333 default (spec line 5305): "the Christmas arrow's shape in red with a gold rim and a small yellow mai blossom at
  its tail, hotspot at the tip (2, 2); arrow and hand, same rules as D154."
- OQ-339 default (line 5328): "one review sheet per art ticket in `.cache/` committed as a screenshot in the ticket,
  Ming approves the look before merge."
- D154: the season cursor "replaces both the default arrow and the hand (links, `cursor-pointer` controls); the I-beam,
  grab, not-allowed, resize, wait and other cursors stay."
- D229: "a Tết cursor (red arrow, gold rim, mai blossom), each season's cursor only while that season is on … original
  code-drawn art reviewed by Ming before merge."

No `src/lib`, server, API or DB change: `src/lib/season.ts` already lists `tet` with `["snowfall","season-cursor"]`
and the `data-season-cursor="on"` attribute contract (consult finding 5; SIM-254 merged).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | With Tết on and its cursor switch on, the arrow and the hand (links, `cursor-pointer`) show the Tết art with the hotspot at the tip; other cursors are unchanged. | `pnpm test` → `scripts/seasons/tet-cursor.test.ts` "tet cursor css" block (selector, media query, `url` then `image-set`, hotspot `2 2` = `HOTSPOT`, `cursor: text` / `cursor: inherit` resets, utilities hand override, four url declarations) and "tet cursor art" hotspot tests. Plus the implementer's Playwright check recorded in `impl-log.md`: on `/dev/theme?season=tet` (`next dev`), `getComputedStyle(...).cursor` of `html`, a link, a `button`, a `.cursor-pointer` element contains `/seasons/tet/cursor.png`; a text input computes `text`; a disabled `disabled:cursor-not-allowed` control computes `not-allowed`; after turning the cursor switch off on that page, `html` computes `auto`. |
| 2 | The Tết cursor never shows with Christmas on, and the Christmas cursor never shows with Tết on. | `pnpm test` → `scripts/seasons/christmas-cursor.test.ts` › "season cursor files" (rewritten cross-season guard: each `src/styles/seasons/<key>.css` references only `/seasons/<key>/` and every `[data-season-cursor="on"]` is preceded by `[data-season="<key>"]` of its own file). Playwright in impl-log: `/dev/theme?season=christmas` computes `/seasons/christmas/` on `html` and a link, never `/seasons/tet/`; `?season=tet` the reverse. |
| 3 | No custom cursor with a coarse pointer, without hover or in forced-colours mode. | `tet-cursor.test.ts` › media query test (every cursor rule sits inside `@media (hover: hover) and (pointer: fine) and (not (forced-colors: active))`, no cursor declaration outside it). Playwright in impl-log: `page.emulateMedia({ forcedColors: "active" })` → `html` computes `auto`; a context with `hasTouch: true, isMobile: true` (coarse, no hover) → `auto`. |
| 4 | The art script test pins the art; Ming approves the review sheet before merge (OQ-339). | `tet-cursor.test.ts` › "committed PNGs equal the generator output byte for byte" plus size, alpha, colour cap, halo, shape and five-petal tests. Review sheet committed at `work/tickets/SIM-257/screenshots/tet-cursor-contact.png` and linked in the PR with `?raw=true`; Ming's approval is the plan-approval / PR gate (see *Ming verification*). |

## Ming verification after merge
- Before merge (OQ-339): Ming approves the look from `work/tickets/SIM-257/screenshots/tet-cursor-contact.png`
  (zoomed ×4 on white, dark and Tết red; real size 1x and 2x; the Christmas cursor beside it) and the two overlay
  screenshots. If Ming asks for changes, the rows change and the PNGs and sheet are regenerated in this ticket.
- After merge: on a real desktop browser (ideally one high-density screen, Chrome or Safari, and one Windows/Firefox),
  turn Tết on in Configurations → Theme with the cursor switch on, and check the real OS cursor on a link, a button and a
  map seat, and that the click lands on the tip. Screenshots cannot capture the OS cursor, so only Ming can see this.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `scripts/seasons/tet-cursor.mjs` | Create. Same structure and exports as `scripts/seasons/christmas-cursor.mjs` (lines 1–121): `ROOT`, `HOTSPOT {x:2,y:2}`, `PALETTE`, `ROWS` (32 strings × 32 chars), `render()` → `{x1, x2}`, `contactSheet()`; CLI writes `public/seasons/tet/cursor.png` + `cursor@2x.png`, `--contact` also writes `.cache/seasons/tet-cursor-contact.png`. Imports `render as renderChristmas` from `./christmas-cursor.mjs` for the comparison cells. | Ticket scope bullet 1; SHL-07 *Art* (code-drawn, D138). | No |
| `scripts/seasons/tet-cursor.test.ts` | Create. Art and CSS tests mirroring `christmas-cursor.test.ts` lines 35–227 with Tết values (see *Tests to write*). | AC 1, 3, 4; R5. | No |
| `public/seasons/tet/cursor.png`, `public/seasons/tet/cursor@2x.png` | Create (generated by `node scripts/seasons/tet-cursor.mjs`, never hand-edited). New directory. | Ticket scope bullet 1. | No |
| `src/styles/seasons/tet.css` | Modify. Replace the header note on lines 1–3 ("No cursor block yet …") with a description of the cursor block; append after the dark token block (after line 22) a copy of `christmas.css` lines 24–105 with `christmas` → `tet` in every selector and comment, `url()`s → `/seasons/tet/cursor.png` / `cursor@2x.png`. `@layer base` first, `@layer utilities` last, nothing unlayered after (comments only). | Ticket scope bullet 2; AC 1–3. | No |
| `scripts/seasons/christmas-cursor.test.ts` | Modify lines 229–239 ("other season files"): it asserts no other season file has `cursor:`, which `tet.css` now breaks. Replace with a generic cross-season guard (see *Tests to write*). Lines 1–227 unchanged. | AC 2; keeps `pnpm test` green. | No |
| `work/tickets/SIM-257/screenshots/tet-cursor-contact.png` | Create (copy of `.cache/seasons/tet-cursor-contact.png`). | OQ-339 review sheet; Ming's request; CLAUDE.md UI PR rule. | No |
| `work/tickets/SIM-257/screenshots/tet-cursor-overlay-theme.png`, `tet-cursor-overlay-map.png` | Create (Playwright screenshots, cursor PNG drawn as an overlay). | Ming's request (in-page view); CLAUDE.md UI PR rule. | No |
| `work/tickets/SIM-257/impl-log.md` | Create (implementer log, Playwright computed-style results). | Workflow. | No |

Not changed: `package.json` and `CLAUDE.md` (no new script, decision 3 below); `src/lib/color/tokens.test.ts` (its strip
regex at line 251 removes everything from `@layer base {` to the last column-0 `}`; run it to confirm it stays green);
`src/lib/season.ts`; `christmas.css`.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `scripts/seasons/tet-cursor.test.ts` › "cursor.png is 32x32, cursor@2x.png is 64x64, alpha only 0 or 255, at most 8 colours" | Sizes, hard alpha, colour cap (decision 1). |
| … › "cursor@2x.png is the nearest-neighbour 2x of cursor.png" | 2x variant. |
| … › "hotspot (2,2) is in bounds, opaque, and the top-left-most opaque pixel of cursor.png" / "2x hotspot (4,4) is opaque" | Hotspot at the tip (AC 1). |
| … › "outer ring: every edge pixel is the white halo; every halo pixel touches the dark outline" | Reads on light and dark pages (SHL-06), blossom included. |
| … › "art is a Tết arrow: red body (`d62a1f`/`b3171f`) left of x = 16 above y = 22 (> 60 px), gold rim `e8b22e` at x = 4 for y 5–21, no Christmas crimson (`c62839`, `a6192e`) anywhere, and the image differs from the Christmas cursor" | Arrow shape and colours; told apart from Christmas (SHL-07 palette rule). |
| … › "mai blossom in the bottom-right quadrant: petal yellow (`p`, `P`) count in x 16–31, y 13–31 > 25; at least one centre pixel `c` there; petal `p` pixels form exactly five 4-connected groups in that region" | Small yellow five-petal blossom where the bow was (OQ-333). |
| … › "committed PNGs equal the generator output byte for byte" | Art pinned (AC 4). |
| … › "contact sheet: white, dark and Tết red columns, magenta hotspot frames, real-size cells, Christmas cursor beside" | Sheet: `(0,0)` is `ffffff`, mid-column top is `1c1f26`, last column top is `d62a1f`; magenta count > 0; at least one `c62839` pixel (Christmas art present) and one `d62a1f` art pixel; width > 256 × 3. |
| … › "tet cursor css" block: copies of christmas-cursor.test.ts lines 130–226 with `tet` / `/seasons/tet/` (media query before selector; selector scoped to `html[data-season="tet"][data-season-cursor="on"]` built from `EFFECT_ATTR` / `EFFECT_ATTR_ON`; `url` fallback before `image-set`, both `, auto`, hotspot = `HOTSPOT`; exactly 4 url declarations; two `@layer`s, base first, no `cursor:` before `@layer base`; utilities hand override text; `cursor: text` reset types; `cursor: inherit` controls; referenced files exist under `public/seasons/tet`) | AC 1 and AC 3 at CSS level. |
| … › "tet.css cursor block mentions no other season" | `christmas` does not occur in the `tet.css` cursor section (comments stripped). |
| `scripts/seasons/christmas-cursor.test.ts` › "season cursor files" › "each season file references only its own /seasons/<key>/ images and scopes every cursor rule to its own season" (replaces "other season files") | For every `src/styles/seasons/*.css` with key = file name: every `url("/seasons/<x>/…")` has `x === key`; every `[data-season-cursor="on"]` occurrence is immediately preceded by `[data-season="<key>"]`; any file with a `cursor:` declaration has it only after its `@layer base {`. AC 2, future seasons included. |
| `src/lib/color/tokens.test.ts` (unchanged, must stay green) | The cursor layers do not break the token-block strip (consult risk 3). |

## Approach
1. **Draw the art** in `scripts/seasons/tet-cursor.mjs` (header comment: SIM-257, SHL-07, D138, D229, run command
   `node scripts/seasons/tet-cursor.mjs [--contact]`).
   - `PALETTE` (8 colours, decision 1 and 2): `o` `#3b1219` outline, `r` `#d62a1f` red body, `R` `#b3171f` red shade,
     `y` `#e8b22e` gold rim, `p` `#f6c445` mai petal, `P` a deeper petal shade (about `#d9961a`, implementer's choice),
     `c` `#b3501a` blossom centre, `h` `#ffffff` halo. The Christmas `Y` and `l` are used only in its bow, so dropping
     them costs the arrow nothing.
   - `ROWS`: start from the Christmas `ROWS` (christmas-cursor.mjs lines 29–62). Keep the arrow head, rim and the
     diagonal tail stem exactly (tip at (2,2), rim at column 4, so the hotspot and the click point are identical);
     remove every bow pixel (bottom-right, roughly x 15–28, y 13–28) and draw in that area a small mai blossom about
     11 × 11 px: five yellow petals (`p` with `P` shade) around a `c` centre, each petal outlined in `o` so the petals
     stay separate 4-connected groups, with the white halo `h` around the whole shape. Where the blossom overlaps the
     arrow's lower-right edge it sits in front, as the bow did. No characters or glyph-like strokes.
   - `render()` and the CLI as in Christmas, with output dir `public/seasons/tet` and sheet
     `.cache/seasons/tet-cursor-contact.png`.
   - `contactSheet()`: three background columns `#ffffff`, `#1c1f26`, `#d62a1f` (Tết light brand). Each column, top to
     bottom: Tết 32 px ×4 and Tết 64 px ×4 with the magenta hotspot frames (as Christmas lines 79–98); then the
     Christmas 32 px ×4 beside a second Tết 32 px ×4 copy (comparison; widen the cell as needed); then a real-size row:
     Tết 1x, Tết 2x, Christmas 1x, Christmas 2x at 1:1 with 8 px gaps. Keep the `frame()` helper.
   - Iterate: run with `--contact`, look at the sheet (Read the PNG), adjust rows until the blossom reads as a
     five-petal flower at 1x and the outline reads on all three backgrounds. If five petals cannot read at this size,
     record it in impl-log and keep the closest five-petal form; Ming decides at review (decision 4).
2. **Generate**: `node scripts/seasons/tet-cursor.mjs --contact`; commit the two PNGs; copy the sheet to
   `work/tickets/SIM-257/screenshots/tet-cursor-contact.png`.
3. **CSS** in `src/styles/seasons/tet.css`: new header (lines 1–3) like `christmas.css` lines 1–3, stating the cursor
   block at the end is SHL-07/SHL-06 and must stay inside `@layer base` / `@layer utilities` (token-test strip). Append
   the cursor block (copy of `christmas.css` 24–105, `christmas` → `tet`, image paths → `/seasons/tet/`). Run
   `pnpm format`.
4. **Tests**: write `tet-cursor.test.ts`; rewrite the last describe of `christmas-cursor.test.ts` as above.
5. **Behaviour check (not committed)**: a scratch Playwright script outside the repo against `pnpm dev`
   (`/dev/theme?season=tet`, `?season=christmas`, cursor switch toggled on the page, forced colours, touch context)
   reading `getComputedStyle(...).cursor`; paste results into `impl-log.md`. Use whatever Playwright the machine has
   (`npx playwright` or a scratch install); do not add it to `package.json`.
6. **Overlay screenshots** (Ming's request): Playwright, viewport 1280 × 800, light theme.
   - `tet-cursor-overlay-theme.png`: `/dev/theme?season=tet`; inject a `position:fixed; pointer-events:none` `<img
     src="/seasons/tet/cursor@2x.png" width=32 height=32>` with its top-left at (target − 2, target − 2) over the Save
     button or a link, so the tip sits on the control; also a small caption box in the page "Overlay of the Tết cursor
     art; the real OS cursor is not captured".
   - `tet-cursor-overlay-map.png`: `/dev/roommap-busy` with `document.documentElement.dataset.season = "tet"` and
     `dataset.seasonCursor = "on"` set by `page.evaluate`, the same overlay over a seat.
   - Commit both under `work/tickets/SIM-257/screenshots/`. The PR body links all three images with `?raw=true` and
     says the overlay is a drawn image, not the OS cursor.
7. **Checks**: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules: R1 — no new imports across layers (scripts and CSS only); R3 — no config; R4 — only the files above; R5 — art
and CSS tests listed; D138 — original code-drawn art, no third-party or generated images; D36 — no UI copy added.

## Specialist input used
`consult-frontend-developer.md`:
- Adopted: copy the Christmas script structure and exports (finding 1, rec 1); reuse the arrow silhouette and tip,
  replace only the bow (rec 1); Tết token reds and the gold rim (rec 1); halo around the whole shape (rec 1); CSS as a
  scoped copy of `christmas.css` 24–105 with both layers after the token blocks (rec 2, finding 10); new test file and
  the cross-season rewrite of "other season files" (rec 3, finding 12); no `package.json` script (rec 4); contact sheet
  with real-size cells and the Christmas cursor beside it, Playwright overlay screenshot, computed-style check in
  impl-log (rec 5).
- Adopted with a choice: 8-colour cap kept by dropping the bow-only `Y` and `l` (rec 1 option "drop Y"), which leaves
  room for a petal shade `P`.
- Not adopted as default: plus/X 2×2 petal blossom (rec 1 legibility note), because the spec default says a five-petal
  mai (OQ-333); kept as the fallback Ming can pick at art review (decision 4).
- Not adopted: optional `christmas.css` "no `tet`" check (rec 3 optional) — the generic cross-season guard covers it.

## Assumptions
- **Decisions for Ming to confirm at the plan-approval gate** (consult open questions, taking its defaults):
  1. Keep the 8-colour cap (palette `o r R y p P c h`; no gold shade or highlight in the Tết art).
  2. Arrow red from the Tết tokens (`#d62a1f` body, `#b3171f` shade), not the Christmas crimson `#c62839`.
  3. No `package.json` script: the cursor runs as `node scripts/seasons/tet-cursor.mjs [--contact]` like Christmas.
     The `pnpm sprites:tet` script in SHL-07 *Art* is the decor script of SIM-255.
  4. The blossom is a five-petal mai per OQ-333; if it does not read at 1x on the review sheet, Ming may pick the
     simpler plus/X petal form and the rows are redrawn in this ticket.
- The style-guide "seasonal: Tết" palette row (OQ-339) is not in this ticket's scope; SIM-255 (decor, the bigger art
  ticket) adds it. The cursor colours are documented in the script's `PALETTE` comment.
- Hotspots with other open tickets: SIM-256 (PLANNING, falling blossoms) may add files under `public/seasons/tet/` and
  might touch `src/styles/seasons/tet.css`; whichever merges second rebases. SIM-255 (BACKLOG) is not expected to touch
  these files.
- `/dev/theme?season=tet` sets `data-season="tet"` and both effect attributes through `applySeasonStateToRoot`
  (`src/app/dev/theme/ThemeDemo.tsx` lines 12–15), so it needs no change for the checks and screenshots.
- Playwright is not a project dependency; it is used ad hoc as in SIM-144 (`work/tickets/SIM-144/impl-log.md` line 29).
- Size: about 140 lines script, 220 lines tests, 85 lines CSS, 25 lines test rewrite — one cycle.

## Blocking questions
None.

## Split proposal
None.

Status: READY

# Plan — SIM-257: Tết season cursor (SHL-07)

> **Attempt 2 (2026-12-21):** Ming changed the design (D232). The section *Attempt 2 — design change (D232)* at the
> end of this plan replaces attempt 1's art, CSS split, tests and screenshots wherever they conflict; the sections
> above describe attempt 1 (merged into PR #558's branch, PASS) and stay for history.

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

---

## Attempt 2 — design change (D232)

### Scope summary (attempt 2)
- Ticket *Notes / answers from Ming* (2026-12-21, on PR #558): "cursor đổi design thành như này" + "2 loại cursor".
  Recorded as **D232**: "the **arrow** is a string of red firecrackers (dây pháo) hanging from a red hexagonal tag, the
  tag's top-left corner being the tip (hotspot 2 2), and the **hand** (links, buttons, `cursor-pointer`) is a gold
  firework burst with its hotspot at the burst's centre. Same rules as D154 otherwise (32 and 64 px, fine pointer with
  hover only, not forced colours, only while Tết is on). Original pixel art drawn by code for simap, following Ming's
  reference idea only (D138): no copy of the reference image. Supersedes the OQ-333 default (red arrow with a mai
  blossom)."
- Unchanged from attempt 1: SHL-06 *Season cursor* rules (spec lines 1569–1577: every other cursor stays the
  browser's; coarse pointer unaffected; 32 × 32 + 64 × 64; "an outline that reads on light and dark pages"; fallback to
  the normal arrow or hand), SHL-07 *Art* (lines 1617–1621: code-drawn, review sheet Ming checks before merge, no
  readable Hán or Nôm characters), the cross-season rule (SHL-07 line 1613–1614).
- Ming's reference image is third-party and is used for the idea only. It is **never** copied, traced, sampled for
  colours, committed or placed under the repo; the implementer may look at it, nothing more (D138, D232).
- Supersedes attempt-1 decision 4 (mai blossom) and the 2026-12-18 art approval. Decisions 2 (Tết token reds, no
  Christmas crimson) and 3 (no `package.json` script) still hold; decision 1 (8-colour cap) holds per image (below).

### Acceptance criteria → verification (attempt 2)
The ticket's four criteria stay; "the arrow and the hand show the Tết art" now means two images. Reviewer table:

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Tết on + cursor switch on: the arrow shows the firecrackers (hotspot 2 2 at the tag tip) and the hand (links, `cursor-pointer`, `enabled:cursor-pointer`) shows the firework burst (hotspot at its centre); other cursors unchanged. | `pnpm test` → `scripts/seasons/tet-cursor.test.ts` "tet cursor css" block (html → `cursor.png` `2 2`; `a:any-link` and the two utilities → `pointer.png` at `HAND_HOTSPOT`; resets unchanged; 6 url declarations) and the art hotspot tests. Playwright in `impl-log.md` on `/dev/theme?season=tet` (`next dev`): `html` and a plain `<button>` without `cursor-pointer` compute `/seasons/tet/cursor.png … 2 2`; an `<a href>`, a `.cursor-pointer` element and a `Button` (`src/ui/Button.tsx:61`) compute `/seasons/tet/pointer.png … 15 15`; a text input → `text`; a disabled `cursor-pointer disabled:cursor-not-allowed` control → `not-allowed`; `cursor-grab` → `grab`; cursor attribute removed → `auto`. |
| 2 | Tết cursor never with Christmas, and the reverse. | Unchanged guard `scripts/seasons/christmas-cursor.test.ts:229-242` (own `/seasons/<key>/` urls only, `pointer.png` included) and "tet.css cursor block mentions no other season". Playwright: `?season=christmas` → html, link, `.cursor-pointer` compute `/seasons/christmas/cursor.png` only, never `/seasons/tet/` (neither `cursor.png` nor `pointer.png`); `?season=tet` → never `/seasons/christmas/`. |
| 3 | No custom cursor with coarse pointer, no hover or forced colours. | Media-query tests (all 6 url declarations and both resets inside `@media (hover: hover) and (pointer: fine) and (not (forced-colors: active))`). Playwright: forced colours → `html` and a link compute `auto`; `hasTouch`+`isMobile` context → `auto`. |
| 4 | The art script test pins the art; Ming approves the review sheet before merge (OQ-339). | `tet-cursor.test.ts` › "committed PNGs equal the generator output byte for byte" (all four PNGs) plus the size, alpha, colour-cap, halo, hotspot and shape tests below. Sheet at `work/tickets/SIM-257/screenshots/tet-cursor-contact.png`; overlays below. |

### Ming verification after merge (attempt 2)
- Before merge (OQ-339, D232): Ming approves the look from the regenerated `tet-cursor-contact.png` (both cursors ×4
  at 32 and 64 px with magenta hotspot frames, and at real size 1x and 2x, on white `#ffffff`, dark `#1c1f26` and Tết
  red `#d62a1f`) and the two overlay screenshots, plus the defaults listed under *Choices for Ming at art review*.
- After merge: real desktop browser (one high-density screen; Chrome or Safari and Windows/Firefox), Tết on with the
  cursor switch on: the firecrackers on the page background and the map floor, the firework on a link, a button and a
  map seat; the click lands on the tag tip and on the burst centre. Screenshots cannot capture the OS cursor.

### Files to create / modify (attempt 2)
| File | Change | Required because | High path? |
|---|---|---|---|
| `scripts/seasons/tet-cursor.mjs` | Rewrite (currently 142 lines). Header comment: SIM-257, SHL-07, D138, **D232**, "original pixel art following Ming's idea only, no copy of the reference image", run command. Keep `ROOT`, `HOTSPOT = {x:2,y:2}` (arrow). Replace `PALETTE`/`ROWS` (lines 19–67) with `ARROW_PALETTE`, `ARROW_ROWS`, `HAND_PALETTE`, `HAND_ROWS` (32 strings × 32 chars each) and add `HAND_HOTSPOT = {x:15,y:15}`. `render()` returns `{ arrow: {x1, x2}, hand: {x1, x2} }` (shared `rowsToImg(rows, palette)` helper; x2 = `scaleNearest(x1, 2)`). Rewrite `contactSheet()` (below); drop the `renderChristmas` import (line 11) and the Christmas cells. CLI writes `public/seasons/tet/cursor.png`, `cursor@2x.png` (arrow), `pointer.png`, `pointer@2x.png` (hand); `--contact` also writes `.cache/seasons/tet-cursor-contact.png`. | D232; ticket scope bullet 1. | No |
| `public/seasons/tet/cursor.png`, `cursor@2x.png` | Regenerate (firecrackers). Same paths, so the arrow urls in CSS keep their names. | D232. | No |
| `public/seasons/tet/pointer.png`, `pointer@2x.png` | Create (generated; firework burst). | D232 (hand is a second image). | No |
| `src/styles/seasons/tet.css` | Modify lines 25–97: split the base rule on lines 33–41 into the html rule (arrow, `cursor.png`, `2 2`) and a separate `:where(html[data-season="tet"][data-season-cursor="on"]) :where(a:any-link)` rule (hand, `pointer.png`, `15 15`), each with the `url()` fallback then `image-set(... 1x, ... 2x)`, both `, auto`. Utilities rule (lines 85–97): same selectors, now `pointer.png` at `15 15`. Text reset (42–60) and `cursor: inherit` controls (61–78) unchanged. Same media query, same two layers, nothing unlayered after. Rewrite the comments on lines 25–30 and 82–84 (firecrackers arrow / firework hand, both hotspots, "variant cursors still win"); header lines 1–4 unchanged. | D232; AC 1–3. | No |
| `scripts/seasons/tet-cursor.test.ts` | Rewrite the art block (lines 35–171) and update the CSS block (lines 173–279) as in *Tests (attempt 2)*. | AC 1, 3, 4; R5. | No |
| `docs/spec-v1.md` | Lines 1611–1614 (SHL-07 *Season cursor*): replace the OQ-333 text with the D232 design (text below). Line 5307 (OQ-333 entry): append "*Superseded by D232 (2026-12-21): firecrackers arrow and firework hand.*" | Task: spec line amended to D232; CLAUDE.md "spec is the source of truth". | No (`docs/**` is Low) |
| `work/tickets/SIM-257/screenshots/tet-cursor-contact.png` | Replace with the new sheet. | OQ-339. | No |
| `work/tickets/SIM-257/screenshots/tet-cursor-overlay-arrow-map.png`, `tet-cursor-overlay-hand-link.png` | Create (Playwright overlays, below). | Ming's request; CLAUDE.md UI PR rule. | No |
| `work/tickets/SIM-257/screenshots/tet-cursor-overlay-theme.png`, `tet-cursor-overlay-map.png` | Delete (`git rm`): they show the mai arrow, which no longer exists. | Avoid stale art in the PR. | No |
| `work/tickets/SIM-257/impl-log.md` | Append `## Attempt 2`. | Workflow. | No |

Not changed: `scripts/seasons/christmas-cursor.test.ts` (its cross-season guard at 229–242 already accepts any file
under `/seasons/tet/`; run it), `christmas.css`, `christmas-cursor.mjs`, `src/lib/season.ts`, `package.json`,
`CLAUDE.md`, `src/lib/color/tokens.test.ts` (run it; the cursor block stays inside the two layers).

Spec text for lines 1611–1614 (implementer keeps the wrap at 120 columns):
"**Season cursor** (OQ-333, D232): two Tết cursors. The arrow is a string of red firecrackers hanging from a red
hexagonal tag, the tag's top-left corner being the tip (hotspot 2 2); the hand (links, buttons with `cursor-pointer`) is
a gold firework burst with its hotspot at the burst's centre. Both replace the default arrow and the hand exactly as the
Christmas cursor does (D154), 32 × 32 and 64 × 64, original pixel art made for simap (D138). Each season's cursor
applies only while that season is on (the Christmas arrow never shows with Tết, and the reverse)."

### Data model / migration (attempt 2)
None.

### API contract (attempt 2)
None.

### Tests (attempt 2)
All in `scripts/seasons/tet-cursor.test.ts`. Load the four PNGs at the top (`arrow1`, `arrow2`, `hand1`, `hand2`);
keep the `px`/`opaque`/`hex`/`neighbours` helpers and add a `groups(img, region, colours)` 4-connected component
counter (lift it out of the current mai test, lines 118–141).

| Test (describe › name) | Covers |
|---|---|
| art › "all four PNGs: 32x32 / 64x64, alpha only 0 or 255, at most 8 colours each" | Sizes, hard alpha; colour cap **per image** (decision 1 kept: arrow uses 6–7, hand 7, see palettes). |
| art › "each @2x is the nearest-neighbour 2x of its 1x" | Both 2x variants. |
| art › "arrow hotspot (2,2) is opaque and the unique top-left-most opaque pixel (min x+y); 2x (4,4) opaque" | Tag tip is the tip (D232). Keep the current test body (lines 56–73) on `arrow1`/`arrow2`. |
| art › "hand hotspot is HAND_HOTSPOT (15,15), opaque, a core colour (`w` or `p`), and the opaque bounding box is centred on it within 1 px; 2x (30,30) opaque" | Burst centre = hotspot (D232). |
| art › "outer ring (both cursors): every opaque pixel touching transparency (8-neighbour) is the white halo `ffffff`; every halo pixel touches the dark outline `3b1219`" | SHL-06 "reads on light and dark pages"; same rule as attempt 1 / Christmas, applied to both images. |
| art › "arrow is firecrackers: tag region x<15, y<15 has > 25 red (`d62a1f`/`b3171f`) and > 12 gold `e8b22e` (inner ring); region x≥12, y≥12 outside the tag has ≥ 4 separate 4-connected red groups of ≥ 6 px (the crackers) and > 8 gold px (caps)" | Shape of D232's arrow. Thresholds may be tuned to the final rows (record in impl-log), the byte test pins the rest. |
| art › "hand is a firework burst: > 60 gold-family px (`e8b22e`, `f6c445`, `f08c1e`); gold-family px at Chebyshev distance ≥ 6 from HAND_HOTSPOT form ≥ 8 separate 4-connected groups (rays)" | Shape of D232's hand. |
| art › "no Christmas crimson (`c62839`, `a6192e`) in either image; arrow ≠ Christmas cursor bytes; arrow ≠ hand" | SHL-07 palette rule; cross-season distinctness. |
| art › "committed PNGs equal the generator output byte for byte" (all four) | AC 4. |
| art › "contact sheet: white, dark and Tết red columns; both cursors; magenta hotspot frames in every column" | (0,0) `ffffff`, mid-width top `1c1f26`, last column top `d62a1f`; magenta in each third; in the white third at least one `d62a1f` px (arrow present) and one `f08c1e` or `f6c445` px (hand present); width > 256 × 3. |
| css › "html[data-season=tet][data-season-cursor=on] sets the firecrackers arrow inside the media query" | Regex: `html[…tet…][…on…] { cursor: url("/seasons/tet/cursor.png") 2 2, auto; cursor: image-set(…cursor.png… 1x, …cursor@2x.png… 2x) 2 2, auto; }` — html alone, no link in that selector. |
| css › "links take the firework hand in @layer base: `:where(html…) :where(a:any-link)` → pointer.png at HAND_HOTSPOT" | Hand on links (D232). |
| css › "url fallback precedes image-set in every rule; all end `, auto`; arrow urls use `HOTSPOT`, hand urls use `HAND_HOTSPOT`; exactly 6 url declarations (html 2, links 2, utilities 2); `cursor.png` only with `2 2`, `pointer.png` only with `15 15`" | Hotspots in CSS = script constants. |
| css › "utilities: `.cursor-pointer` and `.enabled\:cursor-pointer:enabled` become the firework hand; no other cursor-* utility named" | Update lines 215–226 to `pointer.png`. |
| css › layers, text reset, `cursor: inherit` controls, scoping, files exist, mentions no other season | Keep lines 186–191, 208–213, 228–256, 271–278 (files-exist now also checks `pointer*.png`). |
| css › "no season cursor rule outside the media queries; base sets cursor only on html, links and :where resets" | Update lines 258–269: base `cursor:` count 6 (was 4); allowed selector starts: `html[…]` alone, `:where(html…) :where(a:any-link)`, `:where(html…) :where(`. |
| `christmas-cursor.test.ts` (unchanged) and `src/lib/color/tokens.test.ts` (unchanged) must stay green | AC 2; token strip. |

### Approach (attempt 2)
1. **Art** in `scripts/seasons/tet-cursor.mjs`. Draw both from scratch as character rows; do not trace or sample the
   reference image.
   - `ARROW_PALETTE` (default): `o` `#3b1219` outline, `r` `#d62a1f` red, `R` `#b3171f` red shade, `y` `#e8b22e` gold,
     `p` `#f6c445` light gold highlight, `h` `#ffffff` halo; optional `f` `#f08c1e` orange spark (≤ 7 colours).
   - `ARROW_ROWS` (default composition, about 26 × 26 px inside the 32 grid):
     - **Tag**: a pixel hexagon about 12 × 12 px (halo included) in x 2–14, y 2–14, one vertex pointing up-left so the
       halo pixel at (2,2) is the only opaque pixel with x + y ≤ 4 (same tip construction as the attempt-1 arrow, rows
       2–4), the opposite vertex down-right where the cord leaves. Red fill `r` with `R` shade on the lower-right
       faces, a 1 px gold `y` inner hexagon ring, `o` outline, `h` halo. Plain centre: no character, no glyph-like
       strokes (SHL-07 *Art*).
     - **Cord**: 1 px `o` (or `y`) line from the tag's down-right vertex along the diagonal towards about (27,27).
     - **Crackers**: 4–6 small crackers in pairs on both sides of the cord, each a red body about 2 × 4 px (`r` with
       `R` shade) with a gold `y` cap at the outer end, lying roughly perpendicular to the cord (anti-diagonal), each
       outlined in `o` so the red bodies stay separate 4-connected groups; optional `p`/`f` spark pixel at the cord's
       end. Halo `h` around the whole silhouette.
   - `HAND_PALETTE` (default): `o` `#3b1219` outline, `w` `#fff6d6` hot core (not pure white, so it is not the halo),
     `p` `#f6c445` light gold, `y` `#e8b22e` gold, `f` `#f08c1e` orange, `r` `#d62a1f` red ray tips, `h` `#ffffff` halo
     (7 colours).
   - `HAND_ROWS` (default composition): a 3 × 3 `w`/`p` core centred on (15,15); 8 rays (N, NE, E, SE, S, SW, W, NW)
     from radius ~3 to ~12, 1 px wide, coloured core → `p` → `y` → `f` with `r` or `f` tips; each ray outlined in `o`
     and haloed in `h`, so the opaque box spans about x/y 1–29 and is centred on (15,15). Optional 1 px spark dots
     between rays only if they keep the halo rule and do not merge rays.
   - Iterate with `--contact`, Read the sheet, adjust until the tag + crackers and the burst read at 1x on all three
     backgrounds. If 8 rays read as a blob at 1x, record it in impl-log and keep the closest form (Ming chooses at art
     review); never drop the halo rule.
   - `contactSheet()`: three columns `#ffffff`, `#1c1f26`, `#d62a1f`; each column (cell width `256 × 2 + pad × 3`):
     row 1 arrow 32 px ×4 beside hand 32 px ×4; row 2 arrow 64 px ×4 beside hand 64 px ×4; magenta `frame()` around
     each hotspot pixel (arrow at `HOTSPOT`, hand at `HAND_HOTSPOT`, ×2 for the 64 px art); row 3 real size: arrow 1x,
     arrow 2x, hand 1x, hand 2x at 1:1 with 8 px gaps. Keep `frame()` and `write()`.
2. **Generate**: `node scripts/seasons/tet-cursor.mjs --contact`; commit the four PNGs; copy the sheet over
   `work/tickets/SIM-257/screenshots/tet-cursor-contact.png`.
3. **CSS** in `tet.css` as in the file table; run `pnpm format`.
4. **Tests** as in *Tests (attempt 2)*.
5. **Spec**: amend lines 1611–1614 and annotate line 5307.
6. **Behaviour check (not committed)**: scratch Playwright against `pnpm dev` (outside the repo, no `package.json`
   change) reading `getComputedStyle(...).cursor` for every probe in the AC table; paste results into impl-log.
7. **Overlay screenshots** (viewport 1280 × 800, light theme, `deviceScaleFactor` 2), each with a small in-page
   caption "Overlay of the Tết cursor art; the real OS cursor is not captured", injected `position:fixed;
   pointer-events:none` image at 32 × 32 CSS px:
   - `tet-cursor-overlay-arrow-map.png`: `/dev/roommap-busy`, `dataset.season = "tet"`, `dataset.seasonCursor = "on"`
     via `page.evaluate`; `cursor@2x.png` with its top-left at (target − 2, target − 2) over an **empty floor tile**
     (seats use `cursor-pointer`, `src/ui/roomlayout/SeatOverlay.tsx:333`, so they show the hand).
   - `tet-cursor-overlay-hand-link.png`: `/dev/theme?season=tet`; `pointer@2x.png` with its top-left at
     (target − 15, target − 15) over a `Button` (Save) or a link, so the burst centre sits on the control.
   - `git rm` the two attempt-1 overlays. The PR body (orchestrator) links the sheet and both overlays with
     `?raw=true` and says the overlay is a drawn image.
8. **Checks**: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules: R1 — scripts, CSS, docs only; R3 — no config; R4 — only the files above; R5 — art and CSS tests; D138/D232 —
original code-drawn art, the reference image is never copied or committed; D36 — no UI copy.

### Choices for Ming at art review (defaults; no new approval stop — Ming asked for this change directly)
1. **Which controls get which cursor** (follows the Christmas rule set, `christmas.css` 24–105): firecrackers on the
   page (`html`) and on native controls the browser draws with the arrow (plain `button`, `select`, `summary`,
   checkbox/radio/range/button-type inputs, via `cursor: inherit`); firework on links (`a:any-link`), `.cursor-pointer`
   and `.enabled:cursor-pointer:enabled`. Because `src/ui/Button.tsx` (lines 61, 99) and map seats use
   `cursor-pointer`, almost every button and seat shows the firework; a raw `<button>` without that class shows the
   firecrackers, as the browser shows the arrow there today. I-beam, grab, not-allowed, wait, etc. stay the browser's.
2. **Hand hotspot (15,15)**, the centre pixel of the 32 grid (CSS `15 15`; 2x pixel (30,30)).
3. **Colour cap 8 per image** kept: arrow 6–7 colours, hand 7 (palettes above), all from the Tết token reds and the
   attempt-1 golds; no Christmas crimson.
4. **File names**: arrow keeps `cursor.png` / `cursor@2x.png`, hand is `pointer.png` / `pointer@2x.png`.
5. **Composition**: tag about 12 px with a gold inner ring and a plain centre (no "Phúc" or other glyph, SHL-07);
   4–6 crackers; 8-ray burst with orange/red tips. Ming may ask for more/fewer crackers or rays, or spark dots.
6. **Review sheet** drops the Christmas comparison cells (the new art no longer shares the Christmas silhouette).

### Assumptions (attempt 2)
- The orchestrator updates ticket.md (Goal line still says "red arrow … mai blossom") and the PR body; the planner
  does not edit them.
- Hotspots with other tickets: SIM-256 (falling blossoms) owns `public/seasons/tet/{mai,dao,petal}.svg` and may edit
  `docs/spec-v1.md` SHL-07 near lines 1600–1621 (D231 text); SIM-255 (decor) may also edit SHL-07 / LAY-07 in the
  spec. Whichever merges second rebases; no shared generated file.
- Playwright is ad hoc (not a dependency), as in attempt 1; the worktree needs a real `pnpm install` for Turbopack
  (attempt-1 handoff gotcha).
- Size: about 200 lines script (mostly 64 art rows), 300 lines tests, 30 lines CSS, 8 lines spec — one cycle.

### Blocking questions (attempt 2)
None.

### Split proposal (attempt 2)
None.

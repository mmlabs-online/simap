# Review — SIM-257

## Attempt 1 — 2026-12-18
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0 / exit 0, "check-layers: 2583 files, no violations".
- `pnpm test` — exit 0, Test Files 1018 passed | 1 skipped; Tests 10940 passed | 7 skipped. Focused
  `vitest run scripts/seasons src/lib/color`: 4 files, 94 passed (matches impl-log).
- `pnpm build` — exit 0.
- `pnpm test:db` — not applicable (no DB change; CI-only).

### Acceptance criteria
- [x] Arrow and hand show the Tết art with the hotspot at the tip; other cursors unchanged — evidence:
  `scripts/seasons/tet-cursor.test.ts` "tet cursor css" block (selector, media query, url then image-set, hotspot =
  `HOTSPOT`, `cursor: text` / `cursor: inherit` resets, utilities hand override, 4 url declarations) and the hotspot art
  tests; `src/styles/seasons/tet.css:25-97` is the Christmas block (christmas.css 24-105) with only `christmas` → `tet`,
  comment wording and oxfmt line wrapping differing (checked with diff). Reviewer Playwright against `next dev`
  `/dev/theme?season=tet`: html, button, `.cursor-pointer`, injected `<a href>` → `image-set(url("/seasons/tet/cursor.png")
  1dppx, url("/seasons/tet/cursor@2x.png") 2dppx) 2 2, auto`; text input and textarea → `text`; disabled
  `cursor-pointer disabled:cursor-not-allowed` button → `not-allowed`; `cursor-grab` → `grab`; cursor attribute removed →
  `auto`.
- [x] Tết cursor never with Christmas, and the reverse — evidence: `scripts/seasons/christmas-cursor.test.ts:229-242`
  generic guard (own `/seasons/<key>/` urls only; every `[data-season-cursor="on"]` preceded by its own
  `[data-season="<key>"]`; cursor declarations after `@layer base {`); "tet.css cursor block mentions no other season".
  Reviewer Playwright `?season=christmas`: html/button/cursor-pointer compute `/seasons/christmas/…` only; `?season=tet`
  computes `/seasons/tet/…` only.
- [x] No custom cursor with coarse pointer, no hover or forced colours — evidence: tet-cursor.test.ts media-query and
  "no season cursor rule exists outside the media queries" tests; reviewer Playwright: forced-colors active → `auto`
  (both seasons); `hasTouch`+`isMobile` context with `data-season="tet"` → `auto`.
- [x] Art script test pins the art — evidence: "committed PNGs equal the generator output byte for byte", size/alpha/
  8-colour cap, 2x nearest-neighbour, hotspot, halo, red body/gold rim/no crimson, five-petal blossom and contact-sheet
  tests all pass. Review sheet committed at `work/tickets/SIM-257/screenshots/tet-cursor-contact.png` (white, dark and
  Tết red columns, magenta hotspot frames, Christmas beside, real-size row — inspected). Ming's look approval is his.

Ming verification (carry into the PR):
- Before merge (OQ-339, decision 4): approve the look from `tet-cursor-contact.png` and the two overlay screenshots. The
  blossom is a blocky five-petal form at 1x (impl-log deviation); Ming may choose the plus/X fallback.
- After merge: on a real desktop browser (one high-density screen; Chrome/Safari and Windows/Firefox), Tết on with the
  cursor switch on: check the OS cursor on a link, a button and a map seat, and that the click lands on the tip.

### Issues
None.

Deviations in impl-log reviewed and accepted: arrow-head rows 13-18 redrawn (tip (2,2), rim at x = 4 and hotspot
unchanged, confirmed in `ROWS` and by the hotspot tests); red-body threshold > 45 instead of > 60 (redrawn head has 56 red
px; the test still pins the art byte for byte); layer-count regex `@layer \w+ {` (needed because the header comment
mentions `@layer`). Scope: every changed file is in the plan's file list (ticket.md is workflow); no High path, no
`package.json` / `CLAUDE.md` change (decision 3).

### Rules (CLAUDE.md)
No violations found. R1: scripts and CSS only, layer check green. R2/R6/R7: no DB or API change. R3: no config. R4: only
planned files. R5: checks green, art and CSS tests added. D138: art drawn by code in `scripts/seasons/tet-cursor.mjs`.

### Blockers from review agents
None.

### Nits (do not block)
- The implementer's `next dev` server (PID 17909, port 3257, this worktree) is still running; stop it before closing the
  ticket. The reviewer used it read-only for the Playwright probe instead of starting a second server on 3258 (Next
  refuses two dev servers in one directory).
- impl-log notes `node_modules` was replaced by a real install in this worktree (untracked, ignored); no repo effect.

### Follow-ups (out of scope)
- None.

## Attempt 2 — 2026-12-21
Verdict: PASS

Scope: design change D232 (firecrackers arrow, firework hand), plan.md "## Attempt 2", impl-log.md "## Attempt 2".

### Checks (run by reviewer)
- `pnpm format:check`: exit 0.
- `pnpm typecheck && pnpm check:layers`: exit 0 / exit 0.
- `pnpm test`: exit 0, Test Files 1020 passed | 1 skipped; Tests 10967 passed | 7 skipped (matches impl-log).
- `pnpm build`: exit 0.
- `pnpm test:db`: not applicable (no DB change; CI-only).

### Reference image (D138, D232)
- Every image the branch adds or changes (`git log --name-status origin/main..HEAD`): `public/seasons/tet/{cursor,cursor@2x,pointer,pointer@2x}.png`
  (generator output, pinned byte for byte by `tet-cursor.test.ts` "committed PNGs equal the generator output byte for byte"),
  `tet-cursor-contact.png` (generator sheet) and the two Playwright overlays (app screenshots with the generated cursor
  drawn on top). None is the reference image: its sha256 matches no tracked image, and it sits in the session scratchpad
  outside the repo (290x145 RGBA, a different size from every committed file). No untracked or ignored copy is in the repo tree.
- Art is drawn as 32-character rows: `scripts/seasons/tet-cursor.mjs` `ARROW_ROWS` (5-colour `ARROW_PALETTE`) and
  `HAND_ROWS` (7-colour `HAND_PALETTE`), turned into pixels by `rowsToImg`. No image input, no sampling, no import of
  the Christmas renderer.

### Acceptance criteria
- [x] 1 Arrow = firecrackers (hotspot 2 2), hand = firework (hotspot 15 15); other cursors unchanged. Evidence:
  `tet-cursor.test.ts` css tests (html rule alone with cursor.png 2 2; `:where(a:any-link)` and the two utilities with pointer.png
  at `HAND_HOTSPOT`; 6 url declarations; resets unchanged) and art hotspot tests (arrow tip unique min x+y; hand
  bounding box centred on (15,15), core colour). Reviewer Playwright, `next dev` on :3258, `/dev/theme?season=tet`, dpr 2:
  html and a plain `<button>` give `image-set(.../tet/cursor.png 1dppx, .../cursor@2x.png 2dppx) 2 2, auto`; link, `.cursor-pointer`
  and a UI `Button` give `.../tet/pointer.png ... 15 15, auto`; text input `text`; disabled cursor-pointer button
  `not-allowed`; `cursor-grab` `grab`; attribute removed `auto`.
- [x] 2 Never with Christmas, and the reverse. Evidence: `christmas-cursor.test.ts` cross-season guard and "tet.css cursor
  block mentions no other season" pass. Playwright `?season=christmas`: html, link, button, cursor-pointer, Button all
  `/seasons/christmas/cursor.png` only; the `?season=tet` probe shows only `/seasons/tet/` urls.
- [x] 3 No custom cursor with coarse pointer, no hover or forced colours. Evidence: media-query tests ("no season cursor rule
  exists outside the media queries"). Playwright forced-colors: html `auto`, link/cursor-pointer `pointer` (the browser's);
  hasTouch+isMobile: the same.
- [x] 4 Art test pins the art. Evidence: byte-equality, size/alpha/8-colour-per-image, 2x nearest-neighbour, halo/outline,
  firecracker (6 red groups, tag red/gold), firework (gold-family count, at least 8 rays), no Christmas crimson, contact-sheet tests all pass.
  Sheet `work/tickets/SIM-257/screenshots/tet-cursor-contact.png` checked: white, dark and Tết red columns, both cursors
  at 32/64 px x4 with magenta hotspot frames, real-size row; the halo reads on all three. Overlays checked: arrow over an
  empty floor tile on `/dev/roommap-busy`, firework centred on the Save button on `/dev/theme`, both with the
  "Overlay ... the real OS cursor is not captured" caption.

Ming verification (carry into the PR):
- Before merge (OQ-339, D232): approve the look from the regenerated contact sheet and the two overlays, plus the plan's
  "Choices for Ming at art review" (raw `<button>` without `cursor-pointer` shows the firecrackers, UI Buttons and seats show
  the firework; hand hotspot 15 15; file names; composition). impl-log notes the tag reads as a rounded
  octagon at 32 px, not a sharp hexagon; Ming may ask for a crisper hexagon.
- After merge: on a real desktop browser (one high-density screen; Chrome/Safari and Windows/Firefox), with Tết and the
  cursor switch on: firecrackers on the page and the map floor, the firework on a link, a button and a map seat; the click
  lands on the tag tip and on the burst centre.

### Issues
None.

Scope: attempt-2 files (`git diff --stat 90ed115c HEAD`) are exactly the plan's file table: script, four PNGs, tet.css,
tet-cursor.test.ts, spec SHL-07 text + OQ-333 annotation (wording matches the plan text), contact sheet, two new overlays,
two mai overlays removed, impl-log/plan/ticket workflow files. `christmas-cursor.test.ts` changed in attempt 1 only. No
High path, no `package.json` / `CLAUDE.md` change.

### Rules (CLAUDE.md)
No violations. R1: scripts, CSS, docs only; layer check green. R2/R6/R7: no DB or API change. R3: no config. R4: planned
files only. R5: checks green, art and CSS tests rewritten for both cursors. D138/D232: original art in code rows, reference
image not in the repo.

### Blockers from review agents
None.

### Nits (do not block)
- The Theme page hint (`src/ui/copy/theme.ts:51`, "Replaces the mouse arrow with a red and gold Lunar New Year one")
  still describes one arrow; with D232 it also replaces the hand. Not in the attempt-2 plan, so it goes to Follow-ups.
- Ming's reference image is still at the session scratchpad `ref/tet-cursor-reference.png` (outside the repo). Delete it
  when the ticket closes so no later step can stage it by mistake.
- Reviewer's `next dev` on :3258 was stopped after the probe.

### Follow-ups (out of scope)
- Update the Tết "Season cursor" hint copy to mention both cursors (firecrackers arrow and firework hand), for example
  "Replaces the mouse arrow and hand with Lunar New Year firecrackers and fireworks."

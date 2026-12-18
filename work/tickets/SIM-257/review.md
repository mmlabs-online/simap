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

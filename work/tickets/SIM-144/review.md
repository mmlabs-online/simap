# Review — SIM-144

## Attempt 1 — 2026-12-07
Verdict: PASS

Reviewed commit 69be4abc (`claude/quirky-allen-7ggpiy`), diff `git diff origin/main...HEAD`.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1592 files, no violations".
- `pnpm test` — exit 0, "Test Files 628 passed | 1 skipped (629); Tests 6458 passed | 7 skipped (6465)" (matches impl-log).
  Re-run of the two touched files (`stocking-cursor.test.ts`, `tokens.test.ts`): 60 passed.
- `pnpm build` — exit 0. Built CSS `.next/static/chunks/26zr85z5_q5f8.css` contains, inside the second `@layer base{…}`
  (after preflight, before `@layer components` / `@layer utilities`):
  `@media (hover:hover) and (pointer:fine) and (not (forced-colors:active)){html[data-season-cursor=on]{cursor:url(/seasons/christmas/cursor.png) 2 2,auto;cursor:image-set(url(/seasons/christmas/cursor.png) 1x, url(/seasons/christmas/cursor@2x.png) 2x) 2 2, auto}…{cursor:text}…{cursor:inherit}}`.
  URL emitted untouched, layer and media query preserved. Tailwind preflight (`node_modules/tailwindcss/preflight.css`)
  sets no `cursor`, and no unlayered `cursor` rule exists in `src/app/globals.css` or `src/styles/`, so the base-layer
  rules cannot override any author cursor.

### Acceptance criteria
- [x] AC1 Stocking replaces the default arrow (desktop pages, sign-in, map background) — evidence:
  `src/styles/seasons/christmas.css:27-35` (rule on `html[data-season-cursor="on"]`, inherited); tests
  `scripts/seasons/stocking-cursor.test.ts:134` and `:140` (selector built from `EFFECT_ATTR["season-cursor"]` /
  `EFFECT_ATTR_ON`, `src/lib/season.ts:62-71`); attribute set on every route by `SEASON_INIT_SCRIPT`
  (`src/lib/season.ts:209`). Controls with UA arrow take the stocking via `:where(...) { cursor: inherit }`
  (`christmas.css:61-77`, test `:185`), per batch question 2 default.
- [x] AC2 Hand, I-beam, grab/grabbing and editor cursors unchanged — evidence: rules in `@layer base` (test `:159`,
  built CSS above) so every Tailwind `cursor-*` utility wins; text-field reset is zero-specificity `cursor: text`
  (`christmas.css:42-59`, test `:165`); no rule targets `a`, `[role=button]` or `cursor-*` (test `:193`). Links keep
  the UA `pointer` (not `auto`), so they are untouched.
- [x] AC3 Click lands on the toe tip — evidence: test `:55` (hotspot (2,2) opaque and the unique top-left-most opaque
  pixel), `:70` ((4,4) opaque at 2x), `:145` (CSS hotspot numbers equal `HOTSPOT`).
- [x] AC4 Touch, forced colours, failed image show the normal arrow — evidence: media query
  `christmas.css:28` (tests `:134`, `:193`), both declarations end with `, auto` and the `url()` fallback precedes
  `image-set` (test `:145`), referenced files exist (test `:206`).
- [ ] AC5 Ming approved the art — not a reviewer item (merge condition). Contact sheet is committed at
  `work/tickets/SIM-144/stocking-contact.png` for the PR; art tests pass.

Technical art constraints (beauty is Ming's call, batch question 5): 32×32 and 64×64, alpha only 0/255, 6 colours
(≤ 8), 2x is exact nearest-neighbour (tests `:35`, `:49`); white halo wraps a dark outline on every edge (test `:74`,
reads on light and dark, confirmed on the contact sheet over white, `#1c1f26` and red); tilted with toe up-left and
cuff bottom-right (test `:88`); committed PNGs byte-equal the generator output (test `:109`); art is literal
hand-authored character rows in `scripts/seasons/stocking-cursor.mjs:27-60`, palette from the Christmas tokens, no
external asset or generator (D138).

### Implementer deviations
1. `src/lib/color/tokens.test.ts:241-244` (out of plan): strips the `@layer base { … }` block before counting season
   token blocks. Justified in impl-log `Out-of-plan files`; required to keep `pnpm test` green after the planned CSS
   append; the token assertions themselves are unchanged. Accepted.
2. Built CSS in `.next/static/chunks/*.css`, not `static/css/` (Next 16 output layout; `.next/static` has no `css`
   dir). The plan's intent (URL emitted untouched) is confirmed above. Accepted.
3. `work/tickets/SIM-144/stocking-contact.png` is a copy of the `.cache/` sheet so the PR carries it (plan AC5 says the
   sheet goes in the PR). Accepted.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: no `src` TS changed; the script test imports `@/lib/season` (lib). R2/R6/R7: n/a. R3: no
config. R4: only cursor art, CSS, tests, and the justified test-parser adjustment. R5: checks green, 16 new tests.
D36: no UI copy.

### Blockers from review agents
None

### Nits (do not block)
- The hotspot (2,2) is a white halo pixel; on a white page the visible tip is the outline pixel at (3,3), so the
  click lands one pixel up-left of the visible corner. This follows the plan ("top-left-most opaque pixel, halo
  included"); mention it to Ming with the art.
- `tokens.test.ts:244`: the greedy `@layer base \{[\s\S]*\n\}` strips to the last top-level `}` in the file, so a
  token block added after the layer block would be dropped silently (the "exactly 2 blocks" assertion would then
  catch it, so the risk is low).
- `christmas.css:42-59`: disabled or read-only text inputs also get the I-beam (UA shows the arrow for disabled
  ones). Harmless.

### Ming verification after merge (from plan; carry into the PR)
- Art review before merge (contact sheet `work/tickets/SIM-144/stocking-contact.png`), approval recorded in
  `ticket.md` Handoff.
- Deployed app, Season cursor on, Chrome / Safari / Firefox / Windows Chrome-Edge, light and dark: stocking replaces
  the arrow; click on a small control lands on the toe tip; hand, I-beam, map grab, editor crosshair stay; Retina uses
  the 64 px art with the hotspot still on the toe (Safari `image-set` hotspot is unverified, Assumption 6); Windows
  high contrast shows the arrow; phone/tablet unchanged.
- Turn Season cursor off on the Theme page, Save: arrow returns at once.
- Not run by implementer or reviewer: real app via `pnpm dev`, touch / forced-colors emulation, Safari/Firefox
  hotspot (impl-log; covered by the items above).

### Follow-ups (out of scope)
- Safari `image-set` cursor hotspot behaviour (plan Assumption 6): if misplaced, add a `-webkit-image-set` declaration
  or drop the 2x image for Safari.

# Review — SIM-200

## Attempt 1 — 2026-12-11
Verdict: REWORK

### Checks (run by reviewer)
Base: `origin/main` = merge-base `bacb42f3` (branch is current).
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0 (route types generated, tsc clean)
- `pnpm check:layers` — exit 0, "check-layers: 2127 files, no violations"
- `pnpm test` — exit 0, 8541 passed | 7 skipped (matches impl-log)
- `pnpm build` — exit 0 (re-run on HEAD, after the implementer's final class tweak)
- `pnpm test:db` — not run (CI-only, no DB change in this diff)

Rendered check (reviewer): `MissionsView` (gate on) and `PointsTabView` (ready) rendered to static markup with the
built CSS from `pnpm build`, screenshotted with Playwright at 390 px and 1280 px.
- 390 px: two cards stacked, each 64 px tall (Points: 358x64 at y 338 and 414; Missions: 326x64).
- 1280 px: two columns side by side (Points: 458x64 at x 16 and 486, same y).
- Sprites load at natural 16 px and display at 32 px (2x), pixelated.
- Keyboard: Tab reaches `/missions/ranking` then `/missions/rules`; after the transition settles the ring is 2 px solid
  `rgb(122,145,92)` = `--color-focus`, offset 2 px.
- Card background measured `rgb(255,255,255)` (see Issue 1).

### Acceptance criteria
- [x] Both pages show the two cards (ranking → `/missions/ranking`, rules → `/missions/rules`) while on, none while off; old link gone — evidence: `ShortcutCards.test.tsx › renders two anchors with hrefs …`, `PointsTabView.test.tsx › shows the two shortcut cards`, `MissionsView.test.tsx › shortcut cards when on; none when off or unknown` (green); `grep -rn 'RankingLink\|rankingCopy.link' src` returns nothing; Cookies tab only exists while the gate is on (`portal-state.ts`), `MissionsView` returns early for off/unknown.
- [x] Whole-card links, >= 64 px, keyboard-operable with visible focus ring, labelled; two columns wide, stacked at 390 px — evidence: `ShortcutCards.test.tsx › cards are whole-card links with size and focus classes`; reviewer render above (64 px height, 1 vs 2 columns, focus ring in `--color-focus`); accessible name = title + hint, icons `alt=""` + `aria-hidden`.
- [x] Header cookie balance still links to My Portal → Cookies — evidence: no change to `src/ui/AppShellView.tsx`; existing `AppShellView.test.tsx:705 › cookieBalance renders in the header … with … Cookies-tab link` (`href="/portal?tab=points"`) green.
- [x] Missions nav item highlighted on `/missions/rules` and `/missions/ranking` — evidence: `nav.test.ts › missions active on /missions/rules and /missions/ranking, not on /mission`; `AppShellView.test.tsx › missions item has aria-current on /missions/rules and /missions/ranking` (green). No source change needed (`isActive` prefix match).
- [x] Trophy sprite 16x16, palette-only, 1 px outline, committed PNG matches generator — evidence: `scripts/sprites/cookie.test.ts › trophy sprite` (3 tests green); colours match style guide §3 as recorded in `docs/art/style-guide.md`.
- [ ] Card matches the approved design (plan: "cream card", mockup `.scard` `background: var(--cream)`) — FAILED, see Issue 1.

Ming verification after merge (carry to PR): look at both pages at 390 px and desktop in the deployed app; cards read
well, focus ring visible with Tab, trophy consistent with the cookie.

### Issues
#### Issue 1 — 🔴 blocker — design fidelity (approved mockup / plan)
- **Where**: `src/ui/points/ShortcutCards.tsx:11` (`CARD` class string)
- **Expected**: cream cards as in the Ming-approved design v2 (`docs/art/mockups/cookie-entry-points.html:39`, `.scard{background:var(--cream)}`; plan.md file table: "cream card"). The cream fill is what sets the shortcut pair apart from the white content cards around it (cookie card, History) in the mockup.
- **Actual**: `bg-surface` (white in light theme, measured `rgb(255,255,255)`), so the shortcut cards look the same as the content cards above and below. The deviation is not recorded in impl-log (only the gap/padding/radius token substitutions are).
- **Fix instruction**: replace `bg-surface` with `bg-cream` in `CARD` (`--color-cream` exists in `src/styles/tokens.css` with light and dark values, and `bg-cream` is already used in `src/ui/points/CookieCelebrationDialog.tsx:129`). Run `pnpm test` (`check-tokens`/`screen-tokens` must stay green) and `pnpm build`; if the token checks reject `bg-cream` here, record why in impl-log under Notes and keep `bg-surface`.

#### Issue 2 — 🟡 should-fix — dark theme
- **Where**: `src/ui/points/ShortcutCards.tsx:32` (`Tile`)
- **Expected**: the icon tile follows the theme like the rest of the card (white in light, as in the mockup).
- **Actual**: hard-coded `bg-white`, so in `[data-theme="dark"]` each card shows a bright white square on a dark card.
- **Fix instruction**: use `bg-surface` for the tile (`--color-surface` is `#ffffff` in light, `#1c1f27` in dark), so light theme is unchanged.

### Rules (CLAUDE.md)
No violations found. R1: UI imports only `next/link`, `../copy/*`, `../CookieIcon`, `../TrophyIcon` (check:layers clean). D36: copy in `src/ui/copy/shortcuts.ts`. R4: every changed file is in the plan's file table (the `CLAUDE.md` and style-guide lines are listed there). No High path touched. R5: new logic has tests.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- `transition-colors` on the card also transitions `outline-color`, so the focus ring fades in from the text colour over ~150 ms before settling on `--color-focus`. Harmless; `transition-[border-color]` would avoid it.
- Mockup shadow is `0 2px 0 #e2ddc9` (a cream "ledge"); `shadow-card` is a reasonable token substitute.

### Follow-ups (out of scope)
- Trophy not in the cookie preview sheet (already noted by the implementer).

## Attempt 2 — 2026-12-11
Verdict: PASS

### Checks (run by reviewer)
Base: `origin/main...HEAD`; rework commit `6aa85bbe` changes only `src/ui/points/ShortcutCards.tsx` (2 lines).
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0 (route types generated, tsc clean)
- `pnpm check:layers` — exit 0, "check-layers: 2127 files, no violations"
- `pnpm test` — exit 0, Test Files 832 passed | 1 skipped; Tests 8541 passed | 7 skipped (token checks green; matches impl-log)
- `pnpm build` — exit 0; built CSS contains `.bg-cream{background-color:var(--color-cream)}` and `.bg-surface{…var(--color-surface)}`
- `pnpm test:db` — not run (CI-only, no DB change in this diff)

### Attempt 1 issues
- Issue 1 (🔴 cream card) — fixed: `src/ui/points/ShortcutCards.tsx:11` `CARD` uses `bg-cream`; `--color-cream` is defined for light (`#f5f3e9`, `src/styles/tokens.css:24,203`) and dark (`#15170f`, `:150`), matching the approved mockup `.scard{background:var(--cream)}`.
- Issue 2 (🟡 dark-theme tile) — fixed: `src/ui/points/ShortcutCards.tsx:32` `Tile` uses `bg-surface` (white in light, `#1c1f27` in dark).

### Acceptance criteria
- [x] Both pages show the two cards while on, none while off; old link gone — unchanged since attempt 1, tests still green.
- [x] Whole-card links, >= 64 px, keyboard-operable, focus ring, labelled; 2 columns wide / stacked at 390 px — layout classes unchanged (only background colours changed); `ShortcutCards.test.tsx` green.
- [x] Header cookie balance still links to My Portal → Cookies — `AppShellView.test.tsx` green, no change to `AppShellView.tsx`.
- [x] Missions nav highlighted on `/missions/rules` and `/missions/ranking` — `nav.test.ts`, `AppShellView.test.tsx` green.
- [x] Trophy sprite 16x16, palette-only, 1 px outline, PNG matches generator — `scripts/sprites/cookie.test.ts › trophy sprite` green.
- [x] Card matches the approved design (cream card) — `bg-cream` in `CARD`, see Issue 1 above.

Ming verification after merge (carry to PR): look at both pages at 390 px and desktop in the deployed app (light and dark theme); cream cards read well, focus ring visible with Tab, trophy consistent with the cookie.

### Issues
None.

### Rules (CLAUDE.md)
No violations. R4: rework touches only `ShortcutCards.tsx` (in the plan's file table). R1: check:layers clean. No High path touched. R5: checks green.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- Carried from attempt 1: `transition-colors` also transitions `outline-color`, so the focus ring briefly fades from the text colour; `transition-[border-color]` would avoid it.

### Follow-ups (out of scope)
- Trophy not in the cookie preview sheet (already noted by the implementer).

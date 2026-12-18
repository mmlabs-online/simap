# SIM-254 consult — frontend-developer (2026-12-18)

(Read-only; no shell was available to the consultant, so all contrast figures are hand-computed: confirm with `pnpm test`, `src/lib/color/tokens.test.ts`, before fixing hex values.)

## Findings
1. **Season registry.** `src/lib/season.ts` `SEASONS` has one entry; `Season` is derived from it, `parseSeason` and `SEASON_INIT_SCRIPT` iterate it, `effectiveEffects` reads the entry's `effects`. Adding `{key:"tet", name:"Tết (Lunar New Year)", effects:["snowfall","season-cursor"]}` covers dropdown order, parsing, the init script and the OQ-128 rule. No migration. `src/lib/season.test.ts` and `src/lib/validate/season.test.ts` have Christmas-only assumptions: add a `tet` case; check nothing asserts `SEASONS.length === 1`.
2. **Token test already covers a new season.** `src/lib/color/tokens.test.ts` `describe("seasons")` requires `src/styles/seasons/<key>.css` for every SEASONS key (no extras), an `@import "../styles/seasons/<key>.css"` in `src/app/globals.css` after tokens.css (christmas at line 3), exactly two blocks `[data-season="tet"]` and `[data-season="tet"][data-theme="dark"]` each setting exactly the 7 tokens `workspace-primary`, `workspace-hover`, `workspace-action`, `workspace-action-hover`, `pixel-primary`, `pixel-hover`, `focus`, and runs `checkPairs` for "tet light"/"tet dark": text 4.5:1 `on-action` on `workspace-action`, `workspace-action-hover`, `pixel-primary`, `pixel-hover`; non-text 3:1 `focus` on canvas/surface/cream/tile, `workspace-primary` and `workspace-action` on surface/canvas, `pixel-primary` on cream/tile/surface (also large-text 3:1 on cream). So the palette file is `src/styles/seasons/tet.css` and the WCAG test is the existing generic suite. The test strips only `@layer base {…}` to the final `}`, so `tet.css` must hold no cursor block now; SIM-257's cursor block must be inside `@layer base`.
3. **Christmas cursor CSS is not season-scoped.** `christmas.css` lines 28–102 key on `html[data-season-cursor="on"]` alone (an `@layer base` block and an `@layer utilities` `.cursor-pointer` rule). `scripts/seasons/christmas-cursor.test.ts` pins that shape (line 134 regex, line 139 selector + `not.toContain("data-season=")`, line 173 utilities selectors, line 214 allowed prefixes); update them in the same ticket.
4. **Theme copy is keyed by effect only.** `src/ui/copy/theme.ts` `effects: Record<EffectKey,{label,hint}>`; `ThemeSettingsView.tsx` `EffectSwitch` (line 154) reads `themeCopy.effects[props.effect]` without the season (available at line 117 via `seasonEffects(form.draft.season)`). `ThemeSettingsView.test.tsx` lines 88–89 reference the flat copy. R1 forbids `src/lib` importing `src/ui/copy`, so labels cannot live in `SEASONS`.
5. **Snow gate is season-blind.** `src/ui/shell/snow-gate.ts` `snowGateOn` checks only `data-season-snow === "on"` and the media queries; its `MutationObserver` filters only that attribute. Under Tết the canvas and rAF loop would mount; `snowLook("tet", …)` returns `null` (`SNOW_LOOKS` has only christmas) so `snow-loop.ts` 65–67 just clears. The gate is the cleaner stop.

## Recommendations
**A. Season entry.** Add `tet` after Christmas; extend `season.test.ts` (`parseSeason("tet")`, `seasonEffects("tet")`, `effectiveEffects`, `SEASON_INIT_SCRIPT` contains "tet"). `seasonOptions()` / `seasonName` read the registry (confirm in `ThemeSettingsView.tsx` and `theme-state`).

**B. Per-season effect copy.** Restructure `theme.ts` effects to a per-season table, `satisfies Record<Season, Record<EffectKey,{label,hint}>>`, plus a helper `effectCopy(season, key)`; Christmas strings byte-identical. Tết: `snowfall` "Falling blossoms", hint "Apricot and peach blossoms and petals drift down over every page. Hidden for members who prefer reduced motion."; `season-cursor` "Season cursor", hint "Replaces the mouse arrow with a red and gold Tết one. Touch screens are not affected." `EffectSwitch` takes `season` (pass `form.draft.season`, non-null whenever effects exist). Update test lines 88–89; add a Tết render test ("Falling blossoms" present, "Snowfall" absent, and the reverse for Christmas).

**C. Scope the Christmas cursor CSS.** Replace every `html[data-season-cursor="on"]` with `html[data-season="christmas"][data-season-cursor="on"]` in both layers, keeping the `:where(…)` wrappers (first rule goes (0,1,1)→(0,2,1), harmless). Update `christmas-cursor.test.ts` lines 134, 138–140, 173, 214 (positive check that every selector contains `data-season="christmas"`). Add a test that `tet.css` has no `cursor:` and no `/seasons/christmas/` URL.

**D. Snowfall draws nothing under Tết until SIM-256.** `src/lib/snow.ts`: `export const hasSnowLook = (season: unknown) => SEASONS.some(s => s.key === season) && SNOW_LOOKS[season as Season] !== undefined`. `snowGateOn` also requires `hasSnowLook(root.dataset.season)`; widen `attributeFilter` to `[EFFECT_ATTR.snowfall, "data-season"]`. SIM-256 only adds `SNOW_LOOKS.tet`. Update `snow-gate.test.ts` fixtures (`season: "christmas"`), add a Tết-gives-false case and a `hasSnowLook` test. No runtime check inside the loop. Stored Tết state stays "snowfall on"; only the layer is suppressed.

**E. Tết palette `src/styles/seasons/tet.css`.** Import after the christmas import in `globals.css`; two blocks with the exact test selectors and a header comment. Proposed values (warmer vermilion than the Christmas crimson `#a6192e`; deep amber light, bright apricot dark):

| Token | Light | Dark |
|---|---|---|
| workspace-primary | #d62a1f | #ec4b32 |
| workspace-hover | #c0221a | #dc3d27 |
| workspace-action | #b3171f | #d8301f |
| workspace-action-hover | #961219 | #bf2517 |
| pixel-primary | #9a6700 | #9c6808 |
| pixel-hover | #7f5200 | #865808 |
| focus | #9a6700 | #f6c445 |

Hand-computed: light on-action/action ≈6.9, /action-hover ≈8.7, /pixel-primary ≈4.9, /pixel-hover ≈6.8, workspace-primary/surface ≈5.0, /canvas ≈4.7, pixel-primary/cream ≈4.4, focus/cream ≈4.4; dark on-action/action ≈4.8, /pixel-primary ≈4.8, workspace-primary/surface ≈4.4, workspace-action/surface ≈3.4, pixel-primary/tile ≈3.1, /surface ≈3.5. Tight margins: light pixel-primary (≈4.87 vs white) and the dark pixel-primary window (≥3:1 on tile #23271c and ≥4.5:1 under white); dark workspace-action similar. If the test fails, darken light pixel-primary to ≈`#8f6100` and nudge dark pixel-primary 1–2 steps.

**F. Checks.** `pnpm test`, `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm schema:check`; drift guards (`validate/season.test.ts`, `org-settings.db.test.ts`) unaffected.

**G. Screenshots.** Theme page and Theme preview under Tết, light and dark, in `work/tickets/SIM-254/screenshots/` (Playwright dev demo). `SeasonPreview` uses `data-season` on a scoped wrapper (`SeasonPreview.test.tsx`), so it should show the new palette without code changes.

## Risks
- Hex values are estimates; a failing pair is a 1–2 step tweak. "Visibly warmer than Christmas" is judged by Ming on screenshots (OQ-330). Dark workspace-primary ≈#ec4b32 is close to the unseasoned orange-red #ed5b35; if too close, push toward #f04a3a and re-verify.
- `christmas-cursor.test.ts` is heavily pinned; grep it for `data-season-cursor` after editing.
- Widening the observer filter is cheap (boolean snapshot).
- `SEASON_INIT_SCRIPT` sets the snow attribute for Tết from cache before first paint; harmless given D.
- No placeholder PNGs or `/seasons/tet/*` URLs (the cursor test checks referenced files exist).

## Open questions
1. Keep a flat `effects` key for Christmas or restructure to `effects[season][key]`? Recommend full restructure + helper.
2. Should the Tết cursor hint say "coming soon" until SIM-257? Recommend no.
3. Snow guard in the gate (recommended, also stops the rAF loop) or only in `SeasonEffects`?

Files looked at: ticket.md, docs/spec-v1.md (SHL-07), src/lib/season.ts, src/lib/snow.ts, src/lib/color/tokens.test.ts, src/styles/seasons/christmas.css, src/app/globals.css, src/ui/copy/theme.ts, src/ui/shell/SeasonEffects.tsx, snow-gate.ts, snow-loop.ts, src/ui/theme/ThemeSettingsView.tsx (+ test), scripts/seasons/christmas-cursor.test.ts, src/styles/tokens.css.

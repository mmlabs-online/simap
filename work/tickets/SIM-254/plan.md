Status: READY

# Plan — SIM-254: Tết season entry and palette (SHL-07)

Gate: plan-approval (P1). Ming approves this plan, including the 5 decisions under *Decisions for Ming to confirm*
(each is the consult's recommendation or the D229 default, so the plan is not blocked).

## Scope summary
- `docs/spec-v1.md` SHL-07 *Season entry* (l.1596–1599): "Key `tet`, display name "Tết (Lunar New Year)" (OQ-328 …
  the name keeps its diacritics). The Admin picks it in the Configurations → Theme dropdown like Christmas; one season
  per org at a time … Manual on and off only, no dates and no automatic switch."
- SHL-07 *Palette* (l.1600–1603): "Lucky red for the workspace (brand) tokens and apricot-blossom gold for the pixel
  (accent) tokens, in light and in dark (OQ-330); only the 7 SHL-04 tokens, same WCAG token test (text 4.5:1, non-text
  3:1), so gold is a deep amber in light mode where it carries white text. The red is visibly warmer than the Christmas
  crimson so the two seasons can be told apart in the Theme preview."
- SHL-07 *Effects* (l.1604–1614): "Tết defines the two existing effect kinds, so the Theme page shows two switches under
  it, both on when the Admin picks Tết (OQ-128 rule) … **Falling blossoms** (effect kind `snowfall`, OQ-331) … The
  Theme page labels the switch "Falling blossoms" with its own hint … Each season's cursor applies only while that
  season is on (the Christmas arrow never shows with Tết, and the reverse)." (Art and motion are SIM-256 / SIM-257.)
- SHL-04 *Season list in code* (l.1462–1466): "To add a season you add a list entry and its palette file, with no
  schema change and no migration."
- SHL-06 amendment (l.1532–1535): "the season entry also gives each of its effects the look and the Admin switch label
  and hint, so the Snowfall kind can carry another season's falling art under another name, e.g. Tết "Falling
  blossoms"; the stored effect key stays `snowfall`, so no data change and no migration."
- D229 / OQ-330 (spec l.5290–5294): "workspace (brand) tokens a warm lucky red (warmer than the Christmas crimson),
  pixel (accent) tokens a deep apricot gold (amber in light mode so white text passes 4.5:1, brighter gold in dark
  mode), focus gold in dark and deep red-orange in light; exact hex values set in the plan and fixed by the token test,
  Ming checks the Theme preview screenshots."
- D229 / OQ-331 (l.5295–5299): "reuse the `snowfall` effect kind (same engine, same stored key, no migration) with a
  Tết look and the switch label "Falling blossoms"".
- D36: UI copy is English in `src/ui/copy/<feature>.ts`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | `parseSeason("tet")` returns `tet`; the Theme dropdown lists "Tết (Lunar New Year)" after Christmas; saving stores `tet` and shows both effect switches on (OQ-128) | `src/lib/season.test.ts` › "SEASONS is christmas then tet …" and "parseSeason keeps a listed key …" (now with `tet`); `src/ui/theme/ThemeSettingsView.test.tsx` › existing "every SEASONS entry is an option …" (order None, Christmas, Tết) and new "tet draft: two switches, both checked"; `src/ui/theme/theme-state.test.ts` › new "selectDraft to tet turns both effects on"; `src/lib/validate/season.test.ts` › new "tet is accepted with both effects" (the PUT body that is stored) |
| 2 | With Tết on, the 7 season tokens take the Tết values in light and dark; WCAG token test passes (text 4.5:1, non-text 3:1); Christmas values unchanged | `pnpm test src/lib/color/tokens.test.ts`: the generic `describe("seasons")` suite now runs a `tet` block (file exists, imported after tokens.css, two exact selectors, exactly the 7 tokens, "tet light"/"tet dark" AA pairs). `git diff src/styles/seasons/christmas.css` shows no change in lines 1–21. Screenshots (light, dark) |
| 3 | Theme page labels Tết's switches "Falling blossoms" and the season cursor with Tết hints; Christmas keeps "Snowfall" and its hints | `ThemeSettingsView.test.tsx` › new "tet draft: Falling blossoms and Tết hints, no Snowfall" and updated "christmas draft: …" (Snowfall present, Falling blossoms absent); `src/ui/copy/theme.test.ts` › new "every season has copy for each effect it defines; Christmas strings unchanged" |
| 4 | With Tết on and its cursor switch on, no element gets the Christmas cursor image; with Christmas on, the Christmas cursor behaves as before | `scripts/seasons/christmas-cursor.test.ts` › updated css tests (every selector carries `data-season="christmas"` together with `data-season-cursor="on"`; no unscoped `data-season-cursor` selector) and new "no other season file references the Christmas cursor or sets a cursor". Scripted check in the dev demo (see Approach step 8): `getComputedStyle(document.documentElement).cursor` is `auto` with `data-season="tet" data-season-cursor="on"` and contains `/seasons/christmas/cursor` with `christmas`; result recorded in impl-log |
| 5 | With Tết on and Falling blossoms on, no snowflakes are drawn | `src/ui/shell/snow-gate.test.ts` › updated "on only with a season that has a snow look …" (tet + `seasonSnow=on` → false) and updated default-observer test (filter now `["data-season-snow", "data-season"]`); `src/lib/snow.test.ts` › new "hasSnowLook: christmas true, tet false until SIM-256, unknown false" and the rewritten "every season that defines snowfall …" test |
| 6 | No migration; `pnpm schema:check` and the season drift guards still pass | `git diff --stat` has nothing under `db/migrations/`; `pnpm schema:check` (DB) green; `season.test.ts` › "migration check uses SEASON_KEY_RE.source" / "… EFFECT_KEY_RE (drift guard)" green; `pnpm test:db src/server/org-settings/org-settings.db.test.ts` green |

All checks: `pnpm test`, `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm schema:check`,
`pnpm test:db` (CI).

## Ming verification after merge
- Theme preview screenshots (light and dark, Tết next to Christmas): the Tết red reads visibly warmer than the
  Christmas crimson and the gold reads as apricot gold (OQ-330). Ming checks these on the PR before merge; after merge,
  a glance at a real org with Tết on (Admin → Theme → Tết → Save) in light and dark.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/season.ts` (l.14–16) | Add `{ key: "tet", name: "Tết (Lunar New Year)", effects: ["snowfall", "season-cursor"] }` after Christmas | Season entry (SHL-07, OQ-328) | No |
| `src/lib/season.test.ts` (l.38–57, 79–86) | Registry order/name test, `parseSeason("tet")`, `seasonEffects("tet")`, `SEASON_INIT_SCRIPT` contains `"tet"` | AC1 | No |
| `src/lib/validate/season.test.ts` | One case: `{ season: "tet", effects: ["snowfall","season-cursor"] }` accepted | AC1 (stored value) | No |
| `src/styles/seasons/tet.css` (new) | Two token blocks, header comment, no cursor block | Palette (AC2) | No |
| `src/app/globals.css` (l.3) | `@import "../styles/seasons/tet.css";` after the christmas import | Token test requires the import | No |
| `src/styles/seasons/christmas.css` (l.30–31, 44, 63, 88–89; header comment l.23–27) | Scope every `html[data-season-cursor="on"]` to `html[data-season="christmas"][data-season-cursor="on"]` (inside the existing `:where(…)` wrappers); token blocks l.1–21 untouched | AC4 | No |
| `scripts/seasons/christmas-cursor.test.ts` (l.127–141, 173, 212–216, + new test) | Pin the scoped selectors; replace `not.toContain("data-season=")`; new "no other season file references the Christmas cursor" | AC4; the file pins the old shape | No |
| `src/lib/snow.ts` (after l.95) | `export function hasSnowLook(season: unknown): boolean` | AC5, pure gate input | No |
| `src/lib/snow.test.ts` (l.168–173 + new) | Rewrite the "every season that defines snowfall has a SNOW_LOOKS entry" test (it would fail for `tet`); add `hasSnowLook` test | AC5 | No |
| `src/ui/shell/snow-gate.ts` (l.6–9, 25) | Gate also requires `hasSnowLook(root.dataset.season)`; observer filter adds `"data-season"` | AC5 | No |
| `src/ui/shell/snow-gate.test.ts` (l.5–11, 51–73) | Fixtures get `season: "christmas"`; Tết case false; filter expectation | AC5 | No |
| `src/ui/copy/theme.ts` (l.14–23) | Per-season effect copy table + `effectCopy(season, key)` helper | AC3 (D36) | No |
| `src/ui/copy/theme.test.ts` (new, or extend if one exists) | Coverage and byte-identical Christmas strings | AC3 | No |
| `src/ui/theme/ThemeSettingsView.tsx` (l.117–124, 154–161) | `EffectSwitch` takes `season` and reads `effectCopy(season, effect)` | AC3 | No |
| `src/ui/theme/ThemeSettingsView.test.tsx` (l.80–91 + new) | Replace flat copy refs; Tết render test | AC1, AC3 | No |
| `src/ui/theme/theme-state.test.ts` | `selectDraft(…, "tet")` → effects both on | AC1 | No |
| `src/app/dev/theme/page.tsx` (new) | Dev-only Theme demo page (404 outside development), `?season=tet|christmas|none&theme=light|dark` | Screenshot rule (CLAUDE.md UI PRs); scripted cursor check (AC4) | No |
| `src/app/dev/theme/ThemeDemo.tsx` (new, `"use client"`) | Renders `ThemeSettingsView` with a local `ThemeForm` (`initialForm`/`selectDraft`/`toggleEffect`), Save no-op; applies the draft to `<html>` with `applySeasonStateToRoot` so the whole page takes the palette | Same | No |
| `work/tickets/SIM-254/screenshots/*.png` (new) | Theme page under Tết light/dark, Christmas light for comparison | CLAUDE.md UI PR rule | No |

No High path is touched (no migration, no auth/config files).

## Data model / migration
None. Season and effect keys are format-checked only (`org_settings.season` check uses `SEASON_KEY_RE`, effects
check uses `EFFECT_KEY_RE`; `tet` matches both). No schema change.

## API contract
None. `PUT /api/org/settings` already accepts any `parseSeason` key (`src/lib/validate/season.ts` l.37), so `tet`
is accepted once it is in `SEASONS`; `GET` returns it unchanged.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/season.test.ts` › "SEASONS is christmas then tet, English names (Tết keeps its diacritics); keys unique" | AC1 order and name |
| `src/lib/season.test.ts` › "parseSeason keeps a listed key and maps everything else to null" (add `tet`; add `"Tet"`, `"TET"`, `"tết"` to the null list) | AC1; diacritics/case edge cases (Domain focus) |
| `src/lib/season.test.ts` › "tet defines snowfall and season-cursor; effectiveEffects keeps both for tet" | AC1, OQ-128 |
| `src/lib/season.test.ts` › "SEASON_INIT_SCRIPT lists tet and its effects" (string contains `"tet"`; run it on a fake storage/document with a cached `tet` + `snowfall,season-cursor` → `data-season="tet"`, both effect attrs `on`, if the existing init-script tests already provide such a harness; otherwise the string check only) | AC1 first paint |
| `src/lib/validate/season.test.ts` › "tet with both effects is accepted" | AC1 stored value |
| `src/ui/theme/theme-state.test.ts` › "selectDraft to tet turns on every effect tet defines; christmas → tet resets to tet's set" | AC1 OQ-128 |
| `src/ui/theme/ThemeSettingsView.test.tsx` › "tet draft: two switches, both checked; option 'Tết (Lunar New Year)' selected; preview has data-season=\"tet\" light and dark" | AC1 |
| `src/ui/theme/ThemeSettingsView.test.tsx` › "tet draft: Falling blossoms and the Tết hints; no Snowfall" | AC3 |
| `src/ui/theme/ThemeSettingsView.test.tsx` › "christmas draft: …" (lines 88–89 via `effectCopy("christmas", …)`, plus `not.toContain("Falling blossoms")`) | AC3 Christmas unchanged |
| `src/ui/copy/theme.test.ts` › "effect copy exists for every effect each season defines; labels and hints non-empty" | AC3, guards future seasons |
| `src/ui/copy/theme.test.ts` › "Christmas effect copy is unchanged" (literal strings from today's `theme.ts` l.16–21) | AC3 |
| `src/lib/color/tokens.test.ts` › (no edit) `describe("seasons") › tet › …` runs automatically from `SEASONS` | AC2 |
| `scripts/seasons/christmas-cursor.test.ts` › updated "css: html[data-season=christmas][data-season-cursor=on] sets the season arrow inside @media …" (regex at l.134) | AC4 |
| `scripts/seasons/christmas-cursor.test.ts` › updated "css selector is scoped to the christmas season" (replaces l.138–141: `selector` = `html[data-season="christmas"][data-season-cursor="on"]`; every `data-season-cursor="on"` occurrence in `cursorCss` is immediately preceded by `[data-season="christmas"]`) | AC4 |
| `scripts/seasons/christmas-cursor.test.ts` › updated utilities selector string (l.173) and allowed-prefix regex (l.214) | AC4 |
| `scripts/seasons/christmas-cursor.test.ts` › new "no other season file sets a cursor or references /seasons/christmas/" (every `src/styles/seasons/*.css` except christmas.css) | AC4 (tet.css) |
| `src/lib/snow.test.ts` › new "hasSnowLook: christmas → true; tet → false (until SIM-256); null, '', 'easter', 5 → false" | AC5 |
| `src/lib/snow.test.ts` › rewritten l.168: "a season that defines snowfall has a SNOW_LOOKS entry, or no look and hasSnowLook false (tet until SIM-256)" — assert christmas defined, tet undefined | AC5; keeps the guard honest (SIM-256 flips tet) |
| `src/ui/shell/snow-gate.test.ts` › "on only with data-season-snow=on, a season with a snow look and no reduced motion / forced colours" (christmas fixtures true; `{season:"tet", seasonSnow:"on"}` false; no season + snow on false) | AC5 |
| `src/ui/shell/snow-gate.test.ts` › "default observer watches data-season-snow and data-season …" (filter `["data-season-snow","data-season"]`) | AC5 season switch re-evaluates the gate |

## Approach
1. **Season entry** — `src/lib/season.ts` l.14–16: append the `tet` entry after Christmas. Nothing else in the file
   changes: `Season`, `parseSeason`, `seasonEffects`, `effectiveEffects` and `SEASON_INIT_SCRIPT` all iterate `SEASONS`.
   `seasonOptions()` / `seasonName()` in `src/ui/theme/theme-state.ts` read the registry, so the dropdown gets
   "Tết (Lunar New Year)" after Christmas. Literal `"Tết"` in source: keep the file UTF-8 (precomposed `ế`, U+1EBF).
2. **Palette** — new `src/styles/seasons/tet.css`, same shape as `christmas.css` l.1–21 (unlayered, header comment, two
   blocks with exact selectors `[data-season="tet"]` and `[data-season="tet"][data-theme="dark"]`, exactly the 7 SHL-04
   tokens, no `@layer` block, no `cursor`). Values (D229/OQ-330; fixed by the token test):

   | Token | Light | Dark |
   |---|---|---|
   | `--color-workspace-primary` | `#d62a1f` | `#ec4b32` |
   | `--color-workspace-hover` | `#c0221a` | `#dc3d27` |
   | `--color-workspace-action` | `#b3171f` | `#d8301f` |
   | `--color-workspace-action-hover` | `#961219` | `#bf2517` |
   | `--color-pixel-primary` | `#9a6700` | `#9c6808` |
   | `--color-pixel-hover` | `#7f5200` | `#865808` |
   | `--color-focus` | `#c2410c` | `#f6c445` |

   Planner re-check of the tight pairs (WCAG relative luminance, by hand): light white/action 6.9, white/pixel-primary
   4.87, pixel-primary/cream 4.37 (≥3), focus `#c2410c`/cream 4.65, /surface 5.2, workspace-primary/canvas 4.7; dark
   white/action 4.81, white/pixel-primary 4.78, pixel-primary/tile 3.11, /surface 3.44, workspace-action/surface 3.41,
   workspace-primary/surface 4.40. If `tokens.test.ts` fails a pair, move that one value 1–2 steps (light
   pixel-primary → `#8f6100`; dark pixel-primary must stay between L≈0.162 and L≈0.183: ≥3:1 on tile `#23271c` and
   ≥4.5:1 under white) and record the change in impl-log. Then add `@import "../styles/seasons/tet.css";` as
   `globals.css` l.4.
3. **Christmas cursor scoped to its season** — `christmas.css`: replace each `html[data-season-cursor="on"]` with
   `html[data-season="christmas"][data-season-cursor="on"]` (l.30, l.31, l.44, l.63, l.88, l.89), keeping the
   `:where(…)` wrappers (zero specificity where it was zero; the bare l.30 rule goes from (0,1,1) to (0,2,1), which only
   matters against other `html` cursor rules, of which there are none). Update the header comment l.23–27 to say the
   arrow applies only while Christmas is on (SHL-07). The `@layer base { … }` / `@layer utilities { … }` structure stays,
   so the token test's strip regex (`tokens.test.ts` l.251) still removes both. Then update
   `scripts/seasons/christmas-cursor.test.ts` as listed above; afterwards grep the test for `data-season-cursor` to make
   sure no stale pin remains. Under Tết the cursor switch therefore leaves the browser cursor until SIM-257 adds its own
   season-scoped block (which must live inside `@layer base`/`@layer utilities` in `tet.css`, so the token test strip
   still works — note this in the `tet.css` header).
4. **Snow gate** — `src/lib/snow.ts`: add
   `export function hasSnowLook(season: unknown): boolean { return SEASONS.some((s) => s.key === season) && SNOW_LOOKS[season as Season] !== undefined; }`.
   `src/ui/shell/snow-gate.ts`: `snowGateOn` = snow attr on **and** `hasSnowLook(root.dataset.season)` **and**
   `!mq.matches`; `defaultObserve` `attributeFilter: [EFFECT_ATTR.snowfall, "data-season"]` so a Christmas → Tết switch
   in an open tab re-evaluates. No change to `SeasonEffects.tsx` or `snow-loop.ts`: with the gate off, the canvas is
   not mounted and no rAF loop runs. The stored effect stays `snowfall` (on); only the layer is suppressed. SIM-256
   only adds `SNOW_LOOKS.tet` and flips the two snow tests. R1: `src/ui/shell` → `src/lib` is allowed.
5. **Per-season effect copy** — `src/ui/copy/theme.ts`: replace the flat `effects` (l.14–23) with
   `effects: { christmas: { snowfall: {…}, "season-cursor": {…} }, tet: { … } } satisfies Record<Season, Record<EffectKey, { label: string; hint: string }>>`
   and export `effectCopy(season: Season, key: EffectKey)`. Christmas strings byte-identical to today. Tết:
   - `snowfall`: label "Falling blossoms", hint "Apricot and peach blossoms and petals drift down over every page.
     Hidden for members who prefer reduced motion."
   - `season-cursor`: label "Season cursor", hint "Replaces the mouse arrow with a red and gold Tết one. Touch screens
     are not affected."

   The copy lives in `src/ui/copy` (D36) keyed by the registry's `Season` type, not in `SEASONS` itself, because R1
   forbids `src/lib` importing UI copy; the "look" half of the SHL-06 amendment stays in lib (`SNOW_LOOKS`, cursor CSS
   per season). `satisfies Record<Season, …>` makes a future season without copy a type error.
6. **Theme page** — `ThemeSettingsView.tsx`: `EffectSwitch` gets a `season: Season` prop and reads
   `effectCopy(props.season, props.effect)`; the caller passes `form.draft.season` (l.117–124; non-null whenever
   `effects.length > 0`, narrow with a guard or `!` with a comment). No other change to the view.
7. **Tests** — as listed; run `pnpm test`, `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`,
   `pnpm schema:check` (and `pnpm test:db` for the org-settings drift guard when a local DB is available; CI runs it).
8. **Dev demo + screenshots + scripted cursor check** — add `src/app/dev/theme/page.tsx` (pattern of
   `src/app/dev/gaming/page.tsx`: dynamic import inside `NODE_ENV === "development"`, else `notFound()`) and
   `ThemeDemo.tsx` (pattern of `GamingDemo.tsx`). The demo takes `?season=` (`tet` default, `christmas`, `none`) and
   `?theme=` (`light`/`dark`), keeps a `ThemeForm` in state (`initialForm`, `selectDraft`, `toggleEffect` from
   `@/ui/theme/theme-state`), and in an effect sets `document.documentElement.dataset.theme` and calls
   `applySeasonStateToRoot(document.documentElement, form.draft)` so the page chrome takes the season palette and the
   effect attributes. Then with `pnpm dev` and Playwright (1280×900):
   - `work/tickets/SIM-254/screenshots/theme-tet-light.png`, `theme-tet-dark.png` (Theme page: dropdown, both
     switches with the Tết labels, light and dark preview);
   - `theme-christmas-light.png` for side-by-side comparison (OQ-330 "visibly warmer");
   - scripted cursor check: on `?season=tet`, `getComputedStyle(document.documentElement).cursor` is `auto` and a
     `.cursor-pointer` element's computed cursor is `pointer`; on `?season=christmas` both contain
     `/seasons/christmas/cursor`. Record the four values in impl-log.
   The PR body embeds the screenshots with `?raw=true` blob URLs (CLAUDE.md UI PR rule). If Playwright cannot run,
   the PR says why.

Rules: R1 (only lib imports from ui/app; dev page → ui, lib; `pnpm check:layers`), R2 (no migration needed), R3 (no
config), R4 (Tết art, motion, cursor image, decor stay in SIM-255/256/257), R5 (tests above), D36 (copy in
`src/ui/copy/theme.ts`), R6/R7 untouched (no server change).

## Specialist input used
`consult-frontend-developer.md`:
- Finding/Rec A (registry entry, tests) — adopted.
- Rec B (per-season copy table + `effectCopy` helper, consult's Tết strings) — adopted (decision 1 below).
- Rec C (scope Christmas cursor CSS, update `christmas-cursor.test.ts`, test that `tet.css` has no cursor) — adopted;
  the new test is generic over every non-Christmas season file.
- Rec D (`hasSnowLook` in the gate, widen the observer filter) — adopted (decision 3). **Added**: the consult missed
  `src/lib/snow.test.ts` l.168 "every season that defines snowfall has a SNOW_LOOKS entry", which would fail for `tet`;
  the plan rewrites it.
- Rec E (palette) — adopted except **light `--color-focus`**: consult proposed amber `#9a6700`; D229/OQ-330 says
  "focus gold in dark and deep red-orange in light", so the plan uses `#c2410c` (planner-checked ≥4.6:1 on cream,
  surface, canvas, tile).
- Rec F (checks), G (screenshots) — adopted; the plan adds a dev demo page because the Theme page needs a sign-in and a
  DB, and no existing dev page renders it.

## Decisions for Ming to confirm (with this plan)
1. Per-season effect copy lives in `src/ui/copy/theme.ts` as `effects[season][effect]` with an `effectCopy()` helper
   (not a flat table with a Tết override; not in `SEASONS`, which R1 forbids). Default: as planned (consult Q1).
2. Tết cursor hint does **not** say "coming soon" while SIM-257 is pending; the switch simply has no visible effect
   until then. Default: as planned (consult Q2).
3. The "no snow under Tết" guard is in the snow gate (stops the canvas and rAF loop), not only in `SeasonEffects`.
   Default: as planned (consult Q3).
4. Palette hex values in Approach step 2, light focus deep red-orange `#c2410c` (per OQ-330, instead of the consult's
   amber). Ming judges warmth on the screenshots; a value tweak after review stays within this ticket.
5. A dev-only page `/dev/theme` is added for screenshots (404 outside development), following `/dev/gaming`.

## Assumptions
- No hotspot: SIM-255, SIM-256, SIM-257 are `BACKLOG` (backlog l.492–494). SIM-256 will touch `snow.ts` /
  `snow.test.ts` / `snow-gate` tests and SIM-257 `tet.css` / cursor tests after this lands; both depend on SIM-254.
- `theme-state.ts` needs no code change (`seasonOptions`/`seasonName` read `SEASONS`); if it holds any Christmas-only
  logic, the implementer records it and adjusts tests only.
- `SeasonPreview` applies `data-season` on its own wrapper, so the preview shows Tết without code change
  (`ThemeSettingsView.test.tsx` l.72–79 pattern).
- Between this ticket and SIM-256, an org that turns on Tết stores `effects = {snowfall, season-cursor}` and sees only
  the palette; that is the ticket's stated interim behaviour.
- Headless Chromium in Playwright reports `(hover: hover) and (pointer: fine)` for the scripted cursor check; if not,
  the CSS tests alone cover AC4 and impl-log says so.
- Estimated diff ≈ 250–300 lines (most of it tests and the dev page): one cycle.

## Blocking questions
None.

## Split proposal
None.

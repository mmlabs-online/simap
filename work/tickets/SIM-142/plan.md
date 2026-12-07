Status: READY

# Plan — SIM-142: Season effects on the device and the Theme page switches

## Scope summary
Spec `docs/spec-v1.md` SHL-06 (lines 1140–1167):
- *Org setting (Admin)* (line 1148): "On Configurations → Theme (SHL-05) the Admin sees, under the season dropdown, one
  switch per effect the chosen season defines: **Snowfall** and **Season cursor** for Christmas (Ming, 2026-12-07).
  "None" or a season without effects shows no switches. The switches are saved with the season by the same Save; their
  state when the Admin picks a season: OQ-128. … changed only by an Admin from `org_roles` or the D86 grant (R6);
  Managers and Users get 403 from the auth wrapper (R7)."
- *Effective rule* (line 1156): "An effect shows only when the org's season is in the list, that season defines the
  effect and its switch is on. Season "None", no row, or a key no longer in the list hides both effects, whatever is
  stored. `GET /api/me` returns the effective effects next to the season."
- *Where and when* (line 1162): "Effects show on every signed-in page and on the sign-in, sign-up, password-reset and
  org-picker screens, following the SHL-04 OQ-104 rule (the effects of the org last used on the device, kept on the
  device with its season). Switching org (AUT-06) shows the new org's effects, or none. A change reaches members as in
  SHL-04 (OQ-105): the Admin and other tabs of the same browser at once; other members on their next `GET /api/me` or
  when the tab becomes visible again. No realtime push. Effects are not required at first paint (unlike the colours)
  but must not shift the layout when they start."

OQ-128 (line 2264, D153): "picking a season in the dropdown turns on every effect it defines in the form (the Admin can
turn them off before Save); nothing is applied until Save. Saving "None" or a season that does not define an effect
clears that effect from the stored list. Orgs that already had Christmas on before SHL-06 ships have no effects until an
Admin turns them on (no backfill, no surprise snow)."

SHL-04 OQ-104 (line 1115): "The sign-in, sign-up and password-reset screens and the org picker show the season of the
org last used on this device … A device with no known org, or whose last org has no season, shows the base theme."
OQ-105 (line 1119): "After an Admin changes the setting, the Admin sees the change at once, and other tabs of the same
browser follow at once. Other members' open tabs pick it up the next time they read `GET /api/me` … or when the tab
becomes visible again (checked at most about every 5 minutes). No realtime push."

`work/decisions.md` D153: OQ-127 to OQ-135 answered with their defaults.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The Theme page shows Snowfall and Season cursor only for Christmas; picking Christmas turns both on in the form; None shows none; Save stores them. | `ThemeSettingsView.test.tsx › "christmas draft: fieldset with legend Effects and two role=switch inputs, labelled, checked per draft"`, `› "None draft: no fieldset, no role=switch"`; `theme-state.test.ts › "selectDraft: picking a season turns all its effects on; None clears; same season keeps the draft effects"`; `theme-flow.test.tsx › "save effects: pick christmas, turn snowfall off, PUT {season, effects}, publish with the server state"`. |
| 2 | After Save, the Admin's tab and its other tabs get the new `<html>` attributes at once; other members on their next `/api/me` or tab-visible re-read. | `publishSeason.test.ts › "applies season and effect attributes, writes both cache keys and .last, event detail carries effects"`; `season-sync.test.ts › "effects-key storage event applies the effects with the cached season"`, `› "visible re-read commits season and effects"`; `flow.test.ts › "readMeResult effects: effective list …"`; manual two-tab check in a local run (`pnpm dev`, Theme page, toggle, Save, watch `<html>` in the second tab's devtools). |
| 3 | On a reload and on the sign-in screen the attributes are present before hydration for the last org; an org without effects leaves no attribute. | `season.test.ts › SEASON_INIT_SCRIPT › "sets data-season-snow / data-season-cursor = on from simap.effects:<org> (account org, then .last)"`, `› "no effects entry, empty entry, unknown keys, or a season lacking the effect -> no effect attribute"`. The init script is the same inline `<head>` script for every route, sign-in included (`src/app/layout.tsx:47`). |
| 4 | The attributes never exist without `data-season`; switching org applies the new org's effects or removes them. | `season.test.ts › "applySeasonStateToRoot: effect attributes only with a listed season that defines them; null season removes all"`, `› SEASON_INIT_SCRIPT › "effects entry with no/unlisted season sets nothing"`, `› "seasonStateFromStorageEvent: …"`; `season.test.ts › "commitSeasonState for another org replaces or removes the attributes"`. |
| 5 | Managers and Users see the existing "Only admins" message, no switches. | `ThemeSettingsView.test.tsx › "forbidden: title, no-access alert, no select, no button"` extended with `not.toContain('role="switch"')`. |

Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` (outputs in impl-log).

## Ming verification after merge
- On the deployed app with Christmas + both effects saved: open two tabs, toggle Snowfall off on the Theme page, Save;
  the other tab's `<html>` loses `data-season-snow` at once (devtools). Sign out: the sign-in screen's `<html>` keeps
  the last org's attributes. Nothing visible changes until SIM-143 (snow) and SIM-144 (cursor) ship.
- An org that had Christmas before this release shows no effect attributes until an Admin turns effects on (OQ-128).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/season.ts` | Add `SeasonState`, the attribute contract (`EFFECT_DATASET`, `EFFECT_ATTR`, `EFFECT_ATTR_ON`), the effects cache (`EFFECTS_CACHE_PREFIX`, `effectsCacheKey`, `parseEffectsList`, `readCachedEffects`, `writeCachedEffects`), `applySeasonStateToRoot`, `commitSeasonState` (replaces `commitSeason`), `seasonStateFromStorageEvent` (replaces `seasonFromStorageEvent`), `readOrgSetting` (replaces `readSeasonSetting`); extend `SEASON_INIT_SCRIPT` (line 110). | Device cache, invariant and init script (pure lib, R1). | No |
| `src/lib/season.test.ts` | Port the replaced-function tests; new cases below. | R5. | No |
| `src/lib/session.ts` | Add `effects?: EffectKey[]` next to `season` (line 12). | Session carries the effective effects. | No |
| `src/lib/identity/flow.ts` | `MeResult.me` and `MeView` ready gain `effects: EffectKey[]`; `readMeResult` (line 149) adds `effects: effectiveEffects(obj.season, obj.effects)`; `viewForMe` (line 86) adds `effects: result.me.effects ?? []`. | `/api/me` → session (OQ-105). | No |
| `src/lib/identity/flow.test.ts` | Add `effects: []` to full-object `toEqual`s (~lines 68, 97, 216); new effects cases. | R5. | No |
| `src/lib/identity/dev-flow.ts` | `DevView` ready gains `effects: EffectKey[]` (line 9). | Type follows `MeView`. | No |
| `src/lib/identity/dev-flow.test.ts` | Add `effects: []` where `season: null` is asserted (lines 17, 76). | Type change. | No |
| `src/ui/auth/AuthGate.tsx` | Session literal (line 259) adds `effects: v.effects`. | Session fill. | No |
| `src/ui/auth/DevGate.tsx` | Session literal (line 134) adds `effects: v.effects`. | Session fill. | No |
| `src/ui/shell/SeasonController.tsx` | Commit `{season, effects}` via `commitSeasonState`; `fetchSetting` uses `readOrgSetting`. | Apply on load / org switch. | No |
| `src/ui/shell/season-sync.ts` | `fetchSetting` returns `SeasonState \| undefined`; storage handler uses `seasonStateFromStorageEvent` + `applySeasonStateToRoot`; visible re-read commits with `commitSeasonState`. | OQ-105 for effects. | No |
| `src/ui/shell/season-sync.test.ts` | Answers become `SeasonState`; new effects cases. | R5. | No |
| `src/ui/shell/publishSeason.ts` | `publishSeason(orgId, state: SeasonState, env)`; event detail `{orgId, season, effects}`. | Admin tab applies at once. | No |
| `src/ui/shell/publishSeason.test.ts` | Port to the new signature; effects assertions. | R5. | No |
| `src/ui/theme/theme-state.ts` | Form holds `SeasonState` for `saved`/`draft`; `initialForm`, `selectDraft` (OQ-128), new `toggleEffect`, `isDirty` on season + effects, `settleSave`/`runSave` with `SeasonState`. | Form state. | No |
| `src/ui/theme/theme-state.test.ts` | Port; new cases. | R5. | No |
| `src/ui/theme/theme-api.ts` | `get`/`put` carry `SeasonState`; `put` always sends `{season, effects}`; `readBody` uses `readOrgSetting`. | PUT contract of SIM-141. | No |
| `src/ui/theme/theme-api.test.ts` | Port; body and fallback cases. | R5. | No |
| `src/ui/theme/ThemeSettingsView.tsx` | Props gain `onToggleEffect(key, on)`; `ReadyForm` renders the effects fieldset between the select block and Preview. | Switches UI. | No |
| `src/ui/theme/ThemeSettingsView.test.tsx` | New switch cases; extend forbidden case; existing cases use `SeasonState` forms. | R5. | No |
| `src/ui/theme/ThemeSettingsPage.tsx` | Pass `onToggleEffect` (noop when forbidden/loading); `ThemeFormPanel` `initial: SeasonState`; `key` includes effects. | Wiring. | No |
| `src/ui/theme/theme-flow.test.tsx` | Port to `SeasonState`; add the effects save flow. | R5. | No |
| `src/ui/copy/theme.ts` | `effectsLabel`, `effectsHint`, `effects` (per `EffectKey`), new `previewCaption`. | D36 copy. | No |
| `src/app/layout.tsx` | Comment on line 46 only: "Sets data-season and the effect attributes (data-season-snow, data-season-cursor) …". No code change (the script constant is extended in lib). | Ticket names the init script; keeps the comment true. | No |

`SeasonPreview.tsx` / `SeasonPreview.test.tsx` are not edited: the caption comes from `themeCopy.previewCaption` and the
test reads the constant. The preview never sets effect attributes.

## Data model / migration
None. Device storage only (localStorage, not a secret):
- New key `simap.effects:<org lower-case>`; value = the effective effects joined with `,` in `EFFECT_KEYS` order (e.g.
  `snowfall,season-cursor`); an empty list removes the key. No JSON, so the init script cannot fail on a parse.
- `simap.season:<org>` and `simap.season.last` keep their exact format (rollback safety: the previous image reads them
  unchanged and ignores `simap.effects:*`).

## API contract
None changed by this ticket. It consumes SIM-141's contract as frozen there: `GET /api/org/settings` → `{season,
effects}` (effects effective), `PUT /api/org/settings` `{season, effects}` → `{season, effects}` (422 `invalid_effect`),
`GET/PATCH /api/me` adds `effects` (effective; `[]` on a failed read).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/season.test.ts` › "attribute contract: EFFECT_ATTR snowfall = data-season-snow, season-cursor = data-season-cursor; EFFECT_DATASET is their camelCase dataset name; value is 'on'; every EFFECT_KEYS key mapped" | Frozen contract for SIM-143/144 |
| `src/lib/season.test.ts` › "effectsCacheKey lowercases the org id and differs from seasonCacheKey" | Cache key |
| `src/lib/season.test.ts` › "parseEffectsList: null/'' -> []; 'season-cursor,snowfall,snowfall,x' -> canonical [snowfall, season-cursor]" | Cache parse |
| `src/lib/season.test.ts` › "readCachedEffects / writeCachedEffects round-trip; [] removes the key; unknown keys dropped on read; throwing storage tolerated" | Cache read/write |
| `src/lib/season.test.ts` › "applySeasonStateToRoot: effect attributes only with a listed season that defines them; null season removes all; data-theme untouched" | AC4 invariant: `{season:null, effects:["snowfall"]}` → no `season`, no `seasonSnow`; `{christmas, ["snowfall"]}` → `seasonSnow = "on"`, no `seasonCursor`; then `{christmas, []}` removes `seasonSnow` |
| `src/lib/season.test.ts` › "commitSeasonState writes the effective effects, leaves simap.season:<org> as the bare key, writes .last when asked" | Cache formats; `{null, ["snowfall"]}` removes both keys |
| `src/lib/season.test.ts` › "commitSeasonState for another org replaces or removes the attributes" | AC4 org switch: commit org A both on, then org B `{christmas, []}` → no effect attributes; then org C `{null, []}` → no `data-season` |
| `src/lib/season.test.ts` › "seasonStateFromStorageEvent: season key uses newValue + cached effects; effects key uses newValue + cached season; other org, .last, null key, non-local -> null" | AC2/AC4 torn-write handling; effects with cached season `null` → `effects: []` |
| `src/lib/season.test.ts` › "readOrgSetting: {season, effects} -> effective state; missing effects -> []; unusable bodies -> undefined" | Sync/theme-api body parse (ported `readSeasonSetting` cases) |
| `src/lib/season.test.ts` › SEASON_INIT_SCRIPT › "sets data-season-snow / data-season-cursor = on from simap.effects:<org> (account org, then .last)" | AC3 incl. `.last` fallback (sign-in screens) |
| `src/lib/season.test.ts` › SEASON_INIT_SCRIPT › "no effects entry, empty entry, unknown keys, or a season lacking the effect -> no effect attribute" | AC3; includes `'__proto__,constructor'` garbage |
| `src/lib/season.test.ts` › SEASON_INIT_SCRIPT › "effects entry with no/unlisted season sets nothing" | AC4 (`simap.season:<org>` missing or `easter`, effects present) |
| `src/lib/season.test.ts` › SEASON_INIT_SCRIPT › "effects key getItem throws -> data-season still set, no effect attribute, no throw" | Inner try isolation (stub `getItem` throwing only for `simap.effects:*`) |
| `src/lib/season.test.ts` › existing SEASON_INIT_SCRIPT cases | Unchanged, still pass |
| `src/lib/identity/flow.test.ts` › "readMeResult effects: effective list; missing, garbage or season null -> []" | `/api/me` parse (`{season:"christmas", effects:["season-cursor","snowfall"]}` → canonical both; `{season:null, effects:["snowfall"]}` → `[]`) |
| `src/lib/identity/flow.test.ts` › "viewForMe ready carries effects ([] when absent)" | Session input |
| `src/ui/shell/season-sync.test.ts` › "effects-key storage event applies the effects with the cached season" | AC2 other tabs |
| `src/ui/shell/season-sync.test.ts` › "season-key storage event removing the season removes the effect attributes" | AC4 |
| `src/ui/shell/season-sync.test.ts` › "visible re-read commits season and effects (cache + attributes)" | AC2 other members |
| `src/ui/shell/season-sync.test.ts` › existing cases ported (answers as `SeasonState`; storage event tests seed the map where the other key is read) | Regression |
| `src/ui/shell/publishSeason.test.ts` › "applies season and effect attributes, writes both cache keys and .last, event detail carries effects; None removes all" | AC2 Admin tab |
| `src/ui/theme/theme-state.test.ts` › "initialForm: saved and draft are the effective state, not dirty" | `{christmas, ["season-cursor","snowfall","x"]}` normalised |
| `src/ui/theme/theme-state.test.ts` › "selectDraft: picking a season turns all its effects on; None clears; same season keeps the draft effects" | OQ-128 |
| `src/ui/theme/theme-state.test.ts` › "toggleEffect: sets/clears a defined effect in canonical order; ignored for an effect the draft season does not define or a None draft" | Form logic |
| `src/ui/theme/theme-state.test.ts` › "isDirty: season change, effect-only change; same set is clean" | Correctness trap (Save enabled on effect-only change) |
| `src/ui/theme/theme-state.test.ts` › "settleSave / runSave: success stores and publishes the server state; failure publishes nothing" | Save |
| `src/ui/theme/theme-api.test.ts` › "get reads {season, effects}; missing effects -> []; body without season -> internal" | GET parse |
| `src/ui/theme/theme-api.test.ts` › "put sends {season, effects} as JSON; an unreadable 2xx returns the sent state; 422 invalid_effect maps the code" | PUT |
| `src/ui/theme/ThemeSettingsView.test.tsx` › "christmas draft: fieldset with legend Effects and two role=switch inputs, labelled, checked per draft" | AC1 (labels from `themeCopy.effects`, `aria-describedby` hints, `min-h-control` row) |
| `src/ui/theme/ThemeSettingsView.test.tsx` › "None draft: no fieldset, no role=switch" | AC1 |
| `src/ui/theme/ThemeSettingsView.test.tsx` › "saving disables the switches"; "effect-only change enables Save" | States |
| `src/ui/theme/ThemeSettingsView.test.tsx` › forbidden case + `not.toContain('role="switch"')` | AC5 |
| `src/ui/theme/theme-flow.test.tsx` › "save effects: pick christmas, turn snowfall off, PUT {season, effects}, publish with the server state" | AC1 Save |
| `src/ui/theme/theme-flow.test.tsx` › existing cases ported (`publish` called with `("org-1", {season, effects})`) | Regression |

## Approach
1. **Lib contract** (`src/lib/season.ts`, R1 lib → lib; builds on SIM-141's `EffectKey`, `EFFECT_KEYS`,
   `SEASONS[].effects`, `seasonEffects`, `parseEffects`, `effectiveEffects`). Frozen for SIM-143/SIM-144:
   ```ts
   export type SeasonState = { season: Season | null; effects: EffectKey[] };
   /** html attribute per effect; present only with data-season, value always EFFECT_ATTR_ON. */
   export const EFFECT_ATTR = { snowfall: "data-season-snow", "season-cursor": "data-season-cursor" } as const satisfies Record<EffectKey, string>;
   export const EFFECT_DATASET = { snowfall: "seasonSnow", "season-cursor": "seasonCursor" } as const satisfies Record<EffectKey, string>;
   export const EFFECT_ATTR_ON = "on";
   export const EFFECTS_CACHE_PREFIX = "simap.effects:";
   export const effectsCacheKey = (orgId: string) => EFFECTS_CACHE_PREFIX + orgId.toLowerCase();
   export function parseEffectsList(raw: string | null | undefined): EffectKey[]; // split(",") → parseEffects
   export function readCachedEffects(storage, orgId): EffectKey[];        // try/catch → []
   export function writeCachedEffects(storage, orgId, effects): void;      // [] removes; else join(",")
   export function applySeasonStateToRoot(root, state: SeasonState): void;
   export function commitSeasonState(env, orgId, state: SeasonState, opts?: { last?: boolean }): void;
   export function seasonStateFromStorageEvent(orgId, e, fromLocal, storage): SeasonState | null;
   export function readOrgSetting(body: unknown): SeasonState | undefined;
   ```
   - **The one invariant**: `applySeasonStateToRoot` calls `applySeasonToRoot(root, season)` and then, for every
     `EffectKey`, sets `root.dataset[EFFECT_DATASET[k]] = "on"` if `k ∈ effectiveEffects(season, effects)`, else
     deletes it. Every runtime path (commit, storage event, publish, controller) goes through it, so an effect
     attribute never exists without `data-season`.
   - `commitSeasonState`: normalise `effects = effectiveEffects(season, effects)`; apply to root; `writeCachedSeason`
     (unchanged format); `writeCachedEffects`; `writeLastOrg` when `opts.last`. Remove `commitSeason` (callers:
     `season-sync.ts`, `SeasonController.tsx`, `publishSeason.ts`, tests).
   - `seasonStateFromStorageEvent`: `null` unless `fromLocal` and `e.key` is `seasonCacheKey(orgId)` or
     `effectsCacheKey(orgId)`. The fired key's value comes from `e.newValue`, the other key is re-read from `storage`;
     result effects through `effectiveEffects`. Two writes in another tab give two events; each yields a consistent
     state. Remove `seasonFromStorageEvent`.
   - `readOrgSetting`: `undefined` for a non-object or no `season` key; else `{season: parseSeason(b.season),
     effects: effectiveEffects(b.season, b.effects)}`. Remove `readSeasonSetting` (callers: `SeasonController`,
     `theme-api`; tests ported).
2. **Init script** (`SEASON_INIT_SCRIPT`, still one string built from lib constants; ES5). After the existing
   `x` check, replace the single assignment by:
   `if(x&&LIST.indexOf(x)>=0){var d=document.documentElement.dataset;d.season=x;try{var f=s.getItem(EFX+o),m=MAP[x]||[];if(f){f=f.split(",");for(var i=0;i<f.length;i++)if(m.indexOf(f[i])>=0)d[ATTR[f[i]]]="on"}}catch(e){}}`
   where `EFX = JSON.stringify(EFFECTS_CACHE_PREFIX)`, `MAP = JSON.stringify(Object.fromEntries(SEASONS.map(s => [s.key, s.effects])))`,
   `ATTR = JSON.stringify(EFFECT_DATASET)`, `"on"` from `EFFECT_ATTR_ON`. The inner try keeps `data-season` when the
   effects read fails; `m.indexOf` admits only effects the season defines (so `ATTR[f[i]]` is always a real key). It
   runs for every route from the root layout, so sign-in, sign-up, reset and the org picker get the last org's effects
   (OQ-104) with the same org resolution as the season (account's org, else `simap.season.last`). No change to
   `layout.tsx` beyond the comment.
3. **Session and `/api/me`**: `Session.effects?: EffectKey[]`; `flow.ts` `readMeResult` adds
   `effects: effectiveEffects(obj.season, obj.effects)` (always an array; an older server without the field gives
   `[]`); `MeView`/`DevView` ready carry `effects`; `AuthGate.tsx:259`, `DevGate.tsx:134` copy `v.effects`.
4. **SeasonController**: `const effects = session?.effects ?? []; const effectsKey = effects.join(",");` layout
   effect deps `[orgId, season, effectsKey]`, body
   `commitSeasonState({storage: localStorage, root: document.documentElement}, orgId, {season, effects: parseEffectsList(effectsKey)}, {last: true})`.
   `fetchSetting` maps the body with `readOrgSetting`. Still never clears on unmount (sign-in keeps the last org's
   state). An org switch mounts a new generation whose commit applies or removes the new org's effects.
5. **season-sync**: `fetchSetting: (signal) => Promise<SeasonState | undefined>`; `onStorage` →
   `seasonStateFromStorageEvent(orgId, e, e.storageArea === storage, storage)` → `applySeasonStateToRoot`; visible
   re-read → `commitSeasonState({storage, root}, orgId, state)`; `onPublish` unchanged (detail now also has `effects`,
   unused there).
6. **publishSeason**: `publishSeason(orgId, state: SeasonState, env)` → `commitSeasonState(env, orgId, state, {last: true})`
   then dispatch `SEASON_PUBLISH_EVENT` with `{orgId, season, effects}`.
7. **Theme API** (`theme-api.ts`): `get(): Promise<ThemeResult<SeasonState>>` (unusable body → `internal`);
   `put(state: SeasonState)` sends `JSON.stringify({season, effects})` always (both keys), returns the server's
   `readOrgSetting` result or, for an unreadable 2xx body, the sent state normalised by `effectiveEffects`.
8. **Theme state** (`theme-state.ts`):
   - `ThemeForm = { saved: SeasonState; draft: SeasonState; status; errorCode }`;
     `initialForm(saved)` normalises effects with `effectiveEffects`.
   - `selectDraft(form, value)`: `season = parseSeason(value)`; if `season === form.draft.season` keep
     `form.draft.effects`, else `effects = [...seasonEffects(season)]` (OQ-128: all on; None → `[]`); resets status.
   - `toggleEffect(form, key, on)`: no-op (returns `form`) unless `seasonEffects(form.draft.season)` includes `key`;
     else adds/removes and re-normalises with `effectiveEffects`; resets status.
   - `isDirty`: `draft.season !== saved.season || draft.effects.join(",") !== saved.effects.join(",")` (both
     canonical).
   - `settleSave(form, ThemeResult<SeasonState>)`, `runSave({form, put, publish, orgId})` with
     `publish(orgId, state)`.
9. **View** (`ThemeSettingsView.tsx`): `ThemeSettingsViewProps.onToggleEffect: (key: EffectKey, on: boolean) => void`.
   In `ReadyForm`, between the select block and the Preview section, render only when
   `seasonEffects(form.draft.season).length > 0`:
   `<fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">` + `<legend className="text-label font-semibold text-text-primary">{themeCopy.effectsLabel}</legend>`
   + `<p>` with `themeCopy.effectsHint` (`text-label text-text-secondary`), then one row per effect of the draft
   season (order from `seasonEffects`):
   `<label className="flex min-h-control cursor-pointer items-center gap-3">` with a native
   `<input type="checkbox" role="switch" checked={…} disabled={saving} aria-describedby={hintId} onChange={(e) => onToggleEffect(k, e.target.checked)}>`
   styled as a track with a knob (literal Tailwind class strings, token colours: off `border-border bg-surface`, on
   `bg-workspace-action`, the knob moves with `checked`/`peer-checked`, so the state is not colour alone; focus ring
   from the existing focus token), then a `min-w-0 flex-1` text block with `themeCopy.effects[k].label`
   (`text-label text-text-primary`) and the hint `<span id={hintId}>` (`text-label text-text-secondary`). `useId`
   per row. Nothing for None. Save stays `disabled={!isDirty(form) || saving}`.
10. **Page** (`ThemeSettingsPage.tsx`): forbidden and loading views pass `onToggleEffect={noop}`; `ThemeLoaded` key
    `` `${s.season ?? ""}:${s.effects.join(",")}` ``; `ThemeFormPanel` `initial: SeasonState`,
    `onToggleEffect={(k, on) => setForm((f) => toggleEffect(f, k, on))}`; `publish: publishSeason`.
11. **Copy** (`src/ui/copy/theme.ts`, D36):
    - `effectsLabel: "Effects"`
    - `effectsHint: "Saved with the season. Every member sees them, like the colours."`
    - `effects: { snowfall: { label: "Snowfall", hint: "Pixel snowflakes fall over every page. Hidden for members who prefer reduced motion." }, "season-cursor": { label: "Season cursor", hint: "Replaces the mouse arrow with a seasonal one. Touch screens are not affected." } } satisfies Record<EffectKey, { label: string; hint: string }>`
    - `previewCaption: "Colours only. Effects show after you save."`
    Others unchanged.
12. Rules: R1 (all new logic in `src/lib`, UI in `src/ui`, no server import; `pnpm check:layers`), R3 (no config), R4
    (no snow/cursor drawing), R5 (tests above), D36 (copy file). Run the four checks and record outputs.

## Specialist input used
- frontend-developer: adopted the separate `simap.effects:<org>` key with a comma-joined value (no JSON), `[]`
  removes, `applyEffectsToRoot`-style single invariant (as `applySeasonStateToRoot`), value `"on"`, object-param commit
  (`commitSeasonState`), re-reading the other key on a storage event, the init-script inner try with the
  season→effects table and attribute map embedded from lib, `readOrgSetting` for sync and theme-api, stable controller
  deps via `effects.join(",")`, publish with effects, `put` always sending both keys, `isDirty` on the canonical set,
  `ThemeFormPanel` key with effects, `role="switch"` checkbox, the test list. Adjusted: replaced (not kept alongside)
  `commitSeason`, `seasonFromStorageEvent`, `readSeasonSetting` to avoid dead code. Rejected "keep effects when
  `/api/me` omits the field" (Assumption 4).
- ux-architect: adopted the fieldset + legend "Effects" between the select block and Preview, rows with `min-h-control`
  labels and hints via `aria-describedby`, native checkbox `role="switch"`, token colours, disabled while saving,
  hidden for None, effects rendered from the season entry (not hard-coded Christmas), copy keyed by `EffectKey`, the
  new `previewCaption`, no effect attributes on preview panels, set comparison in `isDirty`. Rejected visible On/Off
  text and an effects mention on the "Current:" line (Assumption 6). Adjusted the hint copy wording (generic cursor
  text, since the copy is per effect kind, not per season).

## Assumptions
1. **SIM-141 is planned, not built.** This plan uses its frozen names exactly (`work/tickets/SIM-141/plan.md`
   Approach 1 and API contract): `EffectKey`, `EFFECT_KEYS` (`snowfall`, `season-cursor`), `SEASONS[].effects`,
   `seasonEffects`, `parseEffects`, `effectiveEffects`, `GET/PUT /api/org/settings` `{season, effects}` where GET
   `effects` is the effective list, `/api/me` `effects` (effective, `[]` on read failure), 422 `invalid_effect` (copy in
   `src/ui/copy/api.ts` added by SIM-141; the Theme page shows it through `apiErrorMessage`). SIM-142 branches after
   SIM-141 merges; if a name differs in the merged code, the implementer follows the merged code and records it.
2. **Attribute contract (frozen for SIM-143/SIM-144):** `<html data-season-snow="on">` and
   `<html data-season-cursor="on">` (dataset `seasonSnow` / `seasonCursor`), exported as `EFFECT_ATTR`,
   `EFFECT_DATASET`, `EFFECT_ATTR_ON` from `src/lib/season.ts`. Present only when `data-season` is set to a listed
   season that defines the effect and the org's effective list contains it; absent otherwise (never `"off"`). They
   are set (a) before hydration by `SEASON_INIT_SCRIPT` in the root layout `<head>` for every route, sign-in, sign-up,
   password-reset and org-picker screens included, from the org resolved as for the season (account's last org, else
   `simap.season.last`); (b) at runtime only through `applySeasonStateToRoot` (SeasonController commit, season-sync
   storage events and re-read, `publishSeason`). The server never renders them. SIM-143/144 should read them from
   `document.documentElement` (CSS `html[data-season-snow]` / a `MutationObserver` on these attributes), since
   `SeasonController` lives only inside the app shell.
3. **Consult OQ 1 (value):** `"on"`, not the empty string (readable in devtools, simple CSS `[data-season-snow]`
   works either way).
4. **Consult OQ 3 (`/api/me` without effects):** treat as `[]`, like `season ?? null` today. SIM-141 always returns
   `effects`, and on a failed settings read it returns `season: null` too, so the season attribute goes anyway and
   effects cannot outlive it. Keeping stale effects would need a three-state session field for no spec gain.
5. **Consult OQ 4 / UX "re-pick" (same season):** a native `<select>` fires no change when the current option is
   chosen again, so the "same season" branch only matters for programmatic calls; it keeps the draft effects. Any real
   pick of a different season (including None → Christmas, even when Christmas is the saved season) turns all its
   effects on (OQ-128 "picking a season … turns on every effect it defines").
6. **UX open questions:** no visible On/Off text (the knob position is a non-colour cue and `role="switch"` exposes
   the state; the spec asks for none); legend "Effects" at `text-label`; "Season cursor" label per SHL-06; the
   "Current:" line stays the season name only (the switches show the effects).
7. **Consult OQ 2 (init script trust):** the script embeds the season→effects table and only sets an effect the cached
   season defines; it does not trust the cache alone.
8. **Consult OQ 5 (org switch before `/api/me`):** the session (and so `orgId`) arrives together with the effects from
   `/api/me`, so the controller's first commit for the new org applies or removes its effects; no separate clear step.
   Between the org switch and that answer the old attributes may stay briefly, as the season does today.
9. **Rollback:** the previous image never reads `simap.effects:*` and its init script never sets effect attributes;
   leftover entries are harmless. After a roll-forward, a stale entry is shown only while its org's cached season is
   listed and defines the effect, and is overwritten by the next `/api/me` commit.
10. **Write order:** `commitSeasonState` applies the root first, then writes the season key, then the effects key; with
    the re-read rule in another tab every event yields a state that obeys the invariant.
11. **Hotspots:** no ticket is `IN_PROGRESS`, `REVIEW` or `DONE` on these files. In batch 2026-12-07-1, SIM-141 edits
    `src/lib/season.ts` (merges first; this ticket builds on it); SIM-143 is expected to edit `src/app/layout.tsx`
    (mount the snow layer) and possibly `src/lib/season.ts` (flake colours on the season entry); SIM-144 may add
    cursor data to `src/lib/season.ts`. Both depend on this ticket, so they rebase on it; this plan touches only the
    comment in `layout.tsx`.
12. **Size:** about 250 product lines plus about 350 test lines, near the ~400-line guide for product code but one
    cohesive slice: splitting the Theme switches from the device sync would ship either switches with no effect on the
    device or a cache nobody writes.

## Blocking questions
None

## Split proposal
None

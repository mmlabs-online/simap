# Consult — frontend-developer — SIM-142 (2026-12-07)

## Findings
- `src/lib/season.ts`: `SEASONS = [{key,name}]` (SIM-141 adds `effects`). Cache key `simap.season:<org>` holds the bare season; `simap.season.last` holds the last org id. `commitSeason(env, org, season, {last})` applies `data-season`, writes cache and last org. `seasonFromStorageEvent` filters on the season key only. `readSeasonSetting(body)` returns `Season|null|undefined`. `SEASON_INIT_SCRIPT` is a template string from lib constants (org = account's last org, else `.last`; sets `dataset.season` only for a listed key).
- `season-sync.ts`: storage handler, publish event handler, visible re-read (5 min; `fetchSetting` returns only a season). `publishSeason.ts`: `commitSeason` + `SEASON_PUBLISH_EVENT` with `{orgId, season}`.
- `SeasonController`: layout effect commits `session.season` per `[orgId, season]`; never clears attributes on unmount. Session is filled in `AuthGate.tsx:259` and `DevGate.tsx:134` (`season: v.season` from `/api/me`); both need the new field.
- Theme: `theme-state.ts` form `{saved, draft: Season|null, status, errorCode}`; `theme-api.ts` `get`/`put` carry a bare `Season|null` (put sends `{season}` only). `ThemeFormPanel` uses `key={String(loaded.data)}`; `runSave` calls `publish(orgId, season)`. The view: one select, a preview, a dirty-gated Save. `canManageTheme` and the forbidden "Only admins" card exist (AC5 needs only a test that no switch renders).

## Recommendations
1. **Lib (`src/lib/season.ts`, pure, R1-safe).** Reuse SIM-141's `EffectKey` and `effectiveEffects(season, stored)`. Add:
   - `EFFECTS_CACHE_PREFIX = "simap.effects:"`, `effectsCacheKey(org)` (lower-cased).
   - `readCachedEffects(storage, org): EffectKey[]` / `writeCachedEffects`: a comma-joined list of listed keys (no JSON, so the init script cannot throw on parse); empty removes the entry; unknown keys filtered on read.
   - Never change the `simap.season:` format (rollback safety).
   - `applyEffectsToRoot(root, season, effects)`: sets or deletes `data-season-snow` / `data-season-cursor` (dataset `seasonSnow` / `seasonCursor`), value `"on"` (fix the contract for SIM-143/144).
   - Invariant in one function: effects applied only when `season !== null` and `effectiveEffects(season, effects)` contains them (commit, storage event, init).
   - Prefer `commitSeasonState(env, org, {season, effects}, opts)` (object param) over a positional extra; write the cache as effective effects.
2. **Storage events.** Two keys → two events in another tab. The handler re-reads both keys from storage on an event for either key of this org (avoids torn states; AC4). Extend `seasonFromStorageEvent` or add a sibling returning `{season, effects}`; `key === null` → ignore.
3. **Init script.** Extend `SEASON_INIT_SCRIPT` (it already resolves the org), inside an inner try after `data-season` is set so an effects failure cannot drop the season. Only when `data-season` was set: read `simap.effects:<org>`, split on `,`, set the attributes. Embed the key→attribute map and `SEASONS.map(s => [s.key, s.effects])` from the lib (JSON.stringify) so it cannot drift and checks the season defines the effect. ES5, existing escaping; check script-size tests.
4. **Sync (`season-sync.ts`).** `fetchSetting` returns `{season, effects}|undefined` via a new `readOrgSetting(body)` applying `effectiveEffects` (keep `readSeasonSetting`). Visible re-read commits both; `onPublish` detail carries effects. GET returns stored effects, so run them through `effectiveEffects` before commit.
5. **SeasonController.** Read `session.effects` (effective list from `/api/me`); stable deps (`effects.join(",")`). Consider keeping current effects when `/api/me` omits the field (undefined vs `[]`) so a transient failure does not clear attributes.
6. **Publish.** `publishSeason(orgId, season, effects)`; the Admin tab applies at once via `commitSeasonState`; other tabs via storage events.
7. **Theme API/state.**
   - `theme-api.ts`: `get`/`put` use `{season, effects}` (`ThemeSetting`); `put` always sends both; a 2xx with an unreadable body returns the sent values.
   - `theme-state.ts`: `{saved: ThemeSetting, draft: ThemeSetting, …}`. `selectDraft(form, value)`: new season → its effects all on (OQ-128); None → `[]`; re-picking the same season keeps manual switch-offs. `toggleEffect(form, key, on)` only for keys the draft season defines. `isDirty` compares season and a canonical-ordered effect set. `settleSave` stores the server value; `runSave` passes `{season, effects}` to `publish`.
   - Initial form shows stored effects through `effectiveEffects`.
   - `ThemeFormPanel` `key` must include effects (e.g. `season + ":" + effects.join()`).
8. **View.** Under the select, `<fieldset>` + `<legend>` with one native checkbox or `role="switch"` input per effect of the draft season (Snowfall, Season cursor), disabled while saving, nothing for None. Save gated by `isDirty`. Copy in `src/ui/copy/theme.ts` (labels keyed by EffectKey + hint). "Current:" line may mention effects. Preview stays colours only. `useId` per switch; existing focus-visible styling.
9. **R1.** All in `lib` or `ui`; the init script is in lib, already imported by `layout.tsx`.
10. **Tests (Vitest).**
   - lib: cache round trip, unknown keys dropped, empty removes key, `simap.season:` format untouched; `applyEffectsToRoot` (never without season, removes on null); storage events for both keys, other org, `null` key; init script executed in a stub with: no org, season without effects, effects with an unlisted season, a season lacking the effect, `.last` fallback, throwing localStorage (season still set), garbage values.
   - sync: visible re-read commits effects; publish event; effects-key storage events; stale response ignored.
   - theme-state: Christmas turns both on, None clears, same-season re-pick keeps toggles, toggle, dirty with order differences, settle/save publish args, key reset.
   - View: switches only for Christmas, none for None, absent for forbidden, disabled while saving, accessible labels; flow: pick, toggle, Save sends `{season, effects}`, publish called.
   - theme-api: put body, get parse, bad-body fallback.
   - Manual: two tabs, toggle on Theme, reload, sign-in screen, org switch.

## Risks
- Torn updates between two localStorage keys (mitigated by re-reading both).
- Unstable layout-effect deps if the array is passed directly.
- Init script drifting from lib (shared constants; execute the script in tests).
- Rollback: lingering `simap.effects:*` entries are harmless.
- A transient `/api/me` failure wiping effects (see 5).
- SIM-141 not built: pin names (`EffectKey`, `SEASONS[].effects`, `effectiveEffects`, GET/PUT `{season, effects}`, `/api/me` `effects`) and note the dependency.
- Attribute name/value contract with SIM-143/144: fix it in this plan.

## Open questions
1. Attribute value `"on"` vs empty string? (Suggest `"on"`.)
2. Init script embeds the season→effects table, or trusts the cache? (Suggest embedding.)
3. When `/api/me` omits `effects` (error), keep current attributes or clear? (Suggest keep.)
4. Re-picking the same season: keep manual switch state (suggested) or reset to all on?
5. On an org switch before `/api/me` returns, clear attributes for an org with no cached effects? (Suggest yes, via the commit at the org change.)

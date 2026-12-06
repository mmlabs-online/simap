Status: READY

# Plan — SIM-137: Season colour framework and the Christmas palette

Depends on: SIM-136 (merged before this ticket is built; batch 2026-12-06-2 lands PRs one at a time).

## Scope summary
`docs/spec-v1.md` §6 SHL-04 (lines 1019-1064), D146:
- "**A separate axis from light/dark (SHL-02).** The season never changes the member's light/dark choice. In each mode
  it overrides only these brand and accent colour tokens (OQ-102): `--color-workspace-primary`,
  `--color-workspace-hover`, `--color-workspace-action`, `--color-workspace-action-hover`, `--color-pixel-primary`,
  `--color-pixel-hover` and `--color-focus`; the token test fails if a season sets any other token, and a season's
  light and dark palettes set the same tokens. [...] Turning the season off shows the normal light or dark theme again
  with no code change or deploy." (1038-1045)
- "**Contrast.** Every season palette, in light and in dark, meets the same WCAG contrast rules as the base tokens
  (text 4.5:1, non-text 3:1; WCAG 1.4.11). The same automated token test checks it" (1046-1048)
- "**No flash.** [...] The season must already be applied at first paint, the same way the light/dark choice is
  (SHL-02). [...] (for example, the last known season of the active org is kept on the device and checked against the
  org setting after sign-in)." (1049-1053)
- "**Sign-in and pre-org screens (OQ-104).** The sign-in, sign-up and password-reset screens and the org picker show
  the season of the org last used on this device [...] A device with no known org, or whose last org has no season,
  shows the base theme." (1054-1057)
- "**Change reaches members (OQ-105).** After an Admin changes the setting, the Admin sees the change at once, and
  other tabs of the same browser follow at once. Other members' open tabs pick it up the next time they read
  `GET /api/me` [...] or when the tab becomes visible again (checked at most about every 5 minutes). No realtime
  push." (1058-1061)
- "**Applies to every member, no opt-out.** [...] Switching org (AUT-06) shows the season of the new org, or none."
  (1035-1037)
- "**Season list in code.** [...] To add a season you add a list entry and its palette file" (1023-1026)
- Out of scope: decorations of any kind (1062-1064, §10); storage/API (SIM-136); Admin page (SIM-139).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | With a season on, every signed-in page shows the season tokens in light and in dark; the member's light/dark choice is unchanged; off (or unknown key) shows base tokens. | `season.test.ts › commitSeason sets/removes data-season and the cache`; `season.test.ts › parseSeason-driven apply ignores unknown keys`; `flow.test.ts › viewForMe ready carries org and season`; reviewer reads `AppShell.tsx` (controller mounted inside the shell under both gates) and that no code touches `data-theme`. Local run: `pnpm dev`, set the season via `PUT /api/org/settings` (SIM-136) → buttons/focus turn red/green in light and dark; theme toggle still works; set `null` → base orange/olive. |
| 2 | Token test: for each season, light and dark palettes meet the existing AA pairs, set only the 7 allowed tokens and the same tokens in light and dark; the file is imported in `globals.css`. | `pnpm test` → `tokens.test.ts › seasons › <key>: …` (file exists per `SEASONS` key and vice versa; only 7 tokens; light set equals dark set; selectors; imported in globals; light and dark AA pairs on the overlaid maps). |
| 3 | First paint already has the cached season; sign-in and pre-org screens use the season of the device's last used org; base theme when none is known. | `season.test.ts › SEASON_INIT_SCRIPT` cases (account+org pointer, fallback to `simap.season.last`, no pointer, no cache entry); reviewer reads `layout.tsx` (third `<script nonce suppressHydrationWarning>` right after the theme script). Local run: reload with a season on → no orange flash; sign out → sign-in screen keeps the season; clear `simap.season.*` keys → base theme. |
| 4 | Switching org shows the new org's season or none; a change in another tab applies at once; a returning tab re-checks the setting (throttled). | `season-sync.test.ts` (storage event for own org applies; other org / `.last` / non-local storage ignored; visible after ≥ 5 min fetches and applies; within 5 min no fetch; stop aborts and a late answer is dropped; fetch error keeps current; publish event aborts an in-flight re-check and resets the throttle). Org switch: reviewer reads that the controller sits under the generation key (`AuthGate.tsx:621`, `DevGate.tsx:192`) and applies `session.season` in `useLayoutEffect` on mount; `season.test.ts › commitSeason with null removes`. Local run: two orgs, switch → season follows; two tabs same org, change cache key in devtools / via the other tab → applies. |
| 5 | The first-paint script handles missing or unreadable storage and unknown values (falls back to no season). | `season.test.ts › SEASON_INIT_SCRIPT` cases: `getItem` throws, unknown season value, malformed account id / org id, `localStorage` missing (`undefined`) → `dataset.season` unset, no throw. |

## Ming verification after merge
- Palette look (brand acceptability of the red/green with gold focus in dark) on a real screen, including the room map
  with the evening/night `useTimeTint` overlay in dark, and the focus ring on red buttons in both themes. The values are
  AA-checked by the test but chosen without a brand brief (frontend consult open question).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/styles/seasons/christmas.css` (new) | Two blocks: `[data-season="christmas"] { 7 light values }` then `[data-season="christmas"][data-theme="dark"] { 7 dark values }`. No `:root`, no `@layer`, no nesting/media. | Palette (AC1, AC2) | No |
| `src/app/globals.css` | Add `@import "../styles/seasons/christmas.css";` right after line 2 (`tokens.css` import). | Season rules must come after the base tokens, unlayered (AC2) | No |
| `src/lib/identity/device-keys.ts` (new) | Export `ACCOUNT_ID_KEY = "mm_account_id"`, `ORG_ID_KEY_PREFIX = "mm_org_id:"`, `UUID_RE`. | R1: the lib init script needs the names that today live only in ui (`accountId.ts:1-2`, `orgId.ts:1-2`) | No |
| `src/ui/auth/accountId.ts` | Replace lines 1-2 with imports from `@/lib/identity/device-keys`. No behaviour change. | Single source of the key names (consult R-3) | No |
| `src/ui/auth/orgId.ts` | Replace lines 1-2 with imports from `@/lib/identity/device-keys`. No behaviour change. | Same | No |
| `src/lib/season.ts` (SIM-136's file; add, do not fork) | Add the device cache helpers, `commitSeason`, `seasonFromStorageEvent`, `recheckDue`, `readSeasonSetting`, `SEASON_RECHECK_MS`, `SEASON_INIT_SCRIPT` (see Approach 2). | Pure logic, testable without a DOM (AC3-5) | No |
| `src/lib/season.test.ts` (SIM-136's test file if present, else new) | Tests listed below. | R5 | No |
| `src/lib/identity/flow.ts` | `MeResult.me.org?: string` parsed in `readMeResult` (lines 130-133) as a UUID (lowercased via `UUID_RE`), else omitted; `MeView` "ready" (line 58) gains `org: string \| null; season: Season \| null`, set in `viewForMe` (line 77) from `result.me.org ?? null` and `result.me.season ?? null`. | Session needs the token's org and the season (consult R-5) | No |
| `src/lib/identity/flow.test.ts` | Update the "ready" expectations (lines ~62-84) for the two new fields; add org parsing cases to `readMeResult` (line ~177). | Changed shape | No |
| `src/lib/identity/dev-flow.ts` | `DevView` "ready" (line 8) gains `org: string \| null; season: Season \| null` (mirrors `MeView`). | DevGate uses the same path | No |
| `src/lib/identity/dev-flow.test.ts` | Update the two "ready" expectations (lines 12, 65). | Changed shape | No |
| `src/lib/session.ts` | `Session` gains `orgId?: string; season?: Season \| null` (optional so existing literals compile). | Controller reads org and season from the session; SIM-139 reads `orgId` | No |
| `src/ui/auth/AuthGate.tsx` | Line 254: add `orgId: v.org ?? undefined, season: v.season` to the session. | Thread to the shell | No |
| `src/ui/auth/DevGate.tsx` | Lines 129-133: same two fields. | Same, dev mode (no `mm_*` keys there) | No |
| `src/ui/shell/season-sync.ts` (new) | `createSeasonSync(deps)` → `{ start(), stop() }`: storage, publish-event and visibility listeners with throttled re-check (no React). | Controller logic testable in node (no jsdom) | No |
| `src/ui/shell/season-sync.test.ts` (new) | Tests listed below. | R5 | No |
| `src/ui/shell/publishSeason.ts` (new) | `SEASON_PUBLISH_EVENT`, `publishSeason(orgId, season, env?)`: `commitSeason` + `writeLastOrg` + dispatch the in-tab event. For SIM-139. | Same-tab apply (storage event does not fire in the writing tab) | No |
| `src/ui/shell/publishSeason.test.ts` (new) | Tests listed below. | R5 | No |
| `src/ui/shell/SeasonController.tsx` (new) | Thin `"use client"` component, renders `null` (see Approach 4). | Applies the session's season and wires `createSeasonSync` | No |
| `src/ui/AppShell.tsx` | Render `<SeasonController />` as the first child of `ShellWithBadge`'s fragment (line 33-34). | Inside both gates, under the generation key and `ApiFetchProvider` (consult R-6) | No |
| `src/app/layout.tsx` | Import `SEASON_INIT_SCRIPT` from `@/lib/season`; add a third `<script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: SEASON_INIT_SCRIPT }} />` directly after the theme script (after line 44) with a one-line comment. | First paint (AC3) | No |
| `src/lib/color/tokens.test.ts` | Extract the pair checks (lines 168-193) into a shared `checkPairs(label, map)` used by the base `describe.each` and a new `describe("seasons")`; add season file parsing and assertions (see Tests). | AC2 | No |

No file matches a High path in `.claude/loop.config.md`.

## Data model / migration
None (SIM-136 owns the table).

## API contract
None changed. Consumed (from SIM-136): `GET /api/org/settings` → `200 { season: string | null }`; `GET /api/me` → also
`season` (and the existing `org`).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/season.test.ts › SEASON_INIT_SCRIPT › applies the cached season of the account's remembered org` | Seed `mm_account_id` (mixed case UUID), `mm_org_id:<lowercase>`, `simap.season:<org>`=`christmas` → `dataset.season === "christmas"` (AC3) |
| `… › falls back to simap.season.last when no account / no org pointer / malformed ids` | Signed-out and DevGate devices (AC3, OQ-104) |
| `… › leaves dataset.season unset when no org is known, no cache entry, or unknown value` | Base theme fallback (AC3, AC5) |
| `… › getItem throws or localStorage is undefined → no season, no throw` | AC5 |
| `… › key names come from device-keys and seasonCacheKey` (seed storage with the exported helpers, not literals) | Script and helpers cannot drift |
| `src/lib/season.test.ts › seasonCacheKey lowercases the org id` | Cache layout |
| `… › readCachedSeason / writeCachedSeason round-trip; null removes the entry; unknown stored value reads null; throwing storage tolerated` | Cache helpers, empty/null fields |
| `… › readLastOrg / writeLastOrg accept only UUIDs (lowercased)` | Device pointer |
| `… › commitSeason sets/removes data-season and the cache, and writes .last when asked` | AC1 off/unknown → base |
| `… › seasonFromStorageEvent: own org key → parsed season (removed → null); other org, .last, mm_* keys, key null, non-local area → ignore` | AC4 storage path |
| `… › recheckDue: false before 5 min, true at/after 5 min` | Throttle |
| `… › readSeasonSetting: {season:"christmas"} → christmas; {season:null} / unknown key → null; non-object / missing field → undefined (ignore)` | Re-check response parsing |
| `src/lib/identity/flow.test.ts › readMeResult keeps a UUID org (lowercased) and drops a non-UUID org` | Session org |
| `… › viewForMe ready carries org and season (null when absent)` | AC1, AC4 org switch data |
| `src/ui/shell/season-sync.test.ts › storage event for the tab's org applies the season to the root` | AC4 |
| `… › ignores another org's key, the .last pointer and non-local storage events` | Per-tab org (consult Finding 3) |
| `… › visible after ≥ 5 min fetches /api/org/settings and commits the answer; within 5 min does nothing; hidden does nothing` | AC4 re-check |
| `… › fetch error or unreadable body keeps the current season, no retry` | AC4 robustness |
| `… › stop() removes listeners and aborts; a late answer after stop is dropped` | Unmount / org switch (R6 scoping) |
| `… › a publish event for the tab's org aborts an in-flight re-check and resets the throttle; another org's publish is ignored` | No revert after an Admin save |
| `src/ui/shell/publishSeason.test.ts › writes cache and .last, sets data-season, dispatches SEASON_PUBLISH_EVENT; null removes` | SIM-139 hook |
| `src/lib/color/tokens.test.ts › seasons › every SEASONS key has src/styles/seasons/<key>.css and every file is a SEASONS key` | Season list ↔ palette files |
| `… › <key>: imported in globals.css after tokens.css` | AC2 |
| `… › <key>: light block selector is exactly [data-season="<key>"], dark block contains it and [data-theme="dark"]; exactly one of each` | Cascade shape |
| `… › <key>: light and dark set only the 7 allowed tokens and the same set` | AC2, cascade trap |
| `… › <key> light / dark pairs pass AA (text 4.5, large 3, non-text 3)` on maps `base light + season light` and `base light + base dark + season light + season dark` | AC2 contrast |

## Approach
1. **Keys into lib (R1, consult R-3).** Create `src/lib/identity/device-keys.ts`; `accountId.ts` and `orgId.ts` import
   from it. Existing `accountId.test.ts` / `orgId.test.ts` must stay green unchanged.
2. **`src/lib/season.ts` additions** (pure, storage/root injected, every storage access in try/catch):
   - `SEASON_CACHE_PREFIX = "simap.season:"`, `SEASON_LAST_ORG_KEY = "simap.season.last"`,
     `seasonCacheKey(orgId)` (lowercased), `SEASON_RECHECK_MS = 5 * 60_000`.
   - `readCachedSeason(storage, orgId)`, `writeCachedSeason(storage, orgId, season | null)` (null → `removeItem`, so
     the cache does not grow), `readLastOrg(storage)`, `writeLastOrg(storage, orgId)` (UUID only, lowercased).
   - `applySeasonToRoot(root: { dataset: Record<string, string | undefined> }, season | null)` (set or `delete`).
   - `commitSeason({ storage, root }, orgId, season | null, { last?: boolean })` = apply + cache (+ `.last`).
   - `seasonFromStorageEvent(orgId, { key, newValue }, fromLocal)` → `{ season } | null`. `key === null`
     (storage cleared) is ignored: the cache is gone, not the season (keeps the current season until the next read).
   - `recheckDue(lastReadAt, now)`; `readSeasonSetting(body: unknown)` → `Season | null | undefined`.
   - `SEASON_INIT_SCRIPT`: own IIFE with its own try/catch (separate from the theme script so a failure there cannot
     drop `data-theme`). Built with `JSON.stringify` of `ACCOUNT_ID_KEY`, `ORG_ID_KEY_PREFIX`, `SEASON_LAST_ORG_KEY`,
     `SEASON_CACHE_PREFIX`, `SEASONS.map(s => s.key)` and `UUID_RE.source` (SIM-136's `SEASON_KEY_RE` is not needed:
     the script accepts only listed keys). Order: valid `mm_account_id` →
     `mm_org_id:<lowercased>`; if missing/invalid → `simap.season.last`; if still none → stop; read
     `simap.season:<lowercased org>`; set `document.documentElement.dataset.season` only if the value is in the key
     list. Never removes anything (the server never renders `data-season`).
3. **Session plumbing (consult R-5).** `flow.ts`: parse `org` (UUID) in `readMeResult`; `viewForMe` "ready" carries
   `org` and `season` (the season is SIM-136's parsed field, already `parseSeason`-checked). `dev-flow.ts` type follows.
   `Session` gains optional `orgId` / `season`; set them in `AuthGate.tsx:254` and `DevGate.tsx:129-133`. The "profile"
   view is unchanged (it never mounts the shell). The org comes from the verified token via `/api/me`, not from
   `store.orgId()`, so both gates share one path.
4. **Controller.** `src/ui/shell/season-sync.ts`: `createSeasonSync({ orgId, storage, root, win, doc, fetchSetting,
   now })`. `start()` adds `storage` (window), `SEASON_PUBLISH_EVENT` (window) and `visibilitychange` (document)
   listeners; `markRead()` sets `lastReadAt`. Visibility → visible and `recheckDue` → one `fetchSetting(signal)`
   with an `AbortController`; a defined answer → `commitSeason(…, { last: false })` and `markRead()`; errors ignored,
   no retry. Storage → `seasonFromStorageEvent` → `applySeasonToRoot` only (the other tab already wrote the cache).
   Publish event for the same org → abort in-flight, `markRead()`. `stop()` removes listeners, aborts and sets a dead
   flag so late answers are dropped.
   `SeasonController.tsx`: `useSession()`, `useApiFetch()`. `useLayoutEffect([orgId, season])`: if `orgId`,
   `commitSeason({ localStorage, document.documentElement }, orgId, season ?? null, { last: true })` and mark read.
   `useEffect([orgId, apiFetch])`: create/start the sync with `fetchSetting = (signal) => apiFetch("/api/org/settings",
   { signal }).then(r => r.ok ? r.json().then(readSeasonSetting) : undefined)`; return `stop`. Does **not** clear
   `data-season` on unmount, so sign-out and the org picker keep the last org's season (OQ-104) and the next mount
   fixes an org switch. Storage access guarded (helpers already try/catch).
5. **Same-tab publish (for SIM-139).** `publishSeason(orgId, season, env = { storage: localStorage, root:
   document.documentElement, win: window })` → `commitSeason(…, { last: true })` + dispatch
   `new CustomEvent(SEASON_PUBLISH_EVENT, { detail: { orgId, season } })`.
6. **CSS.** `christmas.css` with the frontend consult palette:
   light: workspace-primary `#c62839`, workspace-hover `#b01f30`, workspace-action `#a6192e`, workspace-action-hover
   `#8c1426`, pixel-primary `#1f6b3a`, pixel-hover `#17562d`, focus `#2e7d4f`;
   dark: `#e5484d`, `#d63a45`, `#d0293a`, `#b81f30`, `#2c8049`, `#23693b`, focus `#f2c14e`.
   Light block first, dark block second. Selectors work on any element (SIM-139 previews on wrapper divs): the dark
   block (0,2,0) beats base `[data-theme="dark"]` (0,1,0) and the light season block whatever the order; the
   equal-sets test stops a light value from leaking into dark. Import in `globals.css` after `tokens.css`, unlayered.
   If a pair fails, adjust lightness within the bands in the frontend consult (dark fills: L ≤ 0.183 for white text,
   ≥ 0.157 on tile / ≥ 0.1405 on surface); the test decides.
7. **Token test.** Read `src/styles/seasons/*.css` with `readdirSync`, strip comments, reuse `parseBlocks`; compare
   basenames with `SEASONS.map(s => s.key)` imported from `../season`; run the shared `checkPairs` on the overlaid maps.
8. **Layout.** Third inline script after the theme script, same `nonce` and `suppressHydrationWarning`; `<html>`
   already has `suppressHydrationWarning` (`layout.tsx:37`). No CSP change (`headers.ts:34-35`).
9. Run `pnpm format`, `pnpm typecheck`, `pnpm check:layers`, `pnpm test`, `pnpm format:check`. Manual pass in
   `pnpm dev` (light/dark, reload, org switch, sign-out to sign-in, two tabs, room map night tint).

Rules: R1 — lib code imports lib only (`device-keys.ts`, `season.ts`); ui imports lib via `@/`; `layout.tsx` (pages)
imports lib only; `pnpm check:layers` confirms. R6 — the only data read is `GET /api/org/settings` for the token's org;
late answers after an org switch are dropped (abort + dead flag, and the controller remounts per generation). R7 —
the re-check is a GET, so `apiFetch`'s one re-send on 401/403 is safe. R3 — season keys and org ids are not secrets
(org ids are already stored as `mm_org_id`). R4/R5 — scope limited to the list above; every new helper has tests.
Stack unchanged: no jsdom; scripts tested with `new Function` stubs as in `theme.test.ts:59-83`.

## Specialist input used
- Architect R-1 (depend on SIM-136, extend its `season.ts`): adopted.
- Architect R-2 (`simap.season:<org>` + `simap.season.last`, script order): adopted; `.last` is written only on a
  session-driven apply and on publish, not on re-checks or storage events.
- Architect R-3 (key names into lib): adopted as `src/lib/identity/device-keys.ts`.
- Architect R-4 (separate third script after the theme script): adopted.
- Architect R-5 (org/season through views and `Session`): adopted; `Session` fields optional so existing literals and
  tests compile; "profile" view not extended (never reaches the shell).
- Architect R-6 (mount in `AppShell`, `useLayoutEffect`, no clear on unmount): adopted.
- Architect R-7 (storage event filter): adopted, except `key === null` is ignored rather than applied as "off" (a
  cleared storage is not a server change).
- Architect R-8 (visibility re-check, 5 min, abort, no retry): adopted, moved into a pure `createSeasonSync` so it is
  testable in node.
- Architect R-9 (`publishSeason`): adopted; it also aborts an in-flight re-check through the event so a stale answer
  cannot revert an Admin save.
- Architect R-10 (CSS `:root[...]` selectors): **rejected** per the batch note: SIM-139 previews put `data-season` /
  `data-theme` on wrapper divs, so selectors are `[data-season="christmas"]` and
  `[data-season="christmas"][data-theme="dark"]` (frontend consult shape); specificity still beats base dark.
- Frontend: cascade analysis, unlayered import after `tokens.css`, palette values, overlaid maps for AA, extracting the
  pair checks, file ↔ registry assertion, no jsdom: all adopted. `--shadow-pixel` / `--px-*` stay base (outside the 7
  tokens, D146) — follow-up candidate only.
- Ticket test plan "init script in jsdom": replaced by `new Function` stubs (jsdom would be a stack change).

## Assumptions
- **SIM-136 contract (merged first; names per `work/tickets/SIM-136/plan.md`):** `src/lib/season.ts` exports
  `SEASON_KEY_RE` (`^[a-z][a-z0-9-]{0,31}$`), `SEASONS = [{ key: "christmas", name: "Christmas" }] as const`,
  `type Season` (the key union) and `parseSeason(v: unknown): Season | null` (unknown → null). Not
  `SeasonKey` / `displayName` (the architect consult guessed those). `GET/PUT /api/org/settings` → `{ season }`;
  `GET` and `PATCH /api/me` return `season`; `MeResult.me.season?: Season | null` is parsed in `readMeResult`
  (`flow.ts`) by SIM-136. SIM-136 does not parse `org`; this ticket adds it. Because `PATCH /api/me` also returns
  `season` and `org`, the profile save paths (`DevGate.tsx:177`, AuthGate's equivalent) produce a "ready" view with
  the right season through the same `viewForMe`. If `src/lib/season.test.ts` already exists, add to it.
- **Hotspots:** `src/lib/season.ts`, `src/lib/season.test.ts` and `src/lib/identity/flow.ts` (+ `flow.test.ts`) are
  also edited by SIM-136; built after it merges, so expect a rebase only if built early. SIM-139 will consume
  `publishSeason`, `SEASON_PUBLISH_EVENT` and `Session.orgId`. SIM-138 edits `AppShellView.tsx`, not `AppShell.tsx`.
- **SIM-139 previews:** a light preview inside a dark page needs base light tokens on the wrapper, which have no
  `[data-theme="light"]` rule today; that is SIM-139's concern, not this ticket's.
- Pre-org screens (sign-in, org picker) do not follow storage events or re-checks until the tab enters an org or
  reloads; AC4 is read as signed-in tabs (consult open question 1). "Use another account" keeps the last org's season
  (OQ-104 reading).
- During the short `checking` state of an org switch the old org's season stays until the new shell mounts; fixed by
  `useLayoutEffect` before the new shell paints.
- A hidden tab coming back can now be signed out by the re-check's `apiFetch` if the session really ended; this is the
  existing auth-lost path and correct.
- Shared device may show the previous user's org season before sign-in (Ming accepted, spec line 1057).

## Blocking questions
None

## Split proposal
None (about 350 changed lines of product code plus tests; one cycle).

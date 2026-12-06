## SIM-137 architect consult (read-only)

### Findings
1. **The sign-out path removes the keys the ticket wants to use.** The ticket keys the cache on `mm_account_id` / `mm_org_id:<acct>`. But every way out of a session clears both:
   - `tokenStore.ts:272-276`, `:306-310`, `:337-341` (`forgetStored` + `orgStorage.clear`)
   - session_invalid, `:187-192`

   So after a sign-out, the sign-in screen has no account or org to look up. "Last used org on the device" (spec §6 SHL-04, `docs/spec-v1.md:1054-1057`, OQ-104) needs its own device-level pointer that sign-out leaves alone.
2. **DevGate has no account or org on the client.** The server adds the bearer (`DevGate.tsx:76-79`), so `mm_*` keys never exist in `pnpm dev`. `/api/me` already returns `org` (`src/app/api/me/route.ts:19`), but `readMeResult` drops it (`src/lib/identity/flow.ts:130-138`). `MeView`/`DevView` "ready" carry only tier and email (`flow.ts:58`, `dev-flow.ts:8`). The session type is `{tier,email,orgName?,devToken?}` (`src/lib/session.ts:4`).
3. **The org is per tab.** A tab never adopts another org's token (`tokenStore.ts:259`). On reload, the org comes from `mm_org_id:<acct>` (`tokenStore.ts:99`), which holds the last org picked in any tab. So the first-paint script reading that same key matches what the reload will restore. But a storage event must not move a tab to another tab's org season.
4. **Generation and remounts.**
   - AuthGate gives a new generation on every org switch, because the switch passes through `checking` (`AuthGate.tsx:250-256`). Children sit under `<Fragment key={view.generation}>` (`AuthGate.tsx:621`). A ready → ready re-apply (refreshPermissions, profile save) keeps the generation and only changes `session`.
   - DevGate does the same (`DevGate.tsx:124-134`, `:192`).
   - `(app)/layout.tsx:7-8` renders `<AuthGate><AppShell>…`, so anything inside `AppShell` (`src/ui/AppShell.tsx:58-70`) is inside `ApiFetchProvider` and the generation key, under both gates.
5. **CSP and nonce.**
   - `script-src 'self' 'nonce-…' 'strict-dynamic'` (`src/lib/security/headers.ts:34`).
   - `layout.tsx:35` reads `x-nonce`, and both existing init scripts pass `nonce` and `suppressHydrationWarning` (`layout.tsx:40-50`).
   - `<html suppressHydrationWarning>` (`layout.tsx:37`) already covers a `data-season` attribute the server did not render.
   - The proxy matcher covers every HTML route, including sign-up and reset (`src/proxy.ts:23-31`).
   - Static season CSS needs no CSP change (`style-src 'self' 'unsafe-inline'`, `headers.ts:35`).
6. **Pattern to copy.** `THEME_INIT_SCRIPT` and `SIDEBAR_INIT_SCRIPT` are pure strings in `src/lib`, built with `JSON.stringify` of constants and wrapped in try/catch (`src/lib/theme.ts:37-39`, `src/lib/sidebar.ts:54-56`). Storage helpers take the storage as a parameter (`theme.ts:20-34`).
7. **R1 trap.** The `mm_account_id` / `mm_org_id:` names and the UUID regex live in the ui layer (`src/ui/auth/accountId.ts:1-2`, `src/ui/auth/orgId.ts:1-4`, with the account id lowercased in the key). An init script in `src/lib/season.ts` cannot import them (`scripts/check-layers.mjs:15`, lib → lib only).
8. **CSS cascade.**
   - Base light tokens are `@theme static` (`:root`, `tokens.css:11`, `:93`); dark is `[data-theme="dark"]` (`tokens.css:134`), at the same specificity, so source order decides.
   - A season block written as `[data-season=x]` alone would beat base dark (it is imported later) and leak light colours into dark.
   - `tokens.test.ts:12-16` sorts blocks by whether the selector contains `data-theme`. The test asserting "globals.css defines no colour value" (`tokens.test.ts:332-333`) forces palettes into a separate file.
   - No TS code reads the 7 tokens at runtime (only tests and KitGallery), and `useTimeTint` is time-only. So no repaint hook is needed; checking `useTimeTint` is a manual visual check only.
9. **Overlap with SIM-136.** SIM-136 also edits `flow.ts` ("read the new field") and creates `src/lib/season.ts`. SIM-137's "Depends on: —" understates this.

### Recommendations
- **R-1 Order and split (R4).** Build after SIM-136 merges and set `Depends on: SIM-136`.
  - SIM-137 should assume these from SIM-136: `src/lib/season.ts` exporting `SEASONS` (key, displayName), `type SeasonKey`, and `parseSeason(v: unknown): SeasonKey | null`, with unknown values giving null; `MeResult.me.season: SeasonKey | null` parsed in `readMeResult`; and `GET /api/org/settings` → `{ season }`.
  - SIM-137 adds to the same file and does not fork the registry.
  - If it must start earlier, use a stub with exactly that shape and rebase.
- **R-2 Device cache layout.** Put it in `src/lib/season.ts`, as pure helpers with injected storage:
  - `simap.season:<orgId-lowercase>` = season key. Remove the entry when the season is off, so the cache does not grow.
  - `simap.season.last` = org id of the last org that reached "ready" on this device. Sign-out does not clear it. It covers OQ-104 and DevGate.
  - First-paint script order:
    1. If `mm_account_id` is a valid UUID, read `mm_org_id:<lowercased account id>`.
    2. Otherwise, or if that is missing or invalid, use `simap.season.last`.
    3. Read `simap.season:<org>`.
    4. If the value is in the embedded key list, set `document.documentElement.dataset.season`.
  - Any throw or unknown value sets nothing, so the base theme shows (AC5).
  - Test in jsdom by running the string, as `theme.test.ts` does.
- **R-3 Fix the R1 trap.** Move the storage key names and the UUID regex into lib (for example `src/lib/identity/device-keys.ts`) and have `accountId.ts` / `orgId.ts` import them. Do not copy the literals; if you must, add a test that pins the copies equal.
- **R-4 Script in `layout.tsx`.** Add a third `<script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{__html: SEASON_INIT_SCRIPT}}/>` right after the theme script (`layout.tsx:40-44`). Keep it separate so each init script is tested on its own.
- **R-5 Session plumbing.** Covers "Switching org" and "Applies to every member".
  - `readMeResult` also parses `org`, a UUID string (`flow.ts:130-133`).
  - `MeView` and `DevView` "ready" (and "profile") carry `org` and `season`.
  - `Session` gains `orgId: string | null` and `season: SeasonKey | null` (`session.ts:4`).
  - Set them in `AuthGate.tsx:254` and `DevGate.tsx:129-133`.
  - Use the token's `org` from `/api/me`, not `store.orgId()`, so both gates share one path.
- **R-6 `SeasonController` placement and lifecycle.** Mount `<SeasonController/>` in `AppShell` (`AppShell.tsx:58-66`), not inside the gates.
  - It then sits under the generation key (it remounts on org switch and drops stale state), inside `ApiFetchProvider`, and works the same under DevGate.
  - On mount and when `session.season` changes, use `useLayoutEffect` (no shell flash on switch) to:
    1. set or remove `data-season`;
    2. write or remove `simap.season:<org>`;
    3. write `simap.season.last`.
  - Do **not** clear `data-season` on unmount. Sign-out and the org picker then keep the last org's season (OQ-104), and an org switch is fixed by the next mount.
  - Keep a local "current season" in the controller, initialised from the session. A later visibility re-check or storage event can override it until the next `/api/me`.
- **R-7 Storage event.** Covers "another tab applies at once". Listen on `window` and act only when `e.storageArea === localStorage` and `e.key === "simap.season:"+org` (or `e.key === null` for a clear). Apply `parseSeason(e.newValue)`. Ignore `.last`, `mm_org_id:` and other orgs' keys, because the org is per tab (Finding 3).
- **R-8 Visibility re-check.**
  - On `visibilitychange` to visible, call `GET /api/org/settings` through `useApiFetch`, at most once per 5 minutes since the last known read. The mount from `/api/me` counts as a read.
  - Use an AbortController plus an alive flag so a late answer after an org switch or unmount is dropped. That keeps answers org-scoped (R6).
  - Ignore errors (keep the current season). No retry loop.
  - It is a GET, so `apiFetch`'s one re-send on 401/403 is safe (R7).
- **R-9 Same-tab publish hook for SIM-139.** The Admin page must update its own tab at once, and a storage event does not fire in the writing tab. Export `publishSeason(org, season)` from a ui module next to the controller. It writes the cache, sets the DOM, and sends an in-tab event the controller listens to. It is small and saves SIM-139 from reworking the controller.
- **R-10 CSS shape.** In `src/styles/seasons/christmas.css`:
  - Light: `:root[data-season="christmas"]` (specificity 0,2,0).
  - Dark: `:root[data-season="christmas"][data-theme="dark"]` (0,3,0).
  - Both must win over base `[data-theme="dark"]` whatever the source order. Import it in `globals.css` after `tokens.css`.
  - Generalised test: for each `SEASONS` key, `src/styles/seasons/<key>.css` exists and is imported. Split light and dark by whether the selector contains `data-theme="dark"`. Each block sets only the 7 tokens, and both blocks set the same set. Overlay each block on the base light or dark map, then run the existing AA pair checks (`tokens.test.ts:117` `resolve`).

### Risks
- **Shared device.** The sign-in screen can show the previous user's org season. Ming accepted this (spec:1057). Org ids in localStorage are already done (`mm_org_id`), and season keys are not secrets.
- **Short stale season on switch.** During `checking` between orgs, the old org's season shows until the new controller mounts. It is fixed before the new shell paints (`useLayoutEffect`). Acceptable; no cache-prefetch complexity needed.
- **Pre-org tabs miss storage events.** With the controller only in ready state, a tab on the sign-in or picker screen will not follow another tab's change until it enters an org or reloads. That seems acceptable against AC4 ("change in another tab applies at once" reads as signed-in tabs), but confirm.
- **Merge conflicts with SIM-136** on `flow.ts` and `season.ts` if the two run at the same time.
- **The visibility check could sign the user out.** Its `apiFetch` can reach the auth-lost handler (`AuthGate.tsx:378-381`) when the session really ended. That is correct, but new: a hidden tab coming back can now be signed out by this call, not only by the token renewal.

### Open questions
1. Should pre-org screens follow storage events (a root-level listener outside the gate), or is reload or the next sign-in enough?
2. On an explicit "use other account", should `data-season` stay as the last org's season (the current OQ-104 reading) or be cleared?
3. Is it OK to add `orgId` / `season` to `Session` (lib type, used by both gates) rather than a separate season context?
4. Confirm SIM-136's `GET /api/org/settings` response shape (`{ season }` only) and that SIM-136 parses `season` (and `org`) in `readMeResult`. SIM-137 then only threads them through the views and session.

Files: /home/user/simap/src/app/layout.tsx, /home/user/simap/src/lib/theme.ts, /home/user/simap/src/lib/session.ts, /home/user/simap/src/lib/identity/flow.ts, /home/user/simap/src/lib/identity/dev-flow.ts, /home/user/simap/src/ui/auth/AuthGate.tsx, /home/user/simap/src/ui/auth/DevGate.tsx, /home/user/simap/src/ui/auth/tokenStore.ts, /home/user/simap/src/ui/auth/accountId.ts, /home/user/simap/src/ui/auth/orgId.ts, /home/user/simap/src/ui/AppShell.tsx, /home/user/simap/src/app/(app)/layout.tsx, /home/user/simap/src/proxy.ts, /home/user/simap/src/lib/security/headers.ts, /home/user/simap/src/styles/tokens.css, /home/user/simap/src/lib/color/tokens.test.ts, /home/user/simap/scripts/check-layers.mjs, /home/user/simap/src/app/api/me/route.ts

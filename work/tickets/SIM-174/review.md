## Attempt 1 — 2026-12-10
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0 (next typegen + tsc clean).
- `pnpm check:layers` — exit 0, "check-layers: 1992 files, no violations".
- `pnpm test` — exit 0, Test Files 779 passed | 1 skipped; Tests 7948 passed | 7 skipped (matches impl-log).
- `pnpm build` — exit 0, "Compiled successfully".
- `pnpm test:db` — not run (CI-only; diff has no DB/server change).

### Acceptance criteria
- [x] The total equals the sum of each org's own earned total, computed in the browser only — evidence: `cross-org.test.ts › sums earnedAllTime of the counted orgs`, `useCrossOrgTotal.test.ts › calls /api/points/me once per org with that org's token and sums` (pass); `git diff --stat origin/main...HEAD` has no `src/server/**` or `src/app/api/**` file.
- [x] No server code reads or sums points across orgs (R6, D161); `check:layers` passes — evidence: no server/api change in the diff; check:layers clean.
- [x] A failing or points-off org is skipped with a note; no other person can see the total — evidence: `cross-org.test.ts › skips points_off and failed orgs and names them`, `useCrossOrgTotal.test.ts › points_off and a failing mint or call are skipped…`, `CrossOrgTotalView.test.tsx › lists skipped orgs by name`; only `GET /api/points/me` is called, nothing posted or stored.
- [x] Labelled and usable at 390 px — evidence: `CrossOrgTotalView.test.tsx › region is labelled` (section + sr-only h2), `› loading and error with retry`; `CrossOrgTotalView.tsx` uses `min-w-0 break-words`, flex column, no fixed widths.

Ming verification after merge (carry to PR): an account in two real orgs (points on in both) shows the right sum on My Portal → Points, a points-off org is named as skipped, at 390 px on a phone. Not checkable under `pnpm dev` (DevGate has no provider, section hidden).

### Issues
#### Issue 1 — 🔴 blocker — correctness / repeated token mints
- **Where**: `src/ui/auth/AuthGate.tsx:618-624` (source object built on every render) together with `src/ui/points/useCrossOrgTotal.ts:65` (`useCallback(..., [source])`) and `:72` (`useEffect(..., [reload])`).
- **Expected**: The cross-org total loads once when the Points tab opens (and on Retry). Unrelated Gate re-renders do not re-mint tokens.
- **Actual**: `crossOrgSource` is a new object literal on every `Gate` render, so the context value changes, `reload` gets a new identity and the effect re-runs: a full new round of `listOrgs` + N `/auth/token` mints (each holding the shared refresh lock, up to 20 s wait) + N `/api/points/me` calls, and the card flips back to "loading". Gate re-renders while `ready` on: the org list arriving after ready (`AuthGate.tsx:186`, so every first load does it twice), opening/closing the org switcher (`:455`, `:458`, `:464`, `:650`), permission refresh (`:255`), etc.
- **Fix instruction**: Make the source stable. In `Gate`, build it with `useMemo(() => ({ listOrgs: …, mintForOrg: store.mintForOrg }), [store, client])` (or a `useRef` set once), placed with the other hooks near the top of `Gate` (before any conditional return, not inside the `switch`). `store` and `client` come from `rt` and are stable. No other change needed in the hook.

#### Issue 2 — 🟡 should-fix — UX (single-org accounts)
- **Where**: `src/ui/points/CrossOrgTotal.tsx:11-17`, `useCrossOrgTotal.ts:51` (initial state `loading`).
- **Expected**: Plan: "renders nothing when … the account has fewer than 2 orgs".
- **Actual**: With one org (the common case) the "Adding up your points in each organization…" card renders on every tab open, a token is minted and `/api/points/me` is called a second time, then the card disappears (layout shift).
- **Fix instruction**: In `loadCrossOrgTotal`, return early with `{ total: 0, counted: [], skipped: [], orgCount: orgs.length }` when `orgs.length < 2` (no mint, no call), and add a test for it. Keep the loading view, but this at least removes the extra mint/call; optionally render `null` while `loading` until the org count is known (e.g. split listing from summing) so single-org users see no flash.

### Rules (CLAUDE.md)
No violations found. R1: new files are ui/lib only, `check:layers` clean (`CrossOrgSource` type in `src/lib/points/cross-org.ts`, UI reads the store only through `src/ui/auth/cross-org-context.tsx`). R6/D161: one org per call with that org's own token, no server change. R7: no route handler change. R3: tokens stay in closures, not logged or stored. D36: copy in `src/ui/copy/points.ts`. R4: all changed files are in the plan's file list.

### Blockers from review agents
None.

### Nits (do not block)
- `useCrossOrgTotal.ts:54` `reload` returns early when `source` is null but state stays `loading`; harmless because `CrossOrgTotal` returns `null` first, but the state is misleading.
- `AuthGate.tsx:14` new `import type { CrossOrgSource }` sits between `@/lib/identity/*` imports; group it after them.
- The hook itself (`useCrossOrgTotal`) has no render test (only `loadCrossOrgTotal`); acceptable given no hook renderer, but a stable-source regression would be worth a test if one is added later.

### Follow-ups (out of scope)
- Reuse the live token for the current org instead of minting it again (impl-log follow-up).
- Pass the Gate's already-loaded `view.orgs` into the source to avoid a second `/auth/orgs` call.

## Attempt 2 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0 (2099 files, correct format).
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "check-layers: 1993 files, no violations".
- `pnpm test` — exit 0, Test Files 780 passed | 1 skipped (781); Tests 7951 passed | 7 skipped (7958) (matches impl-log Attempt 2).
- `pnpm build` — exit 0, "Compiled successfully".
- `pnpm test:db` — not run (CI-only; the diff has no DB, server or api change).

### Acceptance criteria
- [x] The total equals the sum of each org's own earned total, computed in the browser only. Evidence: same tests as Attempt 1 still pass; `git diff --stat origin/main...HEAD` has no `src/server/**` or `src/app/api/**` file.
- [x] No server code reads or sums points across orgs (R6, D161); `check:layers` passes. Evidence: no server or api change; check:layers clean.
- [x] A failing or points-off org is skipped with a note; no other person can see the total. Evidence: Attempt 1 tests still pass (`cross-org.test.ts`, `useCrossOrgTotal.test.ts`, `CrossOrgTotalView.test.tsx`).
- [x] Labelled and usable at 390 px. Evidence: `CrossOrgTotalView.test.tsx › region is labelled`; view unchanged since Attempt 1.

Ming verification after merge (carry to PR): an account in two real orgs (points on in both) shows the right sum on My Portal → Points, a points-off org is named as skipped, at 390 px on a phone. Not checkable under `pnpm dev`.

### Attempt 1 issues and security 🟡: resolved
- Issue 1 (🔴 re-mint on every Gate render) and the matching security-review 🟡: fixed. `src/ui/auth/cross-org-context.tsx:26-37` `useCrossOrgSourceFor` memoises on `[store, client]`. It is called unconditionally at `src/ui/auth/AuthGate.tsx:123`, with the other top-level hooks and before any `switch`/return. `store` and `client` come from `getAuthRuntime()`, a module singleton (`src/ui/auth/runtime.ts:29-41`) set once in `IdentityGate`'s mount effect, so the source identity is stable. `useCrossOrgTotal`'s `reload`/effect therefore run once per mount (and on Retry). Evidence: `cross-org-context.test.tsx › returns the same source across re-renders with the same store and client` (pass). That test emulates `useMemo` through `vi.mock("react")` because there is no DOM renderer. The emulation is deps-aware, so the test does check that the deps are right.
- Issue 2 (🟡 single-org extra mint and call): fixed. `src/ui/points/useCrossOrgTotal.ts:25` returns early when `orgs.length < 2`. Evidence: `useCrossOrgTotal.test.ts › makes no mint and no call for an account with fewer than 2 orgs` (pass). The brief loading card still shows for single-org accounts until the org list returns. Attempt 1 marked that part optional, and impl-log Attempt 2 records it.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: the changes are ui-only, and `cross-org-context.tsx` imports only types from `./identityClient`/`./tokenStore` and lib. check:layers is clean. R6/D161, R7, R3: unchanged from Attempt 1, and the rework adds no new call, storage or log. R4: the one new file `src/ui/auth/cross-org-context.test.tsx` is listed under impl-log `Out-of-plan files` and is the test for the requested fix, so it is justified. R5: the new logic has tests.

### Blockers from review agents
None. (The security-review 🟢 items are optional hardening and are not addressed. They are listed under Follow-ups.)

### Nits (do not block)
- Attempt 1 nits are still open: `useCrossOrgTotal.ts` `reload` leaves state `loading` when `source` is null (harmless), and the import grouping in AuthGate is now moot because the import was removed.
- `cross-org-context.test.tsx` checks the memo deps but not the mount-once effect itself. A render-level test would be better if a DOM renderer is added later.

### Follow-ups (out of scope)
- Reuse the live token for the current org instead of minting it again.
- Pass the Gate's loaded org list into the source to avoid a second `/auth/orgs` call.
- Hide the loading card for single-org accounts (split org listing from summing).
- Security 🟢: `mintForOrg` session-epoch check / AbortSignal to stop the mint queue after sign-out.
- Check whether Identity `/auth/token` with `org_id` has server-side side effects (e.g. "last org") when minting for every org.

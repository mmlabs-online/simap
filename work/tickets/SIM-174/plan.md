Status: READY

# Plan — SIM-174: Points tab: own total across all my orgs (browser-side)

## Scope summary
- `docs/spec-v1.md` PTS-08 bullet 3: "**Own total across orgs** (D161): the Points tab can show "All my orgs: N earned", the sum of the account's own earned totals in each org it belongs to where points are on. The browser lists the orgs (AUT-06), gets a token per org and calls each org's own-balance endpoint; nothing is summed on the server and no other person sees it (OQ-148)."
- PTS constraints (spec ~line 2166): "no server query reads or sums points across orgs, and an Admin never sees cross-org totals." SYS-01 (~line 1041): "no server endpoint reads or sums it across orgs, including for the account's own cross-org total (PTS-08)."
- OQ-148 answered with the default (D167): browser assembly, "from each org where points are on, with that org's token; P4".
- Ticket scope: "Orgs with points off or failing calls are skipped and named; nothing is stored or sent back." Out of scope: "Any server endpoint that reads more than one org."
- CLAUDE.md R6 (points rule, D161), R1 (layers).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The total equals the sum of each org's own earned total, computed in the browser only. | Unit `cross-org.test.ts › sums earnedAllTime of the counted orgs`; hook test `useCrossOrgTotal.test.ts › calls /api/points/me once per org with that org's token and sums`; `git diff --stat` shows no `src/server/**` or `src/app/api/**` change. |
| 2 | No server code reads or sums points across orgs (R6, D161); `check:layers` passes. | `pnpm check:layers`; diff touches no `src/server/**` / `src/app/api/**`; no new route. |
| 3 | A failing or points-off org is skipped with a note; no other person can see the total. | Unit `cross-org.test.ts › skips points_off and failed orgs and names them`; `CrossOrgTotalView.test.tsx › lists skipped orgs by name`; no write/POST of the total anywhere (grep in diff: only `GET /api/points/me`). |
| 4 | Labelled and usable at 390 px. | `CrossOrgTotalView.test.tsx › has a labelled region and a retry button` (role/aria); markup uses `min-w-0`, wrapping flex column, no fixed widths; reviewer checks the classes at 390 px in `pnpm dev`. |

## Ming verification after merge
- An account in two real orgs (points on in both) shows the right sum on My Portal → Points, a points-off org is named as skipped, at 390 px on a phone. (`pnpm dev` uses the dev token and has no Identity session, so the section is hidden there; see Assumptions.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/points/cross-org.ts` | New pure module: `CrossOrgOrgResult` type, `sumCrossOrg(results)` → `{ total, counted, skipped[{id,name,reason}] }`, `mapWithLimit(items, limit, fn)` | Pure logic first; sum and skip rules | no |
| `src/lib/points/cross-org.test.ts` | New unit tests | R5 | no |
| `src/ui/auth/tokenStore.ts` | Add `mintForOrg(orgId): Promise<string>`: one-off `client.token(accountId, orgId)` under the same refresh `lock`; never touches `token`, `orgId`, `generation`, the channel, storage or timers | Needs a token per org without switching the tab's org (D7 flow reused: same `client.token(account, org)` as `selectOrg`) | no |
| `src/ui/auth/tokenStore.test.ts` | Add tests: mint does not change `getToken()`/`orgId()`, is not broadcast, rejects with the `AuthError` | R5 | no |
| `src/ui/auth/cross-org-context.tsx` | New: `CrossOrgSourceProvider` / `useCrossOrgSource()` (returns `null` when absent) with `{ listOrgs(): Promise<OrgChoice[]>; mintForOrg(id): Promise<string> }` | UI may not import the store directly from points code; same pattern as `api-fetch-context.tsx` | no |
| `src/ui/auth/AuthGate.tsx` | In the `ready` branch wrap children with `CrossOrgSourceProvider` built from `client.orgs(store.accountId())` and `store.mintForOrg` (about 6 lines; lines ~616-630) | Provide the source | no |
| `src/ui/points/useCrossOrgTotal.ts` | New hook: lists orgs, for each (concurrency 3) mints a token, builds a throwaway `createApiFetch({ getToken: (rejected) => rejected ? null : token, onAuthLost: noop })`, calls `createPointsMemberApi(f).me()`, maps to `CrossOrgOrgResult`, then `sumCrossOrg`; state `loading / ready / error`, `reload` | Browser-side assembly | no |
| `src/ui/points/useCrossOrgTotal.test.ts` | New hook/logic tests with fake source and fake fetch | R5 | no |
| `src/ui/points/CrossOrgTotal.tsx` | New container: reads `useCrossOrgSource()`; renders nothing when null or when the account has fewer than 2 orgs | Ticket file list | no |
| `src/ui/points/CrossOrgTotalView.tsx` | New pure view: "All my orgs: N earned", skipped note naming orgs, loading, error + retry | Testable view | no |
| `src/ui/points/CrossOrgTotalView.test.tsx` | New view tests | R5 | no |
| `src/ui/points/PointsTabView.tsx` | Render the `CrossOrgTotal` slot below `PointsCard` (optional prop `crossOrg?: ReactNode` so existing view tests stay pure) | Place on the Points tab | no |
| `src/ui/points/PointsTab.tsx` | Pass `<CrossOrgTotal />` into the slot; hide it when this org is points-off (`off`) is NOT done (other orgs may be on) | Wiring | no |
| `src/ui/copy/points.ts` | Add `crossOrg` copy: label, `total(n)`, loading, skipped notes (`points off`, `could not be read`), retry | D36 | no |

## Data model / migration
None.

## API contract
None. Only the existing `GET /api/points/me` is called, once per org, each with that org's own token. No new or changed endpoint.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/points/cross-org.test.ts › sums earnedAllTime of the counted orgs` | AC1 |
| `› total is 0 and counted is empty when every org is skipped` | empty/edge |
| `› skips points_off and failed orgs and names them` (keeps order of input; names NFC with Vietnamese diacritics unchanged) | AC3 |
| `› a skipped org's earned value never adds to the total` | AC1/3 |
| `› mapWithLimit never runs more than N at once and keeps result order` | concurrency |
| `src/ui/auth/tokenStore.test.ts › mintForOrg returns a token without changing the current token or org` | D7 flow, no state change |
| `› mintForOrg rejects with the AuthError and leaves the session intact` (incl. `org_access_denied` does not clear the stored org) | failure isolation |
| `src/ui/points/useCrossOrgTotal.test.ts › calls /api/points/me once per org with that org's token` | AC1/2 |
| `› points_off (409/403 code `points_off`) and a failing mint or call are skipped, others still summed` | AC3 |
| `› does not retry a 401/403 (no re-mint)` | R7-style safety |
| `src/ui/points/CrossOrgTotalView.test.tsx › shows "All my orgs: N earned"`, `› names skipped orgs`, `› loading and error with retry`, `› region is labelled` | AC3/4 |
| `src/ui/points/PointsTabView.test.tsx` (existing) stays green; add `› renders the crossOrg slot when given` | wiring |

## Approach
1. `cross-org.ts` pure logic and tests first (`sumCrossOrg`, `mapWithLimit`). Total uses `PointsBalanceDto.earnedAllTime` (`src/lib/points/history.ts:28-33`).
2. `tokenStore.mintForOrg`: `lock.run(() => client.token(accountId, orgId.toLowerCase()), { waitMs: LOCK_WAIT_MS })`, return `accessToken`; do not assign module state. Keep the token only in the call's closure (never storage, URL or log), discarded after the `me()` call.
3. Context and AuthGate wiring (`client.orgs(acct)` as in AuthGate.tsx:171-187, without updating the shell's org list state).
4. Hook: concurrency 3 (default, see Assumptions). Per org: mint, then `createPointsMemberApi(f).me()` (`points-member-api.ts:137`). Map: `ok` → counted with `earnedAllTime`; `code === "points_off"` → skipped `points_off`; anything else (mint error, 403, network, bad body) → skipped `failed`.
5. Views and copy; slot into `PointsTabView`; English copy in `src/ui/copy/points.ts`.
6. Rules: R1 (ui + lib only, imports via `@/`; `check:layers` must pass), R6/D161 (one org per call, with that org's token; nothing stored or posted; no server change), R3 (no env, no token logging).

## Specialist input used
None (fast lane, no consult files).

## Assumptions
- Section is shown only when the account has 2 or more orgs; with one org the existing card already is the total. It loads on tab open (N small token mints); no manual button.
- Concurrency 3 (ticket's open question on parallelism); all-or-nothing is not needed, partial results are shown with skipped orgs named.
- The current org is also minted like the others, for one uniform code path (an optimisation to reuse the live token is a follow-up).
- Under `pnpm dev` (DevGate, dev token, no Identity session) there is no `CrossOrgSourceProvider`, so the section is hidden. Manual check needs a real Identity sign-in.
- Super-admin grant accounts (D86) have no member row and never earn: their `me` call fails and the org is skipped as `failed`.
- Hotspots: `src/ui/auth/AuthGate.tsx` and `src/ui/auth/tokenStore.ts` may also be edited by other open tickets in batch 2026-12-10-2 (SIM-171, 172, 173, 175); expect a rebase. `src/ui/points/PointsTab*.tsx` and `src/ui/copy/points.ts` likewise (PTS tickets). Orchestrator should check for overlap.
- Diff size estimated about 350 lines including tests; one cycle.

## Blocking questions
None. (Non-blocking defaults are listed under Assumptions: show only with 2+ orgs; concurrency 3; auto-load on tab open.)

## Split proposal
None.

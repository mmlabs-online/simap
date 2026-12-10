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

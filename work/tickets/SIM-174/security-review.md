# SIM-174 security review

## Attempt 1

## Security review: SIM-174 (attempt 1), browser-side cross-org points total

I read the files and did not run any checks. I found no blockers. Everything you asked me to check holds: tokens stay in memory, the current tab's token and org are untouched, minted tokens are not kept, there is no 401/403 retry loop, nothing secret is logged, and no server code sums across orgs. One should-fix is about stability, not a data leak.

### Findings

🟡 **Every AuthGate re-render re-mints a token for every org and re-fetches every balance** (`/home/user/simap-wt174/src/ui/auth/AuthGate.tsx:618-624`, used at `/home/user/simap-wt174/src/ui/points/useCrossOrgTotal.ts:53-72`)
- `crossOrgSource` is a new object on every AuthGate render.
- `useCrossOrgTotal`'s `reload` depends on `[source]`, and its `useEffect` depends on `[reload]`.
- So any AuthGate state change starts a new run: opening or closing the org switcher, `setStatus` during profile save or resend, account-list updates, and so on.
- Each run makes N `/auth/token` calls with the Identity cookie, plus N `/api/points/me` calls. Every mint takes the cross-tab Web Lock (`tokenStore.ts:386`), so a burst can delay this tab's own renewals and other tabs' renewals by up to `LOCK_WAIT_MS` (20 s). It can also trip Identity's `rate_limited`, which would hit the real session's renewals too.
- No token leaks, and the `seq` guard drops stale results. The cost is availability.
- Fix: memoise the source in AuthGate, for example `const crossOrgSource = useMemo<CrossOrgSource>(() => ({ listOrgs: …, mintForOrg: store.mintForOrg }), [store, client]);`. Or make the hook depend on a stable key, such as `view.generation` or the account id. Add a test that re-rendering the provider with the same session does not call `mintForOrg` again.

🟢 **`mintForOrg` does not check the session epoch** (`/home/user/simap-wt174/src/ui/auth/tokenStore.ts:383-390`)
- It captures `id` at call time and returns the minted token even if the user signed out or switched account while the call was running.
- In practice this is contained. `<Fragment key={view.generation}>` remounts the subtree, and the cleanup bumps `seq`, so the result is dropped and the token is garbage-collected.
- The remaining orgs in the `mapWithLimit` queue still mint after sign-out. They should fail once `/logout` has cleared the cookie, but they are wasted calls.
- Optional hardening: capture `generation` at entry and throw `{ code: "session_invalid" }` if it changed when `client.token` resolves. `loadCrossOrgTotal` could also take an `AbortSignal` from the hook cleanup to stop the queue.

🟢 **Points-off or failed orgs are named in the UI** (`/home/user/simap-wt174/src/ui/points/CrossOrgTotalView.tsx:41-43`)
- These names come from the account's own `/auth/orgs` list and are shown only to that user. This is what the ticket asks for, not a disclosure. No action needed.

### Checklist results
- **D4, memory only:** pass. `mintForOrg` writes nothing. It does not touch `token`, `orgId`, `validUntil`, the channel broadcast, `orgStorage`/`storage` or timers (`tokenStore.ts:383-390`). The minted token exists only as a local in the `loadCrossOrgTotal` worker closure and in the throwaway `createApiFetch` getter (`useCrossOrgTotal.ts:27-32`). Nothing is put in state, context, storage or the URL.
- **Current tab's token and org unchanged or leaked:** pass. A mint error, including `org_access_denied` or `session_invalid`, does not clear the stored org or account, and it does not call `notify` listeners. Tests at `tokenStore.test.ts:627-642` cover this.
- **R7, no 401/403 loop:** pass. The throwaway getter returns `null` when called with `rejected` (`useCrossOrgTotal.ts:29`). So `apiFetch` (`/home/user/simap-wt174/src/lib/api/fetch.ts:67-68`) throws `signed_out` after at most one send, and there is no re-mint. `onAuthLost` is a no-op, so a 401 from one org cannot sign out the tab. The endpoint is a GET (`/api/points/me`), so a resend would have no side effect anyway.
- **R6 / D161:** pass. Each org is called only with its own minted token. The sum is `sumCrossOrg`, pure lib code in the browser. The only server touchpoint is the existing single-org `src/app/api/points/me/route.ts`. No new server or api code reads more than one org.
- **No secrets logged:** pass. There is no `console.*` in the new UI, lib or tokenStore code, and errors are swallowed into `status: "failed"` without their contents.
- **R1 layering:** `src/lib/points/cross-org.ts` imports only lib types, and the ui files import only ui and lib. `pnpm check:layers` was not run in this review.

### Follow-ups (out of scope)
- Decide whether Identity's `/auth/token` with `org_id` has any server-side side effect, such as recording a "last org" on the cookie session. If it does, minting for every org on each Points visit could change what other mmlabs apps pick by default. That would need checking against the org-admin-api docs.

Files reviewed:
- /home/user/simap-wt174/src/ui/auth/tokenStore.ts
- /home/user/simap-wt174/src/ui/auth/cross-org-context.tsx
- /home/user/simap-wt174/src/ui/auth/AuthGate.tsx
- /home/user/simap-wt174/src/ui/points/useCrossOrgTotal.ts
- /home/user/simap-wt174/src/ui/points/CrossOrgTotalView.tsx
- /home/user/simap-wt174/src/lib/points/cross-org.ts
- /home/user/simap-wt174/src/lib/api/fetch.ts
- /home/user/simap-wt174/src/ui/auth/refreshLock.ts
- /home/user/simap-wt174/src/ui/auth/identityClient.ts

## Attempt 1

# Security review: SIM-271.1, attempt 1

**No blockers and no should-fix findings inside this ticket. Two notes and one existing follow-up that I would raise in priority.** This was a code read only: I had no git, so I worked from the file lists in the plan and impl-log, and I ran no tests.

## Findings

**💭 N1. An org A → B → A switch can write B's value into A's notice (display only)**
- **Where:** `src/ui/maintenance/maintenance-state.ts:21`, `src/ui/maintenance/MaintenanceSettingsPage.tsx:75-79`
- **Path:**
  1. A PUT in org A fails ambiguously after the user has switched to org B.
  2. `runSave` then calls `get()`. `apiFetch` uses the tab's current token, so the answer is B's state.
  3. The page still calls `setMaintenance(orgIdOfA, valueOfB)`.
- **Usually safe:** `withMaintenance` (`src/lib/session.ts:35`) drops the write because the session is B.
- **Gap:** if the user is back in A before the GET answers, the guard passes and A shows B's value. The guard checks which org the page was opened for, not which org answered. The response body carries only `{ enabled }`, so the client cannot tell.
- **Impact:** a wrong notice or page state in one Admin's tab until the next read. No access change and no server write. It needs a failed PUT and two switches within one request.
- **Optional fix:** skip the follow-up GET once the page is unmounted and return `unconfirmed`. For example, pass `isCurrent: () => mounted.current` to `runSave` and check it before `args.get()`. An org switch always unmounts the page (`AuthGate.tsx:264-267`, `:501`).

**💭 N2. No test covers a late save after an org switch through the page or the gate**
- **Where:** `src/lib/session.test.ts:14-20`
- The pure guard is tested for another org. The impl-log says the org switch and the Identity `AuthGate` path were not run in a browser. My reading of `AuthGate.tsx:665-670` and `DevGate.tsx:215-220` is that both are wired correctly, so this is a coverage gap, not a defect.

## Follow-up (existing code, out of scope under R4)

**F1. An `apiFetch` re-send can apply a maintenance write to the wrong org. Suggest raising its priority.**
- **Where:** `src/lib/api/fetch.ts:79-81`, `src/ui/auth/tokenStore.ts:219-221`
- **Status:** the plan lists this under *Accepted limits* and the impl-log as a follow-up. I confirmed it in code.
- **Path:** a PUT gets 401 or 403 in org A, and the user switches to B before the retry. `getToken(first)` returns B's token because it differs from the rejected one, and the same body is sent to B.
- **Preconditions:** the user must be an Admin in B, and the first answer must be a refusal.
- **Why it matters more now:** this write changes access for a whole org. "Turn off" is the more reachable case, because it has no dialog and leaves the switcher usable. It would reopen B to its members. "Turn on" sits behind a dialog that cannot be dismissed while saving.
- **It would be silent:** the page's `setMaintenance` call is for A, so B's session ignores it. The audit row lands in B.
- **Fix, in its own ticket:** bind each `apiFetch` call to the store's session epoch or org at the first `getToken`. If it changed before the re-send, throw instead of sending. Add a test for "org switched between the 401 and the re-send".
- The first send is not affected: a mint from an older epoch returns `null` (`tokenStore.ts:162-168`), which becomes `signed_out`.

## Checked, no issue

- **Who receives the flag:** Admins only, including the D86 grant.
  - `with-auth.ts:101` refuses every non-Admin with 403 before the handler, and `ctx.maintenance` is set only after that (`:111`). `me/route.ts:37` therefore needs no tier check of its own.
  - The with-auth matrix test covers user, manager, admin and super admin. The `/api/me` tests cover GET and PATCH for Admin and D86.
- **Org scoping (R6):** the gate reads the switch with `org_id = $1` from the verified token's scope (`gate.ts:18-24`). The PUT uses `ctx.scope` and takes no org from the client.
- **Authorization:** `session.maintenance` is only displayed. The page's tier check is UX; `GET` and `PUT /api/org/maintenance` both require `admin` on the server.
- **Parsing:** `flow.ts:179` accepts only `=== true`. The flag cannot turn a refused answer into `ready`, and an error body never yields `me`.
- **Org switch:**
  - `switchTo` unmounts the old screens before the new token is minted, and late `/api/me` answers are dropped by `seq`.
  - `apply` rebuilds the session from scratch, so A's flag does not carry into B.
  - The selected org is per tab, and tokens broadcast for another org are not adopted (`tokenStore.ts:265`).
- **DevGate:** same guard and same rebuild. It is loaded only in development with the dev-token flag.
- **R7 and R3:** no new 401 or 403 after a write. No secrets, tokens or org data in the new copy, errors or logs that I read. `/api/me` stays `no-store`.
- **Accepted limit in the plan:** an `/api/me` read that overlaps the PUT can briefly restore the old value. I agree this is display only.

## Verdict
From a security view, PASS for this ticket. N1 and N2 are optional. F1 should be its own ticket.

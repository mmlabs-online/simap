## Attempt 1 — 2026-12-02
Verdict: PASS

### Checks (run by reviewer)
Run on `claude/kind-carson-zc9zy0`. The code is at a615ec09; later commits cafa9b6e and 9cd3f933 change only ticket files.
- `pnpm format:check`: exit 0.
- `pnpm typecheck && pnpm check:layers`: exit 0, `check-layers: 1197 files, no violations`.
- `pnpm test`: exit 0, `Test Files 465 passed | 1 skipped (466)`, `Tests 4602 passed | 7 skipped (4609)`. These are the same numbers as impl-log.
- `pnpm build`: exit 0.
- DB checks. No Docker here, so I made a throwaway Postgres 16 cluster from the installed binaries (UTF8, 127.0.0.1:55432) and deleted it after the run.
  - `pnpm migrate` applied `20261202120000_member_removal`.
  - `pnpm migrate:smoke`: `migrate smoke ok`.
  - `pnpm schema:check`: `schema check ok`, 167 pass, including `pass: 18 members.removal_requested_at exists and is nullable`.
  - Note: on a SQL_ASCII cluster, schema-check item 16 (emoji) fails. This comes from the environment, not this diff.
- `pnpm test:db` on the branch: `Tests 2 failed | 444 passed (446)`. Both failures are in `src/server/chat/chat.db.test.ts`:
  - "any org member posts without a check-in or a seat …" (got 429 `rate_limited`);
  - "a post deletes at most 500 of the room's expired rows …".
- **Pre-existing failures verified.** I ran `pnpm test:db` on a detached worktree of unmodified `origin/main` against the same DB. The same 2 tests fail there (`Tests 2 failed | 434 passed (436)`), so impl-log's claim holds. The 10 extra passing tests on the branch are the new `members (db): removal (SIM-020.1)` cases, and all of them pass.

### Acceptance criteria
- [x] AC1: "Removing a member releases their seats and devices, then removes them from the org in Identity. They lose org access at token expiry (up to 12 h)."
  - Flow order: `removal-flow.test.ts` › "happy path calls request, Identity, record in that order with the returned sub".
  - Release, deactivation, marker and sub: `manage.db.test.ts` › "requestMemberRemoval releases seats and devices, deactivates, sets removal_requested_at and returns sub" (passes in my test:db run).
  - Identity call: `identityClient.test.ts:619` checks the URL, `credentials: "include"`, `X-MM-App: simap`, and that the body is `{account_id}` = the caller's id, not the target's.
  - Contract cross-checked against the org-admin-api clone:
    - `auth_router.py:96` route `/{org_id}/members/{user_id}/remove`, 204;
    - `schemas.py:98` (`account_id` is the caller's);
    - `tokens/service.py:189` (`sub = user.id`, so `members.sub` is the right `{user_id}`).
  - Token lag copy: `remove-flow.test.ts` › "done message mentions the token lag".
  - The real Identity call is Ming verification (below).
- [x] AC2: "Every failure leaves a safe, retryable state."
  - `removal-flow.test.ts`: request failure → no Identity and no record; Identity failure → `identityFailed`, no record; `member_not_found` → done and recorded; record failure → a second run reaches done; thrown deps are caught.
  - Rollback: `requestMemberRemoval` is one `inTx` (`manage.ts:521`), so a failed release leaves no marker.
  - DB tests (pass): "refused removal … leaves no marker and no audit", "removal pending survives …".
  - UI: `MembersView.test.tsx:279` (pill plus Retry for Admin).
- [x] AC3: "Identity refusals show English messages. No simap route returns an upstream 401/403 code (R7)."
  - Allow-list: `errors.test.ts` › "removal codes are accepted only with REMOVE_MEMBER_ERROR_CODES; origin_not_allowed stays unknown on other calls".
  - Copy: `auth.test.ts` gains the extended `CODES` list and the removal-message test.
  - Mapping: `remove-flow.test.ts` › "each of the nine refusal codes maps to its own message".
  - Route codes: `removal-routes.test.ts` › "route codes are only 401/403 from the wrapper and domain 404/409/503".
  - I grepped both new route files: no Identity code strings. They return only `apiError(404|503)` or the service's 404/409.
- [x] AC4: "Only Admins can remove a member. Self-removal is refused before any write."
  - Routes: both use `{ tier: "admin" }`. `removal-routes.test.ts` › "User and Manager get 403 forbidden … the service is never called".
  - Self-removal: `decideDeactivation` returns `refuse_self` first (`src/lib/members/deactivation.ts:22`). DB test "self removal -> 409 cannot_deactivate_self; no status change, no marker, no audit" passes.
  - UI: `MembersView.test.tsx:262`. `MembersPage` gates on Admin and not dev-token.
- [x] AC5: "Unit tests cover the step logic and the error mapping. DB tests cover the removal and removed routes and their idempotency."
  - The unit tests above.
  - Idempotency DB tests (all pass): "requestMemberRemoval twice …", "markMemberRemoved twice …", "markMemberRemoved without a request -> 409", "other org id -> 404 …", "reactivate clears a pending removal …".

Ming verification after merge (not verified here; carry into the PR), from plan.md:
- With a local org-admin-api (localhost registered), or in production after deploy: an Admin removes a test member who holds a seat and a placed device. Expected:
  - the seat and the device are released, and the row shows "Left the org";
  - Identity no longer lists the person;
  - a fresh `/auth/token` for that org is refused, while an old token works until it expires (up to 12 h).
- Try a member with a higher role, and the last owner. Expected: the refusal message, and the row stays "Removal pending" with Retry and Reactivate available.
- Prerequisites M-43, M-98 and M-99 are already ticked. Nothing new is needed.

### Issues
None.

Scope: every changed file is in the plan's file list, except these, which are justified:
- `work/ming-todo.md`, `ticket.md` and `impl-log.md` are workflow files.
- The renamed migration (`20261202120000_member_removal.sql`) and schema-check item 18 (instead of 17) are recorded as divergences in impl-log. The reason is SIM-087 (`20261201150000_room_disable.sql`, item 17), and the semantics are unchanged.
- The only High path changed is the migration, which the plan named. Ming approved it on 2026-12-02 (M-106, ticket notes).

### Rules (CLAUDE.md)
No violations found.
- R1: check:layers is green. `removal-flow.ts` is pure lib, and the dialog imports only ui and lib.
- R2: one expand-only `add column … null`, a new file, no applied migration edited.
- R3: no env or secret changes.
- R6: every new query goes through `orgQuery` with `org_id = $1`, and the cross-org DB test returns 404.
- R7: only `withAuth` emits 401/403. Domain refusals are 404/409.
- R4/R5: scope is in plan, and tests were added.

### Blockers from review agents
None. `security-review.md` attempt 1 reports no 🔴 or 🟡, only three 🟢 notes.

### Nits (do not block)
- `src/server/members/manage.ts:389`: `deactivateLocked` keeps a bare `{ … }` block left over from moving the body. It could be dedented in a later touch.
- `src/server/members/manage.ts:379`: `Deactivated.decision` is `string`. `DeactivationDecision` would be tighter.
- These Identity codes from the contract are not allow-listed, so they show the generic "Something went wrong" text, which is acceptable:
  - `org_not_supported` (422);
  - `email_unverified` is allow-listed globally but has no removal-specific text.
- An Admin can call `/removed` after `/removal` without the Identity call in between, which sets `left_org_at`. This is a display marker only and the caller is an Admin, so it is not a security issue (consistent with the plan).

### Follow-ups (out of scope)
- `src/server/chat/chat.db.test.ts`: 2 tests fail on `origin/main` as well. One gets a 429 from the chat rate limit; the other is the retention case. Investigate in a separate bug.
- Audit page labels for `member.removal_requested` / `member.removed` (plan A5).
- The A2 re-invite race note (plan) stands.

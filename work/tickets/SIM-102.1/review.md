# Review — SIM-102.1

## Attempt 1 — 2026-12-03
Verdict: PASS

Diff reviewed: `b3f6bdb3..HEAD` (60e4cd0f implementation, 53015736 `.env.example` by Ming, f65acb7c state).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1297 files)
- `pnpm typecheck` — exit 0 (route types generated, tsc clean); `pnpm check:layers` — exit 0, "check-layers: 1242 files, no violations"
- `pnpm test` — exit 0, "Test Files 483 passed | 1 skipped (484); Tests 4759 passed | 7 skipped (4766)"
- `pnpm build` (VAPID_* unset) — exit 0; routes `/api/me/push/key` and `/api/me/push/subscription` listed as dynamic. No `next.config.ts` change was needed.
- `pnpm test:db` (local Postgres) — exit 0, "Test Files 29 passed (29); Tests 470 passed (470)". I ran it 5 times: 4 green, 1 run failed once in `manage.db.test.ts > members (db): device visibility > getMember as user: … paging pick the same ids as manager` (line 504). That test is older code that this diff does not touch, and the 3 reruns right after were green. It is flaky and has nothing to do with this ticket (see Follow-ups).
- `pnpm migrate` — exit 0, "up to date" (`20261202160000_push_subscriptions` is applied). `pnpm migrate:smoke` — exit 0, "migrate smoke ok".
- `pnpm schema:check` — exit 0, "schema check ok", 0 FAIL. Section 16c: all 5 checks pass (cross-org FK 23503, global endpoint key 23505, http endpoint 23514, empty keys 23514, `push_subscriptions_member_idx` on `(org_id, member_id)`).
- Targeted run, `pnpm test` on the push, chat-route and routes-guarded files — 7 files, 50 tests passed.
- My results match the impl-log claims.

### Acceptance criteria
- [x] AC1 Migration: `push_subscriptions` has `org_id`, a unique endpoint and an index on (org_id, member) — evidence: `db/migrations/20261202160000_push_subscriptions.sql:9,18,24`; schema:check 16c passes; the check-2 exclusion for the global key is justified in `scripts/schema-check.mjs:211` (A1); `push.db.test.ts` ran in test:db (green).
- [x] AC2 Subscribe upserts, unsubscribe deletes, no cross-member or cross-org access — evidence: `src/server/push/push.db.test.ts:37,48,64,81,108`. The member always comes from `ctx.sub` (`src/app/api/me/push/subscription/route.ts:27,41`), and no route returns stored rows. The global takeover follows A1 as approved.
- [x] AC3 One push per subscription of each mentioned member, after commit, author and unmentioned excluded, bounded — evidence: `push.db.test.ts:168`, `send.test.ts:72,111` (deadline, concurrency 5), `recipients.test.ts:5,8`. In the chat route, `after()` is called only on a 201 with a non-author mention (`src/app/api/rooms/[id]/chat/route.ts:62-78`), tested in `route.test.ts` "mention pushes" (4 tests). The sender never rejects (`send.ts` try/catch, `send.test.ts:135`).
- [x] AC4 404/410 deletes the row; deactivation and sync leave delete the member's rows — evidence: `send.test.ts:92`, `push.db.test.ts:213`; `src/server/members/manage.ts:452-457` plus its `manage.db.test.ts` test ("deactivate deletes the member's push subscriptions…"); `src/server/identity/sync.ts:198-205` plus its `sync.db.test.ts` test ("sync leave deletes…").
- [x] AC5 No other org's data in payloads; private key not in the client or in logs; env names without values — evidence: the payload is built once from scope-org data only (`src/lib/push/payload.ts`, `payload.test.ts:41`); `push.db.test.ts:183` (other-org id gets nothing); `send.test.ts:155` (logs carry no endpoint, keys, body, room name or VAPID values); the config error message names variables only (`config.test.ts:27,41`). After my build, `grep -rl "VAPID\|web-push\|sendNotification" .next/static` finds nothing. `grep NEXT_PUBLIC.*VAPID` over the repo (excluding node_modules and .next) finds nothing. The only `VAPID` string in non-test source is the names array at `src/server/push/config.ts:9`. **`.env.example`: I could not check this directly.** The session permissions deny reading `.env.*`. I take Ming's word that commit 53015736 adds one comment line and `VAPID_PUBLIC_KEY=`, `VAPID_PRIVATE_KEY=`, `VAPID_SUBJECT=` with no values. I confirmed only the shape without reading content: `git show --numstat 53015736` gives `5 0 .env.example`, and that commit changes no other file.
- [x] AC6 VAPID unset: the app runs, nothing is sent, subscribe returns a 409 — evidence: `config.test.ts:10`; `subscription/route.ts:15` (409 `push_disabled` before the body is read); `push-routes.test.ts` "push off: 409 push_disabled, service not called" and "GET key off"; `send.test.ts:48` "config off: no query, no send"; the build passes with no VAPID env. The plan's chat-route test "push off: nothing scheduled" was replaced by the sender-level test, because plan step 8 puts the config check inside the sender. The impl-log records this, and the reasoning holds.

Ming verification after merge (not verified here, to go in the PR): M-123 (VAPID keys in production secrets, outbound access to the 4 push hosts); real-browser delivery once SIM-102.2 is merged (A11).

### Issues
None are blockers. These two should be fixed, but neither causes REWORK.

#### Issue 1 — 🟡 should-fix — boundary validation (500 on crafted input)
- **Where**: `src/lib/validate/push.ts:32-36,70`
- **Expected**: Every endpoint that passes the validator can be stored. Anything else gets 422 `invalid_subscription`.
- **Actual**: The validator checks the URL after `new URL()` has parsed and normalised it, but stores the raw string. `new URL()` accepts ` https://fcm.googleapis.com/x` (leading space), `HTTPS://fcm.googleapis.com/x`, `https:fcm.googleapis.com/x` and `https:\\fcm.googleapis.com\x`, all with protocol `https:` and an allowed host (I checked this with node). The DB check `endpoint like 'https://%'` then rejects the raw value with 23514, and `withAuth` turns that into 500 `internal`. This is not a security hole, because the DB check still blocks the row. Real browsers never send such values.
- **Fix instruction**: In `checkEndpoint`, also refuse the endpoint (`field: "endpoint"`) when `!raw.startsWith("https://")` or `raw !== raw.trim()`. Add these four strings to `push.test.ts`.

#### Issue 2 — 🟡 should-fix — sender keeps starting sends after the deadline
- **Where**: `src/server/push/send.ts:112` (worker loop) and `:130-136`
- **Expected** (plan step 7.6): when the deadline passes, sends still in flight are abandoned.
- **Actual**: When the race ends at the deadline, the workers keep pulling rows (`while (next < rows.length)`), so they start new sends after the deadline. The 404/410 results of those sends are never cleaned up. Each send is still capped at 5 s, and the post response is not affected (`after()`).
- **Fix instruction**: Set a `let expired = false` flag when the deadline timer fires, check it at the top of the worker loop (`while (!expired && next < rows.length)`), and assert in `send.test.ts:111` that `send` is not called after the deadline.

### Rules (CLAUDE.md)
No violations found.
- R1: `check:layers` is clean. Every new `src/server/push/*.ts` non-test file starts with `import "server-only"`. The lib files are pure. The routes are the only importers of `@/server/push/*`.
- R2: one new forward-only, expand-only migration. No applied migration was edited.
- R3: see AC5. There is no `NEXT_PUBLIC_` VAPID name, and values are not logged or bundled. The `.env.example` part rests on Ming's word (see above).
- R4: every changed file is in the plan except `src/lib/api/error.ts` and `src/ui/copy/api.ts`. Both are justified in impl-log "Out-of-plan files": the new error codes must be in `API_ERROR_CODES`, and the copy is `satisfies Record<ApiErrorCode,…>`. The one-line check-2 exclusion in `scripts/schema-check.mjs` is a planned file and is justified. The changed High paths (migration, `.env.example`, `src/server/push/config*`, `src/server/identity/sync*`) are all named in the approved plan. `next.config.ts` is not touched.
- R5: checks are green, and the new logic has unit and DB tests.
- R6: every query in `subscriptions.ts` and `send.ts` and in the cleanup hooks goes through `orgQuery` with the scope org. The upsert's `on conflict (endpoint)` takeover is the approved A1 exception. It writes only the caller's org and member and reads nothing from the old row.
- R7: routes return 409/422/400/503 only. 401/403 come only from `withAuth`. The push runs after commit and after the response (`after()`).

### Blockers from review agents
None. The orchestrator copies in any findings from `security-review.md`.

### Nits (do not block)
- `send.ts:65`: `const { db, scope } = { db: deps.db, scope: input.scope };` is an odd destructure. Plain `const db = deps.db, scope = input.scope` reads better.
- `route.test.ts` test "a rejecting push does not matter": the callback never runs, so it does not show that a rejection is harmless. The sender's never-rejects test covers that case.
- `subscriptions.ts`: the upsert uses `c.query` directly and passes `scope.orgId` itself instead of using `orgQuery`. This is correct, but it differs from the other queries.

### Follow-ups (out of scope)
- The flaky `src/server/members/manage.db.test.ts:486-506` ("getMember as user … paging pick the same ids as manager") failed 1 run in 5. It looks like the user and manager lists order rows differently when they tie. This is older code and not this diff, so it needs its own BUG ticket.
- `web-push` 4.0.0 exists, and 3.6.7 is pinned as the plan says. An upgrade would be its own ticket.

### Orchestrator decision, attempt 1
The reviewer gave PASS, but the security auditor gave FAIL (see `security-review.md`, Attempt 1, finding 1). The overall result is **REWORK**.

The orchestrator reproduced the SSRF bypass with Node 22. For `https://attacker.example;.notify.windows.com/x`, WHATWG `new URL().hostname` returns `attacker.example;.notify.windows.com`, while legacy `url.parse().hostname` returns `attacker.example`.

Rework items for attempt 2:
1. **Security finding 1 (blocker):** require a strict hostname, make the raw authority equal `u.hostname`, store the normalized `u.href`, and add tests that refuse each special character.
2. **Security finding 2 / reviewer should-fix 2:** stop the fan-out at the deadline.
3. **Reviewer should-fix 1 / security finding 3:** odd-but-parseable endpoints must get a 422, not a 500.

## Attempt 2 — 2026-12-03
Verdict: PASS

Diff reviewed: the whole `b3f6bdb3..HEAD` diff (33 files), focusing on the rework commit `87114ba6`. Since attempt 1, only these files changed: `src/lib/validate/push.ts`, `src/server/push/send.ts`, their tests, `push-routes.test.ts`, and the ticket work files.

### Checks (run by reviewer, DATABASE_URL = local Postgres)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 0. `pnpm check:layers`: exit 0, "check-layers: 1242 files, no violations".
- `pnpm test`: exit 0, "Test Files 483 passed | 1 skipped (484); Tests 4782 passed | 7 skipped (4789)". This matches impl-log Attempt 2.
- `pnpm build` (VAPID_* unset): exit 0. `/api/me/push/key` and `/api/me/push/subscription` are dynamic. `grep -rl "VAPID\|web-push\|sendNotification" .next/static` finds nothing.
- `pnpm test:db`: exit 0, "Test Files 29 passed (29); Tests 470 passed (470)".
- `pnpm migrate`: "up to date". `pnpm migrate:smoke`: "migrate smoke ok". `pnpm schema:check`: "schema check ok".

### Rework items
1. **Strict endpoint host (security finding 1): fixed.**
   - `src/lib/validate/push.ts:39`: the raw string must start with `https://`, have no surrounding whitespace and contain no `\`.
   - `:40-42`: the raw authority must match `^([A-Za-z0-9.-]+)(?::443)?$`, so userinfo, `%`, `;`, `*`, `!`, `$`, `&`, `'`, `(`, `,`, `=`, `~` and tab are all refused.
   - `:51`: that authority, lowercased, must equal the WHATWG `u.hostname`, and the hostname must pass `HOST_RE`.
   - `:52-59`: legacy `url.parse(raw).hostname` must equal it as well.
   - `:63`, `:92`: the normalized `u.href` is returned and stored.
   - Tests:
     - `src/lib/validate/push.test.ts:43-65` refuses 20 parser-mismatch strings, including the orchestrator's `attacker.example;.notify.windows.com` repro.
     - `:67-79` shows the href is stored (mixed-case host, `:443` dropped, space encoded).
   - I also fuzzed a copy of the validator with Node 22.23.5: 9396 endpoints, built from every byte 0-255 plus a few Unicode dot and case lookalikes in each URL position. None was accepted where the legacy `url.parse()` host (of the raw string or of the stored href) differs from the WHATWG host or falls outside the allow-list. Real endpoint shapes (FCM with `:` in the token, WNS `?token=…%2b%3d`, Apple, Mozilla) are still accepted unchanged.
2. **Fan-out stops at the deadline: fixed.**
   - `src/server/push/send.ts:111,113,136`: a `stopped` flag is set when the race ends on `"deadline"`, and the workers check it before taking the next row.
   - `src/server/push/send.test.ts:135-153` uses fake timers: 12 rows, concurrency 5, sends that never resolve. After the deadline and after resolving the in-flight sends, `send` has still been called exactly 5 times. Without the flag the workers would pick up 5 more rows, so this test would fail.
3. **Odd but parseable endpoints return 422, not 500: fixed.**
   - `HTTPS://…`, a leading space and `https:fcm…` are refused with `field: "endpoint"`, and the route maps that to 422.
   - Any accepted value is a WHATWG href, which always starts with `https://`, so the DB check `endpoint like 'https://%'` can no longer fail with 23514.
   - `src/app/api/me/push/push-routes.test.ts:102-115` checks 422 and that `subscribeOwn` is never called.

### Acceptance criteria
AC1–AC6 stay met, with the same evidence as Attempt 1. The rework touches only the validator and the sender loop, and the tests above add to AC2, AC3 and AC5.
- **AC5 `.env.example`**: as in attempt 1, I did not read it because permissions deny `.env*`. Ming's commit `53015736` adds the three VAPID names and a comment, with no values. `git show --numstat 53015736` gives `5 0 .env.example`. impl-log Attempt 2's note "`.env.example` … still open" is stale. Ming fixed it in `53015736`.
- **Ming verification after merge** (for the PR): M-123 (VAPID keys in production secrets, outbound access to the 4 push hosts), and real-browser delivery once SIM-102.2 is merged (A11).

### Scope (R4)
Every file in the rework is a planned file or one of its tests. No new out-of-plan files, and no new High path is touched.

### Rules (CLAUDE.md)
No violations.
- **R1**: `check:layers` is clean. `src/lib/validate/push.ts:1` now imports `node:url`. That is a pure Node built-in, the layer guard accepts it, and the module's only runtime importer is the route `src/app/api/me/push/subscription/route.ts:1` (`subscriptions.ts` imports only the type). See the nits.
- **R2**: unchanged (one forward-only, expand-only migration).
- **R3**: no VAPID value or `NEXT_PUBLIC_` VAPID name. The client bundle is clean. `.env.example` is as above.
- **R5**: checks are green, and the new logic has tests.
- **R6** and **R7**: unchanged from Attempt 1. The rework adds no query and no auth path.

### Blockers from review agents
None for the reviewer. The orchestrator copies in the security re-review result if one is run.

### Nits (do not block)
- `src/lib/validate/push.ts:1`: this is the first `node:` import under `src/lib`. If a client component ever imports this validator, the bundle would need `node:url`. Once the strict authority regex and `HOST_RE` have passed, the legacy-parse comparison at `:52-59` is only defence in depth. Keep it, but leave the module server-only by use.
- `src/lib/validate/push.ts:101-106`: `validatePushUnsubscribe` deletes by the raw endpoint, while subscribe now stores `u.href`. For real browsers they are equal (`PushSubscription.endpoint` is already a serialized URL). A crafted endpoint like `https://FCM.googleapis.com/x` could not be unsubscribed by its raw form, but it would only affect the caller's own row. Normalizing with `new URL()` in the unsubscribe validator would make the two symmetric.
- `send.ts:136`: `stopped` is set when the awaiting code resumes, not inside the timer callback. The gap is a few microtasks, and the test shows no new sends start.
- The Attempt 1 nits (`send.ts:65` destructure, the route test "a rejecting push does not matter", the upsert using `c.query`) are unchanged.

### Follow-ups (out of scope)
- As in Attempt 1: the flaky `manage.db.test.ts:486-506` (it did not fail in this run), and a possible `web-push` 4.x upgrade.

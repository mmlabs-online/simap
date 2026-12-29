## Attempt 1 — 2026-12-29
Verdict: REWORK

### Checks (run by reviewer)
Run on the merged result (`fd33230`).
- `pnpm format:check` — exit 0
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0
- `pnpm test` — exit 0 (tests: 13053 passed | 7 skipped (13060))
- `pnpm build` — exit 0; `TURNSTILE_CHAT_S*` is in 0 files of `.next/static`
- `pnpm test:db` — not run: no local Postgres is running (no `db/` or SQL change; CI runs it)

### Acceptance criteria
- [ ] 1. Missing, invalid, expired or already used token refused, nothing written — FAILED for "already used", see
  Issue 1. The other cases are met: `verify.test.ts`, `post-check.test.ts`, both `route.test.ts` ("a refused check never
  reaches postMessage / postImageMessage").
- [x] 2. Other purpose or hostname refused — `verify.test.ts` "wrong or missing action / hostname is failed".
- [x] 3. Normal send without extra steps, challenge in the composer — `image-send.test.ts`, `post-token.test.ts`,
  `chat-check.test.ts`, `screenshots/02-challenge.png`. The script was stubbed; the implementer's browser run was not
  repeated. The real challenge by keyboard is Ming's step.
- [x] 4. Refusal keeps text and image, next Send takes a new token — `useChatComposer.ts` clears the text only when
  `o.error` is null and the image only in `onImagePosted`; `ChatComposer.test.tsx` (three codes);
  `screenshots/03-refused.png`.
- [x] 5. Off = as today — no driver, so `take()` is null at once and no header is sent; no slot; the GET body is equal to
  the old one (`route.test.ts`); `checkChatPost` returns null without a call.
- [x] 6. Secret from env only — `config.ts` and `verify.ts` log names and codes only; canary tests; static grep above.
- [x] 7. Cloudflare unreachable — `verify.test.ts` unavailable cases, 503 in both route tests, spec PRE-08.

### Issues
#### Issue 1 — 🔴 blocker — acceptance criterion 1 / security
- **Where**: `src/server/chat/post-check.ts:53-79` (`checkChatPost`); `docs/spec-v1.md` PRE-08 *Security check*
- **Expected**: an already used token is refused and writes nothing (ticket: "fresh, single-use").
- **Actual**: single use is left to Cloudflare alone. Its documentation (server-side validation, *Token reuse and network
  convergence*, read in this review) says that concurrent and closely spaced sequential validations may all succeed, and
  that the objective is to refuse at least 99% of repeats only from 5 s after the first success. `simap` keeps no record,
  so when Cloudflare answers success twice, both posts are written. `post-check.test.ts` "the 31st check in a minute…"
  shows it: 30 calls with the same `"tok"` all return null. The 1 per second message limit bounds one member to a few
  posts per token, but it is per member: several accounts can share one token in that window. The spec text records the
  gap instead of closing it, and Ming's approval of the plan did not cover it (the plan did not know it).
- **Fix instruction**: remember used tokens in the server process (simap runs as a single instance, as the limiter
  assumes).
  1. In `post-check.ts`, keep a `Map` from the SHA-256 of the token (never the token itself) to its time, on `globalThis`
     like the limiter, shared by all members, orgs and both routes.
  2. After the limiter and **before** `await verifyChatToken`, synchronously: if the hash is present and younger than
     300 s (the token lifetime), return 422 `chat_check_failed` without a call; otherwise store it. Claiming before the
     await is what stops concurrent repeats. Do not release it on `failed` or `unavailable`: the client takes a new token
     for every attempt.
  3. Drop entries older than 300 s in the existing prune timer. The limiter bounds the size.
  4. Tests: two concurrent calls with one token and a verifier that always says `ok` give one null and one 422, with one
     verify call; the same across two members and across the text and image routes; an entry is pruned after 300 s. Give
     existing tests that repeat `"tok"` distinct tokens, and reset the new global in `beforeEach`.
  5. Spec: replace the last sentence of the bullet ("Cloudflare notices a re-used token with a short delay…") with the
     rule that the server itself also refuses a token it has seen; the record is in memory, so a restart clears it.

#### Issue 2 — 🟡 should-fix — test coverage
- **Where**: `src/server/turnstile/verify.test.ts`; `src/server/turnstile/verify.ts:49-56`
- **Expected**: the classification of a refusal that arrives with a non-200 status is pinned, because the impl-log says
  that status is not verified.
- **Actual**: the code is right by reading (below 500 the `error-codes` decide; 5xx, non-JSON and redirects are
  `unavailable`; success with a non-200 status is not accepted), but every refusal in the tests has status 200. A later
  "`!res.ok` → unavailable" change would turn bad tokens into 503 with all tests green.
- **Fix instruction**: add cases: 400 with `invalid-input-response` → `failed`; 400 with `invalid-input-secret` →
  `unavailable`; 400 with no `error-codes` → `unavailable`; success with 400 → `unavailable`; a token code mixed with
  `internal-error` → `unavailable`.

### Rules (CLAUDE.md)
No violations found. R1 (`check:layers`), R3, R6 (limiter key starts with the org id), R7 (only 422, 429, 503, before any
write). All changed files are in the plan or are the ticket's own work files. `.env.example` is Ming's step.

### Reviewed without an issue
- **Token source**: a hung run ends after 10 s (120 s with an open challenge) and the next `take` starts a new one; a
  failed run or script load gives null and can be retried; a widget swap or unmount ends every wait with null and drops
  the unused token. The post then goes without a token, the server decides, and the text stays.
- **Image re-sends**: the request id stays per attachment, the token is per attempt; a replay with a new token gives 200
  and writes nothing. The re-send of `apiFetch` after 401/403 comes before the check, so Issue 1's fix does not break it.

### Blockers from review agents
None

### Nits (do not block)
- `chat-check.ts:38-51`: the widget callbacks do not test `disposed`. A late callback of a removed widget would reach the
  shared source and could end the new widget's wait. No case where Cloudflare does this is known.
- `post-token.ts`: a `warm` run that hangs has no timer of its own, so a Send minutes later joins it and waits 10 s before
  failing; the Send after that works.
- `ChatComposer.tsx`: the `role="status"` line is `display: none` while empty (`empty:hidden`), so some screen readers may
  miss the first announcement.
- `loadTurnstile` has no timeout: while the script request hangs, each Send waits 10 s.

### Ming verification after merge
- Rollout in `docs/go-live.md` → *Chat security check*, including the real challenge by keyboard and the CSP console check.
- Before merge: the two names in `.env.example`.

### Follow-ups (out of scope)
- A full chat reload during the token wait hides the composer briefly and the post goes without a token (from impl-log).

## Attempt 2 — 2026-12-29
Verdict: PASS

### Checks (run by reviewer)
Run on `57d8db5`.
- `pnpm format:check` — exit 0
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0
- `pnpm test` — exit 0 (13061 passed, 7 skipped)
- `pnpm build` — exit 0; `TURNSTILE_CHAT_S*` is in 0 files of `.next/static`
- `pnpm test:db` — not run, as instructed (no `db/` or SQL change; CI runs it)

### Acceptance criteria
- [x] 1. Missing, invalid, expired or already used token refused, nothing written — attempt 1 evidence, and now "already
  used": `post-check.test.ts` "one token passes once, also for concurrent posts of another member or org",
  `images/route.test.ts` "one token sent to the text and image routes at once posts once". Limit, stated in the spec: the
  record is in memory, so reuse across a server restart is left to Cloudflare.
- [x] 2 to 7. As in attempt 1. The rework changes only `post-check.ts`, `verify.ts`, tests and the spec bullet; no client
  code changed. The real widget and the keyboard challenge stay Ming's step.

### Earlier findings
- [x] Issue 1 / security 1 — fixed, `post-check.ts` `claim` and its call before `verifyChatToken`.
- [x] Issue 2 — fixed, `verify.test.ts` "below 500 the error codes decide, not the status" has all five cases.
- [x] Security 2 — fixed: `secret_refused` is a constant chosen by a fixed list; nothing from the response is logged.
- [x] Security 4 — fixed: `testSecret && !production`, with a test.

### Regression check of the claim map
- **Order**: header check, limiter, claim, siteverify. A request refused with 429 claims nothing. A repeat counts against
  the limiter, which is wanted.
- **Atomic**: `claim` is synchronous (`createHash`, lookup, set), with no await between lookup and set.
- **Shared**: the key is the token hash alone, and the map sits on `globalThis` with the limiter, so members, orgs and
  both routes share it. It holds no org data (R6).
- **Memory**: at most 30 claims per member per minute; an entry lives 330 s and goes at the next 60 s prune, so about 200
  small entries per member at worst. An expired entry not yet pruned does not refuse.
- **Clients**: every attempt takes its own token, and the `apiFetch` re-send after 401/403 comes before the claim, so
  normal sends and image re-sends are not refused.
- **Test-secret exemption**: cannot apply in production. `testSecret` and the production refusal use the same pattern, so
  a secret that sets the flag gives `broken` (503) when `NODE_ENV` is `production`. The `Dockerfile` and the built
  `server.js` both set it. The pattern matches all three test secrets in Cloudflare's testing page. The deviation from the
  fix instruction is justified: test keys give every post the same dummy token.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None

### Nits (do not block)
- `post-check.ts`: the hash covers the exact token string. If Cloudflare accepted two spellings of one token, they would
  count as two; not known to happen and not tested here.
- The nits of attempt 1 remain, recorded as follow-ups in impl-log.

### Ming verification after merge
- Unchanged: the rollout in `docs/go-live.md` → *Chat security check*; before merge, the two names in `.env.example`.

### Follow-ups (out of scope)
- Security item 3: optional cap on checks in flight per member for image posts.

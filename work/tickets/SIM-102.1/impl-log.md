## Attempt 1 — 2026-12-02

Whole plan implemented (slices A and B); the split point was not needed.

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261202160000_push_subscriptions.sql` | New table (R2, expand-only) |
| `db/migrations/README.md` | Schema bullet |
| `scripts/schema-check.mjs` | Section 16c; plus a one-line exclusion of `push_subscriptions_endpoint_key` in check 2 "every unique key includes org_id", which otherwise fails on the global endpoint key (A1) |
| `package.json`, `pnpm-lock.yaml` | `web-push` 3.6.7 (exact), `@types/web-push` 3.6.4 (exact) (D105) |
| `src/server/push/config.ts` | `loadPushConfig`, lazy `getPushConfig` |
| `src/lib/validate/push.ts` | Subscribe / unsubscribe validators, host allow-list |
| `src/lib/push/payload.ts`, `recipients.ts` | Pure payload and recipient logic |
| `src/server/push/subscriptions.ts` | `subscribeOwn`, `unsubscribeOwn` |
| `src/server/push/send.ts` | `sendMentionPushes` + default `web-push` transport |
| `src/app/api/me/push/key/route.ts`, `subscription/route.ts` | API |
| `src/app/api/rooms/[id]/chat/route.ts` | Schedule the push with `after()` on a 201 with a non-author mention |
| `src/server/members/manage.ts` | Delete subscriptions in `deactivateLocked` |
| `src/server/identity/sync.ts` | Delete subscriptions of members marked left |

### Tests added / changed
- `src/server/push/config.test.ts`, `send.test.ts`, `push.db.test.ts`
- `src/lib/validate/push.test.ts`, `src/lib/push/payload.test.ts`, `recipients.test.ts`
- `src/app/api/me/push/push-routes.test.ts`
- `src/app/api/rooms/[id]/chat/route.test.ts` (mocks `next/server` `after` and the sender; 4 new tests)
- `src/server/members/manage.db.test.ts`, `src/server/identity/sync.db.test.ts` (cleanup tests)
- Not done as a separate test: "post with mentions and push off: nothing scheduled" in the chat route test. Per plan step 8 the config check is inside the sender, so the route does call `after()`; "config off: no query, no send" is covered in `send.test.ts`.

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: ok; check:layers: "1242 files, no violations"
- test: pass (exit 0)
- test:db: 29 files, 470 tests passed (local Postgres 16)
- schema:check: "schema check ok" (0 FAIL, 16c all pass); migrate applied `20261202160000_push_subscriptions`; migrate:smoke: "migrate smoke ok"
- build: ok with no VAPID env. `web-push` is bundled into the server chunk, so no `next.config.ts` change was needed (step 9 fallback not used); `grep -rl "VAPID_PRIVATE_KEY\|web-push" .next/static` finds nothing.

### Out-of-plan files
- `src/lib/api/error.ts` and `src/ui/copy/api.ts`: three new API error codes (`push_disabled`, `invalid_subscription`, `push_service_not_allowed`) must be in `API_ERROR_CODES`; `copy/api.ts` is `satisfies Record<ApiErrorCode, string>`.
- `.env.example` (High path, plan: three names, no values): NOT done. The permission settings deny reading it, so per the plan I stopped on that file only. Needed lines: `VAPID_PUBLIC_KEY=`, `VAPID_PRIVATE_KEY=`, `VAPID_SUBJECT=` (a short comment, no values). Someone with access must add them (AC5 / R3).

### Follow-ups (noticed, not done)
- `web-push` 4.0.0 exists; 3.x was pinned as the plan says.
- Real-browser delivery moves to SIM-102.2 (A11).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see `git diff --stat` of the commit.

## Attempt 2
Rework of review.md and security-review.md Attempt 1.

### Files touched
| File | Required because |
|---|---|
| `src/lib/validate/push.ts` | SSRF fix: raw string must start with `https://`, no surrounding whitespace or backslash; raw authority (optional `:443` only) must equal the WHATWG hostname; strict hostname pattern; `url.parse(raw).hostname` must equal it; the normalized `u.href` is stored |
| `src/server/push/send.ts` | `stopped` flag set when the deadline wins; workers stop taking rows |
| `src/lib/validate/push.test.ts` | refusals for `; * ! $ & ' ( , = ~`, tab, `\`, `%`, userinfo, leading space, `HTTPS://`, `https:fcm...`; stored value is the href |
| `src/server/push/send.test.ts` | no send starts after the deadline (fake timers) |
| `src/app/api/me/push/push-routes.test.ts` | odd endpoints give 422 (`invalid_subscription` or `push_service_not_allowed`), not 500 |

### Checks
- format:check ok; typecheck ok; check:layers "1242 files, no violations"
- test: 4782 passed | 7 skipped (one earlier run had 1 unrelated failure that did not repeat in 3 re-runs; not identified)
- test:db: 29 files, 470 tests passed; migrate: up to date; migrate:smoke: "migrate smoke ok"; schema:check: "schema check ok"; build ok

### Out-of-plan files
None. (`.env.example` from attempt 1 is still open.)

### Follow-ups
- A single-label host (e.g. `localhost`) is refused with `host`, as before.

### Scope self-check
- Smaller diff possible? No.

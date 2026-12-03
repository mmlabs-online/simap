## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261203180000_members_tier.sql` | D127 expand-only `members.tier` + `members_tier_check` (R2) |
| `db/migrations/README.md` | migration docs bullet |
| `scripts/schema-check.mjs` | section 21 (AC4) |
| `src/lib/validate/org-members.ts` (+ test) | parse `org_roles` to `tier` (tolerant) |
| `src/lib/members/sync-diff.ts` (+ test) | `tier` on LocalMember/MemberCreate, `MemberDiff.tier` |
| `src/server/identity/sync.ts` (+ db test) | select/insert tier; guarded silent tier update (High path) |
| `src/server/members/members.ts` (+ db test) | `stampTier` |
| `src/app/api/me/route.ts` (+ test) | best-effort stamp on member GET |
| `src/server/notifications/recipients.ts` (+ test) | `managerRecipientIds` |
| `src/lib/notifications/build.ts`, `notifications.test.ts`, `types.ts` | work builders, header comment |
| `src/server/requests/requests.ts` | fan-out in `createRequest` on a real insert |
| `src/server/devices/handoffs.ts` (+ test) | fan-out in `startReturn` / `startExtension` |
| `src/server/notifications/notifications.db.test.ts` | describe "work waiting (SIM-093.6)" |
| `src/server/members/tier-usage.test.ts` | source-scan guard (AC3) |
| `docs/spec-v1.md` | §2 Member, §4 Member row, NTF-01, §12 change log |
| `CLAUDE.md` | R6 sentence, approved by Ming at the plan gate (2026-12-03). `.claude/loop.config.md` has no R6 text: not changed |

### Tests added / changed
- org-members.test.ts: org_roles to tier, tolerant parse, disabled keeps tier
- sync-diff.test.ts: create tier, tier list, disabled clears, returned refresh (fixtures got `tier: null`)
- notifications.test.ts: work builders
- recipients.test.ts: SQL shape
- handoffs.test.ts: work waiting after audit; refused start issues neither
- me/route.test.ts: member stamp, super_admin/refusal no stamp, stamp failure still 200 with one event-only log
- members.db.test.ts: stampTier (idempotent by xmin, updated_at untouched, other sub/org untouched)
- sync.db.test.ts: tier refresh, silent/idempotent
- notifications.db.test.ts: AC1 and AC2 cases (incl. rollback after fan-out, 31-day cleanup)
- tier-usage.test.ts: guard; `${...}` interpolations are stripped so token `viewer.tier` in `search.ts` is not a false hit

### Checks (actual output summary)
Throwaway Postgres 16 cluster (UTF8, 127.0.0.1:54399, under /var/tmp), stopped and deleted afterwards.
- pnpm migrate: exit 0; pnpm migrate:smoke: "migrate smoke ok"
- pnpm schema:check: 196 pass, 0 fail (21 x4 pass)
- pnpm test:db: Test Files 32 passed (32); Tests 519 passed (519)
- format:check: exit 0
- typecheck: ok; check:layers: "1334 files, no violations"
- test: Test Files 519 passed | 1 skipped; Tests 5118 passed | 7 skipped
- build: exit 0
- One earlier full `test:db` run had `manage.db.test.ts` "getMember as user ..." fail once; it passed alone twice and in the final full run (looks flaky under parallel load, unrelated to tier; not investigated).

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- No backfill: until a sync or each Manager/Admin's next `GET /api/me`, `tier` is null and nobody gets work notifications (Ming: run Sync now after deploy).
- `order by id` on the sync `for update` select (pre-existing lock-order issue).
- Possible flaky `manage.db.test.ts` ordering under parallel runs.
- Optional partial index on members for Manager+ lookup if profiling shows a need.

### Scope self-check
- Could the diff be smaller? No, each file is in the plan.
- Diff size: see `git show --stat`.

## Attempt 1 — 2026-12-21

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261221100000_cookie_gifts.sql` | cookie_gifts table + append-only guard, kind check, ledger checks, trigger list (R2) |
| `db/migrations/README.md` | migration entry |
| `scripts/schema-check.mjs` | section 49 |
| `src/lib/points/sources.ts` (+ test) | gift_sent / gift_received in the source lists |
| `src/lib/validate/points.ts` (+ `gifts.test.ts`) | `validateGiftBody`, `giftMessage` |
| `src/lib/points/gifts.ts` (+ test) | `giftRefusal`, DTO types, limits |
| `src/server/points/gifts.ts` (+ `gifts.db.test.ts`) | `sendGift` service |
| `src/app/api/points/gifts/route.ts` (+ `gifts-route.test.ts`) | POST handler |
| `src/server/points/ranking.ts` (+ db test) | EARNERS_SQL counts gift_received |
| `src/server/points/history.ts`, `src/lib/points/history.ts` (+ tests) | gift join and `gift` DTO key |
| `src/lib/notifications/{types,build}.ts` (+ test) | `gift_received` kind and builder |
| `src/ui/copy/{notifications,points,api}.ts`, `cookie-copy.test.ts`, `src/ui/notifications/notifications-state.ts`, `src/lib/api/error.ts` | exhaustive `satisfies Record<...>` maps and href case |

### Tests added / changed
- `src/lib/validate/gifts.test.ts`, `src/lib/points/gifts.test.ts`, `sources.test.ts`, `history.test.ts`, `notifications.test.ts` (giftReceived), `cookie-copy.test.ts` (gift_received)
- `src/app/api/points/gifts/gifts-route.test.ts`
- `src/server/points/gifts.db.test.ts` (all plan cases: transaction, rollback, refusals, replay, parallel, no deadlock, earned)
- `ranking.db.test.ts` (gift cases on three boards, noise row), `history.db.test.ts` (gift history, check-in cast safe)

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: exit 0; check:layers: 2593 files, no violations
- test: Test Files 1023 passed | 1 skipped; Tests 10984 passed | 7 skipped
- build: exit 0
- Local Postgres 16 (system cluster, docker not available): `pnpm migrate` applied the new migration; `pnpm test:db`: 96 files, 1648 tests passed; `pnpm schema:check`: "schema check ok" including all section 49 checks.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- The replay response uses `displayName: ""` when the recipient has a null display name (the column is nullable in the DTO of other features); SIM-259 may want a fallback label.
- Gift cycles inflate Top Hoa Hau (accepted, D233).

### Scope self-check
- Could the diff be smaller? No; every file is in the plan list.
- Diff size: see `git diff --stat`.

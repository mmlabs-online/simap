# Security review — SIM-152

## Attempt 1
Agent: security-ai-generated-code-auditor (2026-12-08). **No 🔴 blockers.** (Read-only, no shell; check results taken from impl-log.)

- 🟡 Migration has no `lock_timeout` (`db/migrations/20261208160000_presence_status_v2.sql:4-7`): drop/add constraint take ACCESS EXCLUSIVE on the hot `presence` table and the re-add scans all rows; without a timeout the ALTER can queue behind a long transaction and stall presence reads/writes during release. Every recent migration sets one (13 files, `20261201150000_room_disable.sql:2` … `20261208140000_seat_sets_seed_lock.sql:3`). Fix: `set local lock_timeout = '5s';` first; optional `NOT VALID` + `validate constraint` in the same file.
- 🟢 R2: only widens the check; applied file untouched; old keys still accepted; same constraint name (schema-check `1402-1410`).
- 🟢 R6: `setPresenceStatus` (`src/server/presence/presence.ts:435-451`) and `listRoomPresence` (`read.ts:24-36`) scoped by org and verified `sub`.
- 🟢 Input: `validateStatus` exact allowlist (`src/lib/validate/presence.ts:29-40`, `status.ts:4-8`); bound parameter `$4`; DB check refuses `'x'` (23514); `toStatus` never returns raw stored text.
- 🟢 R7: route unchanged, `withAuth`; 400/422 before writes; 409 `not_checked_in`.
- 🟢 R3: no env/secrets/logging.
- 🟢 `scripts/schema-check.mjs:1383-1411`: writes in tx, org-scoped.
- Follow-ups: contract migration (with lock_timeout); kit migration template should include `set local lock_timeout`.

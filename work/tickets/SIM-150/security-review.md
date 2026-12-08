# Security review — SIM-150

## Attempt 1
Agent: security-ai-generated-code-auditor (read-only). Verdict: no blockers (no 🔴).

- 🟢 Org scoping (R6): function touches only `org_id = p_org`; lock key is per org; a 32-bit `hashtext` collision only makes two orgs wait on each other.
- 🟢 Function security: not SECURITY DEFINER, invoker rights, unchanged signature. 💭 Pre-existing: EXECUTE granted to PUBLIC by default (only role `simap` exists).
- 🟢 Advisory-lock keys: all other locks use the single-bigint keyspace (migrator.js:9,231; chat.ts:91; devices/import.ts:143); the new two-int4 lock (`objsubid = 2`) cannot collide. schema-check.mjs:2957-2960 filters `objsubid = 2` with the `& 4294967295` mask.
- 🟢 `lock_timeout = '5s'` only covers the migration DDL; runtime waits bounded by pool `statement_timeout: 5000` (pool.ts:18); re-taking the xact lock in the same transaction is safe; Identity sync reads Identity before opening its transaction (sync.ts:104 vs :111).
- 🟡 1 Lock order: the function takes the advisory lock (migration:8) before `map_items_seed` (:9), while a member insert takes the catalog row first (`members_seed_map_items_trg` fires before `members_seed_seat_sets_trg` by name). A direct `select seat_sets_seed(org)` concurrent with a brand-new org's first member insert can deadlock (40P01, detected). App code never calls the seed directly. Fix: swap lines 8 and 9 (differs from the plan's "lock first" wording).
- 🟡 2 Every member insert now takes the org lock even when the default exists; a long multi-member transaction (Identity sync, sync.ts:151/:166) makes that org's first visits (members.ts:78) wait and may hit 57014 after 5 s. Documented in README:222-223; plan rejected a fast path. Possible follow-up: `if exists (… is_default) then return; end if;` before the lock (safe given `seat_sets_guard_default_trg`; no truncate guard).
- 💭 A single transaction seeding many orgs holds one advisory lock per org (`max_locks_per_transaction`); future backfills should batch.
- 🟢 Tests: clients rolled back and released in `finally` (seat-sets.db.test.ts:340-343); additive only. Schema-check block 31 (:2943-2970) adds no surface.
- 🟢 R3: no secrets or client code.

Follow-ups: fast path (🟡 2) if Ming wants it; `revoke execute … from public` on `seat_sets_seed` / `map_items_seed`; lock-table guidance for multi-org backfills.

## Attempt 2
No re-run: attempt 2 changed only `work/tickets/SIM-150/impl-log.md` (no code, migration, test or script). The Attempt 1 findings stand (no 🔴).

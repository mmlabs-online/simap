Status: READY

# Plan — SIM-150: Seat sets seed: concurrent first members of a new org must not fail

## Scope summary
- Ticket goal: "Adding the first members of a brand-new org at the same moment must never fail. Each org must end with
  exactly one default seat set."
- Ticket scope: "A new forward-only migration that replaces `seat_sets_seed(org)` with the same signature. Before its
  insert, the function takes a per-org transaction advisory lock,
  `pg_advisory_xact_lock(hashtext('seat_sets_seed'), hashtext(p_org::text))`." / "Everything else in the SIM-121 seed
  stays: the explicit conflict target on the partial default index, and the error on a clash with a non-default
  "Standard" (batch 2026-12-08-1 Q18)." / "Correct the SIM-121 bullet in `db/migrations/README.md` ... by adding a new
  bullet (never edit history)." / "A DB test that runs two `addMember` calls for a new org in parallel, on separate
  clients."
- `docs/spec-v1.md` LAY-07 phase 2 and D107: "Standard" is seeded per org and is the default.
- CLAUDE.md R2: "Every schema change ships with a reviewed forward-only SQL migration ... never edit an applied
  migration (D3)."

**Is this a fix or hardening? Not settled yet; step 2 of the Approach settles it.** The security review
(`work/tickets/SIM-121/security-review.md`) reasoned about the race but did not run anything. The consultant
(consult-database-optimizer.md, finding 2) and this planner both think the reported first-member failure probably does
**not** happen with the current seed:
- Members triggers fire in name order: `members_seed_character_options_trg`, `members_seed_device_types_trg`,
  `members_seed_map_items_trg` (20261125200000_map_items.sql:125), then `members_seed_seat_sets_trg`
  (20261203120000_seat_sets.sql:56).
- In a brand-new org, `map_items_seed` runs `insert into map_item_catalogs ... on conflict (org_id) do nothing`
  (20261207150000_map_items_chair_public.sql:10). The second member insert therefore waits on the first transaction's
  uncommitted catalog row before it ever reaches `seat_sets_seed`.
- After that wait, the `not exists` statement takes a new READ COMMITTED snapshot and sees the committed default.

So the first-member path is probably already serialized. The remaining window is narrower. When an org already has a
catalog but no default, two `seat_sets_seed` calls (or member inserts) can both pass `not exists` and the arbiter
pre-check before either inserts. A non-arbiter unique index (`seat_sets_org_name_key`) is then checked with a normal
unique check, so the loser may get 23505 there. Whether that shows up in practice is an empirical question. The
implementer measures it before applying the migration, and the README wording follows the measured result.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Two concurrent first-member inserts for a new org both succeed, and the org ends with exactly one default seat set. Proved by a DB test using separate clients and `Promise.all`. | `pnpm test:db`: `seat-sets.db.test.ts › seat sets concurrency (db) › two first members of a new org on separate clients both succeed with one default (deterministic barrier)` and `› parallel first members of fresh orgs never fail (20 rounds, Promise.all)` are green. impl-log contains the pre-lock and post-lock results. |
| 2 | The seed still never re-creates a default when one exists, and a clash with a non-default "Standard" still fails loudly (the SIM-121 tests stay green). | `pnpm test:db`: the existing tests stay green unchanged. These are the "seat sets hardening (db)" tests at seat-sets.db.test.ts:285 and :295, plus `a reseed adds no set` (:69). The new test `› parallel member inserts in an org that has a default add no set` is green. `pnpm schema:check` checks "30 non-default Standard with no default: seed raises 23505" and "30 member insert in an org with a renamed default adds no set" still pass. |
| 3 | The migration is expand-only (R2): `create or replace` of `seat_sets_seed` with the same signature and no table changes, so the previous image keeps working. | Read the new SQL file. It contains only `set local lock_timeout`, one `create or replace function seat_sets_seed(p_org uuid) returns void`, and no DDL on tables, indexes or triggers. Running `pnpm migrate` twice on a throwaway DB applies it and then reports up to date. `pnpm migrate:smoke` is green. schema-check "30 previous-image member insert succeeds" still passes. |
| 4 | The `db/migrations/README.md` note on concurrent first members matches the real behaviour. | A new SIM-150 bullet follows the SIM-121 bullet, and the SIM-121 bullet is unedited. Its wording matches the pre-lock result recorded in impl-log ("fix" or "hardening", see Approach step 6). |
| 5 | `pnpm schema:check` covers the new seed (lock present, single default after a parallel seed, or the closest scripted check). | `pnpm schema:check` prints three new green checks: `31 seat_sets_seed takes the per-org advisory lock`, `31 seed holds the org lock until the transaction ends`, and `31 lock released after rollback`. The parallel single-default proof is in the DB test (AC 1). |

## Ming verification after merge
None. Everything is checked against a throwaway local Postgres and in CI. The migration applies on deploy, which is Ming's normal release step.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/<ts>_seat_sets_seed_lock.sql` (new) | `create or replace function seat_sets_seed(p_org uuid)`. The first statement is `perform pg_advisory_xact_lock(hashtext('seat_sets_seed'), hashtext(p_org::text));`, followed by the SIM-121 body copied verbatim. | Ticket scope, AC 3 | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | Add one new bullet after line 211 (the SIM-121 bullet). Do not edit lines 198-211. | AC 4, R2 docs | **Yes** (`db/migrations/**`) |
| `src/server/seat-sets/seat-sets.db.test.ts` | Add a new `describe("seat sets concurrency (db)")` after line 327, with helpers and 5 tests. The existing tests stay untouched. | AC 1, AC 2 | No |
| `scripts/schema-check.mjs` | Add a block `// 31 seat sets seed lock (SIM-150)` after the end of block 30 (line 2941) and before `// extras` (line 2943). | AC 5 | No |
| `work/tickets/SIM-150/impl-log.md` | Record the pre-lock and post-lock test results (implementer's log, as usual). | Approach step 2 | No |

**Migration timestamp:** the name must sort after `20261208130000` and after the newest file in `db/migrations/` at
implement time. Today the newest file is `20261208130000_seat_sets_harden.sql`, so `20261208140000` is the default.
Run `ls db/migrations | tail -3` first, and if a newer file exists, pick a later timestamp.

## Data model / migration
- No table, column, constraint, index or trigger change. One function body is replaced with the same signature
  (`seat_sets_seed(p_org uuid) returns void language plpgsql`), so the `members_seed_seat_sets` trigger and the
  previous image keep working unchanged.
- File body, exactly in this shape:
  ```sql
  -- SIM-150 (LAY-07 phase 2, D107, SIM-121 security review): <one line on fix vs hardening, per the pre-lock result>.
  -- Expand-only: same signature, no table change.
  set local lock_timeout = '5s';

  create or replace function seat_sets_seed(p_org uuid) returns void language plpgsql as $$
  begin
    -- Per-org, transaction-scoped: concurrent seeds of one org run one after the other; other orgs never wait.
    perform pg_advisory_xact_lock(hashtext('seat_sets_seed'), hashtext(p_org::text));
    perform map_items_seed(p_org);
    insert into seat_sets (org_id, name, mode, desk_key, chair_key, is_default)
      select p_org, 'Standard', 'desk_chair', 'desk.single', 'chair.office', true
       where not exists (select 1 from seat_sets where org_id = p_org and is_default)
      on conflict (org_id) where is_default do nothing;
  end
  $$;
  ```
- The function does not set a runtime `lock_timeout`, has no double-checked fast path, and needs no pre-check or
  backfill (consult finding 6, and the defaults from the orchestrator).
- The lock uses the two-int4 advisory keyspace, which is separate from the single-bigint locks in chat.ts:91 and the
  device import, and from the migrator's `LOCK_KEY` (consult finding 3).
- Downgrade (forward-only): a later migration restores the SIM-121 body without the `perform pg_advisory_xact_lock`
  line. Rolling the app back needs nothing.

## API contract
None.

## Tests to write
All tests go in `src/server/seat-sets/seat-sets.db.test.ts`, in a new `describe("seat sets concurrency (db)")`.

Shared helpers, local to the describe block:
- `twoClients(fn)`: `const c1 = await pool.connect(), c2 = await pool.connect()`. In `finally`, each client runs
  `rollback` (errors ignored) and then `release()`. The pool max is 5 (src/server/db/pool.ts:15), and c1, c2 and the
  polling query use 3 connections.
- `waitForLockWait(pid)`: polls `select wait_event_type from pg_stat_activity where pid = $1` on `pool` every ~20 ms
  until the result is `'Lock'`. It throws after ~3 s, which stays under the pool's 5 s `statement_timeout` that also
  bounds c2's blocked statement. The pid comes from `select pg_backend_pid()` on c2, run before `begin`.
- `defaults(org)`: `count(*)` of `seat_sets where org_id = $1 and is_default`.

| Test (file › name) | Covers |
|---|---|
| `seat-sets.db.test.ts › seat sets concurrency (db) › two first members of a new org on separate clients both succeed with one default (deterministic barrier)` | AC 1. The steps: fresh `newOrg()`. c1 `begin` + `addMember(c1, org)`. c2 `begin`, then `const p2 = addMember(c2, org)` without awaiting it. `await waitForLockWait(pid2)`. c1 `commit`. `await p2` must not reject. c2 `commit`. Assert `defaults(org) === 1` and the members count is 2. Pre-lock, c2 most likely waits in `map_items_seed`; post-lock it waits on the advisory lock. Both show `wait_event_type = 'Lock'` (consult risk 2). |
| `… › parallel first members of fresh orgs never fail (20 rounds, Promise.all)` | AC 1 (the ticket asks for `Promise.all`). Each round uses a fresh org. Both clients are connected and have run `begin` before the round starts. Then `Promise.allSettled([addMember(c1, org), addMember(c2, org)])` runs, both clients commit, and the test asserts no rejection and `defaults(org) === 1`. On failure, include the round index, `code` and `constraint` in the assertion message. |
| `… › concurrent seeds in an org with a catalog and no default end with one default (20 rounds)` | The narrower window from the Scope summary. Each round uses a fresh org, and `select map_items_seed($1)` is committed first, so the catalog exists and the map_items trigger no longer serializes. Both clients `begin`, then `Promise.allSettled` runs `select seat_sets_seed($1)` on c1 and c2, then both commit. Assert both fulfilled and `defaults(org) === 1`. This is the test most likely to fail before the lock; record its result. |
| `… › parallel member inserts in an org that has a default add no set` | AC 2, consult recommendation. `seeded()` org, then two clients run `Promise.all` of `addMember` and commit. The `seat_sets` count for the org is still 1, and the row equals the row read before the inserts. |
| `… › seeds of different orgs do not wait on each other` | The ticket risk "the advisory lock key must be org-specific". c1 `begin` + `select seat_sets_seed(orgA)` stays open. c2 runs `select seat_sets_seed(orgB)` (fresh org, autocommit) and must resolve within ~2 s, checked with `Promise.race` against a timer. Then c1 rolls back. Pre-lock this passes trivially; post-lock it guards against a global key. |

Existing tests at seat-sets.db.test.ts:49-326 stay unchanged and must stay green (AC 2).

Scripted checks in `scripts/schema-check.mjs` block 31. Use the existing `c`, `tx`, `check` and `randomUUID`.
- `31 seat_sets_seed takes the per-org advisory lock`: `select prosrc from pg_proc where proname = 'seat_sets_seed'`
  returns exactly one row, and that row includes `pg_advisory_xact_lock(hashtext('seat_sets_seed'), hashtext(p_org::text))`.
- `31 seed holds the org lock until the transaction ends`: inside `tx(..., false)` on a fresh org, run
  `select seat_sets_seed($1)`. Then `select count(*)::int n from pg_locks where locktype = 'advisory' and pid =
  pg_backend_pid() and objsubid = 2 and classid::bigint = (hashtext('seat_sets_seed')::bigint & 4294967295) and
  objid::bigint = (hashtext($1::text)::bigint & 4294967295)` must return `n === 1`. The mask is needed because the
  values are unsigned oids (consult recommendation).
- `31 lock released after rollback`: after that `tx` rolls back, the same `pg_locks` query (pid = own backend)
  returns 0.

## Approach
1. **Set up the throwaway DB.** Create a branch `ticket/SIM-150` from the latest `origin/main`. Start the local
   Postgres 16 (`/usr/lib/postgresql/16/bin/initdb` + `pg_ctl`, data dir in the scratchpad, a local port), or use
   `compose.dev.yml`. Export a local `DATABASE_URL`. Do not touch the shared Postgres (Guardrails).
2. **Write the tests first and run them against the current function** (the migration file does not exist yet). Write
   the five tests above. Run `pnpm test:db` (the whole DB suite is fine, and the SIM-121 tests must already be green),
   or run only this file with `node node_modules/vitest/vitest.mjs run -c vitest.db.config.ts src/server/seat-sets`
   and the same `DATABASE_URL`. Then run the two stress tests 3 more times (or raise rounds to ~200 locally only, then
   reset to 20) so a rare window has a chance to show.
   In `impl-log.md`, under `## Pre-lock run`, record:
   - for each test, pass or fail with round counts;
   - any error `code`, `constraint` and failing round;
   - the PG version;
   - for the deterministic test, where c2 waited (optional: log `wait_event` from `pg_stat_activity`).

   Do not adjust a test to make it pass pre-lock.
3. **Apply the migration either way.** Add `db/migrations/<ts>_seat_sets_seed_lock.sql` as in *Data model*, after
   re-checking the newest timestamp. Then:
   - run `pnpm migrate` twice: the first run applies it, the second reports up to date;
   - rerun `pnpm test:db` and record the results under `## Post-lock run`;
   - all tests must pass, including the 3 extra stress repeats.

   If a test still fails after the lock, stop and record it. That is a plan-level surprise, so do not improvise a
   different fix.
4. **Add schema-check block 31.** Run `pnpm schema:check` and `pnpm migrate:smoke` on the throwaway DB, and record
   both in impl-log.
5. Run the regular Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.
6. **README bullet.** Add it after line 211, and pick the wording from the pre-lock result:
   - **If any pre-lock test failed:** "Seat sets seed lock (SIM-150, `<ts>_seat_sets_seed_lock.sql`): fixes the
     SIM-121 note above, which said concurrent first members are safe. Without a lock, two concurrent seeds of one
     org could both pass the `not exists` check, and the loser failed with 23505 on `seat_sets_org_name_key`
     (reproduced by `<test name>`). The seed now takes `pg_advisory_xact_lock(hashtext('seat_sets_seed'),
     hashtext(org))` first ..."
   - **If all pre-lock tests passed:** "Seat sets seed lock (SIM-150, ...): hardening, not a bug fix. The SIM-121 note
     above turned out to be right for the first-member path, because `members_seed_map_items_trg` already serializes
     the first members of a new org on the catalog row, and the parallel DB tests passed before this migration. The
     seed now takes `pg_advisory_xact_lock(...)` first, so correctness no longer depends on the trigger order or on
     `map_items_seed` ..."

   Both variants go on to say:
   - the key is per org, so other orgs never wait;
   - the lock is transaction-scoped and held until the member insert commits, so a long transaction that creates many
     members of one org serializes other member inserts of that org;
   - it holds under READ COMMITTED only (the app never raises the isolation level);
   - the migration is expand-only (same signature);
   - rollback: a new migration restores the SIM-121 body without the lock line.

   Quote the actual test names. Use the same choice for the one-line header comment in the SQL file.
7. Append to the ticket's `## Handoff`. **Do not commit** (orchestrator instruction for this run). Leave the changes in
   the working tree for review.

How the rules are met:
- **R2:** a new forward-only, expand-only migration, and the applied 20261208130000 file is not edited.
- **R6:** the function stays org-scoped by its `p_org` argument, and the lock key is per org.
- **R1 and R7:** no app code changes.
- **R5:** the new behaviour has DB tests and scripted checks.
- **R4:** only the listed files change.

## Specialist input used
- consult-database-optimizer.md:
  - Finding 1 (the lock works under READ COMMITTED with a new per-statement snapshot): adopted. It is the basis of the
    migration.
  - Finding 2 (the race may not reproduce): adopted. It drives Approach step 2 (measure first) and the two README
    wordings. Extended with the planner's trigger-order analysis and the "catalog exists, no default" stress test.
  - Finding 3 (no key collision, two-int keyspace): adopted. Nothing to change.
  - Finding 4 (low deadlock risk, consistent lock order): adopted. Noted in the README.
  - Finding 5, the double-checked fast path: rejected, per the orchestrator's default ("no double-checked fast path")
    and the consultant's own lean. The cost (one in-memory lock per member row) is accepted and documented.
  - Finding 6 (migration shape: `set local lock_timeout`, same signature, lock first, no runtime timeout, no
    pre-check): adopted verbatim.
  - Recommendation, parallel test (deterministic `pg_stat_activity` barrier, stress loop, pre-existing default case,
    `finally` release): adopted. The org-isolation test is added from the ticket's risk note.
  - Recommendation, schema-check (`prosrc` contains the lock, `pg_locks` with the `& 4294967295` mask): adopted as
    block 31. The optional second-client concurrent check is skipped because the DB test covers it.
  - Risks (an honest statement if it passes pre-lock, `Lock` covering both advisory and transactionid waits, client
    leaks): adopted in the tests and the README wording.

## Assumptions
- No other ticket is in `IN_PROGRESS`, `REVIEW` or `DONE` on the board (work/backlog.md), so no hotspot rebase is
  expected. `db/migrations/README.md` and `scripts/schema-check.mjs` are shared append-only hotspots. If
  another migration lands first, rebase and renumber the timestamp so it sorts last.
- The app never runs member inserts under REPEATABLE READ or SERIALIZABLE (consult finding 1: `bulk.ts:28` only sets
  timeouts). The lock's guarantee is stated for READ COMMITTED only.
- The trigger-order analysis in the Scope summary is a prediction, not a fact. The pre-lock run decides it, and the
  wording follows the run.
- `addMember(c1, …)` accepts a `pg.PoolClient` because the fixture takes `Pick<pg.Pool, "query">`
  (src/test/db/fixtures.ts:22-24). No fixture change is needed.
- `vitest.db.config.ts` has `testTimeout: 15000`. Twenty rounds of two quick inserts fit easily. If a stress test is
  slow locally, lower it to 10 rounds rather than raising the timeout.

## Blocking questions
None.

## Split proposal
None. The change is about 15 lines of SQL, ~150 lines of tests, ~40 lines of schema-check and one README bullet.

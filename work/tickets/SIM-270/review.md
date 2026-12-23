## Attempt 1 — 2026-12-23
Verdict: PASS

### Checks (run by reviewer)
Own throwaway Postgres 16 (UTF-8), `DATABASE_URL` per command only.
- `pnpm format:check` — exit 0.
- `pnpm typecheck && pnpm check:layers` — exit 0, both.
- `pnpm build` — exit 0.
- `pnpm test` — exit 0, 1076 files passed, 1 skipped; 11678 tests passed, 7 skipped (run while DB tests ran beside it).
- `pnpm test:db` — exit 0, 1820 tests passed. An earlier run had 16 failures and `schema:check` failed too: reviewer
  setup error (cluster created as SQL_ASCII, so diacritics folding broke). Both are green on a UTF-8 cluster.
- `pnpm migrate`, `pnpm schema:check` ("schema check ok"), `pnpm migrate:smoke` ("migrate smoke ok") — exit 0.
- `routes-guarded.test.ts` timeout seen by the implementer: not reproduced. The file is not in the diff; its slow test
  took 3.4 s, 1.4 s and 1.4 s alone against a 5 s limit, and it passed in the full run. Judged load only.

### Acceptance criteria
- [x] Too fast: 429, `Retry-After`, clear message; nothing written, no signal — evidence: T1, T2, T4, T5, T10, T11 green.
  Reviewer probe on a real database: open and cancel ten times with real waits; after each refusal the hash of
  `pet_battles`, the counts of fighters, rounds and ledger rows, and the signals received are unchanged. Waits were
  3 s nine times, then 572 s; waiting exactly the returned seconds always succeeded.
  Removing the check (`challenge.ts:230`) makes all 5 `open limit (db)` tests fail.
- [x] Same request id returns the first result and does not count — evidence: T6; probe: 10 parallel sends of one id gave
  one 201, nine 200, one row, one signal; a replay of a played match while limited gave 200 and wrote nothing.
- [x] Per member and per org — evidence: T4, T7; probe: the same `sub` in a second org opens at once.
- [x] A room with no live match uses the new index — evidence: T9, 12 of 12 runs alone and once with all pet battle and
  points files (415 tests). Without the migration file it fails with `indexes: [], sorted: true`. DB test files run one
  at a time (`vitest.db.config.ts`), so its `drop index` cannot collide with another file.
- [x] Forward-only and works with the previous image — evidence: upgrade from main's schema with one row in each of the
  five statuses: same count and row hash, schema diff is the two indexes only. With a write lock held it stops after 5 s
  (55P03), leaves neither index and succeeds when run again. Main's code (df3058b4) with the new migration: all pet
  battle DB tests and `history.db.test.ts` pass (7 files, 99 tests).
- [x] Spec and decision row — evidence: `docs/spec-v1.md` GAM-09 *Opening limit* and *Refusals* match D244
  (`work/decisions.md`) and the code: numbers, per member and org, played challenges count, refusals and re-sends do
  not, longer wait, checked last, accepting not limited (a limited member accepted a challenge in the probe).

Further probes, all as specified:
- Parallel openings: 8 at a time with cancels for 2.5 s stored 1 row; with 9 in the window, 240 openings at two arenas
  stored only the tenth (half were `not_checked_in_here`); after moving to the second arena, 6 of 6 were 429.
- Boundaries through the real SQL with a fixed clock: gap at 0, 1000, 1001, 2999 ms gives 3, 2, 2, 1 and 3000 ms
  opens; tenth newest 1 ms short of 10 minutes gives 1, at exactly 10 minutes only the 3 s gap remains. The longer
  wait wins in both directions.
- Refusals `battles_off` and `already_in_battle`, 11 times each, did not count.
- Client message: 60 s "1 minute", 61 s "2 minutes", 572 s "10 minutes" (rounded up, never too short).

Existing tests: only `ageOpens` calls and an older `opened_at` in `finishedMatch` were added; no assertion was changed or
removed.

### Issues
None.

### Rules (CLAUDE.md)
No violations found (R1 `check:layers`; R2; R6 `org_id` in both queries; R7 429 before any write; UI screenshots present).
Changed files are all in the plan. High path: the migration, named in the plan.

### Blockers from review agents
None from this reviewer; the orchestrator adds the result of `security-review.md`.

### Nits (do not block)
- `src/test/db/pet-battle.ts:286`: a second `ageOpens` for one member moves its earlier rows back again (harmless today).

### Follow-ups (out of scope)
- `readMyBattle` reads a member's whole match history (already noted in the plan).
- One PR is open (#562, no migration in it): check the migration version again just before this PR.

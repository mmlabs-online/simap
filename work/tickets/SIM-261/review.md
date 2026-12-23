Verdict: PASS

## Attempt 1 — 2026-12-23

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0; `pnpm check:layers` — exit 0, 2608 files, no violations
- `pnpm test` — exit 0, 1030 files passed, 1 skipped; 11144 tests passed, 7 skipped (matches impl-log). `src/lib/pet-battle` alone: 2 files, 39 tests passed
- `pnpm build` — exit 0
- `pnpm test:db` — not run (CI-only, needs Postgres; this ticket has no DB code)

### Acceptance criteria
- [x] Nine move pairs, HP 3 and never below 0 — evidence: `rules.test.ts` "all nine move pairs" (9 cases), "2 damage on 1 HP leaves 0"; `rules.ts` `BEATS`, `applyRound` (`Math.max(0, …)`)
- [x] Missed round — evidence: `rules.test.ts` "a missed round" (3 tests)
- [x] End rules in the GAM-10 order — evidence: `rules.test.ts` "end rules" (0 HP before two misses, both void, never chose void, forfeit, round 10, two misses in round 10); `verdictAfter` checks (a) to (d) in the spec's order
- [x] Overdue rounds in order, same result at any read time — evidence: `match.test.ts` "overdue rounds resolve in order", "forfeits at the right round", "read time does not change the result"; `advance` compares `now` with deadlines and never stores it
- [x] Ends at most 105 s after the start — evidence: `match.test.ts` "longest match ends within 105 s" (2 variants); 5 s + 10 × (8 s + 2 s) = 105 s including the last show

### Issues
None.

### Scope
The four code files are exactly those in the plan. No High path. No Ming verification after merge.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None.

### Nits (do not block)
- `rules.test.ts` "matches the BEATS table": it only asserts that the winning side takes 0 damage, so it adds little to the nine-pair test, which does pin the values.

### Follow-ups (out of scope)
- SIM-264: a give-up is not visible in the round rows, so the match row must leave `running` in the same transaction (already in impl-log).
- SIM-264: a `pickMove` refusal can carry overdue rounds in `changed`, and possibly a `result`; persist them, do not roll back with the 409.

## Attempt 1 — 2026-12-29
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, 2915 files, all correct
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, 2767 files, no violations
- `pnpm test` — exit 0, 1086 files passed, 1 skipped; 11839 tests passed, 7 skipped (same as impl-log)
- `pnpm exec vitest run src/lib/tug` — 4 files, 55 tests passed
- `pnpm build` — exit 0
- `pnpm test:db` — not run (CI-only; no database change)

### Acceptance criteria
- [x] Same seed and input give the same positions and result; golden cases pinned — `match.test.ts:31-73`: one full rope array, five more pinned matches (every opponent and hold mode), replay equals stepping.
- [x] Ends on crossing a line, or after 15 s for the marker's side; exact middle is the machine's — `match.test.ts:113-135` (both lines; time-up at +436, -284 and 0, all at tick 300); `match.ts` `tugStep`.
- [x] Each opponent warns before it acts, and holding braces against a yank — `schedule.test.ts:19-43` (1000 seeds per opponent, warning of at least 12 ticks), `:70-83` (force unchanged during the warning, checked for buffalo and elephant), `match.test.ts:91-101` (braced yank loses 140, unbraced 1400). The pose, word and icon are UI (SIM-294); `tugCue` supplies the data.
- [x] Taps above 10 a second do not count — `match.test.ts:103-110`.
- [x] Balance claims — the reviewer's run of `balance.test.ts` printed the same table as impl-log: react 6/s 1000/1000 against all five, tap 4/s 1000/1000 against the cat, tap 10/s and 20/s 0/1000 against buffalo and dragon. A separate probe with 20,000 other seeds gave the same all-or-nothing results for these claims. The table is in `impl-log.md`; **the PR does not exist yet, so the orchestrator must copy the table into its body.**
- [x] Ladder rule is a tested pure function — `ladder.test.ts:18-43`, including both UTC+7 week boundaries.

### Issues
None.

### Scope
All nine code and test files are in the plan's file list. No High path changed. No unjustified out-of-plan file.

### Rules (CLAUDE.md)
No violations found. R1: only `@/lib/**` imports. R5: new logic has tests. R2, R6, R7 not touched. No `Math.random`, `Math.sin` or clock reads in the non-test files.

### Blockers from review agents
None

### Nits (do not block)
- `match.ts` `tugStep`: the limit is 10 pulls per 20 ticks, but they may all land in one tick. Input with several taps in the same 50 ms, never bracing, can therefore win sometimes. Reviewer probe, 1000 seeds, 10 taps at the start of each second: 10 per tick wins 362 against buffalo and 24 against dragon; 5 per tick wins 0 and 24; 2 per tick wins 0 and 6. This needs bursts of at least 40 taps a second, so in practice a script, which the plan accepts under OQ-381. The ticket's limit (10 a second) is met.
- `balance.test.ts:57`: plan §7 item 4 asks for identical 10/s and 20/s results; the test checks that both are 0 wins against buffalo and dragon, not equal `endTick`. Sufficient for the criterion.

### Follow-ups (out of scope)
- SIM-290: store `rules_version` and the seed as `bigint` (from plan and impl-log).
- SIM-293: the result request needs `hold: boolean`; validate it at the boundary, since `tugReplay` does not check `mode` at run time. `tugReplay` throws a RangeError (not an `ok: false`) on a bad seed or opponent; both come from the stored row.
- Optional, before release: at most one counted pull per tick would close the burst case in the first nit. It changes behaviour, so after release it needs rules version 2.

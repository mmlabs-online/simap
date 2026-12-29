## Attempt 1 — 2026-12-29
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0.
- `pnpm typecheck` — exit 0. `pnpm check:layers` — exit 0, "2861 files, no violations".
- `pnpm test` — exit 0, "Tests 12118 passed | 7 skipped (12125)", as in impl-log.
- `pnpm build` — exit 0; the four new `/api/tug` routes are listed.
- `node scripts/test-db.mjs` (local 5433 cluster) — exit 0, "Tests 2050 passed (2050)", as in impl-log.

### Own probe (scratch copy and throwaway database, both removed)
Counts were taken with separate SQL: one -50 row per play, one reward row per paid play, no orphan row, no negative balance, no two matches overlapping on one machine. Every scenario passed in 4 runs.

| Scenario | Result |
|---|---|
| 2 members, 20 parallel starts on one machine, 15 rounds | Each round: 1 play, 1 fee; the other 19 `machine_busy` or `already_playing` |
| 1 member with 50 cookies, 20 parallel starts over 5 machines, 15 rounds | Each round: 1 play, balance 0 |
| 20 parallel starts with one request id, different tiles | 1 play, one 201, 1 fee |
| The same win sent 20 times at once | Identical answers, 1 reward row |
| Second win over the same opponent, its result mixed in parallel with re-sends of the first | Stored `won`, unpaid; 2 fees, 1 reward |
| Start with 50 cookies against a 50-cookie gift, 50-cookie unlock, event hold, points off (160 races, both orders) | Exactly one of start and gift or unlock succeeds; balance only 0 or 50 |
| 8 members with starts, gifts and results at once, 12 rounds | No deadlock or unexpected error; total cookies = start + net of the tug rows |
| Too early by 1 ms / exactly on time | `invalid_timeline`, no write / accepted |
| Result at 137.999 s, 138.000 s, 138.001 s | Accepted, accepted, `play_closed` without a write |
| Machine and member at 17.999 s and 18.000 s | Busy, then free; the old play is closed with no refund |
| Start 1 ms before Monday 00:00 UTC+7, result after it | Paid for the old week, does not open the buffalo; the cat pays again in the new week |
| Play of another member or org, room of another org | 404, no count changed; another member's request id never returns their play |

The probe can fail: it fails with the machine lock removed, with the member lock removed, and with a later deadline.

### Acceptance criteria
- [x] 50 cookies and the play in one transaction; a refusal charges nothing; never below 0 — `plays.db.test.ts` › start, › a failed ledger insert leaves no play, › against other spends; probe.
- [x] All start refusals before any write — first write is `src/server/tug/plays.ts:198`, after the last refusal at 195. Order matches plan steps 1-11. `plays.db.test.ts` › every refusal writes nothing (all 12 codes by row counts); the probe's statement log showed no write for 6 of the codes.
- [x] The server replays and decides; bad input is 422 `invalid_timeline` — `plays.ts:286-299`; › result, › refused input; `routes.test.ts` oversize body; probe.
- [x] Only the first win of the week of the start pays, also in parallel — `plays.ts:304-327`; probe.
- [x] One player per machine, one match per member, free again as GAM-20 says — `plays.ts:171-195`; › one at a time; probe.
- [x] Result accepted up to 2 minutes after the match with everything off, then `play_closed`, no refund — › late, › after the deadline; probe edges. All state is in the database, so a restart does not matter.
- [x] Re-sends return the first answer; another org's machine or play is 404 — › re-sends, › org scope; probe.
- [x] Not playable while `TUG_AVAILABLE` is false (plan row 8) — › not available; `routes.test.ts` checks the exact arguments.

`Ming verification after merge`: nothing visible; after the release `GET /api/tug/settings` still answers `enabled: false`.

### Issues
#### Issue 1 — 🟡 should-fix (does not block) — DB tests fail just after Monday 00:00 UTC+7
- **Where**: `src/test/db/tug.ts`, `recentStart`.
- **Expected**: plan, *Fixtures*: "a run just after midnight does not fail".
- **Actual**: in the first 18 s of the week a "this week" play is younger than its match. With the fixture age set to 2 s, 9 of the 55 tests under `src/server/tug` fail (8 in `plays.db.test.ts`, 1 in `read.db.test.ts`). So it can turn CI red, but only if these files (about 2 s) run in that window, Sunday 17:00:00-17:00:18 UTC. A re-run fixes it. The product code is not affected.
- **Fix instruction**: export `awayFromMonday(pool)` from `src/test/db/tug.ts`: read the ms since `date_trunc('week', clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')` and, if under 20,000, sleep the rest. Call it in `beforeAll` of `plays.db.test.ts` and `read.db.test.ts` (`hookTimeout` is 60 s). About 8 lines.

### Points the ticket owner asked about
- **`src/ui/copy/no-literals.test.ts`: justified.** Its "exemption cannot go stale" test fails when a listed string is gone; the two removed lines are exactly the strings the plan makes neutral. The rule itself is not weaker.
- **About 900 production lines instead of 600: nothing unneeded found.** 878 non-blank lines, of which about 100 are response types and their comments, 100 the four routes and 160 the reads. The rerun on 23505 should be unreachable, but the plan asks for it. Reach check, transaction and request gate are reused, not copied.
- **Neutral error texts:** "You are already in a game." reads well for xì dách. For `event_running` see the first nit.

### Rules (CLAUDE.md)
No violations found (R1, R3, R4, R5, R6, R7 checked; no schema change, so R2 does not apply). No High path changed.

### Blockers from review agents
None (`security-review.md`: no 🔴 or 🟡).

### Nits (do not block)
- 💭 `src/ui/copy/api.ts:223`: "Games are paused while the event ranking is on." says too much: no event check exists in the pet battle or SiLoteri code, so those still run. "This game is paused while the event ranking is on." is true for both games that use the code.
- 💭 `src/ui/copy/api.ts` `opponent_locked`: "Beat the opponent before this one first." is clumsy; "Beat the previous opponent first." is clearer. SIM-294 writes its own texts anyway.

### Follow-ups (out of scope)
- Short lock timeout for tug writes (security note 1), if xì dách and tug-of-war are ever busy at the same time.

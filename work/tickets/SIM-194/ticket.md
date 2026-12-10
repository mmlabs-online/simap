# SIM-194: Music costs schema: ledger sources, price settings and earned filters

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | db, security, architecture |
| Gate | plan-approval |
| Depends on | SIM-191 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-10 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/419 |

## Goal
Give the ledger and the points settings what PTS-12 needs to charge for the music lounge, without music spends or
refunds ever counting as earned cookies or lifting anyone in the ranking.

## Scope reference
- `docs/spec-v1.md` PTS-12 *Prices*, *Not earnings*; §4 PointsLedger and PointsSettings; PTS-01, PTS-03, PTS-08.
- D182, D183 (OQ-199 four sources and three price columns in one expand migration; OQ-204 music rows never reversed).

## Scope
- One forward-only expand migration (R2): widen `points_ledger_source_check` with `music_upload`, `music_queue`,
  `music_skip` (negative) and `music_refund` (positive), keeping every existing source including `checkin`
  (SIM-191 note in `20261211110000_points_checkin_rule.sql`); widen the sign check to match; replace the
  before-insert trigger so a `reversal` of any music row is refused (OQ-204).
- `points_settings` gets `music_upload_price`, `music_queue_price`, `music_skip_price` (whole numbers, check 0–1000,
  defaults 1, 1, 2).
- One shared list of spend sources in `src/lib/points/sources.ts` (`purchase` + the four music sources); every
  "earned" filter that today says `source <> 'purchase'` uses it (balance, ranking, `EARNING_SOURCES`, `canReverse`,
  `scripts/schema-check.mjs`). History labels for the new sources in the points copy.

## Out of scope
- Any charge, skip or refund logic (SIM-195, SIM-196); the settings API and page (SIM-197); panel UI (SIM-198).

## Acceptance criteria
- [ ] The DB accepts the four music sources with the right sign and refuses the wrong sign; existing sources still work.
- [ ] A `reversal` that points at a music row is refused by the DB.
- [ ] The three price columns exist with defaults 1, 1, 2 and refuse values outside 0–1000.
- [ ] A `music_refund` or music spend row changes the spend balance but not "earned this month", "earned all time"
      or the ranking.
- [ ] `pnpm schema:check` knows the new sources and columns; the previous image keeps working on the new schema.

## Technical notes
- Files: `db/migrations/<ts>_points_music_costs.sql`, `src/lib/points/sources.ts`, `src/server/points/balance.ts`,
  `src/server/points/ranking.ts`, `src/ui/points/history-format.ts`, `scripts/schema-check.mjs`, points copy.
- The partial index `points_ledger_org_month_member_idx … where source <> 'purchase'` stays; check with EXPLAIN in
  `test:db` that the new filter still uses it (architect consult, 2026-12-10).
- High path (migration): Ming approves the plan.

## Test plan
- Unit: spend-source list, earned/ranking sums excluding music rows, `canReverse`.
- DB (`pnpm test:db`): sign checks, reversal refusal, price column defaults and range, index use.

## Notes / answers from Ming
- 2026-12-10: D182 (answers 1–8) and D183 ("theo mặc định hết": OQ-194 option (a), OQ-195 to OQ-204 defaults).

- 2026-12-10: Plan approved (2026-12-10, batch 2026-12-10-6). Ming: "duyệt hết, theo mặc định; cho merge SIM-195, SIM-196, SIM-197, SIM-198" — every blocking question takes its default.

## Handoff

### 2026-12-10 — claude — DONE
- Agent calls: 5 (database-optimizer ×1 ~33k, software-architect ×1 ~40k, planner ×1 ~107k, implementer ×1 ~66k, reviewer ×1 ~61k, security-ai-generated-code-auditor ×1 ~43k; in/out split not reported)
- Done: migration + shared source lists + earned/reversal filters + labels + schema-check; review PASS attempt 1, no security blockers; PR #419.
- In progress / next: High tier — Ming reviews and merges #419; then `/run-batch --resume` builds SIM-195, SIM-197, SIM-196, SIM-198.
- Gotchas: SIM-197 must remove the price-column exclusion in the points.db.test.ts column-map test; music writers skip zero-price rows.

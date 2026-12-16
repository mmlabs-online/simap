# Review — SIM-221

## Attempt 1 — 2026-12-16
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 2430 files, no violations".
- `pnpm test` — exit 0; Test Files 956 passed | 1 skipped; Tests 9883 passed | 7 skipped (matches impl-log).
- `pnpm build` — exit 0.
- `pnpm test:db src/server/points/history.db.test.ts src/server/lottery/settle.db.test.ts src/server/points/ranking.db.test.ts` (local Postgres) — exit 0; 3 files, 48 tests passed.

### Acceptance criteria
- [x] Each ticket holder gets one result notification per draw — evidence: existing `settle.db.test.ts:390` "one lottery_result per holder ... 3 tickets give one" passes (SIM-215, unchanged).
- [x] Winners see the celebration once — evidence: `lottery_prize` added to `CELEBRATED_SOURCES` (`src/lib/points/celebration.ts:13`), line kind handled (`celebration.ts:102`), text in `celebration-lines.ts:49`; tests `celebration.test.ts › SiLoteri prize celebration` (3 tests: line with draw no / null, ticket + reversed + zero not celebrated, order/cap/more) and `celebration-lines.test.ts › lottery line text` pass. Once-only is the unchanged marker flow.
- [x] History shows ticket and prize rows with clear labels — evidence: `history-format.test.ts › entryLabel lottery` ("SiLoteri ticket 472 · draw #12", "SiLoteri prize · draw #12", fallbacks), `lib/points/history.test.ts › toHistoryItem lottery`, `history.db.test.ts › own history returns draw no and ticket number; admin member history and granted return null` passes against a real DB. Ticket number exposed only in the caller's own history (`src/server/points/history.ts:142`, `own = true` only there), satisfying GAM-03.
- [x] Prizes never raise earned totals or ranking (test) — evidence: `sources.test.ts` (unit, passes) and `ranking.db.test.ts` lottery case (passes in the DB run above). No change to earned/ranking code.
- [x] PTS-13 SiLoteri row while on — evidence: `cookie-rules-rows.test.ts › lottery row (OQ-276)` and `points-member-api.test.ts › lotteryRules` pass; reader matches `readLotteryState` DTO (`enabled`, `pointsOn`, `settings.intervalHours/ticketPrice`, `src/server/lottery/state.ts:211-215`); a failing read omits the row (`CookieRulesPage.tsx`, `lottery.ok ? ... : null`).

Ming verification after merge (carried on the PR): win a draw on a test org; result notification arrives, celebration shows "SiLoteri draw #N won +X" once, History shows both rows with labels, Cookie rules lists ticket price and interval while SiLoteri is on.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: UI imports only `@/lib` and `src/ui` (check:layers green). R6: new joins are org-scoped (`k.org_id = l.org_id`, `d.org_id = l.org_id`), main query still `l.org_id = $1` via `orgQuery`; `lottery_draws` secrets (`number`, `salt`) are not selected (only `draw_no`). R2: no schema change. R7: no new route. R4: every changed file is in the plan's file list; ticket.md changes are state/notes only.

### Blockers from review agents
None

### Nits (do not block)
- `l.ref::uuid` in `HISTORY_LOTTERY_JOIN` relies on CASE short-circuit and on `lottery_prize.ref` always being a draw uuid (true: `settle.ts:151` writes `k.draw_id::text`). A non-uuid ref on a future `lottery_prize` row would fail the whole own-history query; acceptable today.
- `PointsHistoryItem.lottery` is optional rather than required (implementer's follow-up).

### Follow-ups (out of scope)
- Make `PointsHistoryItem.lottery` required once fixtures are updated (from impl-log).

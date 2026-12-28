## Attempt 1 — 2026-12-28
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — pass (2904 files).
- `pnpm typecheck` — pass. `pnpm check:layers` — 2756 files, no violations.
- `pnpm test` — 1082 files passed, 1 skipped; 11781 tests passed, 7 skipped, 0 failed. The `contact-sheet.test.ts` failure in
  impl-log did not recur.
- `pnpm build` — pass.
- `pnpm test:db src/server/points` — 15 files, 313 tests passed. The full `pnpm test:db` (1829 in impl-log) was not re-run.

### Acceptance criteria
- [x] The event Top đại gia equals the member's own balance and the normal Top đại gia, spends included — evidence:
  `src/server/points/ranking.ts:132` runs `RICHEST_SQL`; `ranking.db.test.ts:564` compares it with the `richest` board and
  `readMemberBalance().spend` after a purchase.
- [x] 0 or less not listed, Admins unlisted, other orgs never count (R6) — evidence: `having sum(amount) > 0` and
  `where org_id = $1` in `RICHEST_SQL` (`ranking.ts:38`), run through `orgQuery`; `ranking.db.test.ts:564` ("Broke" has no rank),
  and `:107` (Admins) and `:191` (another org), which run for `eventRichest` through `describe.each` (`:94`).
- [x] The event Top Hoa Hậu and the normal boards are unchanged — evidence: the expanded `EVENT_EARNERS_SQL` is
  identical to the one on `origin/main`, as are `RICHEST_SQL`, `EARNERS_SQL` and `SPENDERS_SQL` (scripted comparison);
  parameters are unchanged. The source list is pinned in `src/lib/points/ranking.test.ts:85`.
- [x] The subtitle and the settings hint describe the new rule — evidence: `src/ui/copy/ranking.ts:46`,
  `src/ui/copy/points.ts:31`, `RankingView.test.tsx:270`, `PointsSettingsView.test.tsx:90`, `screenshots/event-ranking.png`.

### Issues
#### Issue 1 — 🟡 should-fix (does not block) — test coverage
- **Where**: `src/server/points/ranking.db.test.ts:564` (replaces the old "eventRichest adds every earning source" test).
- **Expected**: the event Top Hoa Hậu keeps its database check over all eight earning sources.
- **Actual**: the old test also asserted `eventEarners` = 2 (only `kudos` and `gift_received` out of eight sources). That
  assertion is gone. No database test now shows that `gift_received` counts on `eventEarners`, or that `checkin`,
  `mission`, `profile_complete` and the like do not. The unit test on the constant and the unchanged SQL limit the risk.
- **Fix instruction**: add a test in "event boards (db, D241, D252)" that inserts one cookie at `IN_EVENT` for each of
  `checkin`, `checkin_early`, `device_return_on_time`, `profile_complete`, `mission`, `kudos`, `grant`, `gift_received`, and
  expects `eventEarners` to be `[["A", 2]]` and `eventRichest` to be `[["A", 8]]`.

The other test edits follow the rule change: the start edge, hold and return, and the not-counted sources are still checked
for `eventEarners`, and the EXPLAIN case dropped was for a query that no longer exists.

### Rules (CLAUDE.md)
No violations found. No plan.md (gate none); every changed file follows from the ticket scope. No High path changed.

### Blockers from review agents
None received by this reviewer. `src/server/` matches the `security-review.md` trigger in `loop.config.md`; no such file exists for
this ticket.

### Nits (do not block)
- 💭 `docs/spec-v1.md:3132` and the comment at `src/server/points/ranking.ts:37` are much longer than the lines around them; rewrap.
- 💭 `src/lib/points/ranking.test.ts:79` and `RankingView.test.tsx:257` name only D241; D252 could be added.

### Follow-ups (out of scope)
- `docs/spec-v1.md:2957` says luck "never moves the ranking". This was already untrue for the normal Top đại gia (a balance) and is
  now untrue for the event one too; PTS-08 and GAM-12 have the correct rule.
- `work/backlog.md` on `origin/main` has no SIM-276 row; the board changes only on `main`.

Leftover search (`src`, `docs`, `db`, `scripts`): no current text or code says the event Top đại gia counts earned cookies since the
start. The remaining mentions are history: D241, its spec changelog row, and the "it was" note in PTS-08.

After the review: the eight-source DB test was added, the two overlong passages were rewrapped, and `security-review.md` was written (PASS).

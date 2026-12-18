## Attempt 1 — 2026-12-18
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 2575 files, no violations".
- `pnpm test`: exit 0, "Test Files 1015 passed | 1 skipped (1016); Tests 10861 passed | 7 skipped (10868)". This matches impl-log.
- `pnpm build`: exit 0.
- `pnpm test:db src/server/points/ranking.db.test.ts`: run against a throwaway local Postgres 16 cluster, exit 0, "Tests 40 passed (40)". This matches impl-log. The full `pnpm test:db` suite runs in CI.

### Acceptance criteria
- [x] The page shows three boards (richest, earners, spenders), with no monthly board and no month toggle. Each row shows rank, head, name and cookies. Evidence:
  - `src/ui/points/RankingView.test.tsx`: "ready: three labelled boards in order…" and "no month toggle and no month label".
  - `src/ui/points/RankingView.tsx:115-128`.
  - Screenshot `work/tickets/SIM-251/screenshots/ready-outside-1280.png`, which I inspected.
- [x] Earners counts only earned sources in the Mon–Sun UTC+7 week. A reversal counts in the week of the row it reverses. Spends, refunds and the prize never count. Evidence:
  - `EARNERS_SQL` (`src/server/points/ranking.ts:31-41`) uses `coalesce(o.created_at, l.created_at)` together with a two-month `earn_month` pre-filter. The pre-filter is exact because the ledger trigger copies the reversed row's `earn_month` (`db/migrations/20261216110000_lottery_schema.sql:341`).
  - DB tests under "earners board (db)": week edges, reversal across weeks, the sources rule, the two-month week and the clamp.
  - Unit tests in `src/lib/points/week.test.ts` cover the Sunday 16:59:59Z vs 20:00Z case and the 7-day window.
- [x] Spenders = spends minus `music_refund` in the week. The prize is not subtracted. Net 0 or less is not listed. Evidence: the three tests under "spenders board (db)" (`ranking.db.test.ts:278-319`).
- [x] Richest = the current balance and equals the balance endpoint. Evidence:
  - "richest board (db)" › "points equal readMemberBalance().spend for every listed member".
  - `RICHEST_SQL` reuses the exported `clampInt` from `balance.ts`.
- [x] Admins, deactivated, left, removal-pending and super-admin members are never listed. Admin and super-admin viewers get no own row. A member outside the top 10 sees their own rank. Ties share a rank by display name. Evidence:
  - `describe.each` over all three boards (`ranking.db.test.ts:83-190`).
  - `src/lib/points/ranking.test.ts`.
- [x] Every query is org-scoped (R6). Points off gives 409. An unknown board gives 400 `invalid_request`. Evidence:
  - All three SQL texts run through `orgQuery` with `org_id = $1` on the ledger, the reversal join and the member join.
  - DB tests "another org's rows never appear" and "points off: 409".
  - `route.test.ts`: missing, unknown, repeated and `?month=` all return 400.
  - `validate/points.test.ts`.
- [x] Spec PTS-08 and §2 *Member* amended, D226 recorded, shortcut copy updated. Evidence:
  - Diffs of `docs/spec-v1.md` (PTS-08, §2, PTS-05, PTS-13, OQ-151, changelog) and `work/decisions.md` (D226).
  - `src/ui/copy/shortcuts.ts`.
  - `ShortcutCards.test.tsx` and `PointsTabView.test.tsx`.
  - `no-literals.test.ts`, including the stale-exemption guard.

Ming verifies these after merge (carry them in the PR):
- On the deployed app, the richest board's own value matches the Cookies tab balance, and the weekly boards reset after Monday 00:00 UTC+7.
- Confirm the Vietnamese board titles with English subtitles (Assumption A1, the D226 exception to D36). Assumptions A2 and A3 are also flagged for Ming.

### Issues
None.

### Scope
- Every changed file is in the plan's file list.
- `src/lib/points/week.ts` already existed (D209), so the implementer reused `weekWindowUtc7` and `weekEarnMonthsUtc7` and added only `addDaysIso`. This is justified in impl-log and makes the diff smaller.
- No High path changed and there is no migration (R2).

### Rules (CLAUDE.md)
No violations found.
- R1: the dev page imports only ui and lib, and `check:layers` is green.
- R6: queries are org-scoped, and `tier` only hides rows (D127/D187). `tier-usage.test.ts` is unchanged and green.
- R7: the route is read-only, and the 400 is returned before any read.
- R3: no config.
- R5: new logic has tests.

### Blockers from review agents
None. `security-review.md` reports no 🔴 or 🟡 findings.

### Nits (do not block)
- 💭 `docs/spec-v1.md` PTS intro now reads "see a friendly cookie boards inside their org". Drop "a".
- 💭 The demo fixture in `src/app/dev/ranking/RankingDemo.tsx` lists the tie "Trần Đức Bình" before "Lê Hoàng Cường", which is not the folded-name order the server produces. It only affects the screenshots.
- 💭 impl-log Follow-up about the PTS-05 cookie card's "own rank this month": grep finds no such copy or code in `src/`, so this can be closed.

### Follow-ups (out of scope)
- None.

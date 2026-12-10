
## Attempt 1

Files touched: all files in plan.md (lib ranking + validator, server `readRanking`, route, client api method, copy, RankingLink/View/Page, page route, `src/ui/index.ts` export, one-line entry links in PointsTabView and MissionsView) with their tests. No migration.

Tests added: as listed in the plan (ranking.test.ts, validateRankingQuery, ranking.db.test.ts, route.test.ts, points-member-api, RankingView, PointsTabView link, MissionsView link). The PointsTabView `not.toMatch(/rank/i)` is narrowed to the `<dl>` slice.

Checks: format:check exit 0; typecheck exit 0; check:layers "1995 files, no violations"; pnpm test "Test Files 779 passed | 1 skipped; Tests 7962 passed | 7 skipped"; pnpm build exit 0; pnpm test:db (local Postgres) "Test Files 64 passed; Tests 1003 passed".

Out-of-plan files: none.
Follow-ups: none.
Scope self-check: only plan files changed; defaults applied (competition ranking, cut at 10, /missions/ranking, no super-admin note).

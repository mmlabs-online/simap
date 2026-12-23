## Attempt 1 — 2026-12-23

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261223140000_points_event_ranking.sql`, `db/migrations/README.md` | The per-org switch column `event_ranking_on` (AC 1); repo convention |
| `scripts/schema-check.mjs` | Pins the default |
| `src/lib/points/settings.ts` | `eventRankingOn` key, default, column map |
| `src/lib/points/ranking.ts` | Event boards, start, source lists, `eventRankingMode`, `RankingBoardSet`, wider `RankingDto.board` |
| `src/lib/validate/points.ts` | Optional `eventRankingOn` in the PUT; event boards in the ranking query |
| `src/server/points/ranking.ts` | Event SQL, event branch, 409 `not_allowed` while off |
| `src/server/points/settings-write.ts` | Comment: the event key may be absent too |
| `src/ui/points/{points-api,points-state,points-member-api}.ts` | Read, send and type the new key; `ranking()` accepts event boards |
| `src/ui/points/PointsSettingsView.tsx` | "Event" group with the switch |
| `src/ui/points/{RankingPage,RankingView}.tsx` | Normal or event board set, unknown mode, mode error |
| `src/ui/copy/{ranking,points}.ts` | Copy |
| `src/app/dev/ranking/{RankingDemo,page}.tsx` | `view=event`, `event-empty`, `settings` for screenshots |
| `docs/spec-v1.md`, `work/decisions.md` | §4, PTS-02, PTS-08, §12, D241 |
| `work/tickets/SIM-268/screenshots/*.png`, `impl-log.md` | UI PR screenshots; this log |

Migration name `20261223140000` and D241 re-checked after `git fetch` on `origin/main` and
`origin/claude/inspiring-heisenberg-iy2uio`: both free (latest there: `20261223130000`, D240).

### Tests added / changed
- `lib/points/ranking.test.ts` › event boards, start, source lists, mode (T1)
- `lib/validate/points.test.ts` › event boards in the query, `eventRankingOn` in the PUT; key-count fixtures (T2, T3)
- `app/api/points/ranking/route.test.ts` › event board passed, `not_allowed` is 409 (T4)
- `server/points/settings-write.db.test.ts` › switch audit, PUT without the key, other org and ledger untouched (T5)
- `lib/points/{settings,history}.test.ts`, `app/api/points/points-routes.test.ts` › new key in pinned lists (T6)
- `server/points/ranking.db.test.ts` › shared cases on all five boards, event cases, EXPLAIN of both event SQLs (T7)
- `ui/points/points-api.test.ts`, `points-state.test.ts` › missing key, omitted when unchanged (T8)
- `ui/points/PointsSettingsView.test.tsx` › the switch; counts 6 switches, 7 groups (T9)
- `ui/points/RankingView.test.tsx` › event boards, unknown mode, mode error (T10)
- `ui/points/points-member-api.test.ts` › event board path, 17 public keys, missing key reads false (T11)

### Checks (actual output summary)
- typecheck (`pnpm typecheck`): exit 0
- check:layers: 2632 files, no violations
- format:check: all files correct
- test: 1039 files passed, 1 skipped; 11276 tests passed, 7 skipped
- build: exit 0
- test:db (local Postgres): 98 files, 1720 tests passed
- migrate: applied `20261223140000_points_event_ranking`; migrate:smoke ok; schema:check ok (T12)

Normal-board SQL (`RICHEST_SQL`, `EARNERS_SQL`, `SPENDERS_SQL`) has no diff. The event EXPLAIN test passes without an
explicit `l.source <> 'purchase'`.

### Deviations from the plan
- `RankingBoardSet<T>` added to `lib/points/ranking.ts`, and `onStale` typed `() => unknown`: the heuristic
  `ui/copy/no-literals.test.ts` reads an inline `> | Record<` or `=> Promise<` in a `.tsx` as JSX text.
- `readRanking` picks the query from a `Record<AnyRankingBoard, ...>` map (the plan's "explicit branches").
- Screenshots also include `ranking-event-empty.png`; all five are under `screenshots/`.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `RankingPage` (mode read, stale-switch reload) has no component test and was not run signed in; the screenshots use
  the dev demo page. Ming's after-deploy check covers it.

### Scope self-check
- Could the diff be smaller? no
- Diff size: see `git show --stat`; 32 tracked files changed plus the migration, screenshots and this log.

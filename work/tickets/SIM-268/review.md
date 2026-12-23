## Attempt 1 — 2026-12-23
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, 2778 files
- `pnpm typecheck`: exit 0; `pnpm check:layers`: 2632 files, no violations
- `pnpm test`: exit 0, 11276 passed, 7 skipped
- `pnpm build`: exit 0
- `pnpm test:db` (local Postgres): 98 files, 1720 tests passed
- `pnpm migrate:smoke`, `pnpm schema:check`: ok
- Reviewer's own throwaway browser run (not committed): the real `RankingPage`, `PointsGateProvider` and `useLoaded`
  bundled and run in headless Chromium against a fake `apiFetch`. Results under *RankingPage* below.

The counts match impl-log.md.

### Acceptance criteria
- [x] Admin turns it on and off; off by default, per org, audited — `settings-write.db.test.ts` "the event ranking
  switch: on and off are audited..."; `schema-check.mjs` default; `PointsSettingsView.test.tsx`; the unchanged Manager
  403 case in `admin-points-routes.test.ts:69`; `screenshots/settings-event.png`
- [x] On: only the two event boards — `RankingView.test.tsx` "shows exactly the two event boards..."; browser run: two
  headings, only `eventRichest` and `eventEarners` requested
- [x] Off: the current three boards as before, no data changed — no diff in the three normal SQL constants; normal-board
  assertions unchanged; ledger compared before and after in the settings DB test; browser run: on, then off, then
  revisit gives the three boards
- [x] Event Top đại gia = cookies earned since the start — `ranking.db.test.ts` "eventRichest adds every earning
  source...", "spends, refunds, SiLoteri and pet battle rows never count"
- [x] Event Top Hoa Hậu = cookies received, no weekly reset — "no weekly reset and no end...", same source cases
- [x] Boundary and reversals — "starts at 2026-12-24 00:00 UTC+7", "a reversal counts at the time of the row it reverses..."
- [x] Current rules stay, org-scoped — the shared `describe.each` covers all five boards; `org_id = $1` on both ledger
  aliases in `src/server/points/ranking.ts` `eventSql`

### RankingPage (no component test in the repo; checked in a browser)
| Case | Result |
|---|---|
| Off, on after revisit, off after revisit | Right board set each time; no request for the hidden set |
| Admin switches off between the settings read and the board reads | Settings read once more, three normal boards shown |
| Settings say on, boards keep answering `not_allowed` | One extra settings read, no request loop, error with Retry |
| The page's settings read fails | One alert and Retry, no fallback to the normal boards; Retry recovers |
| Points off with the switch on | "Cookies are turned off" |

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R5: the mode logic and the view are unit tested; the `RankingPage` wiring is not (see Follow-ups).

### Blockers from review agents
See `security-review.md` (written separately; not assessed here).

### Ming verification after merge
- Switch it on in Configurations → Cookies, open the ranking page (two event boards), switch it off, open the page again
  (three normal boards). An already open page keeps its boards until it is revisited.
- Before 2026-12-24 00:00 (UTC+7) the event boards are empty; that is expected.

### Nits (do not block)
- `src/ui/points/RankingPage.tsx:87-90`: `stale` stays true while an event board shows `not_allowed`, so the effect does
  not fire again and Retry re-reads only that board. If the switch goes off, on, then off again during one load, the page
  keeps "This action is not allowed." until it is revisited (reproduced in the browser run). Calling `onStale` from Retry
  when the code is `not_allowed` would fix it.
- `work/ming-todo.md` changed but is neither in the plan's file list nor in impl-log. It is board bookkeeping.

### Follow-ups (out of scope)
- Add an automated `RankingPage` test. Vitest runs in the `node` environment and the repo has no DOM test library, so
  this needs a tooling decision.

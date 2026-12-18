Status: READY

# Plan — SIM-251: Replace the monthly ranking with three boards: richest, top earners and top spenders of the week

## Scope summary
Sources quoted:

- Ticket, *Scope reference*: Ming's new decision (2026-12-17), to be recorded as **D226**: "cập nhật bảng xếp hạng (bỏ
  bảng xếp hạng month hiện tại): Top đại gia (count số cookie hiện tại), Top Hoa Hậu (người nhận nhiều cookie nhất
  tuần), Kẻ hủy diệt cookie (người tiêu dùng cookie nhiều nhất tuần). Tất cả bảng xếp hạng đều không tính admin."
  Answers: Hoa Hậu = "Mọi cookie kiếm được"; week = "Thứ 2–CN, chỉ tuần này" (Mon–Sun UTC+7, current week only);
  Kẻ hủy diệt = "Tiêu trừ hoàn tiền" (spends minus refunds).
- `docs/spec-v1.md` PTS-08 (lines 2996–3008), which this ticket rewrites except the D161 bullet: "A Ranking view (from
  the Points tab and the Missions list) shows, inside the token's org only, the top 10 members by points **earned** in
  the current UTC+7 calendar month (…), and the viewer's own rank and points even outside the top 10. Rows: rank,
  pixel head, display name, cookies earned (D179). Ties share a rank and are ordered by display name. Members with 0
  earned, deactivated members, super-admin accounts and Admins (`members.tier = admin`, D187) are not listed; an Admin
  viewer sees the list without an own-rank row. The previous month can be shown too (OQ-151)." and "Every member of the
  org sees the ranking while points are on. It is never exported or shown on the Dashboard."
- `docs/spec-v1.md` §2 *Member* (line 144): "`tier` … besides notification recipients it is read only to leave Admins
  out of the cookie ranking (PTS-08, D187)."
- `work/decisions.md` D141 ("ranking, inside one org only, never across orgs"), D161 (own cross-org total, unchanged),
  D187 ("Admins are left out of the PTS-08 monthly cookie ranking … `members.tier = 'admin'` … never authorization"),
  D35 (times shown in UTC+7, Asia/Ho_Chi_Minh), D36 (UI copy English; names keep Vietnamese diacritics).
- `src/lib/points/sources.ts:39-46` `NOT_EARNED_SOURCES` = `SPEND_SOURCES` (`purchase`, `music_upload`, `music_queue`,
  `music_skip`, `lottery_ticket`) + `music_refund` + `lottery_prize` (OQ-272). This is the "earned" rule the weekly
  earners board keeps.
- OQ-149 (reversal counts in the period of the row it reverses), adapted from month to week through `reverses`.

The ticket's Scope and Acceptance criteria sections are the target. Every item below traces to one of them.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The Ranking page shows three boards (richest by current balance, top earners this week, top spenders this week) and no monthly board or month toggle. Each board shows rank, pixel head, display name and cookies. | `src/ui/points/RankingView.test.tsx` › "ready: three labelled boards in order richest, earners, spenders…", "no month toggle and no month label". `pnpm dev` → `/dev/ranking` (screenshots in `work/tickets/SIM-251/screenshots/`). |
| 2 | Top earners counts only earned sources in the current Mon–Sun UTC+7 week. A reversal counts in the week of the row it reverses. Spends, `music_refund` and `lottery_prize` never count. | Unit: `src/lib/points/week.test.ts` (Sunday 23:59:59 vs Monday 00:00 UTC+7, year boundary, week spanning two months). DB: `src/server/points/ranking.db.test.ts` › describe "earners board (db)" (week edges, reversal across weeks, spend/refund/prize rows ignored, week spanning a month boundary). |
| 3 | Top spenders = spends minus `music_refund` in the current UTC+7 week. `lottery_prize` is not subtracted. A member whose net is 0 (or less) is not listed. | `ranking.db.test.ts` › describe "spenders board (db)". |
| 4 | Richest = current balance, equal to the member's own balance endpoint value. | `ranking.db.test.ts` › "richest: points equal readMemberBalance().spend for every listed member". |
| 5 | On every board, Admins, deactivated or leaving members and the super-admin grant are never listed. An Admin or super-admin viewer gets no own-rank row. A member outside the top 10 sees their own rank. Ties share a rank, ordered by display name. | `ranking.db.test.ts` › describe.each over the three boards: "Admins not listed; Admin viewer own null", "super-admin viewer own null", "deactivated/left/removal-pending excluded", "own rank outside the top 10", "ties share a rank by folded display name". `src/lib/points/ranking.test.ts` (rank and tie rules). |
| 6 | Every query is scoped by the token's `org` (R6). Points off returns the existing points-off answer. The API refuses an unknown board with 400 `invalid_request`. | `ranking.db.test.ts` › each board: "another org's rows never appear", "points off: 409 points_off". `src/app/api/points/ranking/route.test.ts` › "unknown, missing, repeated board and old ?month= are 400". `src/lib/validate/points.test.ts` › `validateRankingQuery`. The SQL takes `$1` only through `orgQuery` (code read). |
| 7 | Spec PTS-08 and §2 *Member* amended, D226 recorded, shortcut card copy updated (English copy, D36). | Diff of `docs/spec-v1.md` and `work/decisions.md`. `src/ui/points/ShortcutCards.test.tsx`, `PointsTabView.test.tsx` with the new hint. `src/ui/copy/no-literals.test.ts` passes, with only the three D226 titles exempt. |
| — | Checks | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. `pnpm test:db` locally if Postgres is up (CI runs it). |

## Ming verification after merge
- Open Missions → Ranking on the deployed app with real org data. The richest board's own value should match the
  Cookies tab balance. The weekly boards should reset after Monday 00:00 UTC+7. Both depend on live data and the clock,
  so the reviewer cannot check them.
- Confirm the board titles (Vietnamese titles with English subtitles, Assumption A1).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/points/week.ts` (new) | `weekStartUtc7(now): string` (Monday `YYYY-MM-DD`), `weekWindowUtc7(now): { weekStart, from: string, to: string, months: [string, string] }` (`from`/`to` ISO instants `…T00:00:00+07:00`; `months` = `earnMonthUtc7` of Monday and of Monday+6 days), `addDaysIso(date, n)`. Built on `workDateUtc7` (`src/lib/presence/work-date.ts:4`). Throws on an invalid Date. | Week window computed in app code so it is unit-testable (consult: database-optimizer) | No |
| `src/lib/points/week.test.ts` (new) | Unit tests (below) | R5 | No |
| `src/lib/points/ranking.ts` | Remove `RankingWhich`, `previousEarnMonth`, `rankingMonth`, `MONTH_RE` (lines 8, 30–49). Add `RANKING_BOARDS = ["richest","earners","spenders"] as const`, `RankingBoard`. Rename `RankRow.earned` → `points` (the value is no longer always earned). New `RankingDto = { board; weekStart: string \| null; items; own }`. Update the doc comment (line 5). `compareRankRows`, `rankRows`, `topAndOwn` keep their logic. | Board kinds and DTO | No |
| `src/lib/points/ranking.test.ts` | Drop the month tests (lines 10–29), rename `earned` → `points`, add board-list test | R5 | No |
| `src/lib/validate/points.ts` | Replace `RankingQueryResult` / `validateRankingQuery` (lines 284–296): exactly one `board` in `RANKING_BOARDS`, else `{ ok:false, field:"board" }`. No default. Import `RANKING_BOARDS` from `@/lib/points/ranking` (lib → lib). | API param | No |
| `src/lib/validate/points.test.ts` | Replace the `validateRankingQuery` block (lines 271–289) | R5 | No |
| `src/server/points/balance.ts` | Add `export const SPEND_SQL` built from `SPEND_SOURCES` next to `NOT_EARNED_SQL` (line 7), same trusted-literal comment. Export `clampInt` (line 12) so richest uses the identical balance expression. | Spenders SQL; richest equals the balance endpoint | No |
| `src/server/points/ranking.ts` | Replace `RANKING_SQL` with exported `RICHEST_SQL`, `EARNERS_SQL`, `SPENDERS_SQL` sharing one `MEMBER_FILTER` text (current lines 26–29). `readRanking(db, scope, sub, access, board, now)` picks the SQL and params and builds the new DTO. `rankedMemberId` unchanged. | Core logic | No (`src/server/points/**` is not High) |
| `src/server/points/ranking.db.test.ts` | Rewrite for the three boards (below). Keep the clamp, lottery and music cases adapted. Replace the EXPLAIN block (lines 279–360). | R5, AC 2–6 | No |
| `src/app/api/points/ranking/route.ts` | Pass `q.value` (board). Update the doc comment (line 11). No other change: auth, 400, 503, points-off and no-store stay. | API | No |
| `src/app/api/points/ranking/route.test.ts` | Board cases (below) | R5 | No |
| `src/ui/points/points-member-api.ts` | `readRanking` (lines 141–148) → `readRanking(board)`: record, `b.board === board`, `weekStart` null or `YYYY-MM-DD`, `items` array, `own` null or record. `ranking(board: RankingBoard)` (line 271) calls `/api/points/ranking?board=${board}`. | Client | No |
| `src/ui/points/points-member-api.test.ts` | Replace the ranking test (lines 166–175) | R5 | No |
| `src/ui/points/RankingPage.tsx` | Three `useLoaded` calls with stable `useCallback` loaders, one per board, run in parallel. `markOff` when any board's `errorCode === "points_off"`. Remove `which` state. | UI | No |
| `src/ui/points/RankingView.tsx` | Pure view: heading, not-evaluated line, three board cards in a `grid grid-cols-1 gap-4 lg:grid-cols-3`, each with its own loading/error/empty/list/own line. Remove the toggle and `WHICH`. Extract a local `BoardCard` in the same file. | UI | No |
| `src/ui/points/RankingView.test.tsx` | Rewrite for the three-board props (below) | R5 | No |
| `src/ui/copy/ranking.ts` | New copy (Approach step 6), including the three D226 titles. Remove `toggleLabel`, `current`, `previous`, `emptyPrevious`, `monthLabel`. | D36 copy file | No |
| `src/ui/copy/no-literals.test.ts` | "copy files contain no Vietnamese diacritics" (lines 52–60): exempt exactly the three D226 title strings, only in `ranking.ts`. Assert that `ranking.ts` still contains each one so the exemption cannot go stale. | D226 exception to D36 | No |
| `src/ui/copy/cookie-copy.test.ts` | Keep lines 99–101. Adjust only if a renamed key breaks it. | Compile | No |
| `src/ui/copy/shortcuts.ts` | `ranking: { title: "Cookie ranking", hint: "Richest and top of the week" }` | AC 7 | No |
| `src/ui/points/ShortcutCards.tsx` | Doc comment line 47 only ("Monthly ranking" → "Cookie ranking") | Accuracy | No |
| `src/ui/points/ShortcutCards.test.tsx` | Lines 12–13 new strings | R5 | No |
| `src/ui/points/PointsTabView.test.tsx` | Lines 34, 81: "Top 10 this month" → new hint | Test follows copy | No |
| `src/app/dev/ranking/page.tsx` (new) | Dev-only page (`NODE_ENV === "development"` else `notFound()`), as in `src/app/dev/siloteri/page.tsx`. Query `?view=ready\|empty\|error\|loading\|off&own=top\|outside\|none`. | Screenshots (UI PR rule) | No |
| `src/app/dev/ranking/RankingDemo.tsx` (new) | `"use client"`. Fixture DTOs with Vietnamese names and ties, `useAtlas()` for pixel heads, renders `RankingView` from `@/ui/points/RankingView`. | Screenshots | No |
| `src/app/dev/ranking/page.test.tsx` (new) | Same three cases as `src/app/dev/siloteri/page.test.tsx` | R5 | No |
| `docs/spec-v1.md` | Amendments listed in Approach step 8 | AC 7 | No |
| `work/decisions.md` | Append the D226 row after D225 (line 232) | AC 7 | No |
| `work/tickets/SIM-251/screenshots/*.png` (new) | Playwright screenshots of `/dev/ranking` at 1280 px and 390 px | UI PR rule | No |

No file matches a High path.

## Data model / migration
None. No schema change. The consultants found that the existing indexes are enough at org size (see Specialist
input):
- Earners: `points_ledger_org_month_member_idx (org_id, earn_month, member_id) include (amount) where source <>
  'purchase'` drives the scan through a two-month `earn_month` pre-filter. The reversed-row join uses the
  `(org_id, id)` unique index.
- Spenders and richest: org-prefixed scans via `points_ledger_org_member_created_idx` or the `(org_id, …)` unique
  indexes.

If the earners EXPLAIN test cannot be made to use the month index, the implementer stops and reports instead of
adding a migration. An index migration is a High path and would need plan-approval.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/points/ranking` | Query `board=richest\|earners\|spenders`: exactly one, required. `month` is no longer read, so `?month=…` without `board` is 400. | 200 `{ board, weekStart: "YYYY-MM-DD" \| null, items: [{ rank, displayName, character, points, isMe }], own: { rank: number \| null, points } \| null }`. `weekStart` is the UTC+7 Monday for `earners`/`spenders` and `null` for `richest`. `points` = balance / earned this week / net spent this week. No ids, emails or timestamps (PTS-10). `Cache-Control: no-store`. | 200; 400 `invalid_request` (missing, empty, unknown or repeated `board`); 401/403 only from `withAuth` (R7); 409 `points_off`; 503 `unavailable` | `withAuth` tier `user` (unchanged). Org from the verified token (R6). |

No compat shim (Assumption A3).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/points/week.test.ts` › "Thursday 2026-12-17 → week starts Monday 2026-12-14" | basic |
| › "Sunday 23:59:59 UTC+7 (2026-12-20T16:59:59Z) is still week 2026-12-14; Monday 00:00 UTC+7 (2026-12-20T17:00:00Z) is week 2026-12-21" | boundary |
| › "UTC Sunday evening that is Monday in UTC+7 (2026-12-20T20:00Z) → 2026-12-21" | tz trap |
| › "year boundary: 2027-01-01T05:00Z → weekStart 2026-12-28, months ['2026-12-01','2027-01-01']" | year and two months |
| › "window: from = '2026-12-14T00:00:00+07:00', to = '2026-12-21T00:00:00+07:00' (exactly 7 days); months equal when the week stays inside one month" | params |
| › "invalid Date throws" | input |
| `src/lib/points/ranking.test.ts` › "RANKING_BOARDS is richest, earners, spenders" + existing `rankRows` / `topAndOwn` tests renamed to `points` (drop ≤ 0, competition ranks 1,1,3, folded-name ties, own outside top, own null for null meId) | rank and tie rules |
| `src/lib/validate/points.test.ts` › `validateRankingQuery` "each board accepted" and "missing, empty, `RICHEST`, `month=current`, `board=richest&board=earners` → `{ok:false, field:'board'}`" | validator |
| `src/server/points/ranking.db.test.ts` › describe "earners board (db)", NOW = `2026-12-17T05:00:00Z`: "Sunday 23:59 UTC+7 before the week (2026-12-13T16:59Z) excluded; Monday 00:00 UTC+7 (2026-12-13T17:00Z) included; next Monday 00:00 (2026-12-20T17:00Z) excluded" | AC 2 boundary |
| › "a reversal made this week of a last-week row does not lower this week; a reversal made next week (2026-12-22) of this week's row nets into this week; net 0 not listed" | OQ-149 per week |
| › "purchase, music_* spends, music_refund, lottery_ticket and lottery_prize never count; every earning source counts" | earned rule |
| › "week spanning two months (NOW 2026-12-01T05:00Z): a row on 2026-11-30 UTC+7 counts with December rows" | two-month bound |
| › "weekStart is '2026-12-14'" | DTO |
| describe "spenders board (db)" › "purchase, music_upload, music_queue, music_skip, lottery_ticket summed as positive; music_refund this week subtracted; lottery_prize and grants ignored" | AC 3 |
| › "spend + equal refund (net 0) not listed; only a refund of a last-week spend (net < 0) not listed, own = {rank:null, points:0}" | AC 3 |
| › "Sunday 23:59 vs Monday 00:00 UTC+7 edges for a spend" | AC 3 boundary |
| describe "richest board (db)" › "points equal readMemberBalance().spend for every listed member (grants, purchase, lottery_prize, music_refund, reversal)"; "weekStart null"; "a 2147483647 grant plus another row is clamped, read succeeds"; "balance 0 not listed" | AC 4 |
| describe.each(["richest","earners","spenders"]) with a `give(board, member, n)` seeder › "points off: 409 points_off"; "Admins not listed; Admin viewer own null (D187)"; "super-admin viewer: list, own null"; "deactivated, left, removal-pending excluded and do not shift ranks"; "own rank outside the top 10 (12 members)"; "ties share a rank ordered by folded display name (Ánh before Hà)"; "another org's rows never appear"; "an item carries only the DTO keys" | AC 5, 6 |
| describe "EXPLAIN (db)" › "earners: the `l` ledger scan uses points_ledger_org_month_member_idx" (competing indexes dropped inside a rolled-back transaction as in `explainWithout`; collect index names only under the plan node with `Alias = 'l'`) + control "with the month index also dropped, `l` uses no index" | index use, no migration |
| › "richest and spenders: every points_ledger index used leads with org_id" (enable_seqscan off; used index set non-empty and ⊆ the org-leading indexes) | org-bounded scans |
| `src/app/api/points/ranking/route.test.ts` › "missing board, `?board=x`, `?board=richest&board=earners`, `?month=current` → 400 invalid_request, service not called"; "points_off is 409"; "200 no-store; sub, access and board passed" | AC 6 |
| `src/ui/points/points-member-api.test.ts` › "ranking(board): GET ?board=earners; body echoing another board, an old monthly body, or a bad weekStart → internal" | client |
| `src/ui/points/RankingView.test.tsx` › "ready: three boards in order with h2 titles (`lang="vi"`) and English subtitles, each an `<ol>` labelled by its own title id, rank, head, name, cookies" | AC 1 |
| › "no month toggle: no `role=\"group\"`, no 'Last month' / 'This month'" | AC 1 |
| › "weekly boards show the week line 'Mon Dec 14 – Sun Dec 20 (UTC+7)'; richest does not" | week label |
| › "own in top: (You) and aria-current; own outside: 'Your rank: 12 · 40 cookies'; rank null: 'Not ranked yet'; own null: no line", per board | AC 5 UI |
| › "per-board empty copy"; "one board error shows alert and retry while the others render"; "loading board is aria-busy; gate unknown → all loading"; "gate off shows the off card and no list"; "not-evaluated line"; "name cell min-w-0 flex-1 truncate" | states |
| `src/ui/points/ShortcutCards.test.tsx`, `PointsTabView.test.tsx` › updated strings | AC 7 |
| `src/ui/copy/no-literals.test.ts` › diacritics test with the D226 exemption + "ranking.ts contains the three D226 titles" | D36 exception |
| `src/app/dev/ranking/page.test.tsx` › production / test → notFound and demo not loaded; development renders | dev page gated |

## Approach
1. **Week helper** (`src/lib/points/week.ts`), pure (lib):
   - Take `d = workDateUtc7(now)` and `dow = new Date(d + "T00:00:00Z").getUTCDay()`.
   - Monday = `d` minus `(dow + 6) % 7` days. Do the day arithmetic on UTC midnights, never local time.
   - `from = \`${monday}T00:00:00+07:00\``, `to = \`${addDaysIso(monday, 7)}T00:00:00+07:00\``.
   - `months = [monday.slice(0,8)+"01", addDaysIso(monday, 6).slice(0,8)+"01"]`.
   - Asia/Ho_Chi_Minh has no DST, so the fixed +07:00 offset is the same rule as D79 `workDateUtc7`. No SQL writes
     `'UTC+7'` (D35 trap).
2. **lib ranking**: boards, DTO, and the `earned` → `points` rename. Delete the month helpers. `earnMonthUtc7` stays in
   `month.ts` because `balance.ts` uses it.
3. **Server SQL** (`src/server/points/ranking.ts`). Every query goes through `orgQuery`, so `$1` = token org (R6).
   - Shared `MEMBER_FILTER`: `join members m on m.org_id = $1 and m.id = x.member_id where m.status = 'active' and
     m.left_org_at is null and m.removal_requested_at is null and m.tier is distinct from 'admin'`. This is the same
     filter as today's `RANKING_SQL`. `ranking.ts` is already the allowed `tier` reader in
     `src/server/members/tier-usage.test.ts:12`, so that test is unchanged. `tier` only hides rows (D127, D187).
   - `RICHEST_SQL`: `with x as (select member_id, ${clampInt("sum(amount)")} as points from points_ledger where org_id =
     $1 group by member_id having sum(amount) > 0)` + member join. Same expression as `readMemberBalance().spend`.
     No params.
   - `EARNERS_SQL`: `with x as (select l.member_id, least(sum(l.amount), 2147483647)::int as points from points_ledger
     l left join points_ledger o on o.org_id = $1 and o.id = l.reverses where l.org_id = $1 and l.source not in
     (${NOT_EARNED_SQL}) and l.earn_month in ($4::date, $5::date) and coalesce(o.created_at, l.created_at) >=
     $2::timestamptz and coalesce(o.created_at, l.created_at) < $3::timestamptz group by l.member_id having
     sum(l.amount) > 0)` + member join. Params `[from, to, months[0], months[1]]`.
     - The `earn_month` pre-filter is exact: a reversal's `earn_month` is the reversed row's, and a week spans at most
       two UTC+7 months.
     - `NOT_EARNED_SQL` includes `purchase`, so the partial month index applies.
   - `SPENDERS_SQL`: `with x as (select member_id, ${clampInt("-sum(amount)")} as points from points_ledger where
     org_id = $1 and source in (${SPEND_SQL}, 'music_refund') and created_at >= $2::timestamptz and created_at <
     $3::timestamptz group by member_id having -sum(amount) > 0)` + member join. Params `[from, to]`.
     - Spends and refunds are never reversible (`NOT_REVERSIBLE_SOURCES`), so no `reverses` join is needed.
     - `lottery_prize` is outside the source list, so it is not subtracted.
   - `readRanking`:
     - Check points-off first (unchanged, before any other read).
     - Then the board query, then `rankedMemberId`, then `rankRows` / `topAndOwn`, then look options only when `top`
       is non-empty (as today).
     - Return `{ board, weekStart: board === "richest" ? null : w.weekStart, items, own }`.
     - Keep the `> 0` filter in both SQL and `rankRows` (belt and braces).
     - Rewrite the doc comment for the three boards (PTS-08 as amended, D226).
4. **Validator and route**: the 400 for bad input comes before any read. 401/403 come only from `withAuth` (R7). The
   route is read-only.
5. **Client API**: the strict reader checks the board echo, so a mixed-deploy body fails as `internal` instead of
   being misread.
6. **UI**:
   - Copy (`src/ui/copy/ranking.ts`):
     - `title: "Cookie ranking"`, `zone: "(UTC+7)"`.
     - `boards`:
       - `richest`: `{ title: "Top đại gia", subtitle: "Richest: most cookies right now", listLabel, empty: "No one
         has cookies yet." }`.
       - `earners`: `{ title: "Top Hoa Hậu", subtitle: "Top earners: most cookies earned this week", empty: "No one
         has earned cookies this week yet." }`.
       - `spenders`: `{ title: "Kẻ hủy diệt cookie", subtitle: "Top spenders: most cookies spent this week, refunds
         deducted", empty: "No one has spent cookies this week yet." }`.
     - `weekLabel(weekStart)` → "Mon Dec 14 – Sun Dec 20". It formats the parsed date parts and gets the end date
       from `addDaysIso`, so there are no Date locale calls.
     - Keep `you`, `yourRank`, `notRanked`, `points`, `rankLabel`, `retry`, `off`. The off body text becomes "The
       ranking is available while cookies are turned on for your organization." (unchanged wording is fine).
   - `RankingView` props: `{ gate, boards: Record<RankingBoard, { status, data, errorCode, onRetry }>, atlas }`.
     - Render the boards in `RANKING_BOARDS` order.
     - Each card has an `h2 id="ranking-<board>-title"`. The title goes in `<span lang="vi">` (screen readers
       pronounce it right on a `lang="en"` page), followed by the subtitle `<p>`, then the week line with
       `rankingCopy.zone` when `weekStart` is set, then the existing list markup and own line moved into `BoardCard`.
     - Copy strings come only from `rankingCopy` (no-literals test).
   - `RankingPage`: three `useLoaded` hooks. A board with `points_off` marks the gate off.
7. **Dev demo** `/dev/ranking`: fixture DTOs give ten rows with Vietnamese names, a tie and the own row inside or
   outside, plus empty/error/loading/off views. Take Playwright screenshots at 1280 px and 390 px (`view=ready&own=outside`,
   `view=ready&own=top` at 390, `view=empty`) and commit them under `work/tickets/SIM-251/screenshots/`. The PR
   links them with `?raw=true`.
8. **Spec and decisions** (`docs/spec-v1.md`):
   - PTS-08 (2996–3004): title "Cookie boards and own cross-org total". Replace the first two bullets with the three
     boards and their rules exactly as in the ticket Scope:
     - Week = Monday 00:00 to Sunday 24:00 Asia/Ho_Chi_Minh, current week only.
     - Earners = `NOT_EARNED_SOURCES` excluded, reversal in the week of the reversed row.
     - Spenders = spends minus `music_refund`, prize not subtracted.
     - Common rules: top 10, own row, ties, ≤ 0 not listed, active non-leaving only, never Admins (D187),
       super-admin no own row, org only, points gate, never exported or on the Dashboard.
     - Titles per D226.
     - Cite D226 and "replaces the monthly ranking (OQ-151 superseded)".
     - The D161 bullet is unchanged.
   - §2 *Member* line 144: "the cookie ranking (PTS-08, D187)" → "the cookie boards (PTS-08, D187, D226)".
   - Consistency edits that follow directly from removing the monthly board:
     - PTS-05 line 2946: drop "own rank this month (from P4)".
     - Lines 2948–2949 and PTS-13 line 3186–3187: card **Cookie ranking** ("Richest and top of the week").
     - Line 1781 and line 2830: "monthly ranking" → "cookie boards".
     - OQ-151 (line 4338): prefix "*Superseded 2026-12-17 by D226 (current week only).*".
   - Add a changelog row at the top of the change table (before line 5216): "2026-12-17 | D226 (Ming): the monthly
     ranking is replaced by three cookie boards …; PTS-08, §2 *Member*, PTS-05, PTS-13 and OQ-151 amended."
   - `work/decisions.md`: append `| D226 | 2026-12-17 | … | Ming 2026-12-17 (SIM-251): "<quote>"; answers "Mọi cookie
     kiếm được", "Thứ 2–CN, chỉ tuần này", "Tiêu trừ hoàn tiền" |`. The row also records:
     - The D36 exception for the three titles, with English subtitles.
     - ≤ 0 is not listed.
     - No previous-week view.
     - Extends D187 to every board.
9. Run all Checks. Run `pnpm test:db src/server/points/ranking.db.test.ts` if a local DB is available.

Rules:
- R1 holds: lib is pure, the dev page imports only ui and lib, the server is reached only via the route.
- R2: no migration.
- R3: no config.
- R6 and D127 as described.
- R7: the route is read-only and its errors come before any read.

## Specialist input used
- **database-optimizer**:
  - Adopted:
    - No migration.
    - Week computed in TS and passed as bounds.
    - Reversal through `left join … o.id = l.reverses` with `coalesce(o.created_at, l.created_at)`.
    - The two-month `earn_month` pre-filter (their "prefer this" variant, not the `- interval '1 month'` line).
    - `SPEND_SQL` constant beside `NOT_EARNED_SQL`.
    - The same member filter on every board.
    - Clamp the way `readMemberBalance` does.
    - No timestamps out (PTS-10).
  - Their open questions are answered by Ming / orchestrator:
    - ≤ 0 not listed.
    - Net spend ≤ 0 not listed rather than floored.
    - `lottery_prize` is excluded from earned.
    - `lottery_ticket` is a spend (`sources.ts:30-36`).
    - Admins are hidden everywhere.
  - Adapted: their EXPLAIN-optional advice. EXPLAIN is required for earners, the only query whose index use matters,
    because the ticket's test plan asks for EXPLAIN tests. Richest and spenders get only an org-leading-index check,
    since a stricter plan assertion would depend on statistics (BUG-031).
- **api-platform-engineer**:
  - Adopted:
    - One endpoint with a required `board` (no default).
    - DTO without `which`/`month`.
    - The strict client reader checks the board echo.
    - No new error codes.
    - `no-store`, no cache.
    - Three parallel calls, no `board=all`.
    - No shim.
  - Changed: `weekStart` is always present (`null` on richest) instead of optional, so the strict reader stays
    simple.

## Assumptions
- **A1 (for Ming)**: board titles keep Ming's Vietnamese names "Top đại gia", "Top Hoa Hậu", "Kẻ hủy diệt cookie" as
  titles, each with an English subtitle. D226 records this as an explicit exception to D36. The copy-file diacritics
  test exempts exactly these three strings in `ranking.ts`.
- **A2 (for Ming)**: members whose balance, weekly earned or weekly net spend is 0 or less are not listed on that board
  and see "Not ranked yet".
- **A3 (for Ming)**: no compat shim for `?month=`. During a deploy, an old tab shows the error state with Try again
  until it reloads. Everything involved is read-only.
- A4: page title "Cookie ranking". Shortcut card "Cookie ranking" / "Richest and top of the week" (English, D36).
- A5: the weekly window is fixed at request time (`now`). Future-dated rows cannot exist in production; the tests use
  them only to probe the bounds.
- A6: the richest board reads the whole org ledger once per page open. That is fine at org size (consult). It is not
  cached.
- Hotspots: `work/backlog.md` lists no ticket in `IN_PROGRESS`, `REVIEW` or `DONE`, so no expected rebase.
  `docs/spec-v1.md` and `work/decisions.md` are shared append-heavy files, so a conflict on the changelog or D-number
  is possible if another ticket lands D226 first. If so, take the next free D number and update all references.

## Blocking questions
None.

## Split proposal
None. Estimate: about 450 changed product lines (lib about 60, server about 110, UI about 170, copy about 40, dev demo
about 80) plus about 450 test lines and the spec/decisions edits. That is above the ~400-line guide, mostly in tests.
Splitting API from UI would leave the Ranking page broken between slices, because the client reader rejects the new
DTO. Keep it as one slice.

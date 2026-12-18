# SIM-251: Replace the monthly ranking with three boards: richest, top earners and top spenders of the week

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | api, db, ui |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/547 |

## Goal
Members see three cookie boards instead of the monthly ranking: who holds the most cookies now, who earned the most
this week and who spent the most this week, so the ranking feels livelier and resets every week.

## Scope reference
- `docs/spec-v1.md` PTS-08 *Monthly ranking and own cross-org total* (replaces the monthly ranking bullets; the own
  cross-org total bullet, D161, is unchanged), §2 *Member* (`tier` read only to leave Admins out of the boards).
- `work/decisions.md` D141, D161, D179, D187 (Admins never ranked; tier never authorizes, D127), OQ-149 (reversal
  counts with the row it reverses), OQ-151 (monthly ranking, now superseded), OQ-272 (SiLoteri prize is not earned).
- New decision (Ming, 2026-12-17, this ticket; to be recorded as D226 on `main`): "cập nhật bảng xếp hạng (bỏ bảng
  xếp hạng month hiện tại): Top đại gia (count số cookie hiện tại), Top Hoa Hậu (người nhận nhiều cookie nhất tuần),
  Kẻ hủy diệt cookie (người tiêu dùng cookie nhiều nhất tuần). Tất cả bảng xếp hạng đều không tính admin." Answers:
  Hoa Hậu = every earned cookie ("Mọi cookie kiếm được"); week = Mon–Sun UTC+7, current week only ("Thứ 2–CN, chỉ
  tuần này"); Kẻ hủy diệt = spends minus refunds ("Tiêu trừ hoàn tiền").

## Scope
- **Top đại gia** (richest): top members by current cookie balance (the same balance the member sees on the Cookies
  tab).
- **Top Hoa Hậu** (top earners of the week): top members by cookies earned in the current UTC+7 calendar week
  (Monday 00:00 to Sunday 24:00, `Asia/Ho_Chi_Minh`). Earned = the current ranking's rule: every source except spends,
  their refunds and the SiLoteri prize (`NOT_EARNED_SOURCES`); a reversal counts in the week of the row it reverses
  (OQ-149 adapted from month to week, via `reverses`).
- **Kẻ hủy diệt cookie** (top spenders of the week): top members by cookies spent in the current UTC+7 week (`purchase`,
  `music_upload`, `music_queue`, `music_skip`, `lottery_ticket`) minus `music_refund` rows of the same week; the
  SiLoteri prize is not subtracted.
- Every board: top 10, the viewer's own rank row (none for an Admin viewer or the super-admin grant), ties share a
  rank ordered by display name (folded), members with 0 (or less) not listed, only active, non-leaving members, never
  Admins (`members.tier = 'admin'`), org-scoped (R6), behind the points gate, never exported or on the Dashboard.
- The monthly board and its "Last month" option are removed (UI, API `which` param, copy, shortcut card text).
- Spec PTS-08 and §2 *Member* amended; D226 recorded.

## Out of scope
- Previous-week view (Ming chose current week only).
- Own cross-org total (D161), Cookies tab balance, history, ledger schema, the auto-award rules.
- Any new notification or reward for board winners.

## Acceptance criteria
- [ ] The Ranking page shows three boards (richest by current balance, top earners this week, top spenders this
  week) and no monthly board or month toggle; each board shows rank, pixel head, display name and cookies.
- [ ] Top earners counts only earned sources in the current Mon–Sun UTC+7 week; a reversal counts in the week of the
  row it reverses; spends, `music_refund` and `lottery_prize` never count (unit + DB tests at week boundaries, e.g.
  Sunday 23:59 vs Monday 00:00 UTC+7).
- [ ] Top spenders = spends minus `music_refund` in the current UTC+7 week; `lottery_prize` is not subtracted; a
  member whose net is 0 is not listed (DB tests).
- [ ] Richest = current balance, equal to the member's own balance endpoint value (DB test).
- [ ] On every board Admins, deactivated / leaving members and the super-admin grant are never listed; an Admin or
  super-admin viewer gets no own-rank row; a member outside the top 10 sees their own rank; ties share a rank by
  display name.
- [ ] Every query is scoped by the token's `org` (R6); points off → the existing points-off answer; the API refuses an
  unknown board with 400 `invalid_request`.
- [ ] Spec PTS-08 / §2 *Member* amended and D226 recorded; shortcut card copy updated (English copy, D36).

## Technical notes
- Files (expected): `src/lib/points/ranking.ts` (week start in UTC+7, board kinds), `src/lib/validate/points.ts`
  (query: `board`), `src/server/points/ranking.ts` (three SQL texts, exported for EXPLAIN tests),
  `src/app/api/points/ranking/route.ts`, `src/ui/points/RankingPage.tsx`, `RankingView.tsx`, `points-member-api.ts`,
  `ShortcutCards.tsx`, `src/ui/copy/ranking.ts`, `src/ui/copy/shortcuts.ts`, tests, `docs/spec-v1.md`,
  `work/decisions.md`.
- Week window: `created_at` in `[weekStart, weekStart + 7 days)` where `weekStart` is Monday 00:00 `Asia/Ho_Chi_Minh`
  (never `'UTC+7'`, D35); reversals use the reversed row's `created_at`.
- Risks / open questions:
  - Board labels: UI copy is English (D36). Ming named the boards in Vietnamese ("Top đại gia", "Top Hoa Hậu",
    "Kẻ hủy diệt cookie"); the planner proposes either keeping those names as brand-like titles or English labels,
    and flags it for Ming.
  - Index: the week queries filter `created_at`; if EXPLAIN shows a seq scan worth fixing, an index migration makes this
    a High path and the gate becomes `plan-approval` (expand-only, R2).
  - Balance board for every member reads the whole org ledger; check the plan with the `database-optimizer`.

## Test plan
- Unit: week start in UTC+7 (Monday, Sunday 23:59, year boundary), rank/tie rules per board, query validator.
- DB: each board's SQL on fixture ledgers (week edges, reversals across weeks, refunds, prize, Admin, inactive,
  other org), EXPLAIN tests for the new SQL.
- UI: RankingView renders three boards, empty states, own row, no month toggle.
- Manual: dev page or Playwright screenshot of the Ranking page (UI PR rule).

## Notes / answers from Ming
- 2026-12-17: Hoa Hậu = all earned cookies; week = Mon–Sun UTC+7, current week only; Kẻ hủy diệt = spends minus refunds;
  run on its own ticket branch.
- 2026-12-18 (Ming, after PR #547 opened): "Thay đổi top Hoa Hậu chỉ tính những cookie được tặng từ user khác" — the
  top earners board (Top Hoa Hậu) counts only cookies given by other members (Thanks / `kudos` rows received in the week;
  a reversal of such a row counts in its week), not every earned source. Supersedes the earlier "Mọi cookie kiếm được".

## Handoff

### 2026-12-18 — claude — DONE
- Agent calls: 6 (api-platform-engineer×1 44k, database-optimizer×1 32k, planner×1 105k, implementer×1 126k, reviewer×1 97k, security-ai-generated-code-auditor×1 46k; default models; totals as reported, in+out combined)
- Done: three boards (richest, earners, spenders) replace the monthly ranking; `?board=` API; UI cards; spec PTS-08 + D226; dev page `/dev/ranking`; review PASS attempt 1, security no findings; PR #547.
- In progress / next: Ming answers A1–A3 in the PR; after deploy, check richest = Cookies tab balance and the Monday 00:00 UTC+7 reset.
- Gotchas: `src/lib/points/week.ts` already existed (D209) and was reused; no migration (EXPLAIN test pins the month index).


### 2026-12-18 — claude — DONE (attempt 2)
- Agent calls: 3 more (implementer×1 44k, reviewer×1, security-ai-generated-code-auditor×1 24k; default models)
- Done: Ming's change applied — Top Hoa Hậu counts only Thanks (`kudos`) received this week and reversals of them; copy, spec PTS-08, D226, screenshots updated; review PASS attempt 2, security no findings.
- In progress / next: CI on PR #547, then merge (Ming asked for auto merge on this run).
- Gotchas: nits left — D226 changelog row in the spec still says "earned cookies"; an unneeded `.sort` in a DB test.

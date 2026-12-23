# SIM-268: Event cookie ranking counted from 2026-12-24, switched on by an Admin

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | db, ui, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | M-265 |
| Attempts | 0 |
| Created | 2026-12-23 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/580 |

## Goal
For a temporary event, an Admin can switch the ranking page to event versions of Top đại gia and Top Hoa Hậu that only
count cookies from 2026-12-24 00:00 (UTC+7). Switching it off brings the normal boards back unchanged.

## Scope reference
Ming, 2026-12-23 (request below); amends PTS-08 and PTS-02 (D226, D187, D161, R6 still apply). Not in the spec yet: this
ticket adds the spec text and a decision row (next free D number).

> thêm feature. Tôi muốn tạo ranking tương tự top Hoa Hậu và top Đại gia nhưng cookie tính từ 00h ngày 24/12/2026. tức
> là doanh thu và số hoa được nhận tính từ ngày này. nút enable rank này nằm ở admin. Không thay thế rank hiện tại. rank
> hiện tại chỉ tạm ẩn đi. Vì đây là sự kiện nhất thời khi admin tắt thì trang rank lại show rank bình thường

## Scope
- A per-org Admin switch for the event ranking, default off.
- While on, the ranking page shows the two event boards and hides the current boards; while off, it shows the current ones.

## Out of scope
- Configurable start or end date, automatic end, prizes, result archive.
- Any change to how the current three boards are computed.

## Acceptance criteria
- [x] An Admin can turn the event ranking on and off in Configurations → Cookies; it is off by default, per org, audited.
- [x] On: the ranking page shows only the event Top đại gia and event Top Hoa Hậu; the current boards are hidden.
- [x] Off: the page shows the current three boards exactly as before; no data is changed by switching.
- [x] Event Top đại gia ranks by revenue: cookies earned since 2026-12-24 00:00 UTC+7, spending not deducted.
- [x] Event Top Hoa Hậu ranks by cookies received from other members since that time, with no weekly reset.
- [x] A row at 23:59:59.999 on Dec 23 (UTC+7) does not count, one at 00:00:00 on Dec 24 does; a reversal counts at the
      time of the row it reverses.
- [x] Current rules stay: Admins, inactive and leaving members not listed, top 10 plus own rank, org-scoped (R6).

## Technical notes
- Files: `src/lib/points/{ranking,settings,history}.ts`, `src/server/points/{ranking,settings,settings-write}.ts`,
  `src/lib/validate/points.ts`, `src/ui/points/{RankingPage,RankingView,PointsSettingsView}.tsx`, `src/ui/copy/*`,
  one expand migration on `points_settings`, `scripts/schema-check.mjs`, spec PTS-02/PTS-08.
- Open questions (plan with these defaults, list them for Ming):
  - Q1 "doanh thu": default = every earned cookie (`EARNING_SOURCES`: check-in, missions, kudos, gifts received,
    grants), spending not deducted; SiLoteri prizes, battle payouts and refunds left out. Alternatives: include SiLoteri
    prizes; or net balance change since the start.
  - Q2 "Kẻ hủy diệt cookie": default = hidden with the others during the event (only two event boards).
  - Q3 the start is a fixed constant, no end date; the event ends when the Admin switches it off.

## Test plan
- Unit: validator, settings mapping, boundary constant, RankingView in both modes, settings switch.
- DB: both event queries (boundary, reversal, Admin left out, other org), settings write and audit.
- Manual: screenshots of the ranking page in both modes and of the settings switch.

## Notes / answers from Ming
Plan approved (2026-12-23), Ming: "ok đồng ý", in answer to "Bạn có duyệt plan SIM-268 với các mặc định". Q1–Q4 = defaults.

## Handoff

### 2026-12-23 — claude — BLOCKED (plan approval)
- Agent calls: 3, tokens 350k total (database-optimizer×1 52k, frontend-developer×1 79k, planner×1 220k)
- Done: ticket, two consults, plan.md (READY).
- In progress / next: Ming approves the plan and answers Q1–Q4, then implement on claude/pensive-knuth-e695hw.
- Gotchas: the board row for SIM-268 is not on main yet (this session may push only its own branch). Migration name
  20261223140000 and D241 were free on origin/main and claude/inspiring-heisenberg-iy2uio on 2026-12-23; check again.

### 2026-12-23 — claude — DONE
- Agent calls: 3 more (implementer×1 161k, reviewer×1 118k, security-ai-generated-code-auditor×1 58k tokens)
- Done: implementation, review PASS on attempt 1, no security blockers, PR opened.
- Next: Ming merges and deploys; then SIM-269. Board rows still to be added on main.

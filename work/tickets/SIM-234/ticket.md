# SIM-234: SiLoteri any-order schema: draw match rule, 2-digit prize, ticket digit set (GAM-01–03, D219)

| Field | Value |
|---|---|
| State | DONE |
| Priority | P2 |
| Size | M |
| Areas | db, architecture, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | [#519](https://github.com/mmlabs-online/simap/pull/519) |

## Goal
Give the database what the D219 rule needs (any-order matching and a fixed 2-digit prize) with one expand-only migration, so the previous image keeps working and old draws keep the exact rule.

## Scope reference
Spec §4 LotterySettings, LotteryDraw, LotteryTicket; GAM-01, GAM-02, GAM-03 (D219); OQ-296, OQ-297, OQ-298, OQ-302, OQ-303; R2, R6. Decisions D219, D210.

## Scope
- `lottery_settings`: 2-digit prize, integer not null default 100, check 0–10,000 (OQ-296).
- `lottery_draws`: match rule (`exact` / `any_order`, not null default `exact` so existing rows and draws the previous image opens stay exact, OQ-298); 2-digit prize snapshot (default 0); 2-digit ticket count and 2-digit total paid (set at settlement, 0 on `exact` draws). Redefine the draw guard so settlement may write the new result columns and the match rule / prize never change after opening.
- `lottery_tickets`: digit set (the three digits sorted, null on `exact` draws), digits matched (0–3, set at settlement), status widened to `active / won / won_2 / lost`; ticket guard allows `active` → `won_2`; unique index on (org, draw, member, digit set) (nulls never collide).
- A backstop so the previous image cannot settle an `any_order` draw under the exact rule (architect consult: e.g. a settled `any_order` draw requires the 2-digit count to be set).

## Out of scope
- Engine, buy, settings API and UI changes (SIM-235 to SIM-238). No ledger migration: the 2-digit prize rides on `lottery_prize` (OQ-297).

## Acceptance criteria
- [ ] Forward-only migration in `db/migrations`; applies in `pnpm test:db`; `pnpm schema:check` passes.
- [ ] Existing draws and tickets read as `exact` with null digit set; the previous image's open, buy and exact settle still work (R2).
- [ ] Two tickets with the same digit set for the same member and `any_order` draw are refused by the unique index; `exact` draws keep unique (org, draw, member, number).
- [ ] Guards: the match rule and 2-digit prize of a draw cannot change after opening; `won_2` only from `active`.
- [ ] The previous image cannot settle an `any_order` draw silently under the exact rule (DB test).

## Technical notes
- Files: `db/migrations/<new>.sql`, `src/server/lottery/schema.db.test.ts`.
- Risks: High path (migration). Spec stores both a sorted `number` and a `digit set` column (§4); the architect suggested sorting into `number` and reusing the existing unique key instead. The planner picks one and states it; the spec wins unless Ming agrees otherwise.
- Sums of the 2-digit total across many members can pass 2^31 if left unbounded: compute as bigint or bound it (architect).

## Test plan
- DB: migration applies on seeded data; defaults; unique digit set; guard transitions; previous-image settle refused on `any_order`.

## Notes / answers from Ming
- 2026-12-17 Plan approved (Ming: "Duyệt plan SIM-234"): Q1–Q5 with their defaults (rollback stall accepted; null or 0 on exact draws, read as 0; digits_matched null on exact tickets; previous-image buys into any_order refused at the DB; spec digit_set column and unique key kept). M-223 ticked.
- 2026-12-17 Rule change (D219): "tôi muốn mỗi số là 1 lựa chọn riêng biệt chứ k phải 3 số gọp lại thành xyz", "nếu tôi đúng 2 số ... thì trúng 100 cookie"; follow-ups: prize fixed and Admin-configurable, minted (not from the jackpot); one ticket per digit set; multiset matching; old draws keep the exact rule. OQ-296 to OQ-304 accepted with their defaults ("Duyệt mặc định"), incl. 80 tickets per member on `any_order` draws.

## Handoff

### 2026-12-17 — claude — BLOCKED (plan approval)
- Agent calls: 3 (database-optimizer×1 default model ~50k, software-architect×1 default model ~83k, planner×1 default model ~101k; subagent token totals as reported).
- Done: consults saved (consult-database-optimizer.md, consult-software-architect.md); plan.md READY — one migration `20261217160000_lottery_any_order.sql`, `schema.db.test.ts` describe, `scripts/schema-check.mjs` stage; no app code.
- In progress / next: Ming approves the plan (M-223) and answers Q1–Q5 (defaults proposed), then `/run SIM-234` implements.
- Gotchas: the session's mandated branch is `claude/cool-sagan-8o7f6b` (not `ticket/SIM-234`); the board row on `main` was not updated from this session (push only to the session branch). A duplicate any-order ticket may report either unique key; SIM-235 maps both to `number_taken`. Release order: SIM-235 before or with SIM-236.

### 2026-12-17 — claude — DONE
- Agent calls: 3 this run (implementer×1 ~97k, reviewer×1 ~68k, security-ai-generated-code-auditor×1 ~69k; default models; subagent token totals as reported).
- Done: migration `20261217160000_lottery_any_order.sql`, `schema.db.test.ts` (14 tests), `scripts/schema-check.mjs` (stage 11, stage-45 lists, section 47); review PASS attempt 1, security no blockers; PR #519.
- In progress / next: Ming merges #519 (High tier); then SIM-235.
- Gotchas: SIM-235 maps both 23505 key names to `number_taken`; SIM-236 writes 0/0 on exact settles, bigint totals, validates open values before INSERT, adds reconciliation tests. Board row on `main` not updated from this session (session branch only).

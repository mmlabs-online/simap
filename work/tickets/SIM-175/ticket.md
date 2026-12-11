# SIM-175: Wardrobe shop schema and Admin price API

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | db, api, security |
| Gate | plan-approval |
| Depends on | SIM-145 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-09 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/403 |

## Goal
Admins can put a points price on wardrobe items, stored so unlocks can be checked.

## Scope reference
`docs/spec-v1.md` PTS-09 bullet 1 (P5; D160; needs VIS-06); §4 WardrobeItem price and WardrobeUnlock rows; PTS-10.

## Scope
- Forward-only migration: `wardrobe_items.price` (optional whole points 1–10,000) and `wardrobe_unlocks` (org, member, item, ledger row, unlocked at; unique (org, member, item); kept forever).
- Admin set or clear a price on any wardrobe item; audited `{from, to}`; existing unlocks unaffected.
- Wardrobe item DTOs carry the price.

## Out of scope
- Unlocking and look enforcement (SIM-176).
- UI (SIM-177).

## Acceptance criteria
- [ ] The migration is expand-only and the previous image keeps working.
- [ ] An Admin sets and clears prices within 1–10,000; a Manager or User is refused (403 `forbidden` from the auth wrapper); each change is audited.
- [ ] Another org's item answers 404 (R6).
- [ ] `schema:check` passes.

## Technical notes
- Files: `db/migrations/<ts>_wardrobe_shop.sql`, wardrobe item routes and server code, validators (+ tests).
- Risks / open questions: —

## Test plan
- Unit: Validators; route tests; `test:db` for checks.
- Manual: —

## Notes / answers from Ming
Created from spec PTS-06 to PTS-09 at Ming's request (2026-12-09: "tạo ticket cho PTS-06 đến PTS-09").
Plan approved (2026-12-10, batch 2026-12-10-2; Ming: "duyệt hết; cho merge SIM-172, SIM-173, SIM-174; câu hỏi theo mặc định") — all questions take their defaults.

## Handoff

### 2026-12-10 — claude — DONE
- Agent calls: 6, tokens ~368k (database-optimizer×1 opus 41k, api-platform-engineer×1 opus 42k, planner×1 opus 106k, implementer×1 opus 74k, reviewer×1 opus 58k, security-ai-generated-code-auditor×1 opus 48k)
- Done: plan approved in batch 2026-12-10-2 (Q16 a: 403 from wrapper; Q17: AC2 amended, D178); migration renamed to 20261211100000 and schema-check section 39 so it lands after SIM-171; attempt 1 PASS, security no blockers; PR https://github.com/mmlabs-online/simap/pull/403 (High).
- In progress / next: Ming merges #402 (SIM-171) first, then this PR is rebased and Ming merges #403.
- Gotchas: schema-check §33 truncate now names wardrobe_unlocks; a rebase after #402 may conflict in schema-check.mjs and the migrations README.

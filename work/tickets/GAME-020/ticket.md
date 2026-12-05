# GAME-020: Contract migration: drop the index look

| Field | Value |
|---|---|
| State | BLOCKED |
| Priority | P3 |
| Size | S |
| Areas | db |
| Gate | plan-approval |
| Depends on | GAME-018 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | |
| PR | — |

Track: GAME (D136). Branch `ticket/GAME-020` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Once no running image writes `pixel_look`, copy remaining index looks into `pixel_look_v2` and drop the old column.

## Scope reference
Spec VIS-06 look storage (D137), R2.

## Scope
- Contract migration: convert remaining index looks, drop `pixel_look` and its check; code stops reading it.

## Out of scope
- Any new feature.

## Acceptance criteria
- [ ] Runs only after GAME-018 is deployed to production (Ming confirms).
- [ ] No look is lost.
- [ ] `pnpm schema:check` passes.

## Technical notes
- Files: `db/migrations/`, member read code.
- Risks / open questions: High path; deploy ordering.

## Test plan
- Unit: conversion function.
- Manual: migrate a copy of production-like data.

## Notes / answers from Ming
Waiting for Ming: plan approval (High tier)

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D128–D137).

### 2026-12-05 — claude — BLOCKED
- Agent calls: 2 (database-optimizer×1 consult 66k; planner×1 184k).
- Done: consult saved; plan.md Status READY. Recommendation: split. GAME-020 = copy-only migration (`members_pixel_look_copy` record table + abort assert) + all code readers/writers moved off `pixel_look` (legacy `/api/me/pixel-look` removed); size grows S → ~M. The column drop moves to new ticket GAME-020.1, gated on Ming confirming the GAME-018/020 release is live in prod (AC1).
- In progress / next: Ming approves plan (Q1–Q5 defaults). After approval: create GAME-020.1 with its Needs Ming item, copy the reworded ACs from plan.md into this ticket, then implement.
- Gotchas: migration timestamp must sort after `20261204200000` and after every `main` migration at PR time; pants frames missing in atlas must be ignored by `headOpsOf`/`LookPreview`; diff ~1k lines incl. tests (over the ~400-line guide, flagged in plan).

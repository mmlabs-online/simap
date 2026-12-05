# GAME-020: Contract migration: drop the index look (slice 1: copy and stop using `pixel_look`)

| Field | Value |
|---|---|
| State | DONE |
| Priority | P3 |
| Size | M |
| Areas | db |
| Gate | plan-approval |
| Depends on | GAME-018 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/290 |

Track: GAME (D142). Branch `ticket/GAME-020` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Once no running image writes `pixel_look`, copy remaining index looks into `pixel_look_v2` and drop the old column.

## Scope reference
Spec VIS-06 look storage (D143), R2.

## Scope
- Contract migration: convert remaining index looks, drop `pixel_look` and its check; code stops reading it.

## Out of scope
- Any new feature.

## Acceptance criteria
Reworded by the approved plan (Q1/Q2 defaults, 2026-12-05). The column drop moved to GAME-020.1.
- [ ] Runs only after GAME-018 is deployed to production (Ming confirms). Slice 1 drops nothing, so the release that deploys GAME-018 can also carry it; the destructive step is GAME-020.1, gated on Ming's confirmation.
- [ ] No look is lost: the copy migration converts every index look to `pixel_look_v2` (same ids as `v1Refs`), keeps existing v2, aborts on any unconvertible row; product code reads only `pixel_look_v2`.
- [ ] `pnpm schema:check` passes (stages 13 and 21 still pass after the new migration: R2 prefix check).

## Technical notes
- Files: `db/migrations/`, member read code.
- Risks / open questions: High path; deploy ordering.

## Test plan
- Unit: conversion function.
- Manual: migrate a copy of production-like data.

## Notes / answers from Ming
Plan approved 2026-12-05 by Ming ("duyệt plan GAME-020"): defaults Q1–Q5 as written in plan.md (two slices; copy-only migration with `members_pixel_look_copy` record table + abort assert; legacy `/api/me/pixel-look` removed now; size S → M). Column drop is follow-up GAME-020.1 (Needs Ming M-G5).

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D134–D143).

### 2026-12-05 — claude — BLOCKED
- Agent calls: 2 (database-optimizer×1 consult 66k; planner×1 184k).
- Done: consult saved; plan.md Status READY. Recommendation: split. GAME-020 = copy-only migration (`members_pixel_look_copy` record table + abort assert) + all code readers/writers moved off `pixel_look` (legacy `/api/me/pixel-look` removed); size grows S → ~M. The column drop moves to new ticket GAME-020.1, gated on Ming confirming the GAME-018/020 release is live in prod (AC1).
- In progress / next: Ming approves plan (Q1–Q5 defaults). After approval: create GAME-020.1 with its Needs Ming item, copy the reworded ACs from plan.md into this ticket, then implement.
- Gotchas: migration timestamp must sort after `20261204200000` and after every `main` migration at PR time; pants frames missing in atlas must be ignored by `headOpsOf`/`LookPreview`; diff ~1k lines incl. tests (over the ~400-line guide, flagged in plan).

### 2026-12-05 — claude — IN_PROGRESS
- Agent calls: 0 so far.
- Done: plan approved (M-G4 ticked); ACs reworded; follow-up GAME-020.1 "Drop members.pixel_look" created, gated on Needs Ming M-G5 (release with GAME-018 + GAME-020 live in prod: date, image tag).
- In progress / next: implement plan.md, attempt 1.

### 2026-12-05 — claude — DONE
- Agent calls: 5 total, about 529k tokens (database-optimizer×1 66k; planner×1 184k; implementer×1 130k; reviewer×1 86k; security-auditor×1 63k).
- Done: attempt 1 PASS. Security: no 🔴/🟡. PR https://github.com/mmlabs-online/simap/pull/290 into `feature/change-game-ui`.
- In progress / next: Ming merges. GAME-020.1 waits on M-G5 (release with GAME-018 + GAME-020 live in prod).
- Gotchas: re-check that `20261205090000` still sorts after every `origin/main` migration before merging. The release carries a short write stall on `members`.

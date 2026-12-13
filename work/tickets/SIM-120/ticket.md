# SIM-120: Write per-seat `seat.*` audit rows on every seat-changing path

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | api, security |
| Gate | none |
| Depends on | — |
| Needs Ming | M-130 (done) |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/465 |

## Goal
Make the audit log hold one `seat.*` row for every seat that is created, deleted, filled or emptied, so the
seat-usage history (DSH-03) is exact from now on.

## Scope reference
- `docs/spec-v1.md` DSH-03, SYS-03 (D124, answers OQ-91); LAY-02, ROO-01, ROO-03, MEM-01.

## Scope
- Layout save (and later AI generation): one `seat.create` / `seat.delete` row per seat created or deleted, besides
  the existing `room.layout_save` row.
- Forced room delete: one `seat.delete` (and `seat.release` for occupied seats) per seat, besides `room.delete`.
- Member deactivation with release: one `seat.release` per released seat, besides `member.deactivate`.
- Room disable (ROO-03): one `seat.release` per released seat.
- Same transaction as the change; meta holds seat id/code and room id (no personal data beyond the existing rules).

## Out of scope
- Backfilling past history (stays approximate, D124); the import path (SIM-094 writes its own rows); the chart.

## Acceptance criteria
- [ ] Each listed path writes exactly one matching `seat.*` row per affected seat in the same transaction.
- [ ] The existing room/member audit rows are unchanged.
- [ ] Tests cover every listed path.

## Test plan
- DB: `pnpm test:db` for each path's audit rows.

## Notes / answers from Ming
- Plan approved (2026-12-12, batch 2026-12-12-4); all batch questions by default.
- 2026-12-03 Ming: "hạ ưu tiên có thể làm sau" — moved to the end of the board, priority lowered to P3.
- 2026-12-03 Ming (M-130, OQ-91): "(a) ghi audit từng seat từ nay"; disabled rooms not counted (D124).

## Handoff
- 2026-12-03 — claude — BACKLOG; created from D124.

### 2026-12-12 — claude — BLOCKED (waiting for batch approval)
- Agent calls: 2, tokens ~123k (api-platform-engineer×1 52k, planner×1 71k)
- Done: plan.md READY (batch 2026-12-12-4 plan round); defaults listed in the batch file.
- In progress / next: Ming approves in the batch round, then `/run-batch --resume`.
- Gotchas: Prepare (`pnpm install`) not run in the plan round.

### 2026-12-13 — claude — DONE
- Agent calls: 3, tokens ~160k (implementer×1 opus 57k, reviewer×1 opus 66k, security-ai-generated-code-auditor×1 37k)
- Done: deleteRoom and deactivateLocked write per-seat `seat.*` rows; tests for every path; review PASS attempt 1, security no 🔴. PR #465.
- In progress / next: Ming merges PR #465 after CI is green (format, build, test:db could not run on the Windows machine).
- Gotchas: Windows local checks — OfficeScene.tsx/officeScene.ts name clash breaks typecheck and 14 ui tests; oxfmt native binding missing; build EPERM; no Docker. Activate Node with `eval "$(fnm env --shell bash)" && fnm use 22`. Spec mismatch + DSH-03 notes: mmlabs-online/spaceM#125.
- 2026-12-13 — claude — DONE → MERGED. PR #465 squash-merged by agent on Ming's explicit request ("merge tất cả cho tôi", 2026-12-13); CI green, mergeable, tier medium.

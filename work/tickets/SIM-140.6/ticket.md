# SIM-140.6: AI layout (LAY-08) offers Admin-created items

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | architecture |
| Gate | none |
| Depends on | SIM-140.3, SIM-119.3, SIM-119.4 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-06 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/467 |

## Goal
The LAY-08 AI layout generator offers new item kinds shown in palette to the model by name, group, size and kind, like library items (D151, OQ-116 default).

## Scope reference
- `docs/spec-v1.md` LAY-07 "Phase 3: New item kinds"; OQ-109 to OQ-117 (answered at their defaults).
- `work/decisions.md` D151 (amends D66 (1)); D66, D67 (catalog rows, placed fixtures keep `sprite_key`), R2, R6, R7.

## Scope
- Catalog prompt and compiler include custom rows shown in palette; the compiler places them through the SIM-140.1 lookup.

## Out of scope
- Changes to how library items are offered.

## Acceptance criteria
- [ ] A generated layout may contain a shown custom item and passes the validator; hidden custom items are never offered.
- [ ] Unit tests for the prompt catalog and the compiler with a custom row.
- [ ] All checks pass.

## Technical notes
- Architect note (2026-12-06): the model does not know what a custom item is for; consider offering only its name/group/size/kind as planned.

## Test plan
- Unit / DB tests as in the acceptance criteria.
- Manual: Ming checks after merge where the ticket changes what Admins or members see.

## Notes / answers from Ming
Waiting for Ming: the LAY-08 prompt catalog and compiler do not exist yet (SIM-119.3, SIM-119.4 are BACKLOG). Choose: (a, default) add SIM-119.3 and SIM-119.4 to `Depends on` and re-plan once both are merged; or (b) fold the custom-row requirement into SIM-119.3 / SIM-119.4 as an extra acceptance criterion and close SIM-140.6. See plan.md (Status: BLOCKED, provisional design).
- 2026-12-13 Ming: "SIM-140.6 theo mặc định" — option (a): SIM-119.3 and SIM-119.4 added to `Depends on` (both MERGED); re-plan with real file paths.
- Plan approved (2026-12-13, batch 2026-12-13-1); all batch questions by default.
- Merge approved (2026-12-13, batch 2026-12-13-1) — D199.

## Handoff

### 2026-12-07 — claude — BLOCKED
- Agent calls: 1 (planner×1 sonnet 39k; fast lane, no consult).
- Done: plan.md written with Status BLOCKED and a provisional design (offer only shown rows; custom rows by name/group/size/kind, no purpose text; compiler resolves through `catalogSpecs`; hidden/unknown `custom.<n>` rejected; never desk/chair; 8 tests listed). Orchestrator confirmed `src/lib/layout-ai/` is absent and SIM-119.1–119.6 are BACKLOG.
- In progress / next: Ming picks (a) or (b) in Notes; with (a) the ticket waits for SIM-119.3 and SIM-119.4, then /run SIM-140.6 re-plans with real file paths.
- Gotchas: the ticket's `Depends on` (SIM-140.3 only) missed the LAY-08 tickets.

### 2026-12-13 — claude — DONE
- Agent calls: 3, tokens ~0.14M (planner×1 sonnet 63k, implementer×1 37k, reviewer×1 ~45k); earlier plan round 2026-12-07 planner×1 sonnet 39k.
- Done: test-only. New cases in brief, compile, schema and plan-parse tests prove Admin-created rows are offered only when shown (name/group/size/kind, no purpose text), compile through the real validators, and hidden/unknown `custom.<n>` keys are refused (`not_in_palette`). No production change (no defect found). Review PASS attempt 1.
- In progress / next: PR; merge approved by Ming (D199).
- Gotchas: nit — `brief.test.ts:123-128` (custom row keyed like a seat) should assert `role === "furniture"`; it passes even if the row is not offered.
- 2026-12-13 — claude — DONE → MERGED. PR #467 squash-merged by agent (batch 2026-12-13-1; real tier low; merged on Ming's explicit "cho merge SIM-140.6", D199).

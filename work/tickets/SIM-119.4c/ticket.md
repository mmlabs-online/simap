# SIM-119.4c: AI layout size confirm route (PUT size, D116)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | api, security |
| Gate | plan-approval |
| Depends on | SIM-119.4 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-11 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/448 |

## Goal
The Admin confirms the AI-suggested room size and it is saved immediately (D116). Split from SIM-119.4 by its plan's size
fallback (batch 2026-12-11-1).

## Scope reference
`docs/spec-v1.md` LAY-08; D116, D191; SIM-119.4 `plan.md` (PUT size parts) and its `impl-log.md` (the "Moved to SIM-119.4c" list).

## Scope
- `PUT /api/rooms/[id]/layout/ai/size` `{w, h, baseVersion}` → `{w, h, layoutVersion, changed}` (`AiSizeSaveResponse` with its reader).
- `saveRoomSize` in one transaction:
  - lock the room and check `baseVersion` (`layout_stale` on mismatch);
  - refuse a size below `minimumGridSize` with 409 `layout_out_of_bounds`, carrying `min:{w,h}`;
  - apply the `resizeFloors` floor rule (shared with `draft.ts` `resizeRoom`);
  - bump `layout_version` and write one `room.layout_resize` audit row.
- Saving the same size again writes nothing.
- `parseAiSizeSaveBody`; the `min` field on `ApiErrorBody`.

## Out of scope
- The size suggestion (SIM-119.4) and generate (SIM-119.4b).

## Acceptance criteria
- [ ] SIM-119.4 ticket AC3 (confirming saves the size at once, audited as a room change).
- [ ] Tests per the SIM-119.4 plan: too small (with the correct `min`), stale version, same size is a no-op, floor zones stretched or clipped, audit row, version bump.
- [ ] No 401/403 outside `withAuth`.

## Test plan
- DB tests (`pnpm test:db`) and route tests.

## Notes / answers from Ming
- Plan defaults already approved under SIM-119.4 (D191). Only the split is new.
- Plan approved (2026-12-11, batch 2026-12-11-2): defaults 1–6 accepted (D194).
- Merge approved (2026-12-11, batch 2026-12-11-2).

## Handoff
- 2026-12-11 — claude — BACKLOG; created from the SIM-119.4 size fallback (batch 2026-12-11-1).
- 2026-12-11 — claude (batch 2026-12-11-2) — DONE. Added `PUT /api/rooms/[id]/layout/ai/size` (`saveRoomSize`: room lock, stale check, shared `savedLayoutMinimum`, floor rule, `room.layout_resize` audit) and moved `resizeFloors` into lib. Review PASS on the first pass; security found no 🔴/🟡; nits and security note 10 applied after PASS. The lease/size race guard sits in SIM-119.4b (A1). Agent calls: consult 1, planner 1, implementer 2, reviewer 1, security 1. Tier medium, merge approved (D194).

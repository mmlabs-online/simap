# SIM-119.7b: Create a room from a floor plan in one transaction (server)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | api, security |
| Gate | plan-approval |
| Depends on | SIM-119.7, SIM-119.6 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-14 |
| Claimed by | — |
| PR | — |

## Goal
`POST /api/rooms/from-plan` creates the room (with the reserved id), its grid size and its plan image version 1 in one transaction, from a suggest run the Admin confirmed (LAY-08 phase 3, D203).

## Scope reference
- `docs/spec-v1.md` LAY-08 Phase 3: new room from floor plan; ROO-01 (phase 3 bullet); §4 AiLayoutRun and Room plan image rows; SYS-03 (phase 3 bullet); §8 Config; §11 OQ-240 to OQ-250.
- `work/decisions.md` D203 (and D200, D201, D110–D117, D121); R1, R6, R7.

## Scope
- Admin only, org-scoped (R6); auth refusals only from the auth wrapper (R7).
- Body: run id, reserved room id, the Admin's code, name, floor, description, w × h, and the image again. The server checks: the run is a `size` run of this org, by this Admin, under 60 minutes old, not used yet, for that reserved id (else 422 `ai_run_invalid`, OQ-246); the image sha256 matches the run; fields pass `validateRoomCreate` (bad field → 400 `invalid_request`, as `POST /api/rooms` does today); grid within D116 limits.
- One transaction: room row with the reserved id, grid size, `room_plan_image` row version 1 (stripped bytes); code uniqueness checked inside it (409 `room_code_taken`). A repeat after success returns 200 with the created room and writes nothing more.
- Audit: `room.create` with meta `source: "floor_plan"`, `runId`, grid size and `kept: {code, name, size}`; `room.plan_image_set` (OQ-249). The audit-log screen labels such rows "New room from floor plan".
- Nothing is rolled back later: the room is kept on any later generate failure or cancel (OQ-242).

## Out of scope
- Suggest (SIM-119.7); UI (SIM-119.7c); generate (reused via SIM-119.6e). No migration.

## Acceptance criteria
- [ ] A valid confirm creates the room, size and image v1 atomically and returns the room; a failure leaves nothing behind.
- [ ] Expired, reused, foreign or mismatched runs answer 422 `ai_run_invalid` before any write; a sha256 mismatch is refused.
- [ ] A taken code answers 409 `room_code_taken`; a repeat after success returns the same room without new writes.
- [ ] Audit rows carry the meta above; the audit-log screen shows "New room from floor plan".
- [ ] The generate route accepts the run id for the new room (step 2 continues without a second size call).
- [ ] All checks pass.

## Technical notes
- `src/app/api/rooms/route.ts` (existing create, 400 `invalid_request` on bad fields), `src/lib/validate/room.ts`, `src/server/layout/plan-image.ts`, `src/server/layout-ai/runs.ts` (generate accepts a size run up to 24 h old, `runs.ts:137`).
- Likely High tier (writes rooms and plan images): plan needs Ming's approval.

## Test plan
- DB: atomic create, run checks (expiry, reuse, other actor, other org), code conflict, idempotent repeat, audit meta.
- Unit: request validation.

## Notes / answers from Ming
- 2026-12-14 Ming: "cách a. mặc định" then "có, tạo ticket SIM-119.7, 7b, 7c luôn" — LAY-08 phase 3 approved, option A (suggest before create), OQ-240 to OQ-250 at their defaults (D203).
- Plan approved (2026-12-14, batch 2026-12-14-1); Merge approved (2026-12-14, batch 2026-12-14-1). Ming: "duyệt hết, theo mặc định; cho merge cả 5" — batch questions at their defaults (D204).

## Handoff


### 2026-12-14T05:23Z — batch 2026-12-14-1 — DONE
- Attempt 1 (with a pre-review fix that put the Admin's w/h back, per spec): reviewer PASS (9522 tests, schema:check, test:db rooms+layout 207); security PASS, no 🔴.
- Follow-ups: ROO-01 validator accepts control/format characters in name/floor/description (\u0000 gives a 500), pre-existing, own ticket; key the advisory lock on org+roomId or document the 1:1 rule; a full generate-after-create test; a deterministic lock test; named auditCopy entry; the production proxy must accept bodies ≥3 MB.
- Agent calls: consult api, planner, implementer 1 (+1 resume), reviewer, security.

### 2026-12-14 — batch 2026-12-14-1 — MERGED
- PR [#475](https://github.com/mmlabs-online/simap/pull/475) squash-merged by the agent (medium, Merge approved D204).

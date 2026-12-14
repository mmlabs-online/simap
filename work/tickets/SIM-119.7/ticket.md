# SIM-119.7: New-room suggestion from a floor plan (server)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | api, security, architecture |
| Gate | plan-approval |
| Depends on | SIM-119.6d |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-14 |
| Claimed by | — |
| PR | — |

## Goal
`POST /api/rooms/plan-suggest` takes a prompt and a floor plan image for a room that does not exist yet, runs the phase 2 step 0–1 call with the image, and returns a suggested code, name and grid size against a server-reserved room id, storing no image (LAY-08 phase 3, D203).

## Scope reference
- `docs/spec-v1.md` LAY-08 Phase 3: new room from floor plan; ROO-01 (phase 3 bullet); §4 AiLayoutRun and Room plan image rows; SYS-03 (phase 3 bullet); §8 Config; §11 OQ-240 to OQ-250.
- `work/decisions.md` D203 (and D200, D201, D110–D117, D121); R1, R6, R7.

## Scope
- Admin only (D86 grant included), org-scoped; requires a working AI setting. Auth refusals only from the auth wrapper (R7).
- Body: prompt (1–2,000 chars) and the image (PNG/JPEG); the same checks and metadata strip as `PUT /api/rooms/[id]/plan-image` (2 MB, ≤ 2,048 px, `image_too_large` / `image_invalid`). The bytes are never stored or logged (OQ-240).
- The server reserves a new room id and records the run as a `size` run against it (no migration; `ai_layout_runs.room_id` has no FK, OQ-241), with the image sha256, width and height; audit `ai_layout.*` row carries `newRoom: true` (OQ-249).
- The step 0–1 call (SIM-119.6d) also asks for a room code and name; the server cleans them with the ROO-01 validators (invalid → empty) and flags `codeTaken` when the code is already used in the org (OQ-243). Size within D116 grid limits.
- Rate limit: counts as a size check (30/hour/org) and holds a lease that counts toward "2 at once" (D201, OQ-245); 429 `ai_rate_limited` otherwise.
- Response: run id, reserved room id, image sha256, suggested code, name, `codeTaken`, w × h, the model's short summary.

## Out of scope
- Creating the room (SIM-119.7b); UI (SIM-119.7c); step 2 (reused via SIM-119.6e).

## Acceptance criteria
- [ ] A valid request returns a run id, reserved room id, sha256 and cleaned suggestions; nothing is written but the run row, audit row and limiter row.
- [ ] An invalid image answers 422 before any provider call or run row; the image bytes never appear in the DB, logs or response.
- [ ] Suggested code and name pass the ROO-01 validators or come back empty; a used code sets `codeTaken: true`.
- [ ] Step 0 refusal answers 422 `ai_prompt_invalid`; provider image refusal answers 422 `ai_image_unsupported`.
- [ ] Over the size-check limit answers 429 `ai_rate_limited` with `Retry-After`; another org never sees the run (R6).
- [ ] All checks pass.

## Technical notes
- Reuse `src/server/layout-ai/size.ts` (made to take image bytes instead of a stored version, or a shared core), `runs.ts`, `src/server/ai/limits.ts` (`takeAiCall(..., "size")`; a new op would need a migration of `ai_call_log_op_check`, so do not add one), `src/server/layout/plan-image.ts` validators, `src/lib/validate/room.ts`.
- Architect (2026-12-14): one extra vision call per room; expect more `degraded: "deadline"` (M-193).

## Test plan
- Unit: suggestion cleaning (invalid, taken, valid), schema of the step 1 output with code/name.
- DB: run row against the reserved id, audit `newRoom`, limiter counts, cross-org isolation, no image bytes stored.

## Notes / answers from Ming
- 2026-12-14 Ming: "cách a. mặc định" then "có, tạo ticket SIM-119.7, 7b, 7c luôn" — LAY-08 phase 3 approved, option A (suggest before create), OQ-240 to OQ-250 at their defaults (D203).
- Plan approved (2026-12-14, batch 2026-12-14-1); Merge approved (2026-12-14, batch 2026-12-14-1). Ming: "duyệt hết, theo mặc định; cho merge cả 5" — batch questions at their defaults (D204).

## Handoff


### 2026-12-14T04:53Z — batch 2026-12-14-1 — DONE
- Attempt 1: reviewer PASS (9490 tests, schema:check, test:db layout-ai 34); security PASS with one 🟡 (AI room name not stripped of control/bidi characters).
- Attempt 2 fixed the 🟡 (cleanAiText before cleanRoomName) plus a spec wording nit.
- Follow-ups: the size route still checks the AI setting after the limiter; the production proxy must accept bodies ≥3 MB; 7b must take roomId/suggest only from this actor's recent ok suggest run; JPEG strip keeps APPn other than APP1/13 and data after EOI.
- Agent calls: consult api+architect, planner, implementer x2, reviewer, security.

### 2026-12-14 — batch 2026-12-14-1 — MERGED
- PR [#474](https://github.com/mmlabs-online/simap/pull/474) squash-merged by the agent (medium, Merge approved D204). Attempt 2 fixed the security 🟡 (suggested name cleaning).

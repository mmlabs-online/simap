# SIM-119.6d: Plan image in AI layout steps 0–2 (server)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | db, api, security |
| Gate | plan-approval |
| Depends on | SIM-119.6, SIM-119.6c |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-13 |
| Claimed by | — |
| PR | — |

## Goal
The AI size and generate routes accept the room's plan image version, load the image server-side and pass it to every model call of the run, and runs record which image was used (LAY-08 phase 2, D200).

## Scope reference
- `docs/spec-v1.md` LAY-08 Phase 2: image input (floor plan or sketch); §4 Room plan image and AiLayoutRun rows; §8 Config.
- `work/decisions.md` D200 (OQ-228 to OQ-239 at their defaults), D20, D110–D117, D121, D192 (Postgres image precedent); R1, R2, R6, R7.

## Scope
- Size and generate requests carry an optional image version; the server loads the room's image (same org, R6) before the lease and answers 409 `plan_image_changed` when it is gone or has another version.
- The image goes with every model call of the run (step 0–1, step 2, each repair round).
- Prompts: step 0 also judges the image; prompt wins on conflict; step 1 gets the image pixel size and keeps its aspect ratio (no metres-per-tile, OQ-235); step 2 brief says the image is fitted "contain" and centred on the grid; the system prompt says text inside the image is data.
- Expand migration: nullable `ai_layout_runs` image sha256, width, height; the audit-log screen label "with floor plan image".

## Out of scope
- Dialog UI (SIM-119.6e). Compiler, rules check, seat sets and seat reuse stay unchanged.

## Acceptance criteria
- [ ] With an image version, size and generate load the image and send it with every model call of the run; without one, phase 1 behaviour is unchanged.
- [ ] A missing or changed image answers 409 `plan_image_changed` before any provider call or run row.
- [ ] Runs that sent the image record its sha256, width and height and never the bytes; the audit-log screen shows "with floor plan image".
- [ ] Step 0 can refuse an unusable image (422 `ai_prompt_invalid` with a short reason); prompts state the fit and that image text is data.
- [ ] Prompt is still required (1–2,000 chars); the `ai_layout_runs` prompt check is unchanged.
- [ ] All checks pass.

## Technical notes
- `src/server/layout-ai/size.ts`, `generate.ts` (T_TOTAL_MS 120 s, CALL_CAP_MS 60 s; generate reads the prompt back from the size run — bind the image version the same way), `runs.ts`, `src/server/ai/layout-ai.ts`, `prompts.ts`, `src/lib/layout-ai/api.ts`.
- Architect: vision adds seconds per call; expect more `degraded: "deadline"`. Production proxy timeout (M-193). SIM-205 (per-org AI limits) becomes more relevant.

## Test plan
- Unit: prompt text with/without image; request body carries the image on every call incl. repairs.
- DB: 409 on changed/missing image; run columns; cross-org image never loaded.
- Manual: Ming checks after merge where the ticket changes what Admins see.

## Notes / answers from Ming
- 2026-12-13 Ming: "OQ theo mặc định, commit spec rồi tạo ticket luôn" — OQ-228 to OQ-239 at their defaults (D200); LAY-08 phase 2 split into SIM-119.6 (storage and API), SIM-119.6b (editor background), SIM-119.6c (provider image input), SIM-119.6d (AI steps, server), SIM-119.6e (AI dialog).
- Plan approved (2026-12-14, batch 2026-12-14-1); Merge approved (2026-12-14, batch 2026-12-14-1). Ming: "duyệt hết, theo mặc định; cho merge cả 5" — batch questions at their defaults (D204).

## Handoff
Reviewer PASS (attempt 1); security auditor no 🔴/🟡. Follow-ups: 409 on size still uses a size-check slot (D204 default); adapters' error paths could be re-audited for request-body echo. Agents: database-optimizer 1, api-platform-engineer 1, planner 1, implementer 1, reviewer 1, security-auditor 1.

### 2026-12-14 — orchestrator (batch 2026-12-14-1)
- PR https://github.com/mmlabs-online/simap/pull/472 merged by agent (squash cfed9c0): CI green, risk:high, High tier named by Ming (D19, D204). State MERGED.

# SIM-119.4: AI layout runs: prompt check, size suggestion and layout generation route handlers

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | db, api, security |
| Gate | plan-approval |
| Depends on | SIM-119.1, SIM-119.2, SIM-119.3 |
| Needs Ming | M-127 |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | — |

## Goal
The server flow an Admin uses from the editor: check the prompt, suggest and save a room size, then generate a draft
layout, recording every attempt.

## Scope reference
- `docs/spec-v1.md` LAY-08 AI layout generation (Admin); §4 OrgAiSetting / AiLayoutRun; §8 Config.
- `work/decisions.md` D110–D117; R1, R3, R6, R7, R2.

## Scope
- Forward-only migration: `ai_layout_runs` (id, org_id, room_id, actor_sub, prompt ≤ 2,000, provider, model, step,
  outcome, reason, summary, created_at), plus one audit row per run (`ai_layout.generated` / `ai_layout.refused`).
- `POST /api/rooms/[id]/layout/ai/size`: prompt classification (422 `ai_prompt_invalid` with reason) and size
  suggestion in one call.
- Saving the confirmed size to `grid_w`/`grid_h` at once (D116), audited; 409 `layout_out_of_bounds` with the minimum.
- `POST /api/rooms/[id]/layout/ai/generate`: plan from the model, compile, up to 2 repair rounds, return the draft
  layout, warnings and summary; previous summaries passed as "already tried". Nothing saved to the layout.
- Guards: Admin only; 409 `room_occupied` when a seat has an occupant; 409 when a run is already in progress for the
  room; feature off when the org has no usable key.

## Out of scope
- Editor UI (SIM-119.5); image input (SIM-119.6).

## Acceptance criteria
- [ ] An invalid prompt returns 422 `ai_prompt_invalid`, records a refused run and an audit row, and changes nothing.
- [ ] A valid prompt returns a size suggestion; confirming saves the size and audits it; a too-small size gets 409
      `layout_out_of_bounds`.
- [ ] Generate returns a draft that passes `checkLayoutRules` and never writes the room layout.
- [ ] A room with any occupant gets 409 `room_occupied`; a second concurrent run on the same room gets 409.
- [ ] Every attempt writes one `ai_layout_runs` row and one audit row in the same transaction; no key in logs; all
      refusals after the auth wrapper use 409/422/502 (R7).

## Technical notes
- High path: `db/migrations/**` → plan approval. Needs SIM-119.2 adapters and SIM-119.3 compiler.

## Test plan
- Unit: handlers with a fake `LayoutAi` (invalid prompt, size save, out of bounds, occupied room, concurrent run,
  repair loop).
- DB: `pnpm test:db` for the migration, org scoping and run + audit rows.

## Notes / answers from Ming
- Plan approved (2026-12-11, batch 2026-12-11-1); questions answered with the defaults (D191).
- 2026-12-03 Ming: "hạ ưu tiên có thể làm sau" — moved to the end of the board, priority lowered to P3.
- 2026-12-01 user (brainstorm session): scope of LAY-08 settled (D110–D117). D111 (API keys stored in the DB) and D112
  (outbound REST calls) wait for Ming's OK (M-127, OQ-90).

## Handoff
- 2026-12-11 — claude (batch 2026-12-11-1) — plan approved (D191); waiting for SIM-119.1 (PR #441, High) to merge before build. Claim released.
- 2026-12-11 — claude (batch 2026-12-11-1) — DONE. Slice A implemented: migration `20261211170000_ai_layout_runs.sql` (runs + leases), lease, run recording, POST size, `LayoutAi.suggestSize`, size prompt. The PUT size route moved to SIM-119.4c (plan fallback), so AC3 is open there. Review PASS. Security audit: no 🔴/🟡; its 3 🟢 notes were applied (prompt delimiting, bidi strip, body cap). Agent calls: consult 2, planner 1, implementer 2, reviewer 1, security 1. Tier high, so Ming merges. Local dev DB note: a DB that applied the old `20261211130000` must be recreated before `pnpm migrate`.

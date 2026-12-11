# SIM-119.5: Layout editor: "Generate with AI" two-step dialog with draft and "Another option"

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-119.4b, SIM-119.4c |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/450 |

## Goal
An Admin describes a room in the layout editor, confirms the suggested size, and gets an editable draft layout, with
another option on demand.

## Scope reference
- `docs/spec-v1.md` LAY-08 AI layout generation (Admin); §4 OrgAiSetting / AiLayoutRun; §8 Config.
- `work/decisions.md` D110–D117; R1, R3, R6, R7, R2.
- LAY-05 editor controls (draft, undo, save).

## Scope
- "Generate with AI" button in the room editor, shown only when the org has a usable AI setting and no seat has an
  occupant (otherwise disabled with the reason / link to Settings → AI).
- Step 1: prompt (≤ 2,000 chars) → suggested `w × h` with reason, editable, "Confirm size" (saved at once).
- Step 2: "Draw" → loading state → draft loaded into the editor as unsaved; warnings shown for dropped items.
- "Another option": new draft with previous summaries; the last few options kept in memory to switch back.
- Errors (`ai_prompt_invalid`, `ai_key_invalid`, `ai_quota`, `ai_unavailable`, `room_occupied`,
  `layout_out_of_bounds`) in plain English; button locked while a run is in progress.
- Copy in `src/ui/copy/layout-ai.ts`.

## Out of scope
- Image upload (SIM-119.6).

## Acceptance criteria
- [ ] The button appears only for an Admin with a usable AI setting on a room with no occupant.
- [ ] An invalid prompt shows the model's reason and no size or layout.
- [ ] Confirming the size updates the room's grid at once; the draft loads unsaved and the normal Save stores it.
- [ ] "Another option" replaces the draft and earlier options can be switched back to until the dialog closes.
- [ ] The button cannot start a second run while one is in progress.

## Technical notes
- No DOM test library (D2): logic in pure helpers with tests; Playwright browser check at review.

## Test plan
- Unit: dialog state helpers (steps, option history, error mapping).
- Browser: full flow with a fake provider in dev; disabled states.

## Notes / answers from Ming
- Plan approved (2026-12-11, batch 2026-12-11-1); questions answered with the defaults (D191).
- 2026-12-03 Ming: "hạ ưu tiên có thể làm sau" — moved to the end of the board, priority lowered to P3.
- 2026-12-01 user (brainstorm session): scope of LAY-08 settled (D110–D117). Runs after SIM-119.4.
- Merge approved (2026-12-11, batch 2026-12-11-2).

## Handoff
- 2026-12-11 — claude (batch 2026-12-11-1) — plan approved (D191); waiting for SIM-119.1 (PR #441, High) to merge before build. Claim released.
- 2026-12-11 — claude (batch 2026-12-11-2) — DONE. Slice A:
  - `ai-draft`, `ai-dialog` (reducer and helpers), `ai-gate`;
  - editor actions `aiResized` and `aiDraft`;
  - `createLayoutAiApi`;
  - `layoutAiCopy`.
  It follows the merged 4b/4c contracts (deviations in impl-log). Review PASS on the first pass; 🟡 (escape invisible characters) and one nit fixed after PASS. Agent calls: consult 2 (batch 2026-12-11-1), planner 1, implementer 2, reviewer 1. Tier medium, merge approved (D194).

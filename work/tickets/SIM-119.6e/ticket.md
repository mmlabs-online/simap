# SIM-119.6e: Plan image option in the Generate with AI dialog

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | SIM-119.6b, SIM-119.6d |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-13 |
| Claimed by | — |
| PR | — |

## Goal
When the room has a floor-plan image, the Generate with AI dialog shows a preview, a "Use the floor plan image" checkbox (on by default) with a privacy line, and prefills the prompt (LAY-08 phase 2, D200).

## Scope reference
- `docs/spec-v1.md` LAY-08 Phase 2: image input (floor plan or sketch); §4 Room plan image and AiLayoutRun rows; §8 Config.
- `work/decisions.md` D200 (OQ-228 to OQ-239 at their defaults), D20, D110–D117, D121, D192 (Postgres image precedent); R1, R2, R6, R7.

## Scope
- Preview and checkbox when the room has an image; the requests carry the image version when checked.
- Line under the checkbox: "The image is sent to <Claude / Gemini> with your prompt."
- Empty prompt + image attached → prefilled "Lay out this room following the floor plan image." (editable).
- Handle 409 `plan_image_changed` (reload the room) and 422 `ai_image_unsupported` (suggest another model or unchecking the image).
- Upload from the dialog uses the same endpoint as the editor control.

## Out of scope
- Server behaviour (SIM-119.6d). Editor background (SIM-119.6b).

## Acceptance criteria
- [ ] With an image the dialog shows the preview and the checked checkbox with the provider-specific privacy line; without one neither appears.
- [ ] Checked → size and generate requests carry the image version; unchecked → they do not.
- [ ] The prompt is prefilled when empty and an image is attached, and stays editable.
- [ ] 409 `plan_image_changed` reloads the room; 422 `ai_image_unsupported` shows the suggestion copy.
- [ ] All checks pass.

## Technical notes
- `src/ui/roomlayout/LayoutAiDialog.tsx`, the run hook from SIM-119.5b, `src/ui/copy/`.

## Test plan
- Unit: dialog state/reducer for checkbox, prefill and the two error mappings.
- Manual: Ming checks after merge where the ticket changes what Admins see.

## Notes / answers from Ming
- 2026-12-13 Ming: "OQ theo mặc định, commit spec rồi tạo ticket luôn" — OQ-228 to OQ-239 at their defaults (D200); LAY-08 phase 2 split into SIM-119.6 (storage and API), SIM-119.6b (editor background), SIM-119.6c (provider image input), SIM-119.6d (AI steps, server), SIM-119.6e (AI dialog).
- Plan approved (2026-12-14, batch 2026-12-14-1); Merge approved (2026-12-14, batch 2026-12-14-1). Ming: "duyệt hết, theo mặc định; cho merge cả 5" — batch questions at their defaults (D204).

## Handoff

### 2026-12-14T04:50Z — batch 2026-12-14-1 — DONE
- Attempt 1 REWORK (no upload in the Generate dialog); attempt 2 PASS (dialog upload via the editor's uploadPlan). Checks: fmt/tc/layers 2308/test 9468/build green.
- Nits: preview URL duck-typed from planImg.source.src; stray eslint-disable; uploadError shared with panel planError; no LayoutEditor render test.
- Agent calls: consult ux+frontend, planner, implementer x2, reviewer x2.

### 2026-12-14 — batch 2026-12-14-1 — MERGED
- PR [#473](https://github.com/mmlabs-online/simap/pull/473) squash-merged by the agent (medium, Merge approved D204). Attempt 1 REWORK (no upload from the dialog), attempt 2 PASS.

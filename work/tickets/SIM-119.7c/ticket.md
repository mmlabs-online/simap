# SIM-119.7c: "New room from floor plan" dialog on Rooms

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-119.7b, SIM-119.6e |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-14 |
| Claimed by | — |
| PR | — |

## Goal
Admins start "New room from floor plan" on `/rooms`, review the AI's suggestions, create the room, and land in the layout editor with the Generate dialog continuing the run (LAY-08 phase 3, D203).

## Scope reference
- `docs/spec-v1.md` LAY-08 Phase 3: new room from floor plan; ROO-01 (phase 3 bullet); §4 AiLayoutRun and Room plan image rows; SYS-03 (phase 3 bullet); §8 Config; §11 OQ-240 to OQ-250.
- `work/decisions.md` D203 (and D200, D201, D110–D117, D121); R1, R6, R7.

## Scope
- Button beside "New room" on `/rooms`, shown only to Admins, when the org has a working AI setting, on desktop (OQ-248).
- Dialog: pick a PNG/JPEG (reuses the phase 2 downscale and upload control, helper text for PDFs), prompt prefilled; "Analyse" calls plan-suggest; the image stays in memory, never stored before create (OQ-240).
- Suggestion form: code, name, floor, description (optional, empty, OQ-244), w × h within grid limits; "Already used" on a taken code keeps "Create" disabled until changed (OQ-243); errors from 409/422/429 shown with copy.
- "Create" calls from-plan, then opens `/rooms/<code>/edit` with the SIM-119.6e Generate dialog continuing at step 2 with the run id; the result is an unsaved draft (OQ-247). On later failure the room stays and the editor offers "Try again" (OQ-242).
- Copy in `src/ui/copy/`.

## Out of scope
- Server endpoints (SIM-119.7, SIM-119.7b). Several rooms from one plan, crop or rotate, mobile (OQ-250).

## Acceptance criteria
- [ ] The entry shows only for Admins with a working AI setting on desktop.
- [ ] Pick → analyse → confirm → create → editor with the Generate dialog at step 2, without a second size call.
- [ ] Invalid image, step 0 refusal, image unsupported, rate limit, taken code and expired run each show their copy and let the Admin retry or fix.
- [ ] Cancel before create creates nothing; after create the room is kept.
- [ ] All checks pass.

## Technical notes
- Rooms page components under `src/ui/` and `src/app/rooms/`; `LayoutAiDialog` (SIM-119.6e) gains an entry that starts from a given run id; the downscale helper from SIM-119.6b/6e.

## Test plan
- Unit: dialog flow reducer (success, each error, cancel), visibility rule.
- Manual: Ming checks after merge.

## Notes / answers from Ming
- Plan approved (2026-12-16, batch 2026-12-16-1); all batch questions by default (D205).
- Merge approved (2026-12-16, batch 2026-12-16-1).
- 2026-12-14 Ming: "cách a. mặc định" then "có, tạo ticket SIM-119.7, 7b, 7c luôn" — LAY-08 phase 3 approved, option A (suggest before create), OQ-240 to OQ-250 at their defaults (D203).

## Handoff


### 2026-12-16T01:41Z — batch 2026-12-16-1 — DONE
- Attempt 1: reviewer PASS (fmt/tc/layers 2339/test 9594/build). UI only, no security trigger.
- Nits: w/h fields not linked to the size error; create uses aiCall's 30 s timeout (a retry is safe, 200 on repeat); a 400 on w/h/image/ids shows generic copy; stray eslint-disable; Admins on mobile fetch the AI setting.
- Follow-ups: drag and drop; Retry-After seconds; the 'not generated' notice is lost on editor remount.
- Ming checks: real provider end to end on desktop; the proxy accepts a ~2.7 MB body; button hidden on a narrow window and for a Manager; ?ai= cleared from the URL.
- Agent calls: consult ux+frontend, planner, implementer, reviewer.

- 2026-12-16T01:49Z merged main after #476 (conflict in RoomsPage/RoomsView: Import rooms and New room from floor plan buttons side by side, notice kept). fmt/tc/layers 2346/test 9628/build green.

### 2026-12-16 — batch 2026-12-16-1 — MERGED
- PR [#477](https://github.com/mmlabs-online/simap/pull/477) squash-merged by the agent (medium, Merge approved D205).

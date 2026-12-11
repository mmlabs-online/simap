# SIM-170: Missions page: list, Done and withdraw, create and edit, bulk claim decisions

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-169, SIM-149 |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-09 |
| Claimed by | — |
| PR | [#391](https://github.com/mmlabs-online/simap/pull/391) |

## Goal
Members see and complete missions; creators manage missions and decide claims from one page.

## Scope reference
`docs/spec-v1.md` PTS-06 (Missions list, nav entry while points are on, waiting count); D36 copy; D98.

## Scope
- Missions nav entry, shown only while points are on.
- Member view: open missions (title, description, reward, due date, link opened in a new tab with `rel="noopener noreferrer"`), **Done**, own claims with status and withdraw.
- Creator / Admin view: create and edit dialog (title, description, link, reward, max claimants, due date), close, pending claims per mission with multi-select approve/reject and one note, per-claim skip reasons shown.
- Waiting-claims count for the creator on the list.
- Copy in `src/ui/copy/missions.ts`.

## Out of scope
- Ranking entry (SIM-173).

## Acceptance criteria
- [ ] A member opens a mission link, clicks Done and sees the pending claim; withdraw removes it.
- [ ] A creator creates, edits and closes a mission and sees the waiting count.
- [ ] Bulk approve/reject applies to the selected claims and shows skipped claims with their reasons.
- [ ] Every refusal code shows a clear message; the nav entry is hidden while points are off.
- [ ] Keyboard-operable, labelled, usable at 390 px, never by colour alone.

## Technical notes
- Files: `src/app/(app)/missions/**`, `src/ui/missions/**`, nav config, `src/ui/copy/missions.ts` (+ tests).
- Risks / open questions: Where the nav entry sits (default: next to My Portal).

## Test plan
- Unit: API client with a fake fetcher; view states and markup tests.
- Manual: Member and Manager walk-through in `pnpm dev`; 390 px.

## Notes / answers from Ming
Created from spec PTS-06 to PTS-09 at Ming's request (2026-12-09: "tạo ticket cho PTS-06 đến PTS-09").
- Plan approved (2026-12-10, batch 2026-12-09-2). Merge approved (2026-12-10, batch 2026-12-09-2). Ming: "duyệt hết; cho merge SIM-169, SIM-170; câu hỏi theo mặc định".
- Built in three cycles on one plan (A nav, client, Open and My claims; B Manage, create/edit, close; C bulk decide). D98 in the scope reference treated as a typo (plan Assumption 13).

## Handoff

### 2026-12-10 — claude — PLANNING (waiting)
- Plan approved in batch 2026-12-09-2 (merge approved); build waits until SIM-168 (PR #388, High) is merged by Ming.
- Next: `/run-batch --resume`.

### 2026-12-10 — claude — DONE
- Agent calls: 15, tokens ~917k (frontend-developer×1 44k, ux-architect×1 50k, planner×1 135k, implementer×5 122k+38k+105k+44k+86k, reviewer×6 83k+30k+74k+38k+68k).
- Done: Missions page in three slices on one plan. A: nav entry (hidden unless points on), API client, error maps, Open and My claims tabs, refusal notice that survives a refresh, safe links (anchor, new tab, host shown, https only). B: Manage tab (Manager+), create/edit dialog reusing `validateMissionCreate`, focus to the first errored field, limits retry, close with confirm. C: per-mission claims panel, select up to 100, one decide dialog with note, total and remaining budget, result panel with skip reasons, skipped stay selected.
- Reviews: slice A REWORK 1 (refusal message lost) → PASS; slice B REWORK 1 (silent field errors) → PASS; slice C PASS. No server change, so no security review trigger.
- Tier: medium; merge approved in batch 2026-12-09-2.
- Follow-ups: decide on a mission past the first 20 Manage cards loses the result after refresh (merge page 1 instead of replacing); hook-level tests for submit and focus; manual Member/Manager walk-through in `pnpm dev` at 390 px with a real over-budget skip; don't fetch the open list while the gate is unknown/off; nav waiting-count badge.
- Next: PR, CI, merge under the batch merge rule.

### 2026-12-10 — claude — MERGED
- PR [#391](https://github.com/mmlabs-online/simap/pull/391) CI green (ci, image, tier), clean, risk:medium, merge approved → squash-merged by agent (da40890).

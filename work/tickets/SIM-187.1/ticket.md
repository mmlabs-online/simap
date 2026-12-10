# SIM-187.1: Lounge panel: Upload MP3 form

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-187 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-10 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/408 |

## Goal
Let a member checked in to a music lounge upload their own MP3 from the queue panel.

## Scope reference
- `docs/spec-v1.md` PRE-15 *Queue panel*, *Member upload*; OQ-178 to OQ-181; D177.
- Split from SIM-187 (Ming, 2026-12-10: "đồng ý tách 187.1, chạy tiếp"). The design is fixed in
  `work/tickets/SIM-187/plan.md` → *Split proposal* (slice 2). The consult files in `work/tickets/SIM-187/` apply.

## Scope
- "Upload MP3" disclosure inside the `v.canAdd` gate of the lounge panel, mutually exclusive with Add track and My uploads.
- `loungeApi.upload` → `POST /api/rooms/{id}/music/queue/upload` (SIM-185), `useLoungeUpload` hook modelled on `useMusicUpload`.
- File picker (MP3 only), title, artist, licence checkbox, own quota line "Used X of 100 MB" from `memberQuota` (SIM-187).
- Every refusal code mapped to readable copy in the form's own alert area; success applies the returned state (or refreshes), reloads the library and announces.

## Out of scope
- Server and DTO changes, uploader display, Delete my upload (SIM-187). Music page (SIM-186).

## Acceptance criteria
- [ ] A checked-in member uploads an MP3 and sees it join the queue; refusal codes show readable messages.
- [ ] The licence checkbox must be ticked before upload; the member's own quota used is shown.
- [ ] Members not checked in here see no upload control; the form is keyboard-operable, labelled and works at 390 px.

## Technical notes
- Files: `src/ui/music/LoungePanel.tsx`, `src/ui/music/lounge-api.ts`, a new `useLoungeUpload` hook, `src/ui/copy/music.ts`.
- Risks / open questions: what happens to an upload in flight when the panel closes (decide in the plan).

## Test plan
- Unit: view tests for the form gating, hidden control for members not checked in, refusal-code mapping, the API method.
- Manual: walk through the acceptance criteria in `pnpm dev` with a User checked in to a lounge.

## Notes / answers from Ming

## Handoff

### 2026-12-10 — claude — DONE
- Agent calls: 3 (planner×1 default ~103k, implementer×1 default ~92k, reviewer×1 default ~55k; ~250k; in/out split not reported). Consult skipped: the SIM-187 consults (frontend-developer, ux-architect) cover this upload form, and the ticket names them.
- Done: plan READY, implemented, review attempt 1 PASS; no security trigger (UI only). PR opened (medium).
- In progress / next: Ming reviews and merges the PR; manual 390 px / keyboard walk after merge.
- Gotchas: closing the panel cancels an upload in flight (planner default); no DOM test environment.

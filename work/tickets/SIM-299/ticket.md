# SIM-299: Take a picture in the Tết corner (PRE-17)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | ui, ux |
| Gate | plan-approval |
| Depends on | SIM-298 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/633 |

## Goal
Members standing in the Tết corner take a group picture of their characters and keep it.

## Scope reference
`docs/spec-v1.md`: PRE-17 *Taking the picture*, *Data and privacy*. OQ-389, OQ-390. D262.

## Scope
- Both Tết scenes: the Tết corner and, once SIM-300 is merged, the bamboo bench (D264).
- Take photo button, countdown, flash, framed preview, names switch, Download, Copy, Retake; all in the browser.

## Out of scope
- Storing or sharing in simap, cookies, room album, other frames.

## Acceptance criteria
- [ ] Take photo shows only to a member standing on a spot; a 3-2-1 countdown and a flash lead to the preview, and losing the spot or Esc cancels it.
- [ ] The picture has the scene, everyone on its spots and their pets, the item name and the date (UTC+7), and nobody else in the room.
- [ ] Names are off each time; "Show names" adds everyone's display name without a new countdown.
- [ ] Download saves a sharp PNG with a long edge of 800 to 1,600 px; Copy is hidden where unsupported, and a failed copy points to Download.
- [ ] Taking a picture makes no request to the server.
- [ ] Reduced motion has no flash or animated numbers; the dialog works by keyboard and at 390 px.

## Technical notes
- Consult finding: `paintRoom` and `paintWalkers` accept cropped bounds; use two canvases, because `paintWalkers` clears its own. `paintExport` leaves out walking and standing characters. Download pattern: `exportPng.ts`.
- Keep the dialog and its copy outside `src/ui/roomlayout` and `src/lib/sprites` (`no-photo-on-map.test.ts`).
- Not verified: `toBlob` with real uploaded art, image copy per browser.
- Edits the same map code as SIM-287 and SIM-295: do not build them at once. If time is short, ask Ming about dropping Copy first.

## Test plan
- Unit: who is in the picture, file name, no request, cancel rules. Manual: screenshots and a GIF, a phone, custom item art.

## Notes / answers from Ming
Ming 2026-12-29 (D262): "Làm góc Tết trước", then all defaults accepted and these tickets approved: "Duyệt & tạo ticket".

Plan approved (2026-12-29, Ming: "Duyệt plan SIM-299", D270; defaults G1–G4).

## Handoff
### 2026-12-29 — claude — DONE
- Agent calls: 5 in total, about 832k tokens (frontend-developer ×1 140k, ux-architect ×1 72k, planner ×1 199k, implementer ×1 300k, reviewer ×1 121k; default models)
- Done: attempt 1, review PASS, all checks green, `main` with SIM-295.1 merged in and checks run again (not the DB ones); PR https://github.com/mmlabs-online/simap/pull/633.
- In progress / next: Ming looks at the frame, merges, and checks on real phones.
- Gotchas: Copy and Download on iPhone are untested; SIM-302.1 (PR 632) conflicts in the spec only.

### 2026-12-29 — claude — BLOCKED (plan approval)
- Agent calls: 3 (frontend-developer ×1 140k tokens, ux-architect ×1 72k, planner ×1, not reported when this was written; default models)
- Done: consult (ui, ux) and plan.md, READY, no blocking questions; no code written, no checks run.
- In progress / next: Ming approves the plan (G1–G4), then `/run SIM-299` implements it.
- Gotchas: SIM-302.1 and SIM-295.1 edit `RoomMap.tsx` too (SIM-295.1 also `CheckinPage.tsx`); the plan keeps the edits there small.

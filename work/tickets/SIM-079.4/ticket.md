# SIM-079.4: "Report this problem" on error screens

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-079.1 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-11-30 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/204 |

## Goal
When something fails, offer "Report this problem" right there, with the error code already filled in.

## Scope reference
- `docs/spec-v1.md` SYS-05 (error screens, error code only; simap has no request id), D89/D90.
- Split from SIM-079.1 (batch 2026-11-30-5, question 1); plan notes in `work/tickets/SIM-079.1/plan.md`.

## Scope
- A `ReportProblemButton` (tonal, icon `bug_report`) that opens the SIM-079.1 dialog through `openReport({ code })`.
- Place it in the map load error (`src/ui/roomlayout/RoomMapSection.tsx`) and the rooms load error
  (`src/ui/rooms/RoomsView.tsx`), and add a route-level `src/app/(app)/error.tsx` (client component inside the shell)
  showing a plain-English message, Retry (`reset`) and "Report this problem" with the error digest as the code.
- Only inside the signed-in shell; never on AuthGate/DevGate views.

## Out of scope
- Adding the button to every inline error in the app (follow-up if wanted); a server-side request id.

## Acceptance criteria
- [ ] The map load error, the rooms load error and the new route error view show "Report this problem".
- [ ] It opens the report dialog with the error code in the technical details (sent only when the box is ticked).
- [ ] The route error view offers Retry and keeps the shell; nothing appears outside the signed-in shell.

## Test plan
- Unit: static markup of the error views with the button and the prefilled code.
- Browser (Playwright): force a map load error and a thrown route error; open the dialog; see the code in the preview.

## Notes / answers from Ming
- 2026-11-30 Ming: split into this ticket in batch 2026-11-30-5.

## Handoff

### 2026-12-01 — claude — DONE
- Agent calls: 3, tokens ~136k total (planner×1 sonnet 41k, implementer×1 default 35k, reviewer×1 default 61k; consult skipped, fast lane).
- Done: plan READY (no High path); attempt 1 implemented; review PASS first time with all checks green and browser checks B1–B4; PR https://github.com/mmlabs-online/simap/pull/204.
- In progress / next: Ming reviews and merges the PR; after merge, check in production that a forced load failure shows the button and the report carries `error_code`.
- Gotchas: the real prop is `errorCode`, not `code` as the ticket says. `ReportProblemButtonView` was split out so the click is testable without a DOM library. An error thrown in `(app)/layout.tsx` is not caught; that needs `global-error.tsx` (follow-up).

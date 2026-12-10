## Attempt 1 — 2026-12-10

### SIM-171 as merged vs the plan
Matches the plan: `POST /api/kudos` body `{memberId, reason, requestId}` (201/200 `{kudos, budget}`), `GET /api/kudos/budget`, `GET /api/kudos/sent`, DTOs `KudosBudgetDto`/`SentKudosItem`/`KudosSendResponse` in `src/lib/points/kudos.ts`, `KudosInput` and `pointsReason` in `src/lib/validate/points.ts`, error copy for the three codes in `src/ui/copy/api.ts`, refusal bodies `kudos_budget {cap, remaining: 0}` and `kudos_pair_limit {cap}`. No name changes. One note: the plan's contract table says `/api/me` returns `{memberId}`; the real body is `{member: {id}|null, access}` (as the plan's own text and `chat-api.ts` say), and `kudos-api.ts` reads that.

### Files touched
| File | Required because |
|---|---|
| src/lib/points/can-thank.ts (+test) | one hide rule |
| src/ui/copy/kudos.ts | D36 copy |
| src/ui/kudos/kudos-api.ts, kudos-errors.ts, thanks-form.ts (+tests) | API client, refusals, dialog logic |
| src/ui/kudos/ThanksDialog.tsx, ThanksButton.tsx, useThanks.tsx, SentKudosList.tsx (+tests) | dialog, entry button, hook, sender list |
| src/lib/icons.ts | `volunteer_activism` |
| src/ui/members/MembersView.tsx, MembersPage.tsx | entry 1 + wiring |
| src/ui/checkin/WhosHere.tsx, RoomChat.tsx, CheckinPage.tsx | entries 2 and 4 + wiring |
| src/ui/seats/SeatDetailPanel.tsx, SeatsPage.tsx | entry 3 + wiring |
| src/ui/points/PointsTabView.tsx, PointsTab.tsx | sender list slot |
| src/ui/copy/points.ts | `kudosNote` text |
| tests: MembersView, WhosHere, RoomChat, SeatDetailPanel, PointsTabView, HistoryList | listed in the plan |

### Tests added / changed
- can-thank, kudos-api, kudos-errors, thanks-form, ThanksDialog, ThanksButton, SentKudosList (new files); new cases in MembersView, WhosHere, RoomChat, SeatDetailPanel, PointsTabView, HistoryList tests.

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: clean.
- check:layers: 2029 files, no violations.
- test: Test Files 792 passed | 1 skipped; Tests 8073 passed | 7 skipped.
- build: Compiled successfully.
- Manual `pnpm dev` pass (AC1/AC4: Tab/Esc/focus, 390 px) NOT done in this environment.

### Out-of-plan files
None.

### Deviations
- `kudosNote` text: "...the Online list, seat details and room chat." (plan: "a seat's details"). The apostrophe is HTML-escaped in static markup, which broke `PointsSettingsView.test.tsx:65` (it compares the raw constant), so it was reworded to avoid it instead of editing that test.

### Follow-ups (noticed, not done)
- Manual keyboard/390 px check of the nested Esc case (Thanks dialog opened from the seat detail dialog).

### Scope self-check
- Could the diff be smaller? No; copy, API client and two views are the bulk.

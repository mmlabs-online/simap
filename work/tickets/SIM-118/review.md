
## Attempt 1

Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` exit 0; `pnpm typecheck` exit 0; `pnpm check:layers` exit 0 (1296 files, no violations); `pnpm test` exit 0; `pnpm build` exit 0. `test:db` is CI-only; no DB change in this diff.
- impl-log claims match my run.

### Acceptance criteria
| # | Evidence |
|---|---|
| 1 Card still shows for a link; after check-in the linked room and seat open | `autoOpen` no longer takes `seatPanelOpen` (`checkin-popup.ts`); tests `autoOpen › true ... (also on a room/seat link)` and `welcome -> linked room flow`. The URL is not rewritten (`useCheckinFlow.ts` `onSelect` skips `navigate` when `linked`), so `shownRoom`/`openCode` keep the linked room and seat. |
| 2 Checked-in-today and no-seat members unaffected | Existing `autoOpen` cases for `today`, `seatCount: 0`, active kept and green. No-seat path is the SIM-116 Request-a-seat card, which renders before the welcome card in `CheckinPage.tsx` and is unchanged. |
| 3 Link survives the check-in | `hasViewLink` tests (3 cases); `checkIn` does not touch the URL. |
| 4 Manual User/Manager/Admin, desktop and 390 px | Not done in this environment; listed for the PR (see below). |

### Prior tickets not undone
- SIM-114 (Check in hidden outside seat rooms): `buttonAction`, `shownCode` and the button are untouched by the diff.
- SIM-115 (seat actions in panel): `SeatDetailPanel` actions slot untouched.
- SIM-116: `browsing`, `requestCardOpen` and `checkinViewChoice` are untouched, and the Request-a-seat card still takes precedence for no-seat members.

### Scope
Only the four planned files changed under `src/`. The `work/` changes are the ticket's own or other batch tickets' and were ignored. No High path. R1 ok (lib and ui only, `@/` imports). R5 ok (new logic tested).

### Issues
None blocking.

### Nits
- `picked` state stays set after check-in; harmless because the card is not shown again that page load.

### Ming verification after merge
None in plan. Manual run (User, Manager, Admin at desktop and 390 px) was not done by the implementer or me; carry it in the PR as a manual check.

### Follow-ups
None.

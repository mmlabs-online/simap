
## Attempt 1

Assumptions after SIM-114/115/116 merges: still hold. `seatPanelOpen` and `navigate` inputs were intact; SIM-116's browse mode and `checkinViewChoice` untouched. Only line numbers moved.

### Files touched
- `src/lib/checkin-popup.ts` — dropped `seatPanelOpen` from `autoOpen`; added `hasViewLink`. Required: card shows for `?seat=` links; decide when the card must not rewrite the URL.
- `src/lib/checkin-popup.test.ts` — updated `autoOpen`; added `hasViewLink` and welcome -> linked room flow tests.
- `src/ui/checkin/useCheckinFlow.ts` — `seatPanelOpen` -> `linked`; `picked` state; `onSelect` skips navigate when linked.
- `src/ui/checkin/CheckinPage.tsx` — import `hasViewLink`, pass `linked`.

### Tests added
hasViewLink (3 cases), welcome -> linked room flow (1), autoOpen updated.

### Checks
format:check, typecheck, check:layers, test, build: all exit 0.

### Out-of-plan files
None.

### Follow-ups
Manual run (User/Manager/Admin, desktop and 390 px) not done in this environment.

### Scope self-check
Only plan files changed; no browse mode, seat actions or button changes.

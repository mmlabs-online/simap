## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| `src/lib/checkin-popup.ts` | `buttonAction` returns `hidden` in a room without the member's seat; `openPopup` variant and the then-unused `openFromButton` popup event removed |
| `src/lib/checkin-popup.test.ts` | `openPopup` cases became `hidden`; `openFromButton` case removed |
| `src/lib/rooms/visibility.ts` | Added pure `hasSeatInRoom` |
| `src/lib/rooms/visibility.test.ts` | Tests for `hasSeatInRoom` |
| `src/ui/checkin/useCheckinFlow.ts` | Dropped the `openPopup` branch in `press()` |
| `src/ui/checkin/CheckinButton.test.tsx` | Removed the `openPopup -> Check in` assertion (`hidden` renders nothing was already tested) |

### Tests added / changed
- `checkin-popup.test.ts › buttonAction`: not a seat room / null code -> hidden
- `visibility.test.ts › hasSeatInRoom`: null, empty, match, no match, case-sensitive
- `shownRoom`, `roomCodeFromQuery` (URL / fallback) already covered by existing tests, unchanged

### Checks (actual output summary)
- typecheck: exit 0
- check:layers: no violations
- format:check: all matched files use the correct format
- test: 495 files passed, 1 skipped; 4881 tests passed, 7 skipped
- build: exit 0
- Manual run at 390 px / desktop not performed (no browser or login in this environment).

### Out-of-plan files
None. `CheckinButton.tsx` (doc comment) and `CheckinPage.tsx` (`seatHere`) left unchanged: the comment is still accurate, and `seatHere` would be dead code now (plan step 3).

### Follow-ups (noticed, not done)
- `hasSeatInRoom` is unused in app code until SIM-115/116/118.

### Scope self-check
- Could the diff be smaller? no
- Diff size: +31 / -18 lines (before impl-log)
